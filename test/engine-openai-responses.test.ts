import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { ChatOpenAICompletions, ChatOpenAIResponses } from "@langchain/openai";
import { errors as UndiciErrors, MockAgent } from "undici";
import { OllamaDesktopRuntime } from "../packages/agent-core/src/desktop-runtime";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { ModelTransportError } from "../packages/agent-core/src/model-failure";
import type { ProviderSpec } from "../packages/contracts/src/index";
import { webResearchConfiguration } from "../packages/contracts/src/models";
import { assertStrictStructuredFormat, type StructuredFormat } from "./fixtures/openai-structured-schema";

const model = "gpt-6.2-sol";
const origin = "https://api.openai.com";
const provider: ProviderSpec = {
  kind: "openai", endpoint: origin + "/v1", authHeader: "authorization", roles: { executor: model },
};
const usage = { input_tokens: 125, output_tokens: 20, total_tokens: 145,
  input_tokens_details: { cached_tokens: 0 }, output_tokens_details: { reasoning_tokens: 10 } };
const outputMessage = (id: string, text: string) => ({
  id: "msg_" + id, type: "message", status: "completed", role: "assistant",
  content: [{ type: "output_text", text, annotations: [] }],
});
const responseBody = (id: string, output: object[]) => ({
  id: "resp_" + id, object: "response", status: "completed", model, output, usage,
});
const eventStream = (...events: { type: string; [key: string]: unknown }[]) =>
  events.map((event, sequence_number) => `event: ${event.type}\ndata: ${JSON.stringify({ ...event, sequence_number })}\n\n`).join("");

test("desktop opts into Responses for the documented exact families without changing other profile routes", async () => {
  const signal = new AbortController().signal;
  const desktop = new ProviderModels({ ...provider, roles: {
    executor: model, planner: "gpt-6.2-astra-2026-12-01", evaluator: "gpt-4.1-mini",
  } }, undefined, signal, "desktop");
  const shared = new ProviderModels(provider, undefined, signal);
  try {
    assert.ok(desktop.model("executor") instanceof ChatOpenAIResponses);
    assert.ok(desktop.model("planner") instanceof ChatOpenAIResponses);
    assert.ok(desktop.model("evaluator") instanceof ChatOpenAICompletions);
    assert.ok(desktop.model("evaluator", true, { webSearch: true }) instanceof ChatOpenAIResponses);
    assert.ok(shared.model() instanceof ChatOpenAICompletions);
  } finally {
    await Promise.all([desktop.close(), shared.close()]);
  }
});

for (const scenario of ["recovered", "persistent", "http-error", "cancel"] as const) {
  test(`Deep planning handles ${scenario} before tools and meters each attempt`, async t => {
    const directory = await mkdtemp(path.join(tmpdir(), "deep-planning-"));
    const saver = SqliteSaver.fromConnString(path.join(directory, "graph.sqlite"));
    const runtime = new OllamaDesktopRuntime(saver);
    const agent = new MockAgent();
    agent.disableNetConnect();
    t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
    const pool = agent.get(origin);
    const roles = { executor: model, planner: "gpt-4.1-mini", evaluator: "gpt-4.1" };
    const plan = { method: "POST", path: "/v1/chat/completions",
      body: (body: string) => JSON.parse(body).model === roles.planner && !JSON.parse(body).tools };
    const json = { headers: { "content-type": "application/json" } };
    if (scenario === "http-error") pool.intercept(plan).reply(401, { error: { message: "fixture" } }, json);
    else pool.intercept(plan).replyWithError(new UndiciErrors.ConnectTimeoutError());
    if (scenario === "persistent") pool.intercept(plan).replyWithError(new UndiciErrors.ConnectTimeoutError());
    if (scenario === "recovered") {
      pool.intercept(plan).reply(200, { id: "plan", object: "chat.completion", created: 1, model: roles.planner,
        choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: "Answer directly." } }],
        usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } }, json);
      // Deliberate stop at the next stage proves the planner yielded control once.
      pool.intercept({ ...plan, body: (body: string) => JSON.parse(body).model === roles.evaluator && body.includes("task_contract") })
        .reply(400, { error: { message: "fixture stop" } }, json);
    }
    const events: Array<{id:string;title:string;status:string}> = [];
    const admitted = new Set<string>(), finished = new Set<string>();
    try {
      const result = runtime.run({
        thread: { id: "fixture", title: "Deep", messages: [], createdAt: 1, updatedAt: 1 },
        request: "Explain the project", workspacePath: directory, modelRoles: roles,
        provider: { ...provider, roles }, credential: "fixture-key", dockerSandboxEnabled: false,
        mode: "plan", agentRuntime: "deep", assistantMessageId: "answer", contextPages: [],
        inferenceBudget: { begin: async id => { admitted.add(id); }, finish: id => { finished.add(id); } },
        openPreview: async () => assert.fail("No preview"),
        callbacks: { approval: async () => assert.fail("No approval"), activity: event => {
          events.push(event);
          if (scenario === "cancel" && event.title === "Tentando planejar novamente") runtime.cancel();
        }, step: () => {}, reset: () => {}, delta: () => assert.fail("No deltas") },
      });
      await assert.rejects(result, (e: unknown) => {
        if (scenario === "persistent") return e instanceof ModelTransportError && e.failure.category === "request_timeout";
        if (scenario === "cancel") return e instanceof Error && e.name === "AbortError";
        return (e as {status?:number}).status === (scenario === "recovered" ? 400 : 401);
      });
      const stages = events.filter(e => e.id === events.find(a => a.title === "Planejamento · OpenAI")?.id);
      assert.equal(stages.filter(a => a.title === "Tentando planejar novamente").length, scenario === "http-error" ? 0 : 1);
      if (scenario !== "cancel") assert.equal(stages.at(-1)?.status, scenario === "recovered" ? "complete" : "failed");
      assert.equal(admitted.size, scenario === "recovered" ? 3 : scenario === "persistent" ? 2 : 1);
      assert.deepEqual(admitted, finished);
      agent.assertNoPendingInterceptors();
    } finally {
      await runtime.shutdown();
      saver.db.close();
      await agent.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}

