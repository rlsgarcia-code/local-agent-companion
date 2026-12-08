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
      CREATE TABLE IF NOT EXISTS workspace_memory_source_answers (
        id TEXT PRIMARY KEY REFERENCES workspace_memory(id), answer TEXT
      );
      CREATE TABLE IF NOT EXISTS workspace_memory_answers (
        run TEXT PRIMARY KEY REFERENCES runs(id), answer TEXT NOT NULL
      );
    `);
  }

  record(reg: Registration, run: string, key: string, record: {
    kind: WorkspaceMemoryKind; path?: string; question: string; query?: string; source: string; excerpt: string;
  }): string | undefined {
    if (!reg.workspace || reg.product !== "companion-mac") return;
    const scope = namespace(reg);
    const id = contentHash({ scope, run, key });
    this.store.db.prepare(`INSERT INTO workspace_memory
      (id, namespace, run, kind, path, question, query, source, created, excerpt, truncated)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .run(id, scope, run, record.kind, record.path ?? null,
        record.question.slice(0, 8000), record.query?.slice(0, 2048) ?? null, record.source, Date.now(),
        record.excerpt.slice(0, 24_000), Number(record.excerpt.length > 24_000));
    return id;
  }

  unansweredFileReads(reg: Registration, run: string): Pick<WorkspaceMemoryEntry, "id" | "question" | "excerpt" | "truncated">[] {
    return this.store.db.prepare(`SELECT id, question, excerpt, truncated
      FROM workspace_memory m WHERE namespace=? AND run=? AND kind='file' AND length(trim(excerpt))>0
      AND NOT EXISTS(SELECT 1 FROM workspace_memory_source_answers a WHERE a.id=m.id) ORDER BY m.rowid`)
      .all(namespace(reg), run).map(row => {
        const { truncated, ...entry } = row as { id: string; question: string; excerpt: string; truncated: number };
        return { ...entry, truncated: Boolean(truncated) };
      });
  }

  claimFileRead(reg: Registration, run: string, id: string): boolean {
    // An interrupted call may have already reached the provider.
    return this.store.db.prepare(`INSERT INTO workspace_memory_source_answers (id)
      SELECT id FROM workspace_memory WHERE namespace=? AND run=? AND id=? AND kind='file'
      ON CONFLICT(id) DO NOTHING`).run(namespace(reg), run, id).changes === 1;
  }

  completeFileRead(reg: Registration, run: string, id: string, answer: string): boolean {
    return this.store.db.prepare(`UPDATE workspace_memory_source_answers SET answer=? WHERE id=?
      AND answer IS NULL AND EXISTS(SELECT 1 FROM workspace_memory WHERE namespace=? AND run=? AND id=?)`)
      .run(answer.slice(0, 6000), id, namespace(reg), run, id).changes > 0;
  }

  complete(reg: Registration, run: string, answer: string): void {
    this.store.db.prepare(`INSERT INTO workspace_memory_answers (run, answer)
      SELECT ?, ? WHERE EXISTS(SELECT 1 FROM workspace_memory WHERE namespace=? AND run=?)
      ON CONFLICT(run) DO NOTHING`).run(run, answer.slice(0, 64_000), namespace(reg), run);
  }

  remove(reg: Registration, id?: string): { deleted: number } {
    if (!reg.workspace || reg.product !== "companion-mac") return { deleted: 0 };
    const scope = namespace(reg);
    const target = id === undefined ? "namespace=?" : "namespace=? AND id=?";
    const args = id === undefined ? [scope] : [scope, id];
    return this.store.db.transaction(() => {
      this.store.db.prepare(`DELETE FROM workspace_memory_source_answers
        WHERE id IN (SELECT id FROM workspace_memory WHERE ${target})`).run(...args);
      const { changes } = this.store.db.prepare(`DELETE FROM workspace_memory WHERE ${target}`).run(...args);
      this.store.db.prepare(`DELETE FROM workspace_memory_answers AS a
        WHERE a.run IN (SELECT id FROM runs WHERE namespace=?)
        AND NOT EXISTS (SELECT 1 FROM workspace_memory m WHERE m.run=a.run)`).run(scope);
      return { deleted: changes };
    })();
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
      EXISTS(SELECT 1 FROM runs r WHERE r.id=workspace_memory.run AND r.state IN ('running', 'awaiting_input', 'awaiting_approval', 'awaiting_host', 'awaiting_credentials', 'awaiting_reconciliation')) AS runInProgress,
      (SELECT answer FROM workspace_memory_answers a WHERE a.run = workspace_memory.run) AS answer,
      (SELECT answer FROM workspace_memory_source_answers a WHERE a.id = workspace_memory.id) AS sourceAnswer
      FROM workspace_memory WHERE namespace=? AND id=?`)
      .get(namespace(reg), id) as (Omit<WorkspaceMemoryEntry, "truncated" | "runInProgress"> & { truncated: number; runInProgress: number }) | undefined;
    return record ? { ...record, truncated: Boolean(record.truncated), runInProgress: Boolean(record.runInProgress) } : null;
  }
}
