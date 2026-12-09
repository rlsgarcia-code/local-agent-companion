import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { WorkspaceMemory } from "../packages/agent-service/src/workspace-memory";
import { queueFileMemoryAnalysis, createWorkspaceMemoryTool } from "../packages/agent-core/src/workspace-memory";
import type { WorkspaceMemoryPage } from "../packages/contracts/src/workspace-memory";
import { readableFileVersion } from "../packages/adapter-workspace/src/workspace";
import type { Registration } from "../packages/contracts/src/index";

test("workspace memory indexes captured reads and research once, supports paging and keeps history workspace-scoped", async () => {
  const store = new Store(":memory:");
  try {
    const reg: Registration = { id: "fixture", product: "companion-mac", profile: "default",
      workspace: "/fixture/source", providers: ["ollama"], hostTools: [] };
    const session = store.createSession(reg, "Memory");
    const { run } = store.start(reg, session.id, "one", {});
    const memory = new WorkspaceMemory(store);
    const reading = { kind: "file" as const, path: "docs/README.md", question: "Onde começa o projeto?",
      source: "read_file", excerpt: "The entry point is src/main.ts." };
    memory.record(reg, run.id, "same-call", reading);
    memory.record(reg, run.id, "same-call", { ...reading, excerpt: "Must never replace the snapshot." });
    memory.record(reg, run.id, "web-call", { kind: "web", question: "Como funciona o parser?",
      query: "parser reference", source: "OpenAI Web Search", excerpt: "https://example.org/parser" });
    const first = memory.list(reg, { limit: 1 });
    assert.equal(first.items[0]?.kind, "web");
    assert.ok(first.next);
    const second = memory.list(reg, { before: first.next! });
    assert.equal(second.next, null);
    assert.equal(second.items.length, 1);
    const id = second.items[0]!.id;
    assert.equal(memory.get(reg, id)?.answer, null);
    assert.equal(memory.get(reg, id)?.excerpt, reading.excerpt);
    memory.complete(reg, run.id, "Comece em src/main.ts. Consulte também a documentação.");
    assert.match(memory.get(reg, id)?.answer ?? "", /src\/main\.ts/);

    const other = { ...reg, workspace: "/fixture/other" };
    assert.deepEqual(memory.list(other, {}), { items: [], next: null });
    assert.equal(memory.get(other, id), null);
    const recall = createWorkspaceMemoryTool({
      list: query => memory.list(reg, query), get: value => memory.get(reg, value),
      recordHostedSearch: () => assert.fail("Read-only lookup"),
    });
    const found = await recall.invoke({ query: "começa", kind: "file", path: reading.path });
    assert.ok("items" in found);
    assert.equal(found.items?.[0]?.id, id);
    const record = await recall.invoke({ id, view: "source" });
    assert.ok("excerpt" in record);
    assert.equal(record.excerpt, reading.excerpt);
    assert.equal(record.historical, true);
  } finally { store.close(); }
});