for (const scenario of ["recovered", "persistent", "http-error"] as const) {
  test(`Mac OpenAI evaluator on Chat Completions handles ${scenario} interpretation failure`, async t => {
    const directory = await mkdtemp(path.join(tmpdir(), "desktop-interpretation-reset-"));
    const saver = SqliteSaver.fromConnString(path.join(directory, "graph.sqlite"));
    const runtime = new OllamaDesktopRuntime(saver);
    const agent = new MockAgent();
    agent.disableNetConnect();
    t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
    const pool = agent.get(origin);
    const evaluator = "gpt-4.1-mini-2025-04-14";
    const roles = { executor: model, evaluator };
    const chat = { method: "POST", path: "/v1/chat/completions",
      body: (body: string) => body.includes(evaluator) && body.includes("task_contract") };
    const json = { headers: { "content-type": "application/json" } };
    const reset = () => Object.assign(new Error("connection reset fixture"), { code: "ECONNRESET" });
    if (scenario === "http-error") pool.intercept(chat).reply(400, { error: { message: "Invalid fixture request" } }, json);
    else pool.intercept(chat).replyWithError(reset());
    if (scenario === "persistent") pool.intercept(chat).replyWithError(reset());
    if (scenario === "recovered") {
      pool.intercept(chat).reply(200, request => {
        const body = JSON.parse(String(request.body)) as { response_format: { json_schema: StructuredFormat } };
        assertStrictStructuredFormat(body.response_format.json_schema);
        return {
          id: "chatcmpl_fixture", object: "chat.completion", created: 1, model: evaluator,
          choices: [{ index: 0, finish_reason: "stop", message: { role: "assistant", content: JSON.stringify({
            outcome: "answer", objective: "Answer the question", reason: "", requiredEvidence: "none", acceptanceCriteria: [], target: null,
          }) } }],
          usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 },
        };
      }, json);
      const message = outputMessage("recovered", "Resultado após reconexão.");
      pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, eventStream(
        { type: "response.created", response: responseBody("recovered", []) },
        { type: "response.output_text.delta", output_index: 0, content_index: 0, item_id: message.id, delta: message.content[0]!.text },
        { type: "response.output_item.done", output_index: 0, item: message },
        { type: "response.completed", response: responseBody("recovered", [message]) },
      ), { headers: { "content-type": "text/event-stream" } });
    }
    try {
      const titles: string[] = [];
      const deltas: string[] = [];
      const result = runtime.run({
        thread: { id: "fixture", title: "Retomada", messages: [], createdAt: 1, updatedAt: 1 },
        request: "Responda à pergunta.", workspacePath: directory, modelRoles: roles,
        provider: { ...provider, roles }, credential: "fixture-key", dockerSandboxEnabled: false,
        mode: "plan", agentRuntime: "standard", assistantMessageId: "answer", contextPages: [],
        openPreview: async () => assert.fail("No preview"),
        callbacks: { approval: async () => assert.fail("No approval"), activity: ({ title }) => titles.push(title),
          step: () => {}, reset: () => {}, delta: (_id, text) => deltas.push(text) },
      });
      if (scenario === "recovered") {
        assert.equal((await result).message.text, "Resultado após reconexão.");
        assert.equal(deltas.join(""), "Resultado após reconexão.");
      } else if (scenario === "persistent") {
        await assert.rejects(result, (error: unknown) => error instanceof ModelTransportError &&
          error.failure.category === "connection_interrupted" && error.failure.code === "ECONNRESET");
      } else {
        await assert.rejects(result, (error: unknown) =>
          Boolean(error && typeof error === "object" && "status" in error && error.status === 400));
      }
      assert.equal(titles.filter(title => title === "Tentando interpretar o pedido novamente").length, scenario === "http-error" ? 0 : 1);
      agent.assertNoPendingInterceptors();
    } finally {
      await runtime.shutdown();
      saver.db.close();
      await agent.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}

for (const webEnabled of [false, true]) {
  test(`Mac OpenAI Responses reads a file, continues streaming and checks structured evidence with web ${webEnabled}`, async (t) => {
    const directory = await mkdtemp(path.join(tmpdir(), "desktop-openai-responses-"));
    const saver = SqliteSaver.fromConnString(path.join(directory, "graph.sqlite"));
    const runtime = new OllamaDesktopRuntime(saver);
    const agent = new MockAgent();
    agent.disableNetConnect();
    t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
    const pool = agent.get(origin);
    const read = "Companion fixture implementation starts in src/application.ts.";
    await writeFile(path.join(directory, "README.md"), read);
    type WireRequest = {
      model: string; stream: boolean; store: boolean; include: string[];
      text?: { format?: StructuredFormat & { type: string } };
      tools?: { type: string; name?: string; filters?: object; search_context_size?: string }[];
      input: { type: string; call_id?: string; output?: string; encrypted_content?: string }[];
    };
    const requests: WireRequest[] = [];
    const retryInterpretation = !webEnabled;
    const reply = (body: string | object, options: { headers: Record<string, string> }) => {
      pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, (request) => {
        requests.push(JSON.parse(String(request.body)) as WireRequest);
        return body;
      }, options);
    };
    const json = { headers: { "content-type": "application/json" } };
    const sse = { headers: { "content-type": "text/event-stream" } };

    if (retryInterpretation) {
      pool.intercept({ method: "POST", path: "/v1/responses" }).replyWithError(new UndiciErrors.ConnectTimeoutError());
    }
    reply(responseBody("contract", [outputMessage("contract", JSON.stringify({
      outcome: "answer", objective: "Identify the entrypoint", reason: "Read the fixture README",
      requiredEvidence: "workspace_read", acceptanceCriteria: ["Name the entrypoint"], target: null,
    }))]), json);

    const reasoning = { type: "reasoning", id: "rs_fixture", summary: [], encrypted_content: "fixture_encrypted_reasoning" };
    const call = { type: "function_call", id: "fc_readme", call_id: "call_readme", name: "read_file",
      arguments: JSON.stringify({ filePath: "README.md", start: 0 }), status: "completed" };
    reply(eventStream(
      { type: "response.created", response: responseBody("read", []) },
      { type: "response.output_item.done", output_index: 0, item: reasoning },
      { type: "response.output_item.added", output_index: 1, item: { ...call, arguments: "", status: "in_progress" } },
      { type: "response.function_call_arguments.delta", output_index: 1, item_id: call.id, delta: call.arguments },
      { type: "response.output_item.done", output_index: 1, item: call },
      { type: "response.completed", response: responseBody("read", [reasoning, call]) },
    ), sse);

    const search = { id: "ws_fixture", type: "web_search_call", status: "completed", action: {
      type: "search", queries: ["fixture topic"], sources: [{ type: "url", url: "https://example.org/fixture" }],
    } };
    const answer = "O ponto de entrada é src/application.ts.";
    const message = outputMessage("answer", answer);
    reply(eventStream(
      { type: "response.created", response: responseBody("answer", []) },
      ...(webEnabled ? [{ type: "response.output_item.done", output_index: 1, item: search }] : []),
      { type: "response.output_item.added", output_index: 0, item: { ...message, content: [], status: "in_progress" } },
      { type: "response.output_text.delta", output_index: 0, content_index: 0, item_id: message.id, delta: answer },
      { type: "response.output_item.done", output_index: 0, item: message },
      { type: "response.completed", response: responseBody("answer", [message]) },
    ), sse);

    reply(responseBody("verdict", [outputMessage("verdict", JSON.stringify({
      verdict: "satisfied", reason: "The answer matches the README.",
    }))]), json);
    try {
      const deltas: string[] = [];
      const modelActivities: string[] = [];
      const interpretationRetries: string[] = [];
      const webObservations: unknown[] = [];
      const result = await runtime.run({
        thread: { id: "fixture", title: "Arquitetura", messages: [], createdAt: 1, updatedAt: 1 },
        request: "Explique a arquitetura deste projeto e indique por onde começar.",
        workspacePath: directory, modelRoles: provider.roles, provider, credential: "fixture-key",
        webResearch: webResearchConfiguration.parse({ enabled: webEnabled, allowedDomains: ["example.org"] }),
        workspaceMemory: {
          list: () => ({ items: [], next: null }), get: () => null,
          recordHostedSearch: (observation) => webObservations.push(observation),
        },
        dockerSandboxEnabled: false, mode: "plan", agentRuntime: "standard",
        assistantMessageId: "answer", contextPages: [], openPreview: async () => assert.fail("No preview"),
        callbacks: { approval: async () => assert.fail("No approval"), activity: ({ title, detail }) => {
          if (title === "OpenAI respondeu") modelActivities.push(detail ?? "");
          if (title === "Tentando interpretar o pedido novamente") interpretationRetries.push(detail ?? "");
        },
          delta: (_id, text) => deltas.push(text), step: () => {}, reset: () => {} },
      });
      assert.equal(result.message.status, "complete", result.message.text);
      assert.equal(result.message.text, answer);
      assert.equal(deltas.join(""), answer);
      assert.deepEqual(modelActivities, [model, model]);
      assert.deepEqual(interpretationRetries, retryInterpretation ? [model] : []);
      assert.doesNotMatch(JSON.stringify(requests[1]?.input), /selected local Ollama model/);
      agent.assertNoPendingInterceptors();
      assert.equal(requests.length, 4);
      if (retryInterpretation) assert.equal(requests[0]?.model, provider.roles.executor);
      assert.deepEqual(requests.map(request => request.stream), [false, true, true, false]);
      assert.deepEqual(webObservations, webEnabled ? [
        { id: "ws_fixture", queries: ["fixture topic"], sources: ["https://example.org/fixture"] },
      ] : []);
      for (const request of requests) {
        assert.equal(request.model, model);
        assert.equal(request.store, false);
        assert.deepEqual(request.include, ["reasoning.encrypted_content",
          ...(webEnabled && request.stream ? ["web_search_call.action.sources"] : [])]);
        for (const field of ["temperature", "top_p", "reasoning_effort", "previous_response_id"])
          assert.equal(field in request, false, field);
      }
      for (const [index, name] of [[0, "task_contract"], [3, "completion_verdict"]] as const) {
        const format = requests[index]?.text?.format;
        assert.equal(format?.type, "json_schema");
        assert.equal(format.name, name);
        assertStrictStructuredFormat(format);
      }
      const tools = requests[1]?.tools ?? [];
      assert.ok(tools.some(tool => tool.type === "function" && tool.name === "read_file"));
      assert.ok(tools.some(tool => tool.type === "function" && tool.name === "recall_workspace_context"));
      const web = tools.find(tool => tool.type === "web_search");
      assert.deepEqual(web, webEnabled ? {
        type: "web_search", search_context_size: "medium", filters: { allowed_domains: ["example.org"] },
      } : undefined);
      const continued = requests[2]?.input ?? [];
      assert.ok(continued.some(item => item.type === "function_call" && item.call_id === call.call_id));
      assert.ok(continued.some(item => item.type === "function_call_output" && item.call_id === call.call_id &&
        item.output?.includes(read)));
      assert.ok(continued.some(item => item.type === "reasoning" && item.encrypted_content === reasoning.encrypted_content));
    } finally {
      await runtime.shutdown();
      saver.db.close();
      await agent.close();
      await rm(directory, { recursive: true, force: true });
    }
  });
}

