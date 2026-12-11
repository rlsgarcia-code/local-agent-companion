import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { WorkMemory } from "../packages/agent-service/src/work-memory";
import { WorkspaceMemory } from "../packages/agent-service/src/workspace-memory";
import { ProviderModels } from "../packages/agent-core/src/provider-models";
import { createWorkspaceMemoryTool } from "../packages/agent-core/src/workspace-memory";
import type { Run, Registration } from "../packages/contracts/src/index";
import type { WorkMemoryNode, WorkMemoryOverview, WorkMemoryPage } from "../packages/contracts/src/work-memory";

const reg: Registration = {
  id: "work-memory", product: "companion-mac", profile: "fixture", workspace: "/tmp/work-memory", providers: ["ollama"], hostTools: [],
};

test("work tree tracks explicit direction across chats, keeps corrections and isolates sources", async () => {
  const store = new Store(":memory:");
  try {
    const sources = new WorkspaceMemory(store);
    const memory = new WorkMemory(store);
    const other = { ...reg, workspace: "/tmp/other" };
    const one = store.createSession(reg, "Primeira conversa");
    const two = store.createSession(reg, "Outra conversa");
    const start = (session: string, key: string, request: string) => {
      const run = store.start(reg, session, key, {}).run;
      memory.admit(reg, run, session, request);
      memory.admit(reg, run, session, request);
      return run;
    };
    const terminal = (run: Run) => memory.finish(reg, store.updateRun(reg, run.id, "completed"), "verified", true, false)!;
    const previous = store.start(reg, one.id, "legacy", {}).run;
    store.updateRun(reg, previous.id, "completed");
    assert.equal(memory.forRun(reg, previous.id), undefined);
    const first = start(one.id, "first", "Quero captura contínua.");
    const fileId = sources.record(reg, first.id, "file", {
      kind: "file", path: "capture.swift", question: "O que já existe?", source: "read_file", excerpt: "Trajectory coverage and orientation",
      fileVersion: "capture-v1", range: { start: 4000, end: 8000, total: 10000, unit: "utf16" },
    })!;
    memory.link(reg, first.id, fileId);
    const queued = terminal(first);
    assert.equal(memory.overview(reg).pending, 1);
    const firstUpdate = {
      frontId: null, frontTitle: "Captura de imóveis", title: "Captura contínua", summary: "A captura contínua é a direção. Já há orientação.",
      records: [
        { kind: "direction" as const, title: "Captura contínua", summary: "Direction", userQuote: "Quero captura contínua.", sourceIds: [] },
        { kind: "finding" as const, title: "Orientação ao gravar", summary: "Há orientação no trecho.", userQuote: null, sourceIds: [fileId] },
        { kind: "direction" as const, title: "Falsa aprovação", summary: "Foi aprovado", userQuote: "Deploy aprovado", sourceIds: [] },
      ],
    };
    assert.equal(memory.apply(reg, queued.id, queued.revision, firstUpdate, [], [fileId]), true);
    assert.equal(memory.apply(reg, queued.id, queued.revision, firstUpdate, [], [fileId]), false);
    const front = memory.overview(reg).items[0]!;
    const renamed = memory.correct(reg, { id: front.id, revision: front.revision, title: "Captura guiada" });
    assert.throws(() => memory.correct(reg, { id: front.id, revision: front.revision, title: "Antigo" }), /mudou/);
    assert.equal(memory.get(other, queued.id), null);
    assert.equal(memory.list(other, { query: "Captura" }).items.length, 0);
    assert.equal(memory.list(reg, { query: "orientacao" }).items.some(item => item.kind === "finding"), true);

    const three = store.createSession(reg, "Outra frente");
    const otherFrontRun = start(three.id, "other-front", "Preparar publicação do link.");
    const otherFront = terminal(otherFrontRun);
    assert.ok(memory.apply(reg, otherFront.id, otherFront.revision, { ...firstUpdate,
      frontId: null, frontTitle: "Publicação", title: "Link único", summary: "Preparar publicação.", records: [] }, [], []));
    const second = start(two.id, "second", "Por enquanto quero gravar por ambiente.");
    const next = terminal(second);
    assert.ok(memory.frontsFor(reg, two.id, "captura guiada").some(item => item.id === front.id));
    assert.equal(memory.apply(reg, next.id, next.revision, { ...firstUpdate, frontId: front.id,
      title: "Gravar por ambiente", summary: "Separar a captura por ambiente.",
      records: [{ kind: "direction", title: "Por ambiente", summary: "Direção atual", userQuote: "Por enquanto quero gravar por ambiente.", sourceIds: [] }],
    }, [front.id], []), true);
    const overview = memory.overview(reg);
    assert.equal(overview.direction?.summary, "Por enquanto quero gravar por ambiente.");
    assert.equal(overview.recentDirections.length, 2);
    assert.equal(overview.items.find(item => item.id === front.id)?.title, renamed.title);
    assert.equal(memory.list(reg, { parentId: front.id, limit: 1 }).next !== null, true);
    assert.equal(memory.context(reg, two.id, "captura")?.front?.id, front.id);
    assert.equal(memory.list(reg, { parentId: queued.id }).items.length, 2);

    store.db.transaction(() => { sources.remove(reg, fileId); memory.invalidateSources(reg, fileId); })();
    assert.equal(memory.get(reg, queued.id)?.status, "unavailable");
    assert.deepEqual(memory.get(reg, queued.id)?.sources, []);
    assert.equal(memory.list(reg, { query: "orientacao" }).items.length, 0);
    assert.equal(memory.overview(reg).recentDirections.length, 2);
    assert.equal(memory.remove(reg, { id: next.id, revision: memory.get(reg, next.id)!.revision }).deleted, 2);
    assert.equal(memory.overview(reg).direction?.summary, "Quero captura contínua.");
  } finally { store.close(); }
});

