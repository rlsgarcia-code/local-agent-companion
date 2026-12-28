// The fixture owns the service only. The two consumer programs use the built public SDK.
import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { setTimeout as delay } from "node:timers/promises";
import { FakeToolCallingModel } from "langchain";
import { AIMessage } from "@langchain/core/messages";

const require = createRequire(import.meta.url);
const sdk = path.resolve("release/sdk");
const metadata = require(path.join(sdk, "package.json"));
const { AgentClient } = require(path.join(sdk, "typescript/client-ts/src/index.cjs"));
const { registration, negotiate, begin, reopen, recover, follow, offerReview, acceptReview } =
  await import(path.join(sdk, "integration/example/application.mjs"));
const { applications, openDomain } = await import(path.join(sdk, "integration/example/domain.mjs"));
const { LocalServer } = require("../dist-tests/packages/agent-service/src/server");
const { AgentService } = require("../dist-tests/packages/agent-service/src/service");
const { Store } = require("../dist-tests/packages/agent-service/src/store");
const { ensureIdentity, ipcPath, createClientCredential } = require("../dist-tests/packages/agent-service/src/security");
const { executeGraph } = require("../dist-tests/packages/agent-core/src/index");

const local = process.argv.includes("--local-model") ? process.env.LAC_SAMPLE_LOCAL_MODEL : undefined;
if (process.argv.includes("--local-model") && !local) throw Error("Select an installed local model.");

const provider = { kind: "ollama", endpoint: process.env.LAC_SAMPLE_ENDPOINT ?? "http://127.0.0.1:11434/v1",
  roles: { executor: local ?? "fixture" } };
const ui = { event() {}, approve: async () => true, signal: AbortSignal.timeout(90000) };
const draft = { revision: 1, first: "Abertura", second: "Original English." };
const tasks = { first: draft.first, second: draft.second, due1: "2027-01-05", due2: "2027-01-06" };

async function fixture(t) {
  const root = await mkdtemp(path.join(tmpdir(), "lac-app-"));
  const active = new Set();
  const observed = [];
  let server, store;
  let slow = false;
  let calls = [];
  const start = async () => {
    store = new Store(path.join(root, "metadata.sqlite"));
    const service = new AgentService(store, root, local ? undefined : (spec, context) => {
      const model = new FakeToolCallingModel({ toolCalls: [...calls.map((step, i) => [{ ...step, id: "op-" + i }]), []] });
      if (!spec.tools.length) {
        const generate = model._generate.bind(model);
        model._generate = async (messages, ...options) => {
          observed.push({ prompt: messages.filter(message => message.type === "system").map(m => m.text).join("\n"), names: [] });
          return generate(messages, ...options);
        };
      }
      const bind = model.bindTools.bind(model);
      model.bindTools = tools => {
        const bound = bind(tools);
        const generate = bound._generate.bind(bound);
        bound._generate = async (messages, ...options) => {
          observed.push({ prompt: messages.filter(message => message.type === "system").map(m => m.text).join("\n"),
            names: bound.tools.map(t => t.name) });
          return generate(messages, ...options);
        };
        return bound;
      };
      const evaluator = new FakeToolCallingModel();
      evaluator.invoke = async messages => {
        const { evidence, goal } = JSON.parse(messages.at(-1).content);
        const receipt = evidence.find(item => item.result?.items?.length === 2);
        const verified = receipt && receipt.status === "completed";
        return new AIMessage(JSON.stringify({ decision: verified ? "completed" : "blocked",
          criteria: goal.criteria.map(({ id }) => ({ id, status: verified ? "verified" : "pending",
            evidence: verified ? ["Two saved revisions"] : [], evidenceRefs: verified ? [{
              kind: receipt.kind, operationId: receipt.operationId, resultSha256: receipt.resultSha256,
              iteration: goal.iteration, summary: "Two revisions read back",
            }] : [] })), completedMilestones: [], nextAction: "Inspect the saved revisions",
          reason: verified ? "Confirmed" : "Need a readback receipt" }));
      };
      return executeGraph(spec, { ...context, model, models: { evaluator } });
    });
    const dispatch = service.dispatch.bind(service);
    service.dispatch = async (...args) => {
      if (slow && args[1] === "runs.get") {
        slow = false;
        await delay(60);
      }
      return dispatch(...args);
    };
    server = new LocalServer(service, root);
    await server.listen();
  };
  await start();
  async function connect(name, options = {}) {
    const app = { ...registration(name, root, options.tools), ...options };
    delete app.tools;
    const reg = { ...app, id: options.id ?? randomUUID() };
    const credential = await createClientCredential(root, reg);
    store.register(credential);
    const identity = await ensureIdentity(root);
    const connectAgain = async () => {
      const client = new AgentClient({ address: ipcPath(root), certificate: identity.cert, credential });
      await client.connect();
      active.add(client);
      client.reconnectExample = connectAgain;
      await negotiate(client, app);
      assert.equal((await client.engineInfo()).version, metadata.version);
      return client;
    };
    return connectAgain();
  }
  t.after(async () => {
    for (const client of active) client.close();
    await server.close();
    await rm(root, { recursive: true, force: true });
  });
  return { root, connect, observed, delayNextRead: () => { slow = true; }, script: steps => { calls = steps; },
    restart: async () => { for (const client of active) client.close(); await server.close(); await start(); } };
}