for (const paged of [false, true]) test("Mac retrieves current saved evidence before delivery without reopening the file, continuation=" + paged, async (t) => {
  const directory = await mkdtemp(path.join(tmpdir(), "desktop-recall-before-read-"));
  const saver = SqliteSaver.fromConnString(path.join(directory, "graph.sqlite"));
  const runtime = new OllamaDesktopRuntime(saver);
  const agent = new MockAgent();
  agent.disableNetConnect();
  t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
  const pool = agent.get(origin);
  const json = { headers: { "content-type": "application/json" } };
  const sse = { headers: { "content-type": "text/event-stream" } };
  const id = "a".repeat(64);
  const record = {
    id, runId: "earlier", kind: "file" as const, path: "docs/README.md", source: "read_file", createdAt: 1,
    question: "Where is the startup path documented?", query: null, excerpt: (paged ? "a".repeat(10_000) : "") + "Startup is src/main.ts.",
    truncated: false, sourceAnswer: paged ? "The second page names the starting file." : "The verified startup path is src/main.ts.", answer: null,
  };
  const matchingRequest = (request: string) => String(request).includes("Relevant workspace memory") && String(request).includes(record.sourceAnswer);
  pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, responseBody("memory_contract", [
    outputMessage("memory_contract", JSON.stringify({
      outcome: "answer", objective: "Identify the startup path", reason: "Use the current README evidence",
      requiredEvidence: "workspace_read", acceptanceCriteria: ["Name the startup path"],
    })),
  ]), json);
  const call = { type: "function_call", id: "fc_recall", call_id: "call_recall", name: "recall_workspace_context",
    arguments: JSON.stringify({ id, view: paged ? "source" : "source_answer" }), status: "completed" };
  pool.intercept({ method: "POST", path: "/v1/responses", body: matchingRequest }).reply(200, eventStream(
    { type: "response.created", response: responseBody("memory_recall", []) },
    { type: "response.output_item.added", output_index: 0, item: { ...call, arguments: "", status: "in_progress" } },
    { type: "response.function_call_arguments.delta", output_index: 0, item_id: call.id, delta: call.arguments },
    { type: "response.output_item.done", output_index: 0, item: call },
    { type: "response.completed", response: responseBody("memory_recall", [call]) },
  ), sse);
  if (paged) {
    const next = { ...call, id: "fc_next", call_id: "call_next",
      arguments: JSON.stringify({ id, view: "source", sourceOffset: 10_000 }) };
    pool.intercept({ method: "POST", path: "/v1/responses", body: body => {
      if (!String(body).includes(call.call_id)) return false;
      const data = JSON.parse(String(body));
      const first = data.input.find((entry: {type:string}) => entry.type === "function_call_output");
      const tool = data.tools.find((entry: {name:string}) => entry.name === call.name);
      return !!tool?.parameters?.properties?.sourceOffset && first?.call_id === call.call_id &&
        JSON.parse(first.output).nextSourceOffset === 10_000 && !String(body).includes("src/main.ts");
    }}).reply(200, eventStream(
      { type: "response.created", response: responseBody("memory_more", []) },
      { type: "response.output_item.added", output_index: 0, item: { ...next, arguments: "", status: "in_progress" } },
      { type: "response.function_call_arguments.delta", output_index: 0, item_id: next.id, delta: next.arguments },
      { type: "response.output_item.done", output_index: 0, item: next },
      { type: "response.completed", response: responseBody("memory_more", [next]) },
    ), sse);
  }
  const text = "O ponto de entrada é `src/main.ts`.";
  const message = outputMessage("memory_answer", text);
  pool.intercept({ method: "POST", path: "/v1/responses", body: body => String(body).includes("call_recall") &&
      (!paged || String(body).includes("call_next") && String(body).includes("Startup is src/main.ts.")) }).reply(200, eventStream(
    { type: "response.created", response: responseBody("memory_answer", []) },
    { type: "response.output_text.delta", output_index: 0, content_index: 0, item_id: message.id, delta: text },
    { type: "response.output_item.done", output_index: 0, item: message },
    { type: "response.completed", response: responseBody("memory_answer", [message]) },
  ), sse);
  pool.intercept({ method: "POST", path: "/v1/responses", body: body => String(body).includes("completion_verdict") }).reply(200,
    responseBody("memory_verdict", [outputMessage("memory_verdict", JSON.stringify({ verdict: "satisfied", reason: "Current evidence confirms the entrypoint." }))]), json);
  try {
    const progress: string[] = [];
    let checked = 0;
    const result = await runtime.run({
      thread: { id: "memory-thread", title: "Startup", messages: [], createdAt: 1, updatedAt: 1 },
      request: "Onde começa a aplicação?", workspacePath: directory, modelRoles: provider.roles, provider, credential: "fixture-key",
      dockerSandboxEnabled: false, mode: "review", agentRuntime: "standard",
      assistantMessageId: "memory-answer", contextPages: [], openPreview: async () => assert.fail("No preview expected"),
      workspaceMemory: {
        list: () => ({ items: [], next: null }), get: key => key === id ? record : null,
        match: async (objective, request) => {
          assert.equal(objective, "Identify the startup path");
          assert.equal(request, "Onde começa a aplicação?");
          return [record];
        },
        isCurrent: async candidate => { checked++; return candidate.id === id; }, recordHostedSearch: () => {},
      },
      callbacks: { approval: async () => assert.fail("No approval expected"), delta: () => progress.push("delta"),
        reset: () => {}, step: () => {}, activity: value => progress.push(value.title) },
    });
    assert.equal(result.message.text, text);
    assert.equal(result.message.outcome, "verified");
    assert.ok(progress.indexOf("Consultando memória do workspace") < progress.indexOf("delta"));
    assert.ok(progress.indexOf("Verificando resultado") > progress.indexOf("delta"));
    assert.ok(!progress.includes("Lendo arquivo"));
    assert.equal(checked, paged ? 3 : 2); // Lookup and each source call
    agent.assertNoPendingInterceptors();
  } finally {
    await runtime.shutdown();
    saver.db.close();
    await agent.close();
    await rm(directory, { recursive: true, force: true });
  }
});

