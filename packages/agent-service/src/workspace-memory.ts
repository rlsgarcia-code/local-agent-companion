import { contentHash } from "../../contracts/src/identity";
import type { Registration } from "../../contracts/src/index";
import type {
  WorkspaceMemoryEntry, WorkspaceMemoryItem, WorkspaceMemoryKind, WorkspaceMemoryPage, WorkspaceMemoryQuery,
} from "../../contracts/src/workspace-memory";
import { namespace } from "./security";
import type { Store } from "./store";

const fields = "id, run AS runId, kind, path, question, query, source, created AS createdAt";

export class WorkspaceMemory {
  constructor(private readonly store: Store) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS workspace_memory (
        id TEXT PRIMARY KEY, namespace TEXT NOT NULL, run TEXT NOT NULL REFERENCES runs(id),
        kind TEXT NOT NULL, path TEXT, question TEXT NOT NULL, query TEXT, source TEXT NOT NULL,
        created INTEGER NOT NULL, excerpt TEXT NOT NULL, truncated INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS workspace_memory_recent ON workspace_memory(namespace, kind);
      CREATE INDEX IF NOT EXISTS workspace_memory_path ON workspace_memory(namespace, path);
      CREATE TABLE IF NOT EXISTS workspace_memory_answers (
        run TEXT PRIMARY KEY REFERENCES runs(id), answer TEXT NOT NULL
      );
    `);
  }

  record(reg: Registration, run: string, key: string, record: {
    kind: WorkspaceMemoryKind; path?: string; question: string; query?: string; source: string; excerpt: string;
  }): void {
    if (!reg.workspace || reg.product !== "companion-mac") return;
    const scope = namespace(reg);
    this.store.db.prepare(`INSERT INTO workspace_memory
      (id, namespace, run, kind, path, question, query, source, created, excerpt, truncated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .run(contentHash({ scope, run, key }), scope, run, record.kind, record.path ?? null,
        record.question.slice(0, 8000), record.query?.slice(0, 2048) ?? null, record.source, Date.now(),
        record.excerpt.slice(0, 24_000), Number(record.excerpt.length > 24_000));
  }

  complete(reg: Registration, run: string, answer: string): void {
    this.store.db.prepare(`INSERT INTO workspace_memory_answers (run, answer)
      SELECT ?, ? WHERE EXISTS(SELECT 1 FROM workspace_memory WHERE namespace=? AND run=?)
      ON CONFLICT(run) DO NOTHING`).run(run, answer.slice(0, 64_000), namespace(reg), run);
  }

  list(reg: Registration, query: WorkspaceMemoryQuery): WorkspaceMemoryPage {
    if (!reg.workspace || reg.product !== "companion-mac") return { items: [], next: null };
    const clauses = ["namespace = ?"];
    const parameters: (number | string)[] = [namespace(reg)];
    if (query.kind) { clauses.push("kind = ?"); parameters.push(query.kind); }
    if (query.path !== undefined) { clauses.push("path = ?"); parameters.push(query.path); }
    if (query.before !== undefined) { clauses.push("rowid < ?"); parameters.push(query.before); }
    if (query.query) {
      for (const term of query.query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 10)) {
        clauses.push("instr(lower(coalesce(path, '') || ' ' || question || ' ' || coalesce(query, '')), ?) > 0");
        parameters.push(term);
      }
    }
    const limit = query.limit ?? 40;
    const records = this.store.db.prepare(`SELECT rowid AS cursor, ${fields}
      FROM workspace_memory WHERE ${clauses.join(" AND ")} ORDER BY rowid DESC LIMIT ?`)
      .all(...parameters, limit + 1) as (WorkspaceMemoryItem & { cursor: number })[];
    const items = records.slice(0, limit);
    return { items: items.map(({ cursor: _cursor, ...item }) => item),
      next: records.length > limit ? items.at(-1)!.cursor : null };
  }

  get(reg: Registration, id: string): WorkspaceMemoryEntry | null {
    if (!reg.workspace || reg.product !== "companion-mac") return null;
    const record = this.store.db.prepare(`SELECT ${fields}, excerpt, truncated,
      (SELECT answer FROM workspace_memory_answers a WHERE a.run = workspace_memory.run) AS answer
      FROM workspace_memory WHERE namespace=? AND id=?`)
      .get(namespace(reg), id) as (Omit<WorkspaceMemoryEntry, "truncated"> & { truncated: number }) | undefined;
    return record ? { ...record, truncated: Boolean(record.truncated) } : null;
  }
}