test("file memory analyzes each receipt in isolation and persists an answer per receipt", async () => {
  const store = new Store(":memory:");
  try {
    const reg: Registration = { id: "fixture", product: "companion-mac", profile: "default",
      workspace: "/fixture/source", providers: ["ollama"], hostTools: [] };
    const session = store.createSession(reg, "Memory");
    const { run } = store.start(reg, session.id, "one", {});
    const memory = new WorkspaceMemory(store);
    const question = "What part of the architecture does this explain?";
    const reading = { kind: "file" as const, question, source: "read_file" };
    memory.record(reg, run.id, "ui", { ...reading, path: "ui.ts", excerpt: "UI_SENTINEL" });
    memory.record(reg, run.id, "storage", { ...reading, path: "storage.ts", excerpt: "STORAGE_SENTINEL" });
    memory.complete(reg, run.id, "Shared architecture");
    const calls: unknown[] = [];
    const queue = queueFileMemoryAnalysis({
      pending: () => memory.unansweredFileReads(reg, run.id),
      claim: id => memory.claimFileRead(reg, run.id, id),
      save: (id, answer) => memory.completeFileRead(reg, run.id, id, answer),
    }, async messages => {
      assert.equal(messages.length, 2);
      const payload = JSON.parse(messages[1]!.text);
      calls.push(payload);
      const ui = payload.excerpt === "UI_SENTINEL";
      return { sourceQuestion: ui ? "Which UI is rendered here?" : "What does this module store?",
        answer: ui ? "Renders the interface." : "Stores the data.",
        documentContext: ui ? "Interface entry point." : "Persistence module." };
    }, new AbortController().signal);
    queue.wake();
    await queue.close();
    assert.deepEqual(calls, [
      { task: question, path: "ui.ts", readingQuestion: null, savedDocumentContext: null, excerpt: "UI_SENTINEL", partial: false },
      { task: question, path: "storage.ts", readingQuestion: null, savedDocumentContext: null, excerpt: "STORAGE_SENTINEL", partial: false },
    ]);

    const answers = memory.list(reg, {}).items.map(({ id, path }) => [path, memory.get(reg, id)?.sourceAnswer]);
    assert.deepEqual(answers, [["storage.ts", "Stores the data."], ["ui.ts", "Renders the interface."]]);
    const id = memory.list(reg, { path: "ui.ts" }).items[0]!.id;
    const other = { ...reg, workspace: "/fixture/other" };
    assert.equal(memory.get(other, id), null);
    assert.equal(memory.claimFileRead(other, run.id, id), false);
    assert.equal(memory.claimFileRead(reg, run.id, id), false);
    assert.deepEqual(memory.unansweredFileReads(reg, run.id), []);
    assert.equal(memory.get(reg, id)?.answer, "Shared architecture");
    assert.equal(memory.get(reg, id)?.sourceQuestion, "Which UI is rendered here?");
    assert.equal(memory.get(reg, id)?.documentContext, "Interface entry point.");
    assert.equal(memory.list(reg, { query: "rendered" }).items[0]?.id, id);
    memory.record(reg, run.id, "ui-followup", { ...reading, path: "ui.ts",
      sourceQuestion: "Which views does this entry point construct?", excerpt: "FOLLOWUP_SENTINEL" });
    assert.equal(memory.unansweredFileReads(reg, run.id)[0]?.documentContext, "Interface entry point.");
    assert.equal(memory.unansweredFileReads(reg, run.id)[0]?.sourceQuestion, "Which views does this entry point construct?");
  } finally { store.close(); }
});

