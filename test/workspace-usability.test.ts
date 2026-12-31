import assert from "node:assert/strict";
import { mkdtemp, rm, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, isToolMessage, type BaseMessage } from "@langchain/core/messages";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { DesktopStateStore } from "../desktop/state-store";
import { consumeAssistantMessageStreams } from "../packages/agent-core/src/assistant-stream";
import { completionGateResult, createTaskCompletionMiddleware } from "../packages/agent-core/src/task-completion";
import { DockerSandboxManager } from "../packages/adapter-workspace/src/docker-sandbox";
import { ArtifactLedger, survey } from "../packages/agent-core/src/desktop-artifacts";
import { ToolMessage } from "@langchain/core/messages";
import { compactSourceMessages, OllamaDesktopRuntime } from "../packages/agent-core/src/desktop-runtime";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { createWorkspaceMemoryTool } from "../packages/agent-core/src/workspace-memory";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { desktopRunSpec } from "../packages/contracts/src/desktop";
import type { Registration, Run } from "../packages/contracts/src/index";

const request = "Explique a arquitetura deste projeto e indique por onde começar.";
const malformed = "<function=list_workspace>\n</function>";

class ScriptedModel extends BaseChatModel {
  calls = 0;
  boundTools: string[] = [];
  constructor(private readonly script: AIMessage[]) { super({}); }
  _llmType() { return "workspace-usability"; }
  bindTools(tools: Array<{ name: string }>) {
    this.boundTools = tools.map(tool => tool.name);
    return this;
  }
  instructions: string[] = [];
  async _generate(messages: BaseMessage[]) {
    this.instructions.push(...messages.filter(m => m.getType() === "system").map(m => m.text));
    const message = this.script[this.calls++];
    assert.ok(message, "Unexpected model attempt");
    return { generations: [{ message, text: message.text }] };
  }
}

