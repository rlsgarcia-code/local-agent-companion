import assert from "node:assert/strict";
import { isToolMessage } from "@langchain/core/messages";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { AgentService } from "../packages/agent-service/src/service";
import { Store } from "../packages/agent-service/src/store";
import { deepReadingRange, WorkspaceMemory } from "../packages/agent-service/src/workspace-memory";
import { queueFileMemoryAnalysis, createWorkspaceMemoryTool, projectMemoryCandidate } from "../packages/agent-core/src/workspace-memory";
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

test("Deep read receipts expose the SDK's delivered line window to the next agent and exact recall", async () => {
  const dir = await mkdtemp(path.join(tmpdir(), "read-window-"));
  const store = new Store(":memory:");
  try {
    const reg: Registration = { id: "pages", product: "companion-mac", profile: "fixture",
      workspace: dir, providers: ["ollama"], hostTools: [] };
    const run = store.start(reg, store.createSession(reg, "Paging").id, "reading", {}).run;
    const memory = new WorkspaceMemory(store);
    const { FilesystemBackend, createFilesystemMiddleware } = await import("deepagents");
    const backend = new FilesystemBackend({ rootDir: dir, virtualMode: true });
    const tools = createFilesystemMiddleware({ backend }).tools!;
    const read = tools.find(t => t.name === "read_file")!;
    const recall = createWorkspaceMemoryTool({
      get: id => memory.get(reg, id), list: input => memory.list(reg, input),
      recordHostedSearch: () => assert.fail(), isCurrent: async () => true,
    });
    const lines = ["primeira", "", "@@ lines 1-1 of 1 @@", "última"];
    await writeFile(path.join(dir, "page.txt"), lines.join("\n") + "\n");
    const ambiguous = await read.invoke({ type: "tool_call", name: "read_file", id: "blank",
      args: { file_path: "/page.txt", offset: 0, limit: 2 } });
    assert.ok(isToolMessage(ambiguous));
    // The SDK drops the terminal blank line of this page. Don't guess coverage.
    assert.equal(deepReadingRange(ambiguous.content, 0, 2), undefined);
    for (const [offset, limit, end] of [[0, 1, 1], [1, 2, 3], [3, 8, 4], [0, 100, 4]] as const) {
      const id = "receipt-" + offset + "-" + limit;
      const result = await read.invoke({ type: "tool_call", name: "read_file", id,
        args: { file_path: "/page.txt", offset, limit } });
      assert.ok(isToolMessage(result));
      const range = deepReadingRange(result.content, offset, limit);
      assert.deepEqual(range, { unit:"lines", start:offset, end, total:4 });
      const key = memory.record(reg, run.id, id, { kind:"file", path:"page.txt", question:"Read the file",
        source:"read_file", excerpt:result.text, range })!;
      const candidate = projectMemoryCandidate(memory.get(reg, key)!);
      assert.deepEqual(candidate.range, range);
      assert.equal(candidate.truncated, false);
      const raw = await recall.invoke({ id:key, view:"source" });
      assert.ok("excerpt" in raw);
      assert.equal(raw.excerpt, result.text);
      assert.equal(raw.coverage, end === 4 && offset === 0 ? "whole_file" : "partial");
    }
  } finally { store.close(); await rm(dir, { recursive:true, force:true }); }
});