test("a restart preserves the round and never repeats an unconfirmed synthesis", () => {
  const store = new Store(":memory:");
  try {
    new WorkspaceMemory(store);
    const work = new WorkMemory(store);
    const session = store.createSession(reg, "Restart");
    const run = store.start(reg, session.id, "restart", {}).run;
    work.admit(reg, run, "thread", "Propor um caminho.");
    const queued = work.finish(reg, store.updateRun(reg, run.id, "completed"), "verified", true, false)!;
    const reopened = new WorkMemory(store);
    reopened.recover();
    assert.equal(reopened.get(reg, queued.id)?.status, "unavailable");
    assert.equal(reopened.get(reg, queued.id)?.request, "Propor um caminho.");
    assert.equal(reopened.overview(reg).pending, 0);
  } finally { store.close(); }
});

test("source recall reports the saved range and never treats a stale page as current", async () => {
  const store = new Store(":memory:");
  try {
    const source = new WorkspaceMemory(store);
    const run = store.start(reg, store.createSession(reg, "Files").id, "recall", {}).run;
    const id = source.record(reg, run.id, "read", {
      kind: "file", path: "capture.swift", question: "Como funciona?", source: "read_file", excerpt: "corridor is a segment",
      fileVersion: "v1", range: { start: 4000, end: 8000, total: 10000, unit: "utf16" },
    })!;
    const web = source.record(reg, run.id, "web", {
      kind: "web", query: "trajectory guidance", question: "Evidência externa", source: "OpenAI Web Search", excerpt: "https://example.org",
    })!;
    let current = true;
    let seen = 0;
    const recall = createWorkspaceMemoryTool({
      get: key => source.get(reg, key), list: query => source.list(reg, query), isCurrent: async () => current, recordHostedSearch: () => {},
    }, () => { seen++; });
    const results = await recall.invoke({ query: "corridor" });
    assert.match(JSON.stringify(results), new RegExp(id));
    const entry = await recall.invoke({ id, view: "source" });
    assert.match(JSON.stringify(entry), /"coverage":"partial"/);
    assert.match(JSON.stringify(entry), /"current":true/);
    assert.match(JSON.stringify(entry), /"start":4000,"end":8000,"total":10000/);
    assert.match(JSON.stringify(await recall.invoke({ id: web, view: "round_context" })), /trajectory guidance/);
    current = false;
    assert.match(JSON.stringify(await recall.invoke({ id, view: "source" })), /"historical":true/);
    assert.equal(seen, 1);
  } finally { store.close(); }
});

