import { contentHash } from "../../contracts/src/identity";
import type { Registration } from "../../contracts/src/index";
import type {
  WorkspaceMemoryEntry, WorkspaceMemoryItem, WorkspaceMemoryKind, WorkspaceMemoryPage, WorkspaceMemoryQuery, WorkspaceMemoryRange,
} from "../../contracts/src/workspace-memory";
import { namespace } from "./security";
import type { Store } from "./store";

const documentContext = `(SELECT a.document_context FROM workspace_memory m
  JOIN workspace_memory_source_answers a ON a.id=m.id
  WHERE m.namespace=workspace_memory.namespace AND m.kind='file' AND m.path=workspace_memory.path
  AND a.document_context IS NOT NULL ORDER BY m.rowid DESC LIMIT 1)`;
const fields = `id, run AS runId, kind, path, question, query, source, created AS createdAt,
  coalesce((SELECT a.source_question FROM workspace_memory_source_answers a WHERE a.id=workspace_memory.id),
    reading_question) AS sourceQuestion,
  (SELECT coalesce(a.analysis_status, CASE WHEN a.answer IS NULL THEN 'unavailable' ELSE 'ready' END)
    FROM workspace_memory_source_answers a WHERE a.id=workspace_memory.id) AS analysisStatus`;

// Deep's text reader emits a one-based, inclusive page header ahead of
// the body. Match only the installed SDK's single-block, complete-line form.
// File text is untrusted: never scan it for headers or infer currentness here.
export function deepReadingRange(content: unknown, offset: unknown, limit: unknown): WorkspaceMemoryRange | undefined {
  if (!Array.isArray(content) || content.length !== 1 || content[0]?.type !== "text") return;
  const text: unknown = content[0].text;
  if (typeof text !== "string") return;
  const header = /^@@ lines ([1-9]\d*)-([1-9]\d*) of ([1-9]\d*)(?: \| next offset ([1-9]\d*))? @@\n/.exec(text);
  if (!header) return;
  const start = Number(header[1]) - 1;
  const end = Number(header[2]);
  const total = Number(header[3]);
  const size = limit === undefined ? 100 : limit;
  if (![start, end, total].every(Number.isSafeInteger) || start !== (offset === undefined ? 0 : offset) ||
      typeof size !== "number" || !Number.isSafeInteger(size) || size < 1 ||
      start >= end || end > total || end - start > size ||
      (end < total ? header[4] !== String(end) : header[4] !== undefined)) return;
  const body = text.slice(header[0].length);
  // The formatter removes a final newline. Retain uncertainty on any
  // discrepancy (clipping, additional notices or a different SDK format).
  if (!body || (body.match(/\n/g)?.length ?? 0) + 1 !== end - start) return;
  return { start, end, total, unit: "lines" };
}