test("a workspace inspection exposes only read tools and rejects an unsolicited command", async () => {
  const executor = new ScriptedModel([
    new AIMessage({ content: "", tool_calls: [{ name: "run_command", args: {}, id: "command" }] }),
    new AIMessage({ content: "", tool_calls: [{ name: "read_file", args: {}, id: "read" }] }),
    new AIMessage("See README.md."),
  ]);
  const classifier = { invoke: async (messages: BaseMessage[]) => ({ text: JSON.stringify(messages[0]?.text.startsWith("You are the completion verifier")
    ? { verdict: "satisfied", reason: "Grounded in project evidence." }
    : { outcome: "answer", objective: request, requiredEvidence: "none" }) }) } as unknown as BaseChatModel;
  let read = false;
  let ran = false;
  const agent = createAgent({
    model: executor,
    tools: [
      tool(() => { ran = true; return "command"; }, { name: "run_command", description: "Run fixture command", schema: z.object({}) }),
      tool(() => { read = true; return "README.md"; }, { name: "read_file", description: "Read fixture", schema: z.object({}) }),
    ],
    middleware: [createTaskCompletionMiddleware({
      model: classifier, mode: "review", conversation: [{ role: "user", content: request }],
      workspaceInspectionTools: new Set(["read_file"]),
      hasObservedRead: () => read, signal: AbortSignal.timeout(10_000), onRetry: async () => {},
    })],
  });
  const result = await agent.invoke({ messages: [{ role: "user", content: request }] });
  assert.deepEqual(executor.boundTools, ["read_file"]);
  assert.equal(ran, false);
  assert.equal(read, true);
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

for (const verifierBlocked of [false, true]) test(`the Mac keeps a grounded proposal without requesting a file edit (verifier blocked: ${verifierBlocked})`, async (t) => {
  const root = await mkdtemp(path.join(tmpdir(), "companion-proposal-"));
  const saver = SqliteSaver.fromConnString(path.join(root, "graph.sqlite"));
  const runtime = new OllamaDesktopRuntime(saver);
  const file = path.join(root, "worker.ts");
  const original = "const retryLimit = 0;\n";
  await writeFile(file, original);
  const question = "Encontre um problema importante neste projeto e proponha uma correção.";
  const requestWithSource = question + "\n\nUser-selected sources: reference.worker.md";
  const proposal = "O worker não repete operações transitórias. Proponho um limite explícito de tentativas.";
  const executor = new ScriptedModel([
    new AIMessage({ content: "", tool_calls: [{ name: "read_file", args: { filePath: "worker.ts" }, id: "read-worker" }] }),
    new AIMessage("O worker tem um problema."),
    new AIMessage({ content: "", tool_calls: [{ name: "replace_in_file", args: {
      filePath: "worker.ts", oldText: "retryLimit = 0", newText: "retryLimit = 2"
    }, id: "unsolicited-edit" }] }),
    new AIMessage(proposal),
  ]);
  let reviews = 0;
  const evaluator = { withStructuredOutput: (_schema: unknown, { name }: { name: string }) => ({
    invoke: async (messages: BaseMessage[]) => {
      if (name === "task_contract") {
        const current = JSON.parse(messages.at(-1)!.text) as { currentRequest: { content: string } };
        assert.equal(current.currentRequest.content, requestWithSource);
        return { outcome: "plan", objective: question, requiredEvidence: "workspace_read" };
      }
      assert.equal(name, "completion_verdict");
      assert.ok(messages.some(message => message.text.includes("Evaluate the written deliverable")));
      assert.ok(messages.every(message => !message.text.includes("satisfied requires relevant actual file changes")));
      const evidence = JSON.parse(messages.at(-1)!.text);
      assert.equal(evidence.currentRequest, requestWithSource);
      assert.equal(evidence.observedRead, true);
      assert.equal(Object.hasOwn(evidence, "changedFiles"), false);
      if (verifierBlocked) {
        reviews++;
        return { verdict: "blocked", reason: "The verifier asked for a diff." };
      }
      return ++reviews === 1
        ? { verdict: "needs_work", reason: "The proposed fix is still missing." }
        : { verdict: "satisfied", reason: "The answer includes a concrete proposal grounded in worker.ts." };
    },
  }) };
  t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
  const phases: string[] = [];
  let approvals = 0;
  try {
    const result = await runtime.run({
      thread: { id: "proposal", title: "Diagnóstico", messages: [], createdAt: 1, updatedAt: 1 },
      request: requestWithSource,
      userQuestion: question, workspacePath: root, modelRoles: { executor: "fixture" },
      dockerSandboxEnabled: false, mode: "review", agentRuntime: "standard", assistantMessageId: "answer",
      contextPages: [], openPreview: async () => assert.fail("The user asked for a proposal"),
      callbacks: { approval: async () => { approvals++; return false; }, activity: item => phases.push(item.title),
        delta: () => {}, step: () => {}, reset: () => {} },
    });
    if (verifierBlocked) {
      assert.equal(result.message.status, "failed");
      assert.equal(result.message.outcome, "blocked");
      assert.match(result.message.text, /Resposta não verificada/);
      assert.match(result.message.text, /O worker tem um problema/);
      assert.doesNotMatch(result.message.text, /Nenhuma alteração verificável/);
    } else {
      assert.equal(result.message.status, "complete", result.message.text);
      assert.equal(result.message.text, proposal);
    }
    assert.equal(reviews, verifierBlocked ? 1 : 2);
    assert.equal(phases.includes("Continuando após verificar evidências (1/2)"), !verifierBlocked);
    assert.equal(approvals, 0);
    assert.equal(executor.boundTools.includes("replace_in_file"), false);
    assert.ok(executor.boundTools.includes("read_file"));
    assert.deepEqual(result.changes, []);
    assert.equal(await readFile(file, "utf8"), original);
  } finally {
    await runtime.shutdown();
    saver.db.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("a declined optional inspection does not block a proposal supported by another file", async () => {
  let denied = false;
  let observedRead = false;
  const executor = new ScriptedModel([
    new AIMessage({ content: "", tool_calls: [{ name: "read_file", args: { path: "private" }, id: "private" }] }),
    new AIMessage({ content: "", tool_calls: [{ name: "read_file", args: { path: "public" }, id: "public" }] }),
    new AIMessage("O código público indica que vale propor uma fila."),
  ]);
  const classifier = { invoke: async (messages: BaseMessage[]) => ({ text: JSON.stringify(
    messages.some(message => message.text.includes("Evaluate the written deliverable"))
      ? { verdict: "satisfied", reason: "The public source supports the proposal." }
      : { outcome: "plan", objective: "Propose a design", requiredEvidence: "workspace_read" }
  ) }) } as unknown as BaseChatModel;
  const agent = createAgent({
    model: executor,
    tools: [tool(({ path }: { path: string }) => {
      if (path === "private") {
        denied = true;
        return "The user declined sharing this source.";
      }
      observedRead = true;
      return "Public source";
    }, { name: "read_file", schema: z.object({ path: z.string() }) })],
    middleware: [createTaskCompletionMiddleware({
      model: classifier, mode: "review", conversation: [{ role: "user", content: "Propose a design" }],
      workspaceInspectionTools: new Set(["read_file"]),
      approvalWasDenied: () => denied, hasObservedRead: () => observedRead,
      signal: AbortSignal.timeout(10_000), onRetry: async () => assert.fail("The written proposal has evidence"),
    })],
  });
  const result = await agent.invoke({ messages: [{ role: "user", content: "Propose a design" }] });
  assert.ok(denied && observedRead);
  assert.equal(completionGateResult(result).completionOutcome, "complete");
});

test("a textual tool call is repaired through the real graph, and only the structured call reads the workspace", async () => {
  const model = new ScriptedModel([
    new AIMessage(malformed),
    new AIMessage({ content: "", tool_calls: [{ name: "list_workspace", args: { directory: "." }, id: "list" }] }),
    new AIMessage("Comece pelo README.md, que aponta para src/server.mjs."),
  ]);
  let reads = 0;
  const retries: string[] = [];
  const classifier = { invoke: async (messages: BaseMessage[]) => ({ text: JSON.stringify(messages[0]?.text.startsWith("You are the completion verifier")
    ? { verdict: "satisfied", reason: "Matches the workspace result." }
    : { outcome: "answer", objective: request, requiredEvidence: "workspace_read" }) }) } as unknown as BaseChatModel;
  const agent = createAgent({
    model,
    tools: [tool(async () => { reads++; return "README.md\nsrc/server.mjs"; }, {
      name: "list_workspace", description: "List fixture files", schema: z.object({ directory: z.string() }),
    })],
    middleware: [createTaskCompletionMiddleware({
      model: classifier, mode: "plan", conversation: [{ role: "user", content: request }],
      signal: AbortSignal.timeout(10_000), hasObservedRead: () => reads > 0,
      onRetry: async (attempt, reason) => { retries.push(`${attempt}:${reason}`); },
    })],
  });
  const result = await agent.invoke({ messages: [{ role: "user", content: request }] });
  assert.equal(completionGateResult(result).completionOutcome, "complete");
  assert.equal(reads, 1);
  assert.equal(model.calls, 3);
  assert.deepEqual(retries, ["1:tool_protocol"]);
  assert.ok(result.messages.every(message => !message.text.includes(malformed)));
  assert.match(result.messages.at(-1)!.text, /README\.md/);
});

test("the graph stops after two repairs for invalid calls or missing project evidence", async () => {
  for (const payload of [
    { content: malformed },
    { content: "Vou inspecionar os arquivos." },
    { content: "", invalid_tool_calls: [{ name: "list_workspace", args: "{", id: "bad" }] },
  ]) {
    const model = new ScriptedModel(Array.from({ length: 3 }, () => new AIMessage(payload)));
    const evaluator = { invoke: async () => ({ text: JSON.stringify({
      outcome: "answer", objective: request, requiredEvidence: "workspace_read",
    }) }) } as unknown as BaseChatModel;
    const retries: number[] = [];
    const agent = createAgent({ model, tools: [], middleware: [createTaskCompletionMiddleware({
      model: evaluator, mode: "review", conversation: [{ role: "user", content: request }],
      signal: AbortSignal.timeout(10_000), hasObservedRead: () => false,
      onRetry: async (attempt) => { retries.push(attempt); },
    })] });
    const result = await agent.invoke({ messages: [{ role: "user", content: request }] });
    assert.equal(completionGateResult(result).completionOutcome, "incomplete");
    assert.deepEqual(retries, [1, 2]);
    assert.equal(model.calls, 3);
    assert.ok(result.messages.every(message => !message.text.includes(malformed)));
  }
});

test("split streamed protocol is suppressed and fenced or inline examples stay visible", async () => {
  async function* messages() {
    yield { text: (async function* () { yield "Inspecionando.\n<func"; yield "tion=list_workspace>\n"; yield "</function>"; })(),
      output: Promise.resolve(new AIMessage(malformed)) };
    yield { text: (async function* () { yield "```xml\n"; yield malformed; yield "\n```\nExemplo: `<tool_call>`"; })(),
      output: Promise.resolve(new AIMessage("")) };
  }
  let text = "";
  await consumeAssistantMessageStreams(messages(), async delta => { text += delta; }, async () => {});
  assert.equal(text, `Inspecionando.\n\`\`\`xml\n${malformed}\n\`\`\`\nExemplo: \`<tool_call>\``);
});

test("a protocol marker appended to a complete answer is suppressed even across chunks", async () => {
  async function* messages() {
    yield {
      text: (async function* () { yield "Veja o README.<too"; yield "l_call>"; })(),
      output: Promise.resolve(new AIMessage("Veja o README.<tool_call>")),
    };
  }
  let text = "";
  await consumeAssistantMessageStreams(messages(), async delta => { text += delta; }, async () => {});
  assert.equal(text, "Veja o README.");
});

test("workspace memory returns only the selected portion of a historical reading", async () => {
  const metadata = {
    id: "a".repeat(64), runId: "round", kind: "file" as const,
    path: "src/main.ts", source: "read_file", createdAt: 1,
  };
  const record = {
    ...metadata, question: "Explain the architecture.", query: "Offset 42 · UTF-16",
    excerpt: "Only this document.", sourceAnswer: "This file defines the main entry point.", answer: "Combined findings across documents.", truncated: false,
  };
  const recall = createWorkspaceMemoryTool({
    list: () => ({ items: [], next: null }),
    get: id => id === record.id ? record : null,
    recordHostedSearch: () => {},
  });
  const reference = { ...metadata, historical: true };
  const source = { ...reference, excerpt: record.excerpt, truncated: false, storageTruncated: false,
    sourceWindow: { start: 0, end: record.excerpt.length, total: record.excerpt.length, unit: "utf16" } };
  assert.deepEqual(await recall.invoke({ id: record.id }), { ...reference, answer: record.sourceAnswer });
  assert.deepEqual(await recall.invoke({ id: record.id, view: "source_answer" }), { ...reference, answer: record.sourceAnswer });
  assert.deepEqual(await recall.invoke({ id: record.id, view: "source" }), source);
  assert.deepEqual(await recall.invoke({ id: record.id, view: "round_context" }), {
    ...reference, question: record.question, query: record.query,
  });
  assert.deepEqual(await recall.invoke({ id: record.id, view: "round_answer" }), {
    ...reference, answer: record.answer, truncated: false,
  });

  record.truncated = true;
  record.excerpt = "x".repeat(11_000);
  assert.deepEqual(await recall.invoke({ id: record.id, view: "source" }), {
    ...reference, excerpt: "x".repeat(10_000), truncated: true, storageTruncated: true, nextSourceOffset: 10_000,
    sourceWindow: { start: 0, end: 10_000, total: 11_000, unit: "utf16" },
  });
  assert.deepEqual(await recall.invoke({ id: record.id, view: "round_answer" }), {
    ...reference, answer: record.answer, truncated: false,
  });
  assert.deepEqual(await recall.invoke({ id: "b".repeat(64), view: "round_context" }), { found: false });
});

test("archives and restores history within the workspace, and removes only the chosen conversation", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "companion-history-"));
  try {
    const file = path.join(directory, "state.json");
    const workspace = path.join(directory, "project");
    const other = path.join(directory, "other");
    const store = await DesktopStateStore.open(file);
    await store.selectWorkspace(workspace);
    const id = store.activeThread().id;
    await store.appendMessage(id, { id: "greeting", text: "Keep this while archived", role: "user", createdAt: 1 });
    await store.toggleThreadPinned(id);
    await store.setThreadArchived(id, true);
    assert.notEqual(store.activeThread().id, id);
    assert.equal(store.thread(id).archived, true);

    const reopened = await DesktopStateStore.open(file);
    assert.notEqual(reopened.activeThread().id, id);
    assert.equal(reopened.thread(id).archived, true);
    await reopened.selectWorkspace(other);
    await assert.rejects(reopened.setThreadArchived(id, false), /Troque de workspace/);
    await assert.rejects(reopened.deleteThread(id), /Troque de workspace/);
    const otherId = reopened.activeThread().id;
    await reopened.selectWorkspace(workspace);
    assert.notEqual(reopened.activeThread().id, id);
    await reopened.selectThread(id);
    assert.equal(reopened.activeThread().messages[0]?.text, "Keep this while archived");
    await reopened.setThreadArchived(id, false);
    assert.equal(reopened.activeThread().id, id);
    assert.equal(reopened.thread(id).archived, undefined);
    assert.equal(reopened.thread(id).pinned, true);
    await reopened.deleteThread(id);
    assert.notEqual(reopened.activeThread().id, id);

    const afterDeletion = await DesktopStateStore.open(file);
    assert.ok(!afterDeletion.snapshot().threads.some(thread => thread.id === id));
    assert.equal(afterDeletion.thread(otherId).workspacePath, other);
    assert.equal(afterDeletion.activeThread().workspacePath, workspace);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test("workspace switching scopes messages, pinned history and search data, while retaining old conversations", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "companion-conversation-binding-"));
  try {
    const file = path.join(root, "state.json");
    const store = await DesktopStateStore.open(file);
    const a = path.join(root, "a");
    const b = path.join(root, "b");
    const unbound = store.activeThread().id;
    await store.appendMessage(unbound, { id: "legacy", text: "sentinel-legacy", role: "user", createdAt: 1 });
    await store.selectWorkspace(a);
    const first = store.activeThread().id;
    await store.appendMessage(first, { id: "a-user", text: "sentinel-a", role: "user", createdAt: 1 });
    await store.toggleThreadPinned(first);
    await store.selectWorkspace(b);
    const current = store.activeThread().id;
    assert.deepEqual(store.activeThread().messages, []);
    assert.deepEqual(store.workspaceSnapshot().threads.map(thread => thread.id), [current]);
    assert.equal(store.workspaceSnapshot().hasUnboundHistory, true);
    await assert.rejects(store.selectThread(first), /Troque de workspace/);
    await assert.rejects(store.toggleThreadPinned(first), /Troque de workspace/);
    await store.appendMessage(first, { id: "late", text: "late response", role: "assistant", createdAt: 2 });
    assert.equal(store.workspaceSnapshot().activeThreadId, current);
    assert.doesNotMatch(JSON.stringify(store.workspaceSnapshot()), /sentinel-a|late response|sentinel-legacy/);

    // A stale active id from a prior version never selects a different workspace on launch.
    await writeFile(file, JSON.stringify({ ...store.snapshot(), activeThreadId: first }));
    const reopened = await DesktopStateStore.open(file);
    assert.equal(reopened.activeThread().id, current);
    assert.deepEqual(reopened.workspaceSnapshot().threads.map(thread => thread.id), [current]);
    await reopened.selectWorkspace(a);
    assert.equal(reopened.activeThread().id, first);
    assert.equal(reopened.activeThread().pinned, true);
    assert.deepEqual(reopened.activeThread().messages.map(message => message.id), ["a-user", "late"]);
    assert.equal((await reopened.createThread()).workspacePath, a);

    await reopened.selectWorkspace("");
    assert.equal(reopened.activeThread().id, unbound);
    assert.deepEqual(reopened.workspaceSnapshot().threads.map(thread => thread.id), [unbound]);
    await reopened.bindThread(unbound, b);
    assert.equal(reopened.workspaceSnapshot().workspacePath, b);
    assert.equal(reopened.workspaceSnapshot().hasUnboundHistory, false);
    assert.equal(reopened.activeThread().messages[0]?.text, "sentinel-legacy");
  } finally { await rm(root, { recursive: true, force: true }); }
});

test("Mac approval accepts a scoped refusal and guidance across a host reconnect", async t => {
  const root = await mkdtemp(path.join(tmpdir(), "companion-usability-approval-"));
  const store = new Store(path.join(root, "state.sqlite"));
  const service = new AgentService(store, root);
  const registration: Registration = {
    id: "usability-mac", product: "companion-mac", profile: "fixture", workspace: root, providers: ["ollama"], hostTools: [],
  };
  const file = path.join(root, "fixture.txt");
  await writeFile(file, "original");
  const executor = new ScriptedModel([
    new AIMessage({ content: "", tool_calls: [{ name: "write_file", args: { filePath: "fixture.txt", content: "changed" }, id: "write" }] }),
    new AIMessage("A alteração foi recusada."),
  ]);
  t.mock.method(executor, "_generate", async (messages: BaseMessage[]) => {
    if (executor.calls === 1) {
      const rejection = messages.find(isToolMessage);
      assert.equal(rejection?.status, "error");
      assert.match(rejection.text, /Keep the original intact/);
    }
    return ScriptedModel.prototype._generate.call(executor, messages);
  });
  const evaluator = { withStructuredOutput: (_schema: unknown, options: { name: string }) => ({ invoke: async () => ({
    ...(options.name === "workspace_scope_review" ? { decision: "confirm_workspace_change" } : {}),
    outcome: "workspace_change", objective: "Edit fixture.txt", requiredEvidence: "none",
  }) }) };
  t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
  try {
    const session = store.createSession(registration, "Review");
    const spec = desktopRunSpec.parse({
      thread: { id: "thread", title: "Review", workspacePath: root, messages: [], createdAt: 1, updatedAt: 1 },
      request: "Edit fixture.txt", workspacePath: root, modelRoles: { executor: "fixture" },
      dockerSandboxEnabled: false, mode: "review", agentRuntime: "standard", assistantMessageId: "answer", contextPages: [],
    });
    const run = await service.dispatch(registration, "desktop.start", { sessionId: session.id, key: "edit", spec }, "first") as Run;
    const deadline = Date.now() + 5_000;
    let id: string | undefined;
    while (!id && Date.now() < deadline) {
      const waits = await service.dispatch(registration, "host.poll", {}, "first") as Array<{
        id: string;
        kind: string;
        payload?: { detail?: string };
      }>;
      const approval = waits.find(wait => wait.kind === "approval");
      if (approval) {
        assert.match(approval.payload?.detail ?? "", /Gravar o conteúdo completo[\s\S]*changed/);
        id = approval.id;
      }
      if (!id) await new Promise(resolve => setTimeout(resolve, 10));
    }
    assert.ok(id);
    service.disconnect("first");
    const waits = await service.dispatch(registration, "host.poll", {}, "second") as Array<{ id: string }>;
    assert.ok(waits.some(wait => wait.id === id));
    await assert.rejects(service.dispatch(registration, "approvals.respond", { id, value: { approved: true, guidance: "Proceed" } }, "second"));
    await service.dispatch(registration, "approvals.respond", { id, value: { approved: false, guidance: "Keep the original intact" } }, "second");
    while (!["failed", "completed"].includes(store.run(registration, run.id).state) && Date.now() < deadline)
      await new Promise(resolve => setTimeout(resolve, 10));
    const terminal = store.run(registration, run.id);
    assert.equal(terminal.state, "failed", terminal.error);
    assert.equal((terminal.result as { message: { status: string } }).message.status, "failed");
    assert.equal((terminal.result as { message: { outcome: string } }).message.outcome, "blocked");
    const receipt = store.db.prepare("SELECT value FROM receipts WHERE run=? AND status='completed' AND value LIKE '%Keep the original intact%'").get(run.id) as { value: string } | undefined;
    assert.equal(receipt && JSON.parse(receipt.value).value.data.status, "error");
    assert.equal(await readFile(file, "utf8"), "original");
  } finally {
    await service.close();
    await rm(root, { recursive: true, force: true });
  }
});

test("older reads compact only with an exact retrievable source and keep checkpoint bytes", () => {
  const read = new ToolMessage({ name: "read_file", content: "q".repeat(4000), tool_call_id: "first" });
  const messages = [read, ...Array.from({length: 6}, () => new AIMessage("step"))];
  const projected = compactSourceMessages(messages, id => id === "first" ? "a".repeat(64) : undefined);
  assert.equal(JSON.parse(projected[0]!.text).recover.id, "a".repeat(64));
  const range = { start: 30, end: 80, total: 500, unit: "lines" as const };
  const projectedWithRange = compactSourceMessages(messages, id =>
    id === "first" ? { id: "a".repeat(64), range } : undefined);
  assert.deepEqual(JSON.parse(projectedWithRange[0]!.text).historicalRange, range);
  assert.deepEqual(JSON.parse(projectedWithRange[0]!.text).recover, JSON.parse(projected[0]!.text).recover);
  assert.equal(JSON.parse(projected[0]!.text).historicalRange, undefined);
  assert.ok(projected[0]!.text.length < 700);
  assert.equal(read.text.length, 4000);
  assert.equal(compactSourceMessages(messages, () => undefined)[0], read);
  assert.equal(compactSourceMessages([read], () => "x")[0], read);
});

test("Docker evidence ignores sensitive paths and invalidates a regenerated version", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "companion-ledger-"));
  try {
    const ledger = new ArtifactLedger(dir);
    const before = await survey(dir);
    await writeFile(path.join(dir, ".env"), "not-for-memory");
    await writeFile(path.join(dir, "report.zip"), "first version");
    await ledger.observe(before, ".", 1);
    assert.deepEqual(ledger.list().map(item => item.path), ["report.zip"]);
    await writeFile(path.join(dir, "report.zip"), "new");
    await ledger.revalidate();
    assert.equal(ledger.list().length, 0);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

for (const scenario of ["missing", "verified", "declined-preview", "required-preview", "rejected-proof"]) test(
  scenario.includes("preview") || scenario === "rejected-proof" ? "Mac respects launch refusal with independent validation · " + scenario :
  scenario === "verified" ? "Mac reports the independently verified package and its coverage" :
  "Power BI ZIP survives a pending Windows check without repeated identical verification", async t => {
  const verified = scenario !== "missing";
  const decline = verified && scenario !== "verified";
  let launchPrompts = 0;
  const dir = await mkdtemp(path.join(tmpdir(), "companion-zip-"));
  await writeFile(path.join(dir, "verify.js"), "// fixture");
  const saver = SqliteSaver.fromConnString(":memory:");
  const runtime = new OllamaDesktopRuntime(saver);
  const executor = new ScriptedModel([
    new AIMessage({ content: "", tool_calls: [{ name: "run_sandbox_command", args: {
      executable: "node", args: ["build.js"], image: "node:22", network: "none" }, id: "make-zip" }] }),
    ...(decline ? [new AIMessage({ content: "", tool_calls: [{ name: "start_sandbox_application", args: {
      executable: "node", args: ["server.js"], image: "node:22", containerPort: 3000 }, id: "declined-launch" }] })] : []),
    ...(verified ? [new AIMessage({ content: "", tool_calls: [{ name: "run_validation", id: "check-zip", args: {
      criterionIds: ["c1"], targets: ["Projeto.zip"], inputs: ["verify.js"], dimension: "integrity",
      image: "node:22", executable: "node", args: ["verify.js", "Projeto.zip"],
      expected: "ZIP (CRC)", method: "Inspect package", justification: "Independent read", limits: "No Windows",
    } }] })] : []),
    new AIMessage("Gerei o ZIP. Falta abrir no Windows."),
    new AIMessage("A validação ainda depende do Windows."),
  ]);
  let reviews = 0, runs = 0;
  const evaluator = { withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
    invoke: async (messages: BaseMessage[]) => {
      if (name === "task_contract") return { outcome: "plan", objective: "Gerar o pacote", requiredEvidence: "workspace_read" };
      if (name === "workspace_scope_review") return { outcome: "workspace_change", decision: "confirm_workspace_change",
        objective: "Gerar e validar o pacote", requiredEvidence: scenario === "required-preview" ? "live_preview" : "command_success", validationCriteria: verified ? ["c1"] : [], acceptanceCriteria: ["ZIP disponível"] };
      reviews++;
      const evidence = JSON.parse(messages.at(-1)!.text);
      assert.ok(evidence.changedFiles.some((item: { path: string }) => item.path === "Projeto.zip"));
      assert.match(evidence.executionEvidence[0].detail, /41 schemas/);
      if (verified) {
        assert.equal(evidence.validation.status, "passed");
        assert.ok(messages.some(m => m.text.includes("actual assertions and measured results") &&
          m.text.includes("demonstrating recovery") && m.text.includes("testSource as partial") &&
          m.text.includes("evidence of overlap") && m.text.includes("all successful participants") &&
          m.text.includes("complementary excerpts") && m.text.includes("not independent confirmation")));
        if (decline) assert.deepEqual(evidence.declined, ["process_launch"]);
        if (scenario === "rejected-proof") return { verdict: "satisfied", acceptedChecks: [], reason: "Uncovered" };
        return { verdict: "satisfied", acceptedChecks: [evidence.validation.receipts[0].proof.id], reason: "Local package checked." };
      }
      return { verdict: "needs_work", reason: "Abrir no Power BI Desktop no Windows." };
    },
  }) };
  t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
  t.mock.method(DockerSandboxManager.prototype, "runCommand", async () => {
    runs++;
    await writeFile(path.join(dir, "Projeto.zip"), Buffer.from("504b0506" + "00".repeat(18), "hex"));
    return "41 schemas validados";
  });
  t.mock.method(DockerSandboxManager.prototype, "listImages", async () => [{ alias: "node:22", id: "sha256:" + "a".repeat(64), size: "" }]);
  t.mock.method(DockerSandboxManager.prototype, "runValidation", async () => "ZIP (CRC)");
  try {
    const result = await runtime.run({
      thread: { id: "powerbi", title: "Pacote", messages: [], createdAt: 1, updatedAt: 1 },
      request: "Gerar e validar o pacote", workspacePath: dir, modelRoles: { executor: "fixture" },
      dockerSandboxEnabled: true, mode: "review", agentRuntime: "standard", assistantMessageId: "answer",
      contextPages: [], openPreview: async () => {}, callbacks: { approval: async request => { if (request.confirmLabel === "Iniciar sandbox") { launchPrompts++; return false; } return true; }, activity: () => {},
        delta: () => {}, step: () => {}, reset: () => {} },
    });
    assert.equal(launchPrompts, decline ? 1 : 0);
    const contexts = executor.instructions.filter(text => text.includes("Delivery criteria (untrusted data)"));
    assert.equal(contexts.some(text => text.includes("ZIP disponível") && text.includes('"missing":true')), verified);
    assert.equal(contexts.some(text => text.includes('"integrity/passed"')), verified);
    assert.ok(contexts.every(text => !text.includes("pending write") && !text.includes("stale edit")));
    assert.equal(executor.instructions.filter(text => text.includes("Coverage and freshness still require independent review")).length, verified ? 1 : 0);
    assert.equal(executor.instructions.some(text => text.includes("Reading more source cannot substitute")), decline);
    if (scenario === "required-preview" || scenario === "rejected-proof") {
      assert.equal(result.message.outcome, "blocked");
      assert.equal(reviews, scenario === "required-preview" ? 0 : 1);
      assert.equal(executor.calls, 4);
      return;
    }
    if (verified) {
      assert.equal(result.message.outcome, "verified");
      assert.match(result.message.text, /Validação local concluída[\s\S]*Projeto.zip[\s\S]*ZIP \(CRC\)/);
      assert.equal(result.message.outputs?.report?.validations?.at(-1)?.proof?.accepted, true);
      assert.equal(executor.calls, decline ? 4 : 3);
      return;
    }
    assert.match(result.message.text, /Entrega parcial/);
    assert.match(result.message.text, /Projeto.zip/);
    assert.match(result.message.text, /Power BI Desktop no Windows/);
    assert.equal(result.message.outputs?.report?.artifacts[0]?.sha256.length, 64);
    assert.equal(result.message.outcome, "blocked");
    assert.equal(runs, 1);
    assert.equal(reviews, 1);
    assert.equal(executor.calls, decline ? 4 : 3);
  } finally { await runtime.shutdown(); await rm(dir, { recursive: true, force: true }); }
});