test("Mac captures chat-only work outside the response path and injects it into another conversation", async t => {
  const directory = await mkdtemp(path.join(tmpdir(), "work-memory-service-"));
  const store = new Store(path.join(directory, "metadata.sqlite"));
  const service = new AgentService(store, directory);
  const registration = { ...reg, workspace: directory };
  const title = "Captura contínua";
  const prompt = "Quero captura contínua.";
  let release!: () => void;
  let synthesisStarted!: () => void;
  const synthesis = new Promise<void>(resolve => { synthesisStarted = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  let calls = 0;
  const executorContext: string[] = [];
  class Executor extends BaseChatModel {
    _llmType() { return "work-memory-fixture"; }
    bindTools() { return this; }
    async _generate(messages: BaseMessage[]) {
      executorContext.push(messages.map(message => message.text).join("\n"));
      const message = new AIMessage("Entendido. Vamos usar captura contínua.");
      return { generations: [{ message, text: message.text }] };
    }
  }
  const evaluator = { withStructuredOutput: (_schema: unknown, { name }: { name: string }) => ({
    invoke: async (messages: BaseMessage[]) => {
      if (name !== "workspace_work_synthesis") return { outcome: "answer", objective: "Retomar captura contínua", requiredEvidence: "none" };
      calls++;
      if (calls === 1) { synthesisStarted(); await gate; }
      const data = JSON.parse(messages.at(-1)!.text);
      return { frontId: data.fronts[0]?.id ?? null, frontTitle: title, title, summary: "Uma gravação por imóvel.",
        records: [{ kind: "direction", title, summary: "Captura contínua.", userQuote: data.request === prompt ? prompt : null, sourceIds: [] }] };
    },
  }) };
  t.mock.method(ProviderModels.prototype, "model", (role = "executor") => role === "executor" ? new Executor({}) : evaluator);
  const api = (method: string, input: unknown = {}) => service.dispatch(registration, method, input, "fixture");
  const pause = () => new Promise(resolve => setTimeout(resolve, 10));
  const wait = async <T,>(read: () => T | Promise<T>, predicate: (item: T) => boolean) => {
    for (let i = 0; i < 300; i++) {
      const item = await read();
      if (predicate(item)) return item;
      await pause();
    }
    assert.fail("Fixture never reached the expected state");
  };
  const start = async (id: string, request: string) => {
    const session = await api("sessions.create", { title: id }) as { id: string };
    return api("desktop.start", { sessionId: session.id, key: id, spec: {
      thread: { id, title: id, messages: [], createdAt: 0, updatedAt: 0 },
      request, userQuestion: request, workspacePath: directory, modelRoles: { executor: "fixture" },
      dockerSandboxEnabled: false, mode: "review", agentRuntime: "standard", assistantMessageId: id, contextPages: [],
    } }) as Promise<Run>;
  };
  try {
    const first = await start("one", prompt);
    await Promise.race([synthesis, wait(() => calls, value => value > 0)]);
    assert.equal(store.run(registration, first.id).state, "completed");
    assert.equal((await api("workspace.workMemory.overview") as WorkMemoryOverview).pending, 1);
    release();
    const root = await wait(() => api("workspace.workMemory.overview") as Promise<WorkMemoryOverview>, value => !!value.direction);
    const second = await start("two", "Detalhe a captura contínua.");
    await wait(() => store.run(registration, second.id), value => value.state === "completed");
    await wait(() => api("workspace.workMemory.list", { parentId: root.items[0]!.id }) as Promise<WorkMemoryPage>, value => value.items.length === 2);
    assert.ok(executorContext.at(-1)?.includes("Workspace work history"));
    assert.ok(executorContext.at(-1)?.includes("Uma gravação por imóvel"));
    const specific = await api("workspace.workMemory.get", { id: root.direction!.id }) as WorkMemoryNode;
    assert.equal(specific.summary, prompt);
  } finally { release(); await service.close(); await rm(directory, { recursive: true, force: true }); }
});