async function waitState(client, run, target) {
  for (let i = 0; i < 200; i++) {
    const value = await client.call("runs.get", { id: run.id });
    if (value.state === target) return value;
    if (["failed", "cancelled", "completed"].includes(value.state)) throw Error(JSON.stringify(value));
    await delay(20);
  }
  throw Error("Expected " + target);
}

test("public SDK isolates the real graph, project hierarchy and sessions across restart", async t => {
  const f = await fixture(t);
  let client = await f.connect("editor");
  const tasksClient = await f.connect("tasks");
  const other = await f.connect("editor", { workspace: f.root + "/B" });
  const input = { path: ["manual"], topic: "language", revision: 0, decision: "Usar português", source: "autor.v1" };
  const main = await client.recordDecision(input);
  const exception = { ...input, path: ["manual","s2"], decision: "Manter o original em inglês", source: "autor.v2" };
  await client.recordDecision(exception);
  assert.equal((await client.decisionContext(["manual","s1"]))[0].decision, input.decision);
  assert.equal((await client.decisionContext(exception.path))[0].decision, exception.decision);
  assert.equal((await client.workMemoryOverview()).items.length, 1);
  for (const stranger of [tasksClient, other]) {
    assert.deepEqual(await stranger.decisionContext(exception.path), []);
    assert.equal(await stranger.workMemoryGet(main.id), null);
    assert.deepEqual(await stranger.decisionHistory(input.path, input.topic), []);
  }
  await assert.rejects(client.recordDecision(exception), /revision|changed/i);
  const session = await client.call("sessions.create", { title: "A" });
  const spec = { provider, runtime: "standard", mode: "plan", messages: [{ role: "user", content: "Revise" }],
    systemPrompt: "EDITORIAL_ONLY", applicationFocus: exception.path, tools: [] };
  const delivered = [];
  f.script([{ name: "create_tasks", args: tasks }]);
  const empty = await client.startRun(session.id, "empty", spec);
  const invalid = await client.waitForRun(empty.id, session.id, () => {}, async event => { delivered.push(event); return false; }, ui.signal);
  assert.equal(invalid.state, "failed");
  assert.match(JSON.stringify(invalid.error), /tool|graph|assistant|call/i);
  assert.deepEqual(delivered, []);
  f.script([]);
  const first = await client.startRun(session.id, "no-tools", spec);
  assert.equal((await client.waitForRun(first.id, session.id, () => {}, async event => { delivered.push(event); return false; }, ui.signal)).state, "completed");
  assert.deepEqual(delivered, []);
  assert.match(JSON.stringify(await client.call("runs.get", { id: first.id })), /completed/);
  assert.deepEqual(await tasksClient.call("sessions.list"), []);
  await assert.rejects(tasksClient.snapshotSession(session.id));
  await assert.rejects(tasksClient.call("runs.get", { id: first.id }));
  await assert.rejects(client.call("games.projects.list"));
  await assert.rejects(client.startRun(session.id, "deep", { ...spec, runtime: "deep" }));
  await assert.rejects(client.startRun(session.id, "outside", { ...spec, tools: applications.tasks.tools }));
  await assert.rejects(client.startRun(session.id, "forged", { ...spec,
    tools: [{ ...applications.editor.tools[1], effect: "read" }] }));
  assert.ok(f.observed.length > 0);
  assert.ok(f.observed.every(capture => capture.names.length === 0 && !/game_project|game_studio/.test(capture.prompt)));
  await client.recordDecision({ ...exception, revision: 1, decision: "Usar espanhol", source: "autor.v3" });
  await f.restart();
  client = await client.reconnectExample();
  const history = await client.decisionHistory(exception.path, "language");
  assert.deepEqual(history.map(d => d.revision), [2,1]);
  const newRule = await client.workMemoryGet(history[0].id);
  assert.equal(newRule.applicationDecision.source, "autor.v3");
  assert.equal((await client.workMemoryGet(newRule.parentId)).parentId, (await client.workMemoryOverview()).items[0].id);
  assert.deepEqual(await client.decisionContext(["manual2", "s2"]), []);
  await assert.rejects(client.workMemoryCorrect({ id: newRule.id, revision: 2, summary: "bypass" }));
  const fresh = await client.call("sessions.create", { title: "Another session" });
  const tools = applications.editor.tools.slice(0,1);
  f.script([{ name: "read_sections", args: {} }]);
  const second = await client.startRun(fresh.id, "read", { ...spec, tools });
  const received = [];
  const answer = await client.waitForRun(second.id, fresh.id, () => {}, async request => {
    received.push(request.payload.tool);
    return { revision: 2 };
  }, ui.signal);
  assert.equal(answer.state, "completed", JSON.stringify(answer.error));
  assert.ok(f.observed.some(row => row.names.length === 0));
  assert.equal((await client.engineInfo()).capabilities.some(name => name.startsWith("game-")), false);
  assert.deepEqual(received, ["read_sections"]);
  assert.ok(f.observed.some(x => x.names.length === 1 && x.names[0] === "read_sections"));
  for (const capture of f.observed) {
    assert.match(capture.prompt, /EDITORIAL_ONLY/);
    assert.doesNotMatch(capture.prompt, /game_studio|game_project/);
    assert.ok(capture.names.every(name => name === "read_sections"));
  }
  assert.match(f.observed.at(-1).prompt, /Usar espanhol/);
  assert.doesNotMatch(f.observed.at(-1).prompt, /original em inglês/);
  await client.recordDecision({ ...exception, revision: 2, decision: null });
  assert.equal((await client.decisionContext(exception.path))[0].source, "autor.v1");
  assert.deepEqual(await client.decisionContext(["manual-2","s2"]), []);
  await assert.rejects(client.call("workspace.workMemory.remove", { id: main.id, revision: 1 }));
  assert.equal((await client.workMemoryGet(main.id)).applicationDecision.revision, 1);
  t.diagnostic(JSON.stringify(f.observed));
});