for (const agentRuntime of ["standard", "deep"] as const) {
  test(agentRuntime + " rechecks an existing project without edits and requires independent verdict IDs", async t => {
    const dir = await mkdtemp(path.join(tmpdir(), "companion-verify-"));
    const runtime = new OllamaDesktopRuntime(SqliteSaver.fromConnString(":memory:"));
    await writeFile(path.join(dir, "values"), "a".repeat(42));
    const executor = new ScriptedModel([
      new AIMessage({ content: "", tool_calls: [{ name: "run_validation", id: "read-only", args: {
        criterionIds: ["c1"], targets: ["values"], inputs: [], dimension: "conformance",
        image: "node:22", executable: "wc", args: ["-c", "values"], expected: "42", method: "measure size in bytes",
        justification: "compare observed count", limits: "only counts",
      } }] }),
      new AIMessage("42"), new AIMessage("42"), new AIMessage("42"),
    ]);
    const evaluator = { withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
      invoke: async (messages: BaseMessage[]) => {
        if (name === "task_contract") return { outcome: "answer", objective: "Verify count", requiredEvidence: "workspace_read",
          validationCriteria: ["c1"], acceptanceCriteria: ["42"] };
        if (name === "evidence_scope_review") return { delivery: "independent_check", objective: "Verify count",
          validationCriteria: ["c1"], acceptanceCriteria: ["42"] };
        const evidence = JSON.parse(messages.at(-1)!.text);
        assert.equal(evidence.validation.status, "passed");
        return { verdict: "satisfied", reason: "Read value", acceptedChecks: agentRuntime === "standard"
          ? [evidence.validation.receipts[0].proof.id] : ["unrelated"] };
      },
    }) };
    t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
    t.mock.method(DockerSandboxManager.prototype, "listImages", async () => [{ alias: "node:22", id: "sha256:" + "a".repeat(64), size: "" }]);
    t.mock.method(DockerSandboxManager.prototype, "runValidation", async () => "42 values");
    try {
      const result = await runtime.run({
        thread: { id: "repeat", title: "Validate", messages: [], createdAt: 1, updatedAt: 1 },
        request: "Check count", workspacePath: dir, modelRoles: { executor: "fixture" },
        dockerSandboxEnabled: true, mode: "review", agentRuntime, assistantMessageId: "answer",
        contextPages: [], openPreview: async () => {}, callbacks: { approval: async () => true, activity: () => {},
          delta: () => {}, step: () => {}, reset: () => {} },
      });
      assert.equal(result.message.outputs?.report?.validations?.length, 1, result.message.text);
      assert.equal(result.message.outcome === "verified", agentRuntime === "standard", result.message.text);
      assert.ok(!executor.boundTools.includes("write_file"));
      assert.ok(!executor.boundTools.includes("run_sandbox_command"));
    } finally { await runtime.shutdown(); await rm(dir, { recursive: true, force: true }); }
  });
}