function searchWords(value: string): string[] {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];
}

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
    const readings = this.store.db.pragma("table_info(workspace_memory)") as { name: string }[];
    if (!readings.some(({ name }) => name === "reading_question"))
      this.store.db.exec("ALTER TABLE workspace_memory ADD COLUMN reading_question TEXT");
    if (!readings.some(({ name }) => name === "file_version"))
      this.store.db.exec("ALTER TABLE workspace_memory ADD COLUMN file_version TEXT");
    if (!readings.some(({ name }) => name === "reading_range"))
      this.store.db.exec("ALTER TABLE workspace_memory ADD COLUMN reading_range TEXT");
    const answers = this.store.db.pragma("table_info(workspace_memory_source_answers)") as { name: string }[];
    if (!answers.some(({ name }) => name === "source_question"))
      this.store.db.exec("ALTER TABLE workspace_memory_source_answers ADD COLUMN source_question TEXT");
    if (!answers.some(({ name }) => name === "document_context"))
      this.store.db.exec("ALTER TABLE workspace_memory_source_answers ADD COLUMN document_context TEXT");
    if (!answers.some(({ name }) => name === "analysis_status"))
      this.store.db.exec("ALTER TABLE workspace_memory_source_answers ADD COLUMN analysis_status TEXT");
  }

  record(reg: Registration, run: string, key: string, record: {
    kind: WorkspaceMemoryKind; path?: string; question: string; sourceQuestion?: string; query?: string; source: string; excerpt: string; fileVersion?: string; range?: WorkspaceMemoryRange;
  }): string | undefined {
    if (!reg.workspace || reg.product !== "companion-mac") return;
    const scope = namespace(reg);
    const id = contentHash({ scope, run, key });
    this.store.db.prepare(`INSERT INTO workspace_memory
      (id, namespace, run, kind, path, question, query, source, created, excerpt, truncated, reading_question, file_version, reading_range)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO NOTHING`)
      .run(id, scope, run, record.kind, record.path ?? null,
        record.question.slice(0, 8000), record.query?.slice(0, 2048) ?? null, record.source, Date.now(),
        record.excerpt.slice(0, 24_000), Number(record.excerpt.length > 24_000), record.sourceQuestion?.trim().slice(0, 600) || null,
        record.fileVersion ?? null, record.range ? JSON.stringify(record.range) : null);
    return id;
  }

  version(reg: Registration, id: string): string | null {
    const row = this.store.db.prepare("SELECT file_version AS value FROM workspace_memory WHERE namespace=? AND id=? AND kind='file'")
      .get(namespace(reg), id) as { value: string | null } | undefined;
    return row?.value ?? null;
  }

  match(reg: Registration, objective: string, request: string): WorkspaceMemoryEntry[] {
    if (!reg.workspace || reg.product !== "companion-mac") return [];
    const input = `${request.slice(0, 2000)} ${objective.slice(0, 1000)}`;
    const terms = [...new Set(searchWords(input))].slice(0, 40);
    if (!terms.length) return [];
    const rows = this.store.db.prepare(`SELECT m.id, m.path, m.kind, m.question, m.query,
      coalesce(a.source_question,m.reading_question,'') AS sourceQuestion,
      substr(coalesce(a.answer,'') || ' ' || coalesce(a.document_context,''),1,3000) AS summary,
      substr(m.excerpt,1,8000) AS excerpt
      FROM workspace_memory m LEFT JOIN workspace_memory_source_answers a ON a.id=m.id
      WHERE m.namespace=? ORDER BY m.rowid DESC LIMIT 1000`).all(namespace(reg)) as Array<{
        id: string; path: string | null; kind: string; question: string; query: string | null; sourceQuestion: string; summary: string; excerpt: string;
      }>;
    const frequencies = new Map(terms.map(term => [term, 0]));
    const candidates = rows.map(row => {
      const target = new Set(searchWords(row.path || row.query || ""));
      const subject = new Set(searchWords(`${row.sourceQuestion} ${row.summary}`));
      const background = new Set(searchWords(`${row.question} ${row.excerpt}`));
      const matches = terms.filter(term => target.has(term) || subject.has(term) || background.has(term));
      for (const term of matches) frequencies.set(term, frequencies.get(term)! + 1);
      return { row, target, subject, matches };
    });
    const normalizedInput = input.toLowerCase();
    const scored = candidates.flatMap(({ row, target, subject, matches }) => {
      const exactPath = row.path && normalizedInput.includes(row.path.toLowerCase());
      const score = matches.reduce((total, term) =>
        total + (target.has(term) ? 2 : subject.has(term) ? 1.5 : 0.5) * Math.log2(1 + rows.length / frequencies.get(term)!), 0);
      return exactPath || score >= 2 ? [{ row, score: score + (exactPath ? 100 : 0) }] : [];
    }).sort((a, b) => b.score - a.score);
    const sources = new Map<string, Set<string>>();
    const results: WorkspaceMemoryEntry[] = [];
    for (const { row } of scored) {
      const source = row.path ?? row.query ?? row.id;
      const pages = sources.get(source) ?? new Set<string>();
      const evidence = row.kind === "file" ? contentHash(row.excerpt || row.sourceQuestion || row.id) : source;
      if (pages.has(evidence) || pages.size >= 2) continue;
      pages.add(evidence);
      sources.set(source, pages);
      const record = this.get(reg, row.id);
      if (record) results.push(record);
      if (results.length === 6) break;
    }
    return results;
  }

  reuseAnswer(reg: Registration, run: string, id: string): boolean {
    return this.store.db.prepare(`INSERT INTO workspace_memory_source_answers
      (id, answer, source_question, document_context, analysis_status)
      SELECT target.id, a.answer, a.source_question, a.document_context, 'ready'
      FROM workspace_memory target JOIN workspace_memory prior
        ON prior.namespace=target.namespace AND prior.path=target.path
        AND prior.excerpt=target.excerpt AND prior.truncated=0 AND target.truncated=0
      JOIN workspace_memory_source_answers a ON a.id=prior.id
      WHERE target.namespace=? AND target.run=? AND target.id=? AND target.kind='file'
        AND target.reading_question IS NOT NULL AND a.source_question=target.reading_question AND a.answer IS NOT NULL
      ORDER BY prior.rowid DESC LIMIT 1 ON CONFLICT(id) DO NOTHING`).run(namespace(reg), run, id).changes > 0;
  }

  contextForPath(reg: Registration, filePath: string): string | null {
    if (!reg.workspace || reg.product !== "companion-mac") return null;
    const row = this.store.db.prepare(`SELECT a.document_context AS context FROM workspace_memory m
      JOIN workspace_memory_source_answers a ON a.id=m.id
      WHERE m.namespace=? AND m.kind='file' AND m.path=? AND a.document_context IS NOT NULL
      ORDER BY m.rowid DESC LIMIT 1`).get(namespace(reg), filePath) as { context: string } | undefined;
    return row?.context ?? null;
  }

  unansweredFileReads(reg: Registration, run: string): Pick<WorkspaceMemoryEntry, "id" | "question" | "path" | "sourceQuestion" | "documentContext" | "excerpt" | "truncated">[] {
    return (this.store.db.prepare(`SELECT id, question, path, reading_question AS sourceQuestion, excerpt, truncated,
      ${documentContext} AS documentContext FROM workspace_memory
      WHERE namespace=? AND run=? AND kind='file' AND length(trim(excerpt))>0
      AND NOT EXISTS(SELECT 1 FROM workspace_memory_source_answers a WHERE a.id=workspace_memory.id
        AND coalesce(a.analysis_status,'unavailable')<>'pending') ORDER BY rowid`)
      .all(namespace(reg), run) as (Pick<WorkspaceMemoryEntry,
        "id" | "question" | "path" | "sourceQuestion" | "documentContext" | "excerpt"> & { truncated: number })[])
      .map(row => ({ ...row, truncated: Boolean(row.truncated) }));
  }

  claimFileRead(reg: Registration, run: string, id: string): boolean {
    // An interrupted call may have already reached the provider.
    return this.store.db.prepare(`INSERT INTO workspace_memory_source_answers (id, analysis_status)
      SELECT id, 'analyzing' FROM workspace_memory WHERE namespace=? AND run=? AND id=? AND kind='file'
      ON CONFLICT(id) DO UPDATE SET analysis_status='analyzing'
      WHERE analysis_status='pending'`).run(namespace(reg), run, id).changes === 1;
  }

  enqueue(reg: Registration, run: string, id: string): void {
    this.store.db.prepare(`INSERT INTO workspace_memory_source_answers (id, analysis_status)
      SELECT id, 'pending' FROM workspace_memory WHERE namespace=? AND run=? AND id=? AND kind='file' AND length(trim(excerpt)) > 0
      ON CONFLICT(id) DO NOTHING`).run(namespace(reg), run, id);
  }

  finishWithoutAnswer(reg: Registration, run: string, id: string): void {
    this.store.db.prepare(`UPDATE workspace_memory_source_answers SET analysis_status='unavailable'
      WHERE id=? AND answer IS NULL AND EXISTS (SELECT 1 FROM workspace_memory WHERE namespace=? AND run=? AND id=?)`)
      .run(id, namespace(reg), run, id);
  }

  recoverAnalyses(): void {
    this.store.db.prepare(`UPDATE workspace_memory_source_answers SET analysis_status='unavailable'
      WHERE analysis_status IN ('pending','analyzing')`).run();
  }

  completeFileRead(reg: Registration, run: string, id: string, analysis: {
    answer: string; sourceQuestion?: string; documentContext?: string;
  }): boolean {
    return this.store.db.prepare(`UPDATE workspace_memory_source_answers
      SET answer=?, source_question=?, document_context=?, analysis_status='ready' WHERE id=? AND answer IS NULL
      AND EXISTS(SELECT 1 FROM workspace_memory WHERE namespace=? AND run=? AND id=?)`)
      .run(analysis.answer.slice(0, 6000), analysis.sourceQuestion?.slice(0, 600) ?? null,
        analysis.documentContext?.slice(0, 4000) || null, id, namespace(reg), run, id).changes > 0;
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
        clauses.push(`instr(lower(coalesce(path, '') || ' ' || question || ' ' || coalesce(query, '') || ' ' || excerpt || ' ' ||
          coalesce(reading_question, '') || ' ' || coalesce((SELECT a.source_question FROM workspace_memory_source_answers a
            WHERE a.id=workspace_memory.id), '') || ' ' || coalesce((SELECT coalesce(a.answer,'') || ' ' || coalesce(a.document_context,'')
            FROM workspace_memory_source_answers a WHERE a.id=workspace_memory.id), '')), ?) > 0`);
        parameters.push(term);
      }
    }
    const limit = query.limit ?? 40;
    const records = this.store.db.prepare(`SELECT rowid AS cursor, ${fields}
      FROM workspace_memory WHERE ${clauses.join(" AND ")} ORDER BY rowid DESC LIMIT ?`)
      .all(...parameters, limit + 1) as (WorkspaceMemoryItem & { cursor: number })[];
    const items = records.slice(0, limit);
    const { count } = this.store.db.prepare(`SELECT count(*) AS count
      FROM workspace_memory_source_answers a JOIN workspace_memory m ON m.id=a.id
      WHERE m.namespace=? AND a.analysis_status IN ('pending','analyzing')`).get(namespace(reg)) as { count: number };
    return { items: items.map(({ cursor: _cursor, ...item }) => item),
      next: records.length > limit ? items.at(-1)!.cursor : null, ...(count ? { analysisPending: count } : {}) };
  }

  get(reg: Registration, id: string): WorkspaceMemoryEntry | null {
    if (!reg.workspace || reg.product !== "companion-mac") return null;
    const record = this.store.db.prepare(`SELECT ${fields}, excerpt, truncated, ${documentContext} AS documentContext,
      reading_range AS rangeJSON, file_version AS savedVersion,
      EXISTS(SELECT 1 FROM runs r WHERE r.id=workspace_memory.run AND r.state IN ('running', 'awaiting_input', 'awaiting_approval', 'awaiting_host', 'awaiting_credentials', 'awaiting_reconciliation')) AS runInProgress,
      (SELECT answer FROM workspace_memory_answers a WHERE a.run = workspace_memory.run) AS answer,
      (SELECT answer FROM workspace_memory_source_answers a WHERE a.id = workspace_memory.id) AS sourceAnswer
      FROM workspace_memory WHERE namespace=? AND id=?`)
      .get(namespace(reg), id) as (Omit<WorkspaceMemoryEntry, "truncated" | "runInProgress"> & { truncated: number; runInProgress: number; rangeJSON: string | null; savedVersion: string | null }) | undefined;
    if (!record) return null;
    const { rangeJSON, savedVersion, ...data } = record;
    const legacy = data.query?.match(/^Offset (\d+) · (UTF-16|linhas)$/);
    const range = rangeJSON ? JSON.parse(rangeJSON) as WorkspaceMemoryRange : legacy && data.kind === "file"
      ? { start: Number(legacy[1]), end: null, total: null, unit: legacy[2] === "linhas" ? "lines" as const : "utf16" as const } : undefined;
    return { ...data, ...(range ? { range } : {}), ...(data.kind === "file" ? { versionRecorded: Boolean(savedVersion) } : {}),
      ...(savedVersion ? { versionId: contentHash({ workspace: namespace(reg), version: savedVersion }) } : {}),
      truncated: Boolean(data.truncated), runInProgress: Boolean(data.runInProgress) };
  }
}