test("memory deletion removes associated answers, preserves other workspaces and protects active runs", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "companion-memory-delete-"));
  const store = new Store(path.join(directory, "metadata.sqlite"));
  const service = new AgentService(store, directory);
  try {
    const reg: Registration = { id: "fixture", product: "companion-mac", profile: "default",
      workspace: path.join(directory, "project"), providers: ["ollama"], hostTools: [] };
    const other = { ...reg, id: "other", workspace: path.join(directory, "other") };
    const session = store.createSession(reg, "Save memory");
    const { run } = store.start(reg, session.id, "one", {});
    const secondSession = store.createSession(other, "Other workspace");
    const otherRun = store.start(other, secondSession.id, "one", {}).run;
    const memory = new WorkspaceMemory(store);
    const reading = { kind: "file" as const, path: "docs/README.md", question: "Onde começa?", source: "read_file", excerpt: "Start here." };
    memory.record(reg, run.id, "file", reading);
    memory.record(reg, run.id, "web", { kind: "web", question: "Qual a documentação?",
      query: "example", source: "SearXNG", excerpt: "https://example.org" });
    memory.record(other, otherRun.id, "file", reading);
    const list = await service.dispatch(reg, "workspace.memory.list", { kind: "file" }, "fixture") as WorkspaceMemoryPage;
    const id = list.items[0]!.id;
    assert.equal(memory.claimFileRead(reg, run.id, id), true);
    memory.completeFileRead(reg, run.id, id, { answer: "Comece pela introdução." });
    memory.complete(reg, run.id, "Resposta conjunta.");
    memory.complete(other, otherRun.id, "Resposta em outra pasta.");
    await assert.rejects(service.dispatch(reg, "workspace.memory.clear", {}, "fixture"), /Conclua ou cancele/);
    store.updateRun(reg, run.id, "completed");
    store.updateRun(other, otherRun.id, "completed");
    assert.deepEqual(await service.dispatch(other, "workspace.memory.delete", { id }, "fixture"), { deleted: 0 });
    await assert.rejects(service.dispatch({ ...reg, product: "companion-vscode" }, "workspace.memory.clear", {}, "fixture"), /desktop workspace/);
    assert.deepEqual(await service.dispatch(reg, "workspace.memory.delete", { id }, "fixture"), { deleted: 1 });
    assert.equal(memory.get(reg, id), null);
    assert.equal(memory.claimFileRead(reg, run.id, id), false);
    assert.equal(store.db.prepare("SELECT 1 FROM workspace_memory_source_answers WHERE id=?").get(id), undefined);
    const [remaining] = memory.list(reg, {}).items;
    assert.equal(memory.get(reg, remaining!.id)?.answer, "Resposta conjunta.");
    assert.deepEqual(await service.dispatch(reg, "workspace.memory.clear", {}, "fixture"), { deleted: 1 });
    assert.deepEqual(await service.dispatch(reg, "workspace.memory.clear", {}, "fixture"), { deleted: 0 });
    assert.deepEqual(memory.list(reg, {}), { items: [], next: null });
    assert.equal(store.db.prepare("SELECT 1 FROM workspace_memory_answers WHERE run=?").get(run.id), undefined);
    assert.equal(memory.list(other, {}).items.length, 1);
    assert.equal(store.run(reg, run.id).state, "completed");
  } finally {
    await service.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("relevant memory beats recency, reuses exact answers, and distinguishes a changed source", async () => {
  const directory = await mkdtemp(path.join(tmpdir(), "companion-memory-reuse-"));
  const store = new Store(":memory:");
  try {
    const reg = { id: "desktop", profile: "fixture", product: "companion-mac" as const, workspace: directory, providers: [], hostTools: [] };
    const memory = new WorkspaceMemory(store);
    const run = store.start(reg, store.createSession(reg, "Files").id, "memory-reuse", {}).run;
    const relative = "architecture.md";
    const file = path.join(directory, relative);
    const excerpt = "A captura usa ARKit e exporta o scan para o Mac.";
    await writeFile(file, excerpt);
    const captured = (await readableFileVersion(file))!;
    const source = { kind: "file" as const, path: relative, source: "read_file", excerpt, fileVersion: captured };
    const reading = { ...source, question: "Explique a arquitetura", sourceQuestion: "Como o ARKit exporta o scan?" };
    const first = memory.record(reg, run.id, "first", reading)!;
    memory.claimFileRead(reg, run.id, first);
    memory.completeFileRead(reg, run.id, first, { answer: "Exporta para o Mac.", sourceQuestion: reading.sourceQuestion });
    const duplicate = memory.record(reg, run.id, "duplicate", reading)!;
    assert.equal(memory.reuseAnswer(reg, run.id, duplicate), true);
    const distinct = memory.record(reg, run.id, "different", { ...reading, sourceQuestion: "Onde os scans são salvos?" })!;
    assert.equal(memory.reuseAnswer(reg, run.id, distinct), false);
    for (let i = 0; i < 8; i++) memory.record(reg, run.id, `unrelated-${i}`, {
      ...source, path: `news-${i}.md`, question: "Previsão para o tempo",
    });
    assert.equal(memory.match(reg, "Arquitetura da exportação ARKit", "Como funciona architecture.md?")[0]?.path, relative);
    assert.deepEqual(memory.match({ ...reg, workspace: path.join(directory, "other") }, "architecture.md", "ARKit"), []);
    const tool = createWorkspaceMemoryTool({
      list: query => memory.list(reg, query), get: id => memory.get(reg, id), recordHostedSearch: () => {},
      isCurrent: async record => !!record.path && memory.version(reg, record.id) === await readableFileVersion(path.join(directory, record.path)),
    });
    assert.equal((await tool.invoke({ id: first, view: "source_answer" }) as { current?: boolean }).current, true);
    await writeFile(file, "O arquivo foi alterado.");
    assert.equal((await tool.invoke({ id: first })).historical, true);
    memory.enqueue(reg, run.id, distinct);
    assert.equal(memory.list(reg, {}).analysisPending, 1);
    memory.recoverAnalyses();
    assert.equal(memory.get(reg, distinct)?.analysisStatus, "unavailable");
  } finally {
    store.close();
    await rm(directory, { recursive: true, force: true });
  }
});