for (const agentRuntime of ["standard", "deep"] as const) {
  for (const delivery of ["answer", "web_search", "independent_check"] as const) {
    test(agentRuntime + " resolves conflicting evidence without granting command access: " + delivery, async t => {
      const dir = await mkdtemp(path.join(tmpdir(), "companion-scope-"));
      const saver = SqliteSaver.fromConnString(":memory:");
      const runtime = new OllamaDesktopRuntime(saver);
      const executor = new ScriptedModel([new AIMessage("Informação disponível sem verificação externa.")]);
      const stages: string[] = [];
      const evaluator = { withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
        invoke: async (messages: BaseMessage[]) => {
          stages.push(name);
          if (name === "task_contract") return {
            outcome: agentRuntime === "standard" ? "execution" : "answer",
            requiredEvidence: agentRuntime === "standard" ? "command_success" : "none",
            objective: "incorrect hypothesis", validationCriteria: ["c1"], acceptanceCriteria: ["invented fact"],
          };
          assert.equal(name, "evidence_scope_review");
          assert.doesNotMatch(JSON.stringify(messages), /invented fact|incorrect hypothesis/);
          return { delivery, objective: "Identify a material", validationCriteria: delivery === "independent_check" ? [] : ["c1"], acceptanceCriteria: ["Explain uncertainty"] };
        },
      }) };
      t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
      t.mock.method(DockerSandboxManager.prototype, "listImages", async () => []);
      try {
        const run = runtime.run({
          thread: { id: "scope", title: "Research", messages: [], createdAt: 1, updatedAt: 1 },
          request: "Qual é esse material?", workspacePath: dir, modelRoles: { executor: "fixture" },
          dockerSandboxEnabled: agentRuntime === "deep", mode: "review", agentRuntime, assistantMessageId: "answer",
          contextPages: [], openPreview: async () => assert.fail(), callbacks: { approval: async () => assert.fail(),
            activity: () => {}, delta: () => {}, step: () => {}, reset: () => {} },
        });
        if (delivery === "independent_check") {
          await assert.rejects(run, /critérios de verificação/);
          assert.equal(executor.calls, 0);
        } else {
          const result = await run;
          assert.equal(executor.calls, 1);
          assert.equal(result.message.status === "complete", delivery === "answer", result.message.text);
          if (delivery === "web_search") assert.match(result.message.text, /pesquisa web está indisponível/);
          assert.doesNotMatch(result.message.text, /c1|invented fact/);
          assert.ok(!executor.boundTools.some(name => ["write_file", "run_command", "run_sandbox_command", "run_validation"].includes(name)));
        }
        assert.deepEqual(stages, ["task_contract", "evidence_scope_review", ...(delivery === "independent_check" ? ["evidence_scope_review"] : [])]);
      } finally { await runtime.shutdown(); saver.db.close(); await rm(dir, { recursive: true, force: true }); }
    });
  }
}