for (const [hasSavedContext, agentRuntime] of [[false, "standard"], [true, "standard"], [false, "deep"]] as const)
  test(`Mac plans a contextual reading before a live Deep read or resumed Standard read (saved context: ${hasSavedContext}, ${agentRuntime})`, async (t) => {
  const { AgentService } = await import("../packages/agent-service/src/service");
  const { Store } = await import("../packages/agent-service/src/store");
  const directory = await mkdtemp(path.join(tmpdir(), "desktop-read-restart-"));
  const database = path.join(directory, "metadata.sqlite");
  const agent = new MockAgent();
  agent.disableNetConnect();
  t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
  const pool = agent.get(origin);
  const json = { headers: { "content-type": "application/json" } };
  const sse = { headers: { "content-type": "text/event-stream" } };
  const reg = { id: "restart-fixture", product: "companion-mac" as const, profile: "default",
    workspace: directory, providers: ["openai" as const], hostTools: [] };
  const store = new Store(database);
  store.register({ registration: reg, token: "fixture" });
  const before = new AgentService(store, directory);
  let after: InstanceType<typeof AgentService> | undefined;
  let interrupted = false;
  const deep = agentRuntime === "deep";
  let finish = Promise.resolve();
  const fileContent = "Read recovered after reopening the exact checkpoint.";
  const expectedQuestion = "What does README.md confirm about recovery?";
  const savedContext = "README describing the app recovery workflow.";
  const relative = "docs/README.md";
  const savedReceipt = store.saveReceipt.bind(store);
  store.saveReceipt = (...args) => {
    savedReceipt(...args);
    if (!deep && args[3] === "started" && (args[4] as { tool?: string })?.tool === "read_file" && !interrupted) {
      interrupted = true;
      queueMicrotask(() => { finish = before.close(); });
    }
  };

  try {
    const { mkdir } = await import("node:fs/promises");
    await mkdir(path.join(directory, "docs"));
    await writeFile(path.join(directory, relative), agentRuntime === "deep"
      ? ["prefix", fileContent, "suffix"].join("\n") : fileContent);
    if (hasSavedContext) {
      const { WorkspaceMemory } = await import("../packages/agent-service/src/workspace-memory");
      const historic = store.start(reg, store.createSession(reg, "Historical read").id, "historical", {}).run;
      const memory = new WorkspaceMemory(store);
      const id = memory.record(reg, historic.id, "historic-read", {
        kind: "file", path: relative, question: "Historical task", source: "read_file", excerpt: "Historical excerpt",
      })!;
      assert.equal(memory.claimFileRead(reg, historic.id, id), true);
      assert.equal(memory.completeFileRead(reg, historic.id, id, { answer: "Historical answer", documentContext: savedContext }), true);
      store.updateRun(reg, historic.id, "completed");
    }
    pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, responseBody("restart_contract", [outputMessage("restart_contract", JSON.stringify({
      outcome: "answer", objective: "Read the README", reason: "Read file", requiredEvidence: "workspace_read", acceptanceCriteria: [],
    }))]), json);
    const call = { type: "function_call", id: "fc_restart", call_id: "call_restart", name: "read_file",
      arguments: JSON.stringify(agentRuntime === "deep"
        ? { file_path: "/workspace/" + relative, offset: 1, limit: 1 } : { filePath: relative, start: 0 }), status: "completed" };
    pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, eventStream(
      { type: "response.created", response: responseBody("restart_read", []) },
      { type: "response.output_item.added", output_index: 0, item: { ...call, arguments: "", status: "in_progress" } },
      { type: "response.function_call_arguments.delta", output_index: 0, item_id: call.id, delta: call.arguments },
      { type: "response.output_item.done", output_index: 0, item: call },
      { type: "response.completed", response: responseBody("restart_read", [call]) },
    ), sse);
    const { id: sessionId } = await before.dispatch(reg, "sessions.create", { title: "Read-only" }, "fixture") as { id: string };
    const providerWithLease = { ...provider, credentialRef: "openai-platform" };
    await before.dispatch(reg, "credentials.lease", { reference: "openai-platform", value: "fixture-key" }, "fixture");
    const run = await before.dispatch(reg, "desktop.start", { sessionId, key: "exact-run", spec: {
      thread: { id: "fixture", title: "Read", messages: [], createdAt: 1, updatedAt: 1 },
      request: "Read the README with private source attachments.", userQuestion: "Read the README.", workspacePath: directory, modelRoles: provider.roles, provider: providerWithLease,
      dockerSandboxEnabled: false, mode: "review", agentRuntime,
      assistantMessageId: "answer", contextPages: [],
    } }, "fixture") as import("../packages/contracts/src/index").Run;
    // Deep reads can require approval. Exercise the live read only, never
    // replay an uncertain operation. Standard also covers checkpoint recovery.
    const reopened = deep ? store : await (async () => {
      for (let i = 0; !interrupted && i < 400; i++) await new Promise(resolve => setTimeout(resolve, 10));
      assert.equal(interrupted, true);
      await finish;

      const reopened = new Store(database);
      after = new AgentService(reopened, directory);
      const parked = reopened.run(reg, run.id);
      assert.equal(parked.state, "awaiting_host");
      assert.equal(parked.waitingFor, "desktop-reconnect");
      assert.deepEqual(reopened.db.prepare("SELECT status FROM receipts WHERE run=? AND status='interrupted_read'").all(run.id), [
        { status: "interrupted_read" },
      ]);
      assert.equal((await after.dispatch(reg, "runs.resume", { id: run.id }, "fixture") as typeof run).state, "awaiting_credentials");
      return reopened;
    })();
    after ??= before;

    let plannedContext: unknown;
    pool.intercept({ method: "POST", path: "/v1/responses",
      body: body => String(body).includes("workspace_reading_question") }).reply(200, request => {
      const data = JSON.parse(String(request.body)) as {
        input: { content: string | { text: string }[] }[];
        text: { format: StructuredFormat };
      };
      assertStrictStructuredFormat(data.text.format);
      const content = data.input.at(-1)!.content;
      plannedContext = JSON.parse(typeof content === "string" ? content : content[0]!.text);
      assert.ok(!String(request.body).includes(fileContent), "Planning must happen without seeing the actual excerpt");
      const effects = reopened.db.prepare("SELECT count(*) AS value FROM receipts WHERE run=? AND status='completed'").get(run.id);
      assert.deepEqual(effects, { value: 0 });
      return responseBody("reading_question", [outputMessage("reading_question", JSON.stringify({ question: expectedQuestion }))]);
    }, json);

    const sourceAnswer = "The excerpt confirms that the saved read was recovered.";
    let isolatedBody: string | undefined;
    pool.intercept({ method: "POST", path: "/v1/responses",
      body: body => String(body).includes("workspace_file_analysis") }).reply(200, request => {
      isolatedBody = String(request.body);
      const data = JSON.parse(isolatedBody) as { text: { format: StructuredFormat } };
      assertStrictStructuredFormat(data.text.format);
      return responseBody("source_answer", [outputMessage("source_answer", JSON.stringify({
        sourceQuestion: "The pre-reading question remains authoritative",
        answer: sourceAnswer, documentContext: "README containing the read recovery fixture.",
      }))]);
    }, json).delay(200);
    const answer = "README lido após a retomada.";
    const message = outputMessage("restart_answer", answer);
    let resumedBody: string | undefined;
    pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, request => {
      resumedBody = String(request.body);
      return eventStream(
        { type: "response.created", response: responseBody("restart_answer", []) },
        { type: "response.output_text.delta", output_index: 0, content_index: 0, item_id: message.id, delta: answer },
        { type: "response.output_item.done", output_index: 0, item: message },
        { type: "response.completed", response: responseBody("restart_answer", [message]) },
      );
    }, sse);
    pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, responseBody("restart_verdict", [outputMessage("restart_verdict", JSON.stringify({
      verdict: "satisfied", reason: "The read completed.",
    }))]), json);
    if (!deep) await after.dispatch(reg, "credentials.lease", { reference: "openai-platform", value: "fixture-key" }, "fixture");
    if (!deep) await after.dispatch(reg, "runs.resume", { id: run.id }, "fixture");
    let final = reopened.run(reg, run.id);
    for (let i = 0; final.state === "running" && i < 500; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      final = reopened.run(reg, run.id);
    }
    assert.equal(final.state, "completed", final.error);
    assert.equal((final.result as { message: { text: string } }).message.text, answer);
    const resumed = JSON.parse(resumedBody ?? "{}") as { input?: { type: string; call_id?: string; output?: string }[] };
    assert.ok(resumed.input?.some(item => item.type === "function_call_output" &&
      item.call_id === call.call_id && item.output?.includes(fileContent)));
    assert.equal(reopened.runs(reg, sessionId).length, 1);
    assert.equal(reopened.workspaceStatus(reg.workspace).busy, false);
    const records = await after.dispatch(reg, "workspace.memory.list", { kind: "file", path: relative }, "fixture") as import("../packages/contracts/src/workspace-memory").WorkspaceMemoryPage;
    assert.equal(records.items.length, hasSavedContext ? 2 : 1);
    assert.deepEqual(plannedContext, {
      task: "Read the README.", path: relative, fileName: "README.md", directories: ["docs"],
      extension: ".md", savedDocumentContext: hasSavedContext ? savedContext : null, suggestedQuestion: null,
    });
    const getReading = async () => await after!.dispatch(reg, "workspace.memory.get", { id: records.items[0]!.id }, "fixture") as import("../packages/contracts/src/workspace-memory").WorkspaceMemoryEntry;
    let entry = await getReading();
    assert.deepEqual(entry.range, agentRuntime === "deep" ? { start: 1, end: 2, total: 3, unit: "lines" }
      : { start: 0, end: fileContent.length, total: fileContent.length, unit: "utf16" });
    assert.equal(entry.versionRecorded, true);
    assert.equal(entry.question, "Read the README.");
    if (agentRuntime === "deep") {
      assert.ok(entry.excerpt.endsWith("\n" + fileContent));
      assert.doesNotMatch(entry.excerpt, /prefix|suffix/);
    } else assert.equal(entry.excerpt, fileContent);
    assert.equal(entry.answer, answer);
    assert.equal(entry.sourceAnswer, null, "A slow analysis cannot delay the terminal response");
    assert.ok(entry.analysisStatus === "pending" || entry.analysisStatus === "analyzing");
    for (let i = 0; !entry.sourceAnswer && i < 400; i++) {
      await new Promise(resolve => setTimeout(resolve, 10));
      entry = await getReading();
    }
    assert.equal(entry.sourceAnswer, sourceAnswer);
    assert.equal(entry.analysisStatus, "ready");
    assert.equal(entry.sourceQuestion, expectedQuestion);
    assert.ok(isolatedBody?.includes(expectedQuestion));
    assert.equal(entry.documentContext, "README containing the read recovery fixture.");
    const events = reopened.snapshot(reg, sessionId).events.filter(event => event.runId === run.id);
    const savedReading = events.find(event => event.type === "desktop.activity" &&
      (event.data as { memoryId?: string }).memoryId === entry.id);
    assert.ok(savedReading, "The live read must link to the persistent record");
    assert.equal((savedReading.data as { id?: string }).id, call.call_id);
    assert.equal((savedReading.data as { status?: string }).status, "complete");
    const terminal = events.find(event => event.type === "run.state" &&
      (event.data as { state?: string }).state === "completed");
    const ready = events.find(event => event.type === "desktop.activity" && event.sequence > (terminal?.sequence ?? Infinity) &&
      (event.data as { memoryId?: string }).memoryId === entry.id);
    assert.ok(terminal && ready && savedReading.sequence < terminal.sequence);
    assert.ok(isolatedBody?.includes(fileContent));
    assert.ok(isolatedBody?.includes("Read the README."));
    assert.ok(!isolatedBody?.includes(answer));
    const analysisRequest = JSON.parse(isolatedBody!) as { tools?: unknown[]; input: unknown[]; previous_response_id?: string };
    assert.equal(analysisRequest.input.length, 2);
    assert.equal(analysisRequest.tools?.length ?? 0, 0);
    assert.equal(analysisRequest.previous_response_id, undefined);
    const foreign = { ...reg, workspace: path.join(directory, "other") };
    assert.equal(await after.dispatch(foreign, "workspace.memory.get", { id: entry.id }, "fixture"), null);
    await assert.rejects(after.dispatch({ ...reg, product: "companion-vscode" },
      "workspace.memory.list", {}, "fixture"), /belongs to the desktop product/);
    agent.assertNoPendingInterceptors();
  } finally {
    await before.close();
    await after?.close();
    await agent.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("requested online research uses observed sources instead of an offline receipt", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "desktop-research-"));
  const saver = SqliteSaver.fromConnString(":memory:");
  const runtime = new OllamaDesktopRuntime(saver);
  const agent = new MockAgent();
  agent.disableNetConnect();
  t.mock.method(ProviderModels.prototype as unknown as { dispatcher: () => MockAgent }, "dispatcher", () => agent);
  const requests: { text?: { format: StructuredFormat }; input: unknown; tools?: { name?: string; type: string }[] }[] = [];
  const reply = (body: object | string) => {
    agent.get(origin).intercept({ method: "POST", path: "/v1/responses" }).reply(200, request => {
      requests.push(JSON.parse(String(request.body)));
      return body;
    }, { headers: { "content-type": typeof body === "string" ? "text/event-stream" : "application/json" } });
  };
  const structured = (id: string, value: object) => reply(responseBody(id, [outputMessage(id, JSON.stringify(value))]));
  structured("initial", { outcome: "execution", requiredEvidence: "command_success", objective: "Find a paper",
    acceptanceCriteria: ["Assume publication"], validationCriteria: ["c1"] });
  structured("review", { delivery: "web_search", objective: "Find a paper", reason: "Research",
    acceptanceCriteria: ["Identify the source"], validationCriteria: [] });
  const url = "https://example.org/paper";
  const answer = "Fonte " + url;
  const message = outputMessage("result", answer);
  reply(eventStream(
    { type: "response.created", response: responseBody("result", []) },
    { type: "response.output_item.done", output_index: 1, item: { id: "ws_paper", type: "web_search_call",
      status: "completed", action: { type: "search", queries: ["paper"], sources: [{ type: "url", url }] } } },
    { type: "response.output_item.added", output_index: 0, item: { ...message, content: [], status: "in_progress" } },
    { type: "response.output_text.delta", output_index: 0, content_index: 0, item_id: message.id, delta: answer },
    { type: "response.output_item.done", output_index: 0, item: message },
    { type: "response.completed", response: responseBody("result", [message]) },
  ));
  structured("verdict", { verdict: "satisfied", reason: "Relevant source cited." });
  try {
    const deltas: string[] = [];
    const result = await runtime.run({
      thread: { id: "research", title: "Research", messages: [], createdAt: 1, updatedAt: 1 },
      request: "Pesquise na web o artigo.", workspacePath: directory, modelRoles: provider.roles, provider, credential: "fixture-key",
      webResearch: webResearchConfiguration.parse({ enabled: true }), dockerSandboxEnabled: false, mode: "review",
      agentRuntime: "standard", assistantMessageId: "answer", contextPages: [], openPreview: async () => assert.fail(),
      callbacks: { approval: async () => assert.fail(), activity: () => {}, delta: (_, value) => deltas.push(value),
        step: () => {}, reset: () => {} },
    });
    assert.equal(result.message.status, "complete", result.message.text);
    assert.equal(result.message.text, answer);
    assert.equal(deltas.join(""), answer);
    assert.equal(requests.length, 4);
    assert.equal(requests[1]!.text?.format.name, "evidence_scope_review");
    assertStrictStructuredFormat(requests[1]!.text!.format);
    assert.ok(requests[2]!.tools?.some(tool => tool.type === "web_search"));
    assert.ok(!requests[2]!.tools?.some(tool => tool.name === "run_validation"));
    assert.match(JSON.stringify(requests[3]!.input), /webSources/);
    assert.doesNotMatch(JSON.stringify(requests[3]!.input), /Assume publication/);
    agent.assertNoPendingInterceptors();
  } finally {
    await runtime.shutdown();
    saver.db.close();
    await agent.close();
    await rm(directory, { recursive: true, force: true });
  }
});
