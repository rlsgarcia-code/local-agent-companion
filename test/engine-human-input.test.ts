import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import test from "node:test";
import { HumanMessage } from "@langchain/core/messages";
import { SqliteSaver } from "@langchain/langgraph-checkpoint-sqlite";
import { FakeToolCallingModel } from "langchain";
import { askUserTool } from "../packages/agent-core/src/human-input";
import { executePreparedGraph, HumanInputRequiredError } from "../packages/agent-core/src/graph-executor";
import { operationMiddleware } from "../packages/agent-core/src/operations";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { runSpec, type PendingHumanInput, type Registration, type Run, type Session } from "../packages/contracts/src/index";

const choice = {
  prompt: "Qual direção deve ser priorizada?",
  options: [
    { label: "Estrutura", description: "Organizar a fundação antes da interface.", recommended: true },
    { label: "Interface", description: "Validar a experiência visual primeiro." },
  ],
};

for (const runtime of ["standard", "deep"] as const) test(`${runtime} pauses on ask_user and resumes the same checkpoint`, async () => {
  const saver = SqliteSaver.fromConnString(":memory:");
  let effects = 0;
  const model = new FakeToolCallingModel({ toolCalls: [[{ name: "ask_user", args: choice, id: "ask-direction" }], []] });
  const execution = {
    runtime,
    graph: { model, tools: [askUserTool], systemPrompt: "Ask only through the installed tool.", checkpointer: saver,
      middleware: [operationMiddleware(async () => { effects++; throw new Error("ask_user must not enter effect receipts"); })] },
    threadId: `human-${runtime}`,
    signal: new AbortController().signal,
    recursionLimit: 100,
    initial: { messages: [new HumanMessage("Continue only after I choose.")] },
    delta: async () => {},
    turn: async () => {},
  };
  try {
    let pending: PendingHumanInput | undefined;
    await assert.rejects(executePreparedGraph(execution), (error: unknown) => {
      assert.ok(error instanceof HumanInputRequiredError);
      pending = error.inputs[0];
      return true;
    });
    assert.ok(pending?.interruptId);
    assert.equal(pending.request.options[0]?.label, "Estrutura");
    const resumed = await executePreparedGraph({ ...execution, requireCheckpoint: true,
      resumes: { [pending.interruptId]: { kind: "option", optionId: pending.request.options[0]!.id } } });
    assert.match(JSON.stringify(resumed), /user_choice/);
    assert.equal(effects, 0);
  } finally { saver.db.close(); }
});

