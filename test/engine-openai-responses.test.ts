import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { ChatOpenAICompletions, ChatOpenAIResponses } from "@langchain/openai";
import { MockAgent } from "undici";
import { OllamaDesktopRuntime } from "../packages/agent-core/src/desktop-runtime";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import type { ProviderSpec } from "../packages/contracts/src/index";
import { webResearchConfiguration } from "../packages/contracts/src/models";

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
      text?: { format?: { type: string; name: string } };
      tools?: { type: string; name?: string; filters?: object; search_context_size?: string }[];
      input: { type: string; call_id?: string; output?: string; encrypted_content?: string }[];
    };
    const requests: WireRequest[] = [];
    const reply = (body: string | object, options: { headers: Record<string, string> }) => {
      pool.intercept({ method: "POST", path: "/v1/responses" }).reply(200, (request) => {
        requests.push(JSON.parse(String(request.body)) as WireRequest);
        return body;
      }, options);
    };
    const json = { headers: { "content-type": "application/json" } };
    const sse = { headers: { "content-type": "text/event-stream" } };

    reply(responseBody("contract", [outputMessage("contract", JSON.stringify({
      outcome: "answer", objective: "Identify the entrypoint", reason: "Read the fixture README",
      requiredEvidence: "workspace_read", acceptanceCriteria: ["Name the entrypoint"],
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

    const answer = "O ponto de entrada é src/application.ts.";
    const message = outputMessage("answer", answer);
    reply(eventStream(
      { type: "response.created", response: responseBody("answer", []) },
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
      const result = await runtime.run({
        thread: { id: "fixture", title: "Arquitetura", messages: [], createdAt: 1, updatedAt: 1 },
        request: "Explique a arquitetura deste projeto e indique por onde começar.",
        workspacePath: directory, modelRoles: provider.roles, provider, credential: "fixture-key",
        webResearch: webResearchConfiguration.parse({ enabled: webEnabled, allowedDomains: ["example.org"] }),
        dockerSandboxEnabled: false, mode: "plan", agentRuntime: "standard",
        assistantMessageId: "answer", contextPages: [], openPreview: async () => assert.fail("No preview"),
        callbacks: { approval: async () => assert.fail("No approval"), activity: () => {},
          delta: (_id, text) => deltas.push(text), step: () => {}, reset: () => {} },
      });
      assert.equal(result.message.status, "complete", result.message.text);
      assert.equal(result.message.text, answer);
      assert.equal(deltas.join(""), answer);
      agent.assertNoPendingInterceptors();
      assert.equal(requests.length, 4);
      assert.deepEqual(requests.map(request => request.stream), [false, true, true, false]);
      for (const request of requests) {
        assert.equal(request.model, model);
        assert.equal(request.store, false);
        assert.deepEqual(request.include, ["reasoning.encrypted_content"]);
        for (const field of ["temperature", "top_p", "reasoning_effort", "previous_response_id"])
          assert.equal(field in request, false, field);
      }
      for (const [index, name] of [[0, "task_contract"], [3, "completion_verdict"]] as const)
        assert.deepEqual(requests[index]?.text?.format && {
          type: requests[index].text.format.type, name: requests[index].text.format.name,
        }, { type: "json_schema", name });
      const tools = requests[1]?.tools ?? [];
      assert.ok(tools.some(tool => tool.type === "function" && tool.name === "read_file"));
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