test("public SDK, real local model, scoped planning", { skip: !local, timeout: 300000 }, async t => {
  const f = await fixture(t);
  for (const [name, list] of [["editor", []], ["editor", applications.editor.tools.slice(0, 1)], ["tasks", applications.tasks.tools.slice(0,1)]]) {
    const client = await f.connect(name, { tools: list });
    const session = await client.call("sessions.create", { title: "Plano local" });
    const app = applications[name];
    const run = await client.startRun(session.id, randomUUID(), { runtime: "standard", mode: "plan", provider,
      systemPrompt: app.instructions, tools: list, messages: [{ role: "user", content:
        "Sem alterar dados, dê um plano de três passos para " + (name === "editor" ? "revisar duas seções" : "acompanhar dois prazos") +
        ". Cite somente comandos disponíveis. Se houver consulta, use-a antes de responder." }] });
    const result = await client.waitForRun(run.id, session.id, () => {}, async request => {
      assert.equal(request.kind, "tool");
      assert.ok(list.some(tool => tool.name === request.payload.tool));
      return name === "editor" ? { revision: 1, sections: ["Introdução", "Section two"] } : { tasks: [] };
    }, AbortSignal.timeout(90000));
    assert.equal(result.state, "completed", JSON.stringify(result.error));
    t.diagnostic(JSON.stringify({ name, tools: list.map(tool => tool.name), answer: result.result.text }));
    assert.doesNotMatch(result.result.text, /game_studio|game_project/i);
  }
});