test("service persists, validates and resumes user input without admitting another run", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "companion-human-input-"));
  const store = new Store(path.join(directory, "metadata.sqlite"));
  const reg: Registration = { id: "human-client", product: "companion-vscode", profile: "fixture", workspace: "/fixture",
    providers: ["ollama"], hostTools: [] };
  const request: PendingHumanInput = { runId: "placeholder", interruptId: "interrupt-1", request: {
    schemaVersion: 1, kind: "user_input", prompt: choice.prompt,
    options: choice.options.map((option, index) => ({ id: `choice-${index + 1}`, ...option })), allowFreeform: true,
  } };
  let executions = 0;
  const service = new AgentService(store, directory, async (_spec, context) => {
    executions++;
    if (!context.resumes?.[request.interruptId])
      throw new HumanInputRequiredError([{ ...request, runId: context.threadId }]);
    return { text: JSON.stringify(context.resumes[request.interruptId]) };
  });
  const spec = runSpec.parse({ runtime: "standard", mode: "plan", provider: { kind: "ollama", endpoint: "http://127.0.0.1:11434/v1", roles: { executor: "fixture" } },
    messages: [{ role: "user", content: "Ask me" }], tools: [], systemPrompt: "fixture" });
  try {
    const session = await service.dispatch(reg, "sessions.create", { title: "Human input" }, "connection") as Session;
    const run = await service.dispatch(reg, "runs.start", { sessionId: session.id, key: "one", spec }, "connection") as Run;
    for (let i = 0; i < 100 && store.run(reg, run.id).state === "running"; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(store.run(reg, run.id).state, "awaiting_input");
    const pending = await service.dispatch(reg, "runs.inputs.list", { runId: run.id }, "connection") as PendingHumanInput[];
    assert.equal(pending.length, 1);
    await assert.rejects(service.dispatch(reg, "runs.inputs.respond", { runId: run.id, interruptId: request.interruptId,
      response: { kind: "option", optionId: "not-a-choice" } }, "connection"));
    await service.dispatch(reg, "runs.inputs.respond", { runId: run.id, interruptId: request.interruptId,
      response: { kind: "option", optionId: "choice-1" } }, "connection");
    for (let i = 0; i < 100 && store.run(reg, run.id).state !== "completed"; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(store.run(reg, run.id).state, "completed");
    assert.equal(executions, 2);
    assert.deepEqual(store.workspaceStatus(reg.workspace), { busy: false });
    await service.dispatch(reg, "runs.inputs.respond", { runId: run.id, interruptId: request.interruptId,
      response: { kind: "option", optionId: "choice-1" } }, "connection");
    await assert.rejects(service.dispatch(reg, "runs.inputs.respond", { runId: run.id, interruptId: request.interruptId,
      response: { kind: "freeform", text: "Outra" } }, "connection"));
  } finally { await service.close(); await rm(directory, { recursive: true, force: true }); }
});

test("service restart preserves a pending input and resumes it once", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "companion-human-restart-"));
  const metadata = path.join(directory, "metadata.sqlite");
  const reg: Registration = { id: "restart-client", product: "companion-vscode", profile: "fixture", workspace: "/restart",
    providers: ["ollama"], hostTools: [] };
  const spec = runSpec.parse({ runtime: "standard", mode: "plan", provider: { kind: "ollama", endpoint: "http://127.0.0.1:11434/v1", roles: { executor: "fixture" } },
    messages: [{ role: "user", content: "Ask after restart" }], tools: [], systemPrompt: "fixture" });
  let calls = 0;
  const executor = async (_spec: unknown, context: import("../packages/agent-core/src/index").ExecutionContext) => {
    calls++;
    if (!context.resumes?.restart) throw new HumanInputRequiredError([{ runId: context.threadId, interruptId: "restart", request: {
      schemaVersion: 1, kind: "user_input", prompt: "Continuar?", allowFreeform: true,
      options: [{ id: "yes", label: "Continuar", description: "Retomar do checkpoint." }, { id: "stop", label: "Parar", description: "Não continuar." }],
    } }]);
    return { text: "resumed" };
  };
  let service = new AgentService(new Store(metadata), directory, executor);
  try {
    const session = await service.dispatch(reg, "sessions.create", { title: "Restart" }, "one") as Session;
    const run = await service.dispatch(reg, "runs.start", { sessionId: session.id, key: "restart", spec }, "one") as Run;
    for (let i = 0; i < 100 && service.store.run(reg, run.id).state === "running"; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(service.store.run(reg, run.id).state, "awaiting_input");
    await service.close();
    service = new AgentService(new Store(metadata), directory, executor);
    assert.equal(service.store.run(reg, run.id).state, "awaiting_input");
    assert.equal((await service.dispatch(reg, "runs.inputs.list", { runId: run.id }, "two") as PendingHumanInput[]).length, 1);
    await service.dispatch(reg, "runs.inputs.respond", { runId: run.id, interruptId: "restart", response: { kind: "option", optionId: "yes" } }, "two");
    for (let i = 0; i < 100 && service.store.run(reg, run.id).state !== "completed"; i++) await new Promise((resolve) => setTimeout(resolve, 5));
    assert.equal(service.store.run(reg, run.id).state, "completed");
    assert.equal(calls, 2);
  } finally { await service.close(); await rm(directory, { recursive: true, force: true }); }
});