test("only complete SDK windows describe line coverage and never authorize incomplete raw evidence", async () => {
  const block = (text: string) => ({ type:"text", text });
  const head = "@@ lines 2-3 of 4 | next offset 3 @@\n";
  const body = head + "two\nthree";
  for (const sample of [
    body, [block("warning\n" + body)], [block(body),block(body)], [{ type:"image", text:body }],
    [block(head)], [block(head+"only one")], [block(body+"\nextra")], [block(body.replace("next offset 3","next offset 4"))],
    [block(body.replace(" of 4"," of 2"))], [block(body.replace(" of 4"," of 3"))],
    [block(body.replace(" of 4"," of 9999999999999999999"))], [block(body.replace(" | next offset 3",""))],
    [block("@@ lines 2-2 of 2 | truncated mid-line | 3 of 9 chars @@\nabc")],
  ]) assert.equal(deepReadingRange(sample,1,2), undefined);
  assert.equal(deepReadingRange([block(body)],0,2),undefined);
  assert.equal(deepReadingRange([block(body)],1,1),undefined);
  assert.equal(deepReadingRange([block(body)],1,-1),undefined);
  assert.deepEqual(deepReadingRange([block("@@ lines 1-1 of 1 @@\nlast")],undefined,undefined),
    { start:0, end:1, total:1, unit:"lines" });

  const store = new Store(":memory:");
  try {
    const reg: Registration = { id:"clip", product:"companion-mac", profile:"fixture",
      workspace:"/test/clip", providers:["ollama"], hostTools:[] };
    const run = store.start(reg,store.createSession(reg,"clip").id,"clip",{}).run;
    const memory = new WorkspaceMemory(store);
    const recall = createWorkspaceMemoryTool({
      list: query => memory.list(reg, query), get: key => memory.get(reg,key),
      recordHostedSearch: () => assert.fail(), isCurrent: async () => false,
    });
    for (const length of [10_000,10_001,24_001]) {
      const id = memory.record(reg,run.id,String(length),{ kind:"file", source:"read_file", question:"Check",
        path:"page.md", excerpt:"x".repeat(length), range:{start:0,end:length,total:length,unit:"utf16"} })!;
      const raw = await recall.invoke({id,view:"source"});
      assert.ok("excerpt" in raw);
      assert.equal(raw.excerpt?.length,10_000);
      assert.equal(raw.truncated,length>10_000);
      assert.equal(raw.coverage,length>10_000?"partial":"whole_file");
      assert.equal(raw.historical,true);
      const candidate = projectMemoryCandidate(memory.get(reg,id)!);
      assert.equal(candidate.truncated,length>24_000);
    }
  } finally { store.close(); }
});

test("bounded source pages reconstruct the same reading across a Unicode boundary and recheck each page", async () => {
  const store = new Store(":memory:");
  try {
    const reg: Registration = { id: "pages", product: "companion-mac", profile: "default",
      workspace: "/fixture/page", providers: ["ollama"], hostTools: [] };
    const run = store.start(reg, store.createSession(reg, "Pages").id, "pages", {}).run;
    const memory = new WorkspaceMemory(store);
    const text = "a".repeat(9_999) + "🪁" + "b".repeat(9_998) + "🚪fim";
    const range = { start: 40, end: 60, total: 85, unit: "lines" as const };
    const id = memory.record(reg, run.id, "unicode", { kind: "file", path: "data.md",
      question: "Check", source: "read_file", excerpt: text, range })!;
    let valid = true, observed = 0, validations = 0;
    const recall = createWorkspaceMemoryTool({
      list: input => memory.list(reg, input), get: key => memory.get(reg, key), recordHostedSearch: () => assert.fail(),
      isCurrent: async () => { validations++; return valid; },
    }, () => observed++);
    const page = (sourceOffset?: number) => recall.invoke({ id, view: "source", sourceOffset });
    const a = await page();
    assert.ok("excerpt" in a);
    assert.equal(a.current, true);
    assert.deepEqual(a.sourceWindow, { start: 0, end: 9_999, total: text.length, unit: "utf16" });
    assert.equal(a.nextSourceOffset, 9_999);
    assert.equal(a.truncated, true);
    assert.equal(a.storageTruncated, false);
    assert.equal(a.coverage, "partial");
    valid = false;
    const b = await page(a.nextSourceOffset);
    assert.ok("excerpt" in b);
    assert.equal(b.historical, true);
    assert.ok(b.excerpt?.startsWith("🪁"));
    assert.equal(b.excerpt?.length, 10_000);
    assert.equal(b.nextSourceOffset, 19_999);
    const c = await page(b.nextSourceOffset);
    assert.ok("excerpt" in c);
    assert.equal(c.excerpt, "🚪fim");
    assert.equal(c.coverage, "partial");
    assert.equal(c.truncated, true);
    assert.equal(c.nextSourceOffset, undefined);
    assert.equal(c.storageTruncated, false);
    assert.equal([a,b,c].map(x => x.excerpt).join(""), text);
    assert.equal(memory.get(reg, id)?.excerpt, text);
    assert.deepEqual(c.range, range);
    const other = createWorkspaceMemoryTool({
      list: () => assert.fail(), get: key => memory.get({ ...reg, workspace: "/fixture/other" }, key),
      recordHostedSearch: () => assert.fail(), isCurrent: async () => assert.fail(),
    });
    assert.deepEqual(await other.invoke({ id, view: "source", sourceOffset: 9_999 }), { found: false });
    valid = true;
    assert.equal(observed, 1);
    assert.equal(validations, 3);
    for (const offset of [10_000, text.length, 23_400]) assert.ok("error" in await page(offset));
    assert.ok("error" in await recall.invoke({ view: "source", sourceOffset: 2 }));
    assert.ok("error" in await recall.invoke({ id, view: "round_context", sourceOffset: 2 }));
    assert.ok("error" in await recall.invoke({ id, sourceOffset: 0 }));
    for (const offset of [-2, 1.5, 24_001]) await assert.rejects(page(offset));
    assert.equal(validations, 3);
    assert.equal(observed, 1);
    store.updateRun(reg, run.id, "completed");
    assert.equal(memory.remove(reg, id).deleted, 1);
    assert.deepEqual(await page(9_999), { found: false });
    assert.equal(observed, 1);
  } finally { store.close(); }
});