test("plan, refusal, unknown write, reconnect and evidence-bound goal", { timeout: 30000 }, async t => {
  const f = await fixture(t);
  let editor = await f.connect("editor");
  let db = openDomain(f.root, "editor");
  t.after(() => db.close());
  const objective = "Prepare duas seções para minha revisão.";
  f.script([{ name: "read_sections", args: {} }]);
  const plan = await begin(editor, db, "editor", provider, objective, { plan: true });
  assert.equal(plan.spec.tools.length, 2);
  const planned = await follow(editor, db, plan, ui);
  assert.equal(planned.run.state, "completed", JSON.stringify(planned.run.error));
  assert.equal(planned.goal.status, "blocked");
  assert.equal(planned.pending[0].text, objective);
  assert.equal(planned.pending.length, 1);
  assert.equal((await reopen(editor, db, plan.run.id)).run.id, plan.run.id);
  assert.ok(planned.next);
  assert.equal(db.get().drafts.length, 0);
  f.script([{ name: "save_drafts", args: draft }]);
  const denied = await begin(editor, db, "editor", provider, objective, { sessionId: plan.sessionId });
  assert.ok(denied.spec.messages.length >= 3);
  let asked = 0;
  const no = await follow(editor, db, denied, { ...ui, approve: async () => { asked++; return false; } });
  assert.equal(asked, 1);
  assert.equal(no.goal.status, "blocked");
  assert.equal(db.get().revision, 1);
  const current = await begin(editor, db, "editor", provider, objective, { sessionId: plan.sessionId });
  const { run, sessionId } = current;
  // Delay a single read beyond its RPC deadline, keeping the run alive.
  f.delayNextRead();
  await assert.rejects(editor.call("runs.get", { id: run.id }, 5), /timeout/i);
  assert.equal((await reopen(editor, db)).run.id, run.id);
  await waitState(editor, run, "awaiting_approval");
  const isolated = await f.connect("tasks");
  assert.deepEqual(await isolated.call("host.poll"), []);
  assert.deepEqual(await isolated.call("workspace.status"), { busy: true });
  const [approval] = await editor.call("host.poll");
  assert.equal(approval.kind, "approval");
  assert.deepEqual(approval.payload.input, draft);
  await editor.call("host.respond", { id: approval.id, value: true });
  await waitState(editor, run, "awaiting_host");
  const [request] = await editor.call("host.poll");
  const { tool, input, callId } = request.payload;
  assert.equal(tool, "save_drafts");
  const receipt = db.perform(tool, input, run.id + ":" + callId);
  assert.equal(receipt.items.length, 2);
  // Lose the connection after the domain transaction and before host.respond.
  editor.close();
  db.edit("draft-1", { text: "Correção do autor" }, 1);
  db.close();
  await delay(80);
  editor = await editor.reconnectExample();
  db = openDomain(f.root, "editor");
  const interrupted = await reopen(editor, db);
  assert.equal(interrupted.run.state, "awaiting_reconciliation");
  await assert.rejects(isolated.call("tools.reconcile", { runId: run.id, callId, result: receipt }));
  await assert.rejects(editor.call("runs.resume", { id: run.id }));
  await assert.rejects(recover(editor, db, interrupted.run, async () => false));
  assert.equal((await editor.snapshotSession(sessionId)).reconciliation.length, 1);
  await recover(editor, db, interrupted.run, async observation => {
    assert.deepEqual(observation.receipt, receipt);
    assert.equal(observation.current.drafts[0].revision, 2);
    return true;
  });
  const end = await follow(editor, db, interrupted, ui);
  assert.equal(end.run.state, "completed", JSON.stringify(end.run.error));
  assert.ok(end.pending.length, "human reconciliation is not an independent verification");
  assert.equal(db.get().drafts[0].text, "Correção do autor");
  assert.equal(db.get().drafts.length, 2);
  assert.equal(db.perform("save_drafts", draft, "late").conflict, true);
  const stranger = await f.connect("tasks");
  await assert.rejects(stranger.call("goals.get", { id: current.goalId }));
  await assert.rejects(stranger.snapshotSession(sessionId));
  assert.equal((await editor.snapshotSession(sessionId)).reconciliation.length, 0);
  assert.equal((await editor.call("goals.get", { id: plan.goalId })).status, "blocked");
});