test("old text blocks need a recoverable source; preserve errors, multi-block output and multimodal evidence", () => {
  const block = {type:"text" as const, text:"x".repeat(4000)};
  const tool = { name:"read_file", tool_call_id:"source", content:[block] };
  const a = new ToolMessage(tool);
  const others = [new ToolMessage({...tool,content:[{...block,metadata:{note:"keep"}}]}),new ToolMessage({...tool,status:"error"}),new ToolMessage({...tool,content:[block,block]}),
    new ToolMessage({...tool,content:[block,{type:"image_url",image_url:{url:"fixture"}}]})];
  const msgs = [a,...others,...Array.from({length:6},()=>new AIMessage("next"))];
  const result = compactSourceMessages(msgs,(call,text)=>call==="source" && text===block.text ? "exact-id" : undefined);
  assert.equal(JSON.parse(result[0]!.text).recover.id,"exact-id");
  for (const other of others) assert.ok(result.includes(other));
  assert.equal(compactSourceMessages(msgs,()=>undefined)[0],a);
  assert.equal(a.text,block.text);
});

for (const deep of [false,true]) test("only omit confirmed recoverable write bodies in model context, deep="+deep, () => {
  const content = "long text ".repeat(1600);
  const args = deep ? {file_path:"/workspace/page",content} : {filePath:"page",content};
  const call = { type:"tool_call" as const,id:"write",name:"write_file",args };
  const reasoning = { type:"reasoning" as const, id:"rs_a",reasoning:"info" };
  const m = new AIMessage({content:[reasoning,call],tool_calls:[call],
    response_metadata:{output_version:"v1",model_provider:"openai"}});
  const before = JSON.stringify(m);
  const receipt = {name:"write_file",tool_call_id:"write",content:deep ? "Successfully wrote to '/workspace/page'" : "Updated page"};
  const success = new ToolMessage(receipt);
  const rest = Array.from({length:6},()=>new AIMessage("next"));
  const project = (message:AIMessage,result:ToolMessage) => compactSourceMessages([message,result,...rest],()=>undefined,true)[0];
  const view = project(m,success);
  assert.ok(view instanceof AIMessage);
  assert.deepEqual(view.content,[reasoning,view.tool_calls![0]]);
  assert.match(view.tool_calls![0]!.args.content,/read_file/);
  assert.ok(!JSON.stringify(view).includes(content));
  assert.equal(JSON.stringify(m),before);
  assert.equal(compactSourceMessages([m,success],()=>undefined,true)[0],m);
  assert.equal(compactSourceMessages([m,success,...rest],()=>undefined,false)[0],m);
  for (const patch of [{name:"edit_file"},{content:"Denied"},{content:receipt.content+"2"},{tool_call_id:"other"},{status:"error" as const}])
    assert.equal(project(m,new ToolMessage({...receipt,...patch})),m);
  const parallel = new AIMessage({content:"",tool_calls:[call,{...call,id:"extra"}]});
  assert.equal(project(parallel,success),parallel);
});