test("a truncated save cannot page into the original, and web evidence remains historical", async () => {
  const store = new Store(":memory:");
  try {
    const reg: Registration = { id: "samples", product: "companion-mac", profile: "default",
      workspace: "/fixture/samples", providers: ["ollama"], hostTools: [] };
    const run = store.start(reg, store.createSession(reg, "Samples").id, "samples", {}).run;
    const memory = new WorkspaceMemory(store);
    const recall = createWorkspaceMemoryTool({
      get: id => memory.get(reg, id), list: input => memory.list(reg, input),
      recordHostedSearch: () => assert.fail(), isCurrent: async () => assert.fail("Web evidence has no file version"),
    }, () => assert.fail("Historical data cannot prove currentness"));
    const id = memory.record(reg, run.id, "web", { kind: "web", question: "Compare", source: "offline",
      excerpt: "a".repeat(10_000) + "b".repeat(10_000) + "c".repeat(4000) + "outside" })!;
    const first = await recall.invoke({ id });
    assert.ok("excerpt" in first);
    assert.equal(first.nextSourceOffset, 10_000);
    const b = await recall.invoke({ id, view: "source", sourceOffset: first.nextSourceOffset });
    assert.ok("excerpt" in b);
    const c = await recall.invoke({ id, view: "source", sourceOffset: b.nextSourceOffset });
    assert.ok("excerpt" in c);
    assert.equal(c.truncated, true);
    assert.equal(c.historical, true);
    assert.equal(c.storageTruncated, true);
    assert.equal(c.excerpt, "c".repeat(4000));
    assert.equal(c.nextSourceOffset, undefined);
    assert.deepEqual(c.sourceWindow, { start: 20_000, end: 24_000, total: 24_000, unit: "utf16" });
    assert.equal(b.excerpt, "b".repeat(10_000));
    assert.equal(b.nextSourceOffset, 20_000);
    const answer = await recall.invoke({id, view: "round_answer"});
    assert.ok(!("excerpt" in answer) && !("sourceWindow" in answer));
    const invalid = await recall.invoke({id, view:"source", sourceOffset:24_000});
    assert.ok("error" in invalid && !JSON.stringify(invalid).includes("outside"));
  } finally { store.close(); }
});