test("approved write requires actual saved evidence", async t => {
  const f = await fixture(t);
  const editor = await f.connect("editor");
  const db = openDomain(f.root, "editor");
  t.after(() => db.close());
  f.script([{ name: "save_drafts", args: draft }]);
  const request = await begin(editor, db, "editor", provider, "Salvar dois rascunhos verificados");
  const result = await follow(editor, db, request, ui);
  assert.equal(result.run.state, "completed", JSON.stringify(result.run.error));
  assert.equal(result.goal.status, "completed", JSON.stringify(result.goal.history.at(-1)));
  assert.ok(result.goal.criteria[0].evidenceRefs[0].operationId.startsWith(request.run.id + ":"));
  assert.equal(db.get().drafts.length, 2);
});

test("authorized transfer, offline destination, retry, manual edits, scope and revocation", async t => {
  const f = await fixture(t);
  const source = await f.connect("editor");
  let target = await f.connect("tasks");
  const other = await f.connect("tasks", { workspace: f.root + "/B" });
  const editor = openDomain(f.root, "editor");
  const tasksDb = openDomain(f.root, "tasks");
  t.after(() => { editor.close(); tasksDb.close(); });
  editor.perform("save_drafts", draft, "native-1");
  const { clientId } = (await target.engineInfo()).application;
  const from = (await source.engineInfo()).application.clientId;
  target.close();
  const id = randomUUID();
  await assert.rejects(offerReview(source, editor, id, clientId, async () => false));
  await assert.rejects(source.readHandoff(id));
  const authorized = await offerReview(source, editor, id, clientId, ui.approve);
  assert.equal(authorized.result, undefined);
  await assert.rejects(other.readHandoff(id));
  await assert.rejects(source.finishHandoff(id, { items: [{ id: "spoof", revision: 1 }], pending: [] }));
  target = await target.reconnectExample();
  await assert.rejects(acceptReview(target, tasksDb, id, "wrong", ui.approve));
  const delivery = await acceptReview(target, tasksDb, id, from, ui.approve);
  assert.deepEqual(delivery, authorized);
  assert.deepEqual(Object.keys(delivery).sort(), ["id","excerpts","expected","sourceClientId","sourceId","sourceRevision"].sort());
  f.script([{ name: "create_tasks", args: tasks }]);
  const work = await begin(target, tasksDb, "tasks", provider, JSON.stringify(delivery), { handoff: id });
  const outcome = await follow(target, tasksDb, work, ui);
  assert.equal(outcome.run.state, "completed", JSON.stringify(outcome.run.error));
  const receipt = (await source.readHandoff(id)).result;
  assert.equal(receipt.items.length, 2);
  tasksDb.edit(receipt.items[0].id, { owner: "Ana", due: "2027-01-09" }, 1);
  assert.deepEqual((await source.readHandoff(id)).result, receipt);
  await f.restart();
  const again = await source.reconnectExample();
  const receiver = await target.reconnectExample();
  const replay = await offerReview(again, editor, id, clientId, ui.approve);
  assert.deepEqual(replay.result, receipt);
  assert.deepEqual(await acceptReview(receiver, tasksDb, id, from, ui.approve), receipt);
  assert.equal(tasksDb.get().tasks.length, 3);
  assert.equal(tasksDb.get().tasks[1].owner, "Ana");
  assert.throws(() => tasksDb.edit(receipt.items[0].id, { owner: "Outro" }, 1));
  assert.throws(() => tasksDb.edit(receipt.items[0].id, { due: "2027-02-30" }, 2));
  assert.equal(tasksDb.get().tasks[1].due, "2027-01-09");
  assert.deepEqual(await again.call("sessions.list"), []);
  await assert.rejects(again.snapshotSession(work.sessionId));
  editor.edit("draft-1", { text: "Nova revisão" }, 1);
  await assert.rejects(offerReview(again, editor, id, clientId, ui.approve), /revision|changed/i);
  const refused = randomUUID();
  await offerReview(again, editor, refused, clientId, ui.approve);
  await again.revokeHandoff(refused);
  await assert.rejects(acceptReview(receiver, tasksDb, refused, from, ui.approve));
  assert.equal(tasksDb.get().tasks.length, 3);
  await assert.rejects(receiver.revokeHandoff(id));
  await assert.rejects(receiver.finishHandoff(id, { ...receipt, pending: [] }));
  await again.revokeHandoff(id);
  await assert.rejects(receiver.readHandoff(id));
  await assert.rejects(receiver.finishHandoff(id, receipt));
  await assert.rejects(again.readHandoff(id));
});