for (const agentRuntime of ["standard", "deep"] as const)
  for (const revised of [false, true]) {
    test("repair incomplete validation scope · " + agentRuntime + (revised ? " after an input changed" : ""), async (t) => {
      const dir = await mkdtemp(path.join(tmpdir(), "companion-coverage-"));
      await writeFile(path.join(dir, "verify.js"), [
        'const fs = require("node:fs");',
        'const rows = fs.readFileSync(process.argv[2], "utf8").trim().split(/\\n/);',
        'if (rows.length !== 2) throw Error("unexpected size");',
        'console.log("measured=" + rows.length);',
      ].join("\n"));
      const validate = (file: string, attempt = 1) => new AIMessage({
        content: "",
        tool_calls: [{
          name: "run_validation", id: "check-" + file + "-" + attempt,
          args: {
            criterionIds: ["c1"], targets: [file], inputs: ["verify.js"], dimension: "integrity",
            image: "node:22", executable: "node", args: ["verify.js", file], expected: "measured=2",
            method: "Count lines independently", justification: "Read the generated output", limits: "UTF-8",
          },
        }],
      });
      // The sandbox adapter is simulated. Observe the actual staged files, not the plan.
      const runs: string[][] = [];
      const saver = SqliteSaver.fromConnString(":memory:");
      const runtime = new OllamaDesktopRuntime(saver);
      class CoverageModel extends ScriptedModel {
        readonly steps: string[][] = [];
        override bindTools(tools: Array<{ name: string }>) {
          this.steps.push(tools.map(t => t.name));
          return super.bindTools(tools);
        }
        override async _generate(messages: BaseMessage[]) {
          if (revised && this.calls === 2) {
            const driver = path.join(dir, "verify.js");
            await writeFile(driver, await readFile(driver, "utf8") + "\n// driver revision\n");
          }
          if (revised && this.calls === 3) {
            assert.match(messages.at(-1)!.text, /outdated/);
            assert.match(messages.at(-1)!.text, /first\.csv/);
          }
          if (revised && this.calls === 4)
            assert.match(messages.at(-1)!.text, /measured=2/);
          if (this.calls === 3 && !revised) {
            assert.match(messages.at(-1)!.text, /second\.csv/);
            assert.match(messages.at(-1)!.text, /checks passed/);
          }
          return super._generate(messages);
        }
      }
      const executor = new CoverageModel([
        new AIMessage({ content: "", tool_calls: [{
          name: "run_sandbox_command", id: "create-files",
          args: { executable: "node", args: ["build.js"], image: "node:22", network: "none" },
        }] }),
        validate("first.csv"),
        new AIMessage("Gerei e validei ambos."),
        ...(revised ? [validate("first.csv", 2)] : []),
        validate("second.csv"),
        new AIMessage("Validei os dois arquivos gerados."),
      ]);
      let reviews = 0;
      const evaluator = {
        withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
          invoke: async (messages: BaseMessage[]) => {
            if (name === "task_contract")
              return { outcome: "plan", objective: "Gerar os arquivos", requiredEvidence: "workspace_read" };
            if (name === "workspace_scope_review") return {
              outcome: "workspace_change", decision: "confirm_workspace_change",
              objective: "Gerar e verificar a entrega", requiredEvidence: "command_success",
              validationCriteria: ["c1"], acceptanceCriteria: ["Dois arquivos de duas linhas"],
            };
            const evidence = JSON.parse(messages.at(-1)!.text);
            reviews++;
            return {
              verdict: "satisfied", reason: "Both observations checked.",
              acceptedChecks: evidence.validation.receipts.map((r: { proof: { id: string } }) => r.proof.id),
            };
          },
        }),
      };
      t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? executor : evaluator);
      t.mock.method(DockerSandboxManager.prototype, "runCommand", async () => {
        for (const file of ["first.csv", "second.csv"])
          await writeFile(path.join(dir, file), "red\nblue\n");
        return "2 artifacts written";
      });
      t.mock.method(DockerSandboxManager.prototype, "listImages", async () => [{ alias: "node:22", id: "sha256:" + "a".repeat(64), size: "" }]);
      t.mock.method(DockerSandboxManager.prototype, "runValidation", async (folder: string, _image: string, _cmd: string, args: string[]) => {
        runs.push(args);
        assert.ok(args[1]);
        assert.equal(args[0], "verify.js");
        const body = await readFile(path.join(folder, args[1]), "utf8");
        return "measured=" + body.trim().split("\n").length;
      });
      try {
        const result = await runtime.run({
          thread: { id: "proofs", title: "Arquivos", messages: [], createdAt: 1, updatedAt: 1 },
          request: "Gere dois arquivos com duas linhas cada e valide ambos.", workspacePath: dir, modelRoles: { executor: "fixture" },
          dockerSandboxEnabled: true, mode: "review", agentRuntime, assistantMessageId: "answer",
          contextPages: [], openPreview: async () => { }, callbacks: { approval: async () => true, activity: () => { }, delta: () => { }, step: () => { }, reset: () => { } },
        });
        const report = result.message.outputs?.report;
        assert.equal(result.message.outcome, "verified", result.message.text);
        const files = revised ? ["first.csv", "first.csv", "second.csv"] : ["first.csv", "second.csv"];
        assert.deepEqual(runs, files.map(file => ["verify.js", file]));
        assert.equal(reviews, 1);
        assert.equal(report?.validations?.filter(v => v.proof?.accepted).length, 2);
        assert.equal(executor.calls, revised ? 6 : 5);
        // The bounded handoff ends once a real check has been attempted.
        assert.ok(executor.steps[3]!.includes("run_validation"));
        assert.ok(!executor.steps[3]!.includes("run_sandbox_command"));
        assert.equal(report?.validations?.[0]?.proof?.accepted, revised ? undefined : true);
      } finally {
        await runtime.shutdown();
        await rm(dir, { recursive: true, force: true });
      }
    });
  }
