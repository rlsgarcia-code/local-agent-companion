import assert from "node:assert/strict";
import test from "node:test";
import { Store } from "../packages/agent-service/src/store";
import { WorkspaceMemory } from "../packages/agent-service/src/workspace-memory";
import { createWorkspaceMemoryTool } from "../packages/agent-core/src/workspace-memory";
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
    const record = await recall.invoke({ id });
    assert.ok("excerpt" in record);
    assert.equal(record.excerpt, reading.excerpt);
    assert.equal(record.historical, true);
  } finally { store.close(); }
});