test("the installed clarification interrupt belongs to this application and survives reopening", {timeout: 15000}, async t => {
  const f = await fixture(t);
  const host = await f.connect("editor");
  const other = await f.connect("tasks");
  const db = openDomain(f.root, "editor");
  t.after(() => db.close());
  const question = { prompt: "Qual seção devo revisar primeiro?", options: [
    { label: "Inicial", description: "Comece pela apresentação." },
    { label: "Final", description: "Comece pela conclusão." },
  ] };
  f.script([{ name: "ask_user", args: question }]);
  const active = await begin(host, db, "editor", provider, "Ainda não escolhi a ordem.", { plan: true });
  await waitState(host, active.run, "awaiting_input");
  const [pending] = await host.listHumanInputs(active.run.id);
  assert.equal(pending.request.prompt, question.prompt);
  await assert.rejects(other.respondHumanInput(active.run.id, pending.interruptId, { kind: "freeform", text: "forjado" }));
  host.close();
  // Resumption builds a fresh model instance. The checkpoint already contains the question.
  f.script([]);
  const again = await host.reconnectExample();
  let count = 0;
  const outcome = await follow(again, db, await reopen(again, db), { ...ui,
    humanInput: async item => {
      assert.equal(item.interruptId, pending.interruptId);
      count++;
      return { kind: "freeform", text: "Primeira seção." };
    },
    approve: async () => { throw Error("A question is not a grant."); },
  });
  assert.equal(count, 1);
  assert.equal(outcome.run.state, "completed", JSON.stringify(outcome.run.error));
  assert.deepEqual(await again.listHumanInputs(active.run.id), []);
  assert.equal(db.get().revision, 1);
});

test("a task manager works independently and confirms the edited item revision", async t => {
  const f = await fixture(t);
  const client = await f.connect("tasks");
  const db = openDomain(f.root, "tasks");
  t.after(() => db.close());
  f.script([{ name: "list_tasks", args: {} }, { name: "create_tasks", args: tasks }]);
  const active = await begin(client, db, "tasks", provider, "Prepare duas tarefas com os prazos escolhidos.");
  let approvals = 0;
  const result = await follow(client, db, active, { ...ui, approve: async change => {
    assert.deepEqual(change.input, tasks);
    approvals++;
    return true;
  } });
  assert.equal(result.run.state, "completed", JSON.stringify(result.run.error));
  assert.equal(approvals, 1);
  const created = db.get().tasks[1];
  db.edit(created.id, { owner: "Beatriz" }, created.revision);
  assert.equal(db.get().tasks[1].owner, "Beatriz");
  assert.ok(f.observed.length);
  for (const request of f.observed) {
    assert.match(request.prompt, /tarefas/i);
    assert.doesNotMatch(request.prompt, /game_studio|game_project|save_drafts/);
    assert.deepEqual(new Set(request.names), new Set(applications.tasks.tools.map(entry => entry.name)));
  }
});

test("a run cannot lower the installed effect or use a tool from the other application", async t => {
  const f = await fixture(t);
  const client = await f.connect("editor");
  const session = await client.call("sessions.create", { title: "Revisão" });
  const tools = [applications.editor.tools[1]];
  const spec = { provider, runtime: "standard", mode: "execute", systemPrompt: "Editor", tools,
    messages: [{ role: "user", content: "Salvar somente após decisão." }] };
  await assert.rejects(client.startRun(session.id, "other", { ...spec, tools: applications.tasks.tools }));
  await assert.rejects(client.startRun(session.id, "read-as-write", { ...spec, tools: [{ ...tools[0], effect: "read" }] }));
  f.script([{ name: "save_drafts", args: draft }]);
  const run = await client.startRun(session.id, "explicit", spec);
  const offered = [];
  await client.waitForRun(run.id, session.id, () => {}, async request => {
    offered.push(request.kind);
    return false;
  }, ui.signal);
  assert.deepEqual(offered, ["approval"]);
});
