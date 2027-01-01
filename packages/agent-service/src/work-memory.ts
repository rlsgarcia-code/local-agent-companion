import type { DesktopReport } from "../../contracts/src/desktop";
import { AgentError, errors, type Registration, type Run } from "../../contracts/src/index";
import { contentHash } from "../../contracts/src/identity";
import type { WorkMemoryCorrect, WorkMemoryNode, WorkMemoryOverview, WorkMemoryPage, WorkMemoryQuery, WorkMemoryRemove } from "../../contracts/src/work-memory";
import type { WorkMemorySynthesis } from "../../agent-core/src/work-memory";
import { namespace } from "./security";
import type { ApplicationDecision, DecisionWrite } from "../../contracts/src/application";
import type { Store } from "./store";

type StoredNode = Omit<WorkMemoryNode, "sources" | "childCount"> & { inbox?: true; sensitive?:boolean;fixedSummary?: true };
type NodeRow = { cursor: number; value: string };
const words = (query: string) => [...new Set(query.match(/[\p{L}\p{N}]{2,}/gu) ?? [])].slice(0, 16);

export function roundProofs(id: string, report?: DesktopReport) {
  if (!report) return [];
  return [
    ...(report.validations ?? []).map(detail => ({ id: contentHash({ id, validation: detail }), type: "validation", detail })),
    ...report.checks.map(detail => ({ id: contentHash({ id, check: detail.sequence }), type: "command", detail })),
    ...report.artifacts.map(detail => ({ id: contentHash({ id, artifact: detail.path, hash: detail.sha256 }), type: "artifact", detail })),
  ];
}

export class WorkMemory {
  constructor(private readonly store: Store) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS app_decision_history (
        namespace TEXT NOT NULL, node TEXT NOT NULL, revision INTEGER NOT NULL, value TEXT NOT NULL,
        PRIMARY KEY(namespace,node,revision)
      );
      CREATE TABLE IF NOT EXISTS work_memory_nodes (
        id TEXT PRIMARY KEY, namespace TEXT NOT NULL, parent TEXT, kind TEXT NOT NULL,
        run TEXT, thread TEXT, updated INTEGER NOT NULL, value TEXT NOT NULL, deleted INTEGER NOT NULL DEFAULT 0
      );
      CREATE UNIQUE INDEX IF NOT EXISTS work_memory_round ON work_memory_nodes(namespace, run) WHERE kind='round';
      CREATE INDEX IF NOT EXISTS work_memory_children ON work_memory_nodes(namespace, parent, deleted);
      CREATE TABLE IF NOT EXISTS work_memory_links (
        node TEXT NOT NULL REFERENCES work_memory_nodes(id), source TEXT NOT NULL, PRIMARY KEY(node,source)
      );
      CREATE INDEX IF NOT EXISTS work_memory_source ON work_memory_links(source);
      CREATE VIRTUAL TABLE IF NOT EXISTS work_memory_search USING fts5(
        title, summary, request, content='', tokenize='unicode61 remove_diacritics 2'
      );
    `);
  }

  private decisionId(scope: string, path: string[], topic: string) {
    return contentHash({ scope, path, topic });
  }

  recordDecision(reg: Registration, input: DecisionWrite): ApplicationDecision {
    const scope = namespace(reg);
    const { path, topic, revision } = input;
    const id = this.decisionId(scope, path, topic);
    return this.store.db.transaction(() => {
      const previous = this.row(scope, id);
      if ((previous?.revision ?? 0) !== revision)
        throw new AgentError(errors.conflict, "Decision changed. Refresh the current revision.");
      if (!previous && input.decision === null)
        throw new AgentError(errors.missing, "No decision to invalidate.");
      const updatedAt = Date.now();
      const front = contentHash({ scope, object: path[0] });
      if (!this.row(scope, front)) {
        this.put(scope, { id: front, parentId: null, kind: "front", title: path[0]!,
          summary: "Application decisions", fixedSummary: true, revision: 1, updatedAt });
      }
      const round = contentHash({ scope, path });
      if (!this.row(scope, round)) {
        this.put(scope, { id: round, parentId: front, kind: "round", status: "ready",
          title: path.at(-1)!, summary: path.join(" / "), revision: 1, updatedAt });
      }
      const entry = { ...input, id, revision: revision + 1, updatedAt };
      this.put(scope, { id, parentId: round, kind: "direction", title: topic, applicationDecision: entry,
        summary: entry.decision ?? "Invalidated", revision: entry.revision, updatedAt,
        disabled: entry.decision === null, corrected: Boolean(previous) }, previous);
      this.store.db.prepare("INSERT INTO app_decision_history VALUES (?,?,?,?)")
        .run(scope, id, entry.revision, JSON.stringify(entry));
      // Fail a decision that would make this focus unusable, preserving the prior revision.
      this.decisions(reg, path);
      return entry;
    })();
  }

  decisionHistory(reg: Registration, path: string[], topic: string) {
    const scope = namespace(reg);
    const rows = this.store.db.prepare(`SELECT value FROM app_decision_history
      WHERE namespace=? AND node=? ORDER BY revision DESC LIMIT 100`)
      .all(scope, this.decisionId(scope, path, topic)) as NodeRow[];
    return rows.map(row => JSON.parse(row.value) as ApplicationDecision);
  }

  decisions(reg: Registration, path: string[]) {
    const scope = namespace(reg);
    const selected = new Map<string, ApplicationDecision>();
    // Ancestor paths are matched by identity, never by text or a path prefix string.
    for (let depth = 1; depth <= path.length; depth++) {
      const parent = contentHash({ scope, path: path.slice(0, depth) });
      const rows = this.store.db.prepare(`SELECT value FROM work_memory_nodes
        WHERE namespace=? AND parent=? AND kind='direction' AND deleted=0
        AND json_extract(value,'$.disabled')=0 LIMIT 41`).all(scope, parent) as NodeRow[];
      for (const row of rows) {
        const rule = (JSON.parse(row.value) as StoredNode).applicationDecision!;
        selected.set(rule.topic, rule);
      }
      if (selected.size > 40)
        throw new AgentError(errors.conflict, "Too many active decisions. Narrow the authorized context.");
    }
    return [...selected.values()];
  }

  private row(scope: string, id: string): StoredNode | undefined {
    const row = this.store.db.prepare("SELECT value FROM work_memory_nodes WHERE namespace=? AND id=? AND deleted=0")
      .get(scope, id) as { value: string } | undefined;
    return row && JSON.parse(row.value) as StoredNode;
  }

  private put(scope: string, node: StoredNode, previous?: StoredNode) {
    const { cursor } = this.store.db.prepare(`INSERT INTO work_memory_nodes
      (id, namespace, parent, kind, run, thread, updated, value) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(id) DO UPDATE SET parent=excluded.parent, updated=excluded.updated, value=excluded.value
      RETURNING rowid AS cursor`).get(node.id, scope, node.parentId, node.kind,
        node.runId ?? null, node.threadId ?? null, node.updatedAt, JSON.stringify(node)) as { cursor: number };
    if (previous) this.unindex(cursor, previous);
    this.store.db.prepare("INSERT INTO work_memory_search(rowid,title,summary,request) VALUES(?,?,?,?)")
      .run(cursor, node.title, node.summary, node.request ?? "");
  }

  private unindex(cursor: number, node: StoredNode) {
    this.store.db.prepare("INSERT INTO work_memory_search(work_memory_search,rowid,title,summary,request) VALUES('delete',?,?,?,?)")
      .run(cursor, node.title, node.summary, node.request ?? "");
  }

  private sources(scope: string, id: string) {
    return this.store.db.prepare(`SELECT m.id,m.kind,coalesce(m.path,m.query,m.source) AS label,m.created AS capturedAt
      FROM work_memory_links l JOIN workspace_memory m ON m.id=l.source
      WHERE l.node=? AND m.namespace=? ORDER BY m.rowid LIMIT 40`).all(id, scope) as WorkMemoryNode["sources"];
  }

  private project(scope: string, node: StoredNode, detail = false): WorkMemoryNode {
    const { count } = this.store.db.prepare("SELECT count(*) AS count FROM work_memory_nodes WHERE namespace=? AND parent=? AND deleted=0")
      .get(scope, node.id) as { count: number };
    let sourceNode = node.id;
    // A front always projects the latest available round, while manual summaries
    // remain the user's wording. Removing a round recomputes the projection.
    if (node.kind === "front" && !node.fixedSummary && !node.inbox) {
      const latest = this.store.db.prepare(`SELECT value FROM work_memory_nodes
        WHERE namespace=? AND parent=? AND deleted=0 AND json_extract(value,'$.status')='ready'
        ORDER BY updated DESC,rowid DESC LIMIT 1`).get(scope, node.id) as NodeRow | undefined;
      if (latest) {
        const round = JSON.parse(latest.value) as StoredNode;
        sourceNode = round.id;
        node = { ...node, summary: round.summary };
      }
    }
    const { sensitive:_sensitive,inbox: _inbox, fixedSummary: _fixedSummary, result, request, report, ...data } = node;
    const state = detail && node.kind === "front" ? this.frontState(scope, node.id) : undefined;
    return { ...data, ...(detail && report ? { report, proofIds: roundProofs(node.id, report).map(proof => proof.id) } : {}), ...(state ? { state } : {}), ...(detail && result ? { result } : {}), ...(detail && request ? { request } : {}),
      childCount: count, sources: this.sources(scope, sourceNode) };
  }

  private frontState(scope: string, front: string) {
    // Latest round owns outstanding items. Keep the most recent explicit
    // direction independently of subsequent reports and retain history below.
    const records = this.store.db.prepare(`WITH rounds AS (
      SELECT id, row_number() OVER (ORDER BY updated DESC,rowid DESC) AS pos
      FROM work_memory_nodes WHERE namespace=? AND deleted=0 AND parent=? AND kind='round'
        AND json_extract(value,'$.status')='ready')
      SELECT n.value FROM rounds r JOIN work_memory_nodes n ON n.parent=r.id
      WHERE n.namespace=? AND n.deleted=0 AND n.kind<>'procedure' AND (n.kind<>'direction' OR coalesce(json_extract(n.value,'$.disabled'),0)=0) AND (r.pos=1 OR n.kind='direction')
      ORDER BY n.kind='direction' DESC,r.pos,n.rowid DESC LIMIT 30`).all(scope,front,scope) as NodeRow[];
    const seen = new Set<string>();
    return records.flatMap(row => {
      const { id, kind, title, summary } = JSON.parse(row.value) as StoredNode;
      const key = kind === "direction" ? kind : kind + ":" + title;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ id, kind, title, summary: summary.slice(0, 400) }];
    }).slice(0, 10);
  }

  admit(reg: Registration, run: Run, threadId: string, request: string, environment?: import("../../contracts/src/desktop").EnvironmentId) {
    const scope = namespace(reg);
    const id = contentHash({ scope, run: run.id, kind: "round" });
    if (this.store.db.prepare("SELECT 1 FROM work_memory_nodes WHERE id=?").get(id)) return;
    const existing = this.store.db.prepare(`SELECT id FROM work_memory_nodes WHERE namespace=? AND kind='front'
      AND deleted=0 AND json_extract(value,'$.inbox')=1 LIMIT 1`).get(scope) as { id: string } | undefined;
    const inbox = existing?.id ?? contentHash({ scope, inbox: run.id });
    if (!existing) {
      this.put(scope, { id: inbox, parentId: null, kind: "front", title: "Sem frente definida", inbox: true,
        summary: "Rodadas que aguardam organização ou ficaram sem síntese.", revision: 1, updatedAt: run.createdAt });
    }
    this.addRound(scope, inbox, id, run, threadId, request, environment);
  }

  private addRound(scope: string, parentId: string, id: string, run: Run, threadId: string, request: string, environment?: WorkMemoryNode["environment"]) {
    this.put(scope, { id, parentId, kind: "round", title: request.trim().slice(0, 160) || "Rodada",
      summary: "Rodada em andamento.", revision: 1, updatedAt: run.createdAt, runId: run.id, threadId, request, ...(environment ? { environment } : {}), status: "active" });
  }

  forRun(reg: Registration, run: string): StoredNode | undefined {
    return this.row(namespace(reg), contentHash({ scope: namespace(reg), run, kind: "round" }));
  }

  finish(reg: Registration, run: Run, outcome: string, queue: boolean, sensitive: boolean, result?: string, report?: DesktopReport) {
    const scope = namespace(reg);
    const node = this.forRun(reg, run.id);
    if (!node || node.status !== "active") return undefined;
    const terminal: StoredNode = { ...node, outcome, status: queue && !sensitive ? "queued" : "unavailable",
      summary: sensitive ? "Síntese indisponível para esta rodada." : `Rodada ${outcome === "verified" || outcome === "completed" ? "concluída" : "encerrada"}.`,
      ...(sensitive ? { sensitive:true, title: "Rodada com leitura sensível", request: undefined } : {}),
      ...(!sensitive && report ? { report } : {}),
      ...(!sensitive && result ? { result: result.slice(0, 2400) } : {}),
      updatedAt: run.updatedAt, revision: node.revision + 1 };
    this.put(scope, terminal, node);
    if (sensitive) this.store.db.prepare("DELETE FROM work_memory_links WHERE node=?").run(node.id);
    return terminal;
  }

  private interrupted(node: StoredNode): StoredNode {
    // Keep objective, actual output and evidence searchable without reissuing
    // a provider call whose billing/completion state may be unknown.
    const summary = [node.report?.objective, node.report?.pending,
      ...(node.report?.artifacts.slice(0, 8).map(item => item.path) ?? [])].filter(Boolean).join(" · ");
    return { ...node, status: "unavailable", summary: summary.slice(0, 2400) || node.summary, revision: node.revision + 1 };
  }

  recover() {
    const rows = this.store.db.prepare(`SELECT n.namespace AS scope,n.value,r.state FROM work_memory_nodes n
      LEFT JOIN runs r ON r.id=n.run WHERE n.kind='round' AND n.deleted=0
      AND (json_extract(n.value,'$.status')='queued' OR (json_extract(n.value,'$.status')='active'
      AND r.state IN ('completed','failed','cancelled')))`).all() as { scope: string; value: string; state: string }[];
    this.store.db.transaction(() => {
      for (const row of rows) {
        const node = JSON.parse(row.value) as StoredNode;
        this.put(row.scope, this.interrupted({ ...node, outcome: node.outcome ?? row.state, summary: "Síntese indisponível após reinício." }), node);
      }
    })();
  }

  unavailable(reg: Registration, id: string) {
    const scope = namespace(reg);
    const node = this.row(scope, id);
    if (node?.status === "queued") this.put(scope, this.interrupted(node), node);
  }

  link(reg: Registration, run: string, sourceId: string) {
    const round = this.forRun(reg, run);
    if (round) this.addLink(namespace(reg), round.id, sourceId);
  }

  private addLink(scope: string, node: string, source: string) {
    this.store.db.prepare(`INSERT OR IGNORE INTO work_memory_links(node,source)
      SELECT ?, id FROM workspace_memory WHERE namespace=? AND id=?`).run(node, scope, source);
  }

  apply(reg: Registration, id: string, revision: number, result: WorkMemorySynthesis, offeredFronts: readonly string[], offeredSources: readonly string[]) {
    const scope = namespace(reg);
    return this.store.db.transaction(() => {
      const round = this.row(scope, id);
      if (!round || round.status !== "queued" || round.revision !== revision) return false;
      const currentFront = result.frontId ? this.row(scope, result.frontId) : undefined;
      if (result.frontId && (!offeredFronts.includes(result.frontId) || currentFront?.kind !== "front")) return false;
      const front = currentFront ?? { id: contentHash({ id, kind: "front" }), parentId: null, kind: "front" as const,
        title: result.frontTitle, summary: "Frente de trabalho.", revision: 1, updatedAt: round.updatedAt };
      if (!round.corrected && !currentFront) this.put(scope, front);
      this.put(scope, { ...round, parentId: round.corrected ? round.parentId : front.id,
        title: round.corrected ? round.title : result.title, summary: round.corrected ? round.summary : result.summary,
        status: "ready", revision: round.revision + 1 }, round);
      const allowed = new Set(offeredSources);
      const live = new Set(this.sources(scope, id).map(source => source.id));
      const proofs = roundProofs(id, round.report);
      const verified = proofs.flatMap(item => {
        const detail = item.detail;
        if (round.outcome !== "verified" || round.report?.pending || !("proof" in detail) ||
            detail.status !== "passed" || !detail.proof?.accepted || detail.proof.runId !== round.runId ||
            !detail.snapshot || !detail.proof.criterionIds.length || !detail.proof.targets.length) return [];
        return [{ id: item.id, proof: detail.proof }];
      });
      // The proposed method in a tool call is also a structured proposal when
      // the summarizer omits it. Only the host can attach accepted receipts.
      result.records.forEach((record, index) => {
        const validSources = record.kind === "direction" ? [] : record.sourceIds.filter(source => allowed.has(source) && live.has(source));
        const matched = proofs.filter(proof => allowed.has(proof.id) && record.sourceIds.includes(proof.id));
        if (record.kind === "finding" && !validSources.length && !matched.length) return;
        if (record.kind === "procedure") return;
        // A model interpretation cannot promote its own proposal to a decision.
        if (record.kind === "direction" && (!record.userQuote || !round.request?.includes(record.userQuote))) return;
        const entry: StoredNode = { id: contentHash({ id, index }), parentId: id, kind: record.kind,
          ...(matched.length ? { proofIds: matched.map(proof => proof.id) } : {}),
          title: record.kind === "direction" ? record.userQuote!.slice(0, 160) : record.title,
          summary: record.kind === "direction" ? record.userQuote! : record.summary,
          updatedAt: round.updatedAt, revision: 1, threadId: round.threadId, runId: round.runId, environment: round.environment };
        this.put(scope, entry);
        for (const source of validSources) this.addLink(scope, entry.id, source);
      });
      for (const { id: proofId, proof: p } of verified) {
        const proposal = result.records.find(r => r.kind === "procedure" && allowed.has(proofId) && r.sourceIds.includes(proofId));
        const criteria = p.criterionIds.map(key => round.report!.criteria[Number(key.slice(1)) - 1] ?? round.report!.objective);
        const related = round.report!.validations!.filter(v => v.proof?.dimension === p.dimension &&
          v.proof.criterionIds.some(key => p.criterionIds.includes(key)));
        // Store descriptive argv only. Free-form script text stays out of reusable steps.
        let step = [p.executable];
        try {
          const args: unknown = JSON.parse(p.command);
          if (Array.isArray(args) && args.every(arg => typeof arg === "string")) {
            step = args.map((arg: string) => {
              if (p.targets.includes(arg)) return "{target" + (1 + p.targets.indexOf(arg)) + "}";
              if (p.inputs.includes(arg)) return "{input" + (1 + p.inputs.indexOf(arg)) + "}";
              return /^[a-zA-Z0-9._/-]{1,128}$/.test(arg) ? arg : "{argument}";
            });
          }
        } catch { /* A truncated audit command is never reconstructed. */ }
        const procedure = { step,
          objective: round.report!.objective, criteria, dimension: p.dimension, targets: p.targets, inputs: p.inputs,
          image: p.image, imageId: p.imageId, executable: p.executable, method: p.method, expected: p.expected,
          limits: p.limits, testHash: p.testHash, confirmedAt: p.at,
          successes: related.filter(v => v.proof?.accepted).length, failures: related.filter(v => v.status === "failed").length,
        };
        this.put(scope, { id: contentHash({ id, proofId }), parentId: id, kind: "procedure", procedure,
          title: proposal?.title ?? criteria.join(" · ").slice(0, 160), summary: proposal?.summary ?? p.method,
          proofIds: [proofId], revision: 1, updatedAt: p.at, threadId: round.threadId, runId: round.runId, environment: round.environment });
      }
      return true;
    })();
  }

  get(reg: Registration, id: string): WorkMemoryNode | null {
    const scope = namespace(reg);
    const node = this.row(scope, id);
    return node ? this.project(scope, node, true) : null;
  }

  list(reg: Registration, input: WorkMemoryQuery): WorkMemoryPage {
    const scope = namespace(reg);
    const limit = input.limit ?? 20;
    const terms = words(input.query ?? "");
    const filter = input.procedures ? "AND n.kind='procedure'" + (input.procedures === "active"
      ? " AND json_type(n.value,'$.procedure')='object' AND coalesce(json_extract(n.value,'$.disabled'),0)=0" : "") : input.parentId ? "AND n.parent=?" : terms.length ? "" : "AND n.parent IS NULL";
    const parameters = !input.procedures && input.parentId ? [scope, input.parentId] : [scope];
    const match = terms.length ? "AND work_memory_search MATCH ?" : "";
    const from = terms.length ? "work_memory_search JOIN work_memory_nodes n ON n.rowid=work_memory_search.rowid" : "work_memory_nodes n";
    const ranked=terms.length>0&&reg.product==="companion-mac";
    const paging=ranked?"ORDER BY bm25(work_memory_search, 5.0, 2.0, 1.0),n.rowid DESC LIMIT ? OFFSET ?":"AND (? IS NULL OR n.rowid<?) ORDER BY n.rowid DESC LIMIT ?";
    const rows = this.store.db.prepare(`SELECT n.rowid AS cursor,n.value FROM ${from}
      WHERE n.namespace=? AND n.deleted=0 ${filter} ${match}
      AND (coalesce(json_extract(n.value,'$.inbox'),0)=0 OR EXISTS (
        SELECT 1 FROM work_memory_nodes child WHERE child.parent=n.id AND child.deleted=0))
      ${paging}`)
      .all(...parameters, ...(terms.length ? [terms.map(term => `"${term}"`).join(" OR ")] : []),
        ...(ranked?[limit+1,input.before??0]:[input.before ?? null, input.before ?? null, limit + 1])) as NodeRow[];
    const { pending } = this.store.db.prepare(`SELECT count(*) AS pending FROM work_memory_nodes WHERE namespace=?
      AND kind='round' AND deleted=0 AND json_extract(value,'$.status') IN ('active','queued')`).get(scope) as { pending: number };
    return { items: rows.slice(0,limit).map(row => this.project(scope, JSON.parse(row.value) as StoredNode)),
      next: rows.length > limit ? (ranked?(input.before??0)+limit:rows[limit - 1]!.cursor) : null, pending };
  }

  overview(reg: Registration, input: WorkMemoryQuery = {}): WorkMemoryOverview {
    const scope = namespace(reg);
    const recent = (kind: string, limit: number) => (this.store.db.prepare(`SELECT value FROM work_memory_nodes
      WHERE namespace=? AND kind=? AND deleted=0 AND (kind<>'direction' OR coalesce(json_extract(value,'$.disabled'),0)=0) ORDER BY updated DESC,rowid DESC LIMIT ?`).all(scope, kind, limit) as NodeRow[])
      .map(row => this.project(scope, JSON.parse(row.value) as StoredNode));
    const recentDirections = recent("direction", 5);
    const direction = recentDirections[0] ?? null;
    const round = direction?.parentId ? this.get(reg, direction.parentId) : null;
    const linkedFront = round?.parentId ? this.get(reg, round.parentId) : null;
    const latest = this.store.db.prepare(`SELECT f.value FROM work_memory_nodes r JOIN work_memory_nodes f ON f.id=r.parent
      WHERE r.namespace=? AND r.kind='round' AND r.deleted=0 AND f.deleted=0 AND json_extract(r.value,'$.status')='ready'
      AND coalesce(json_extract(f.value,'$.inbox'),0)=0 ORDER BY r.updated DESC,r.rowid DESC LIMIT 1`).get(scope) as NodeRow | undefined;
    const purpose = linkedFront?.summary ?? (latest ? this.project(scope, JSON.parse(latest.value) as StoredNode).summary : null);
    return { ...this.list(reg, input), purpose, direction, recentDirections,
      openQuestions: recent("question", 5) };
  }

  context(reg: Registration, thread: string, query: string, environment?: WorkMemoryNode["environment"]) {
    const scope = namespace(reg);
    const { purpose, direction, items } = this.overview(reg, { limit: 3 });
    const linked = this.store.db.prepare(`SELECT parent FROM work_memory_nodes WHERE namespace=? AND thread=? AND kind='round'
      AND deleted=0 AND json_extract(value,'$.status')='ready' ORDER BY rowid DESC LIMIT 1`).get(scope, thread) as { parent: string } | undefined;
    const compact = (node: WorkMemoryNode | null) => node && ({
      id: node.id, kind: node.kind, title: node.title, summary: node.summary.slice(0, 500), outcome: node.outcome,
      sourceIds: node.sources.slice(0, 4).map(source => source.id),
    });
    const terms = words(query);
    const relevant = terms.length ? (this.store.db.prepare(`SELECT n.value FROM work_memory_search
      JOIN work_memory_nodes n ON n.rowid=work_memory_search.rowid WHERE n.namespace=? AND n.deleted=0
      AND n.kind<>'procedure' AND work_memory_search MATCH ? AND (n.kind<>'round' OR json_extract(n.value,'$.status')='ready' OR json_extract(n.value,'$.report') IS NOT NULL)
      ORDER BY CASE WHEN json_extract(n.value,'$.environment')=? THEN 0 ELSE 1 END,
        bm25(work_memory_search, 3.0, 2.0, 1.0),n.rowid DESC LIMIT 4`).all(scope,
        terms.map(term => `"${term}"`).join(" OR "), environment ?? null) as NodeRow[])
      .map(row => compact(this.project(scope, JSON.parse(row.value) as StoredNode))) : [];
    const candidates = this.list(reg, { procedures: "active", query, limit: 24 }).items;
    const recent = this.list(reg, { procedures: "active", limit: 8 }).items;
    const keys = new Set<string>();
    const procedures = [...candidates, ...recent].sort((a,b) => {
      const score = (node: WorkMemoryNode) => {
        const p = node.procedure!;
        const text = [node.title, node.summary, ...p.targets, ...p.criteria, p.image].join(" ").toLowerCase();
        return terms.filter(word => text.includes(word.toLowerCase())).length;
      };
      return score(b) - score(a) || b.procedure!.confirmedAt - a.procedure!.confirmedAt;
    }).flatMap(node => {
      const p = node.procedure!;
      const key = JSON.stringify([p.dimension, p.testHash, p.targets]);
      if (keys.has(key)) return [];
      keys.add(key);
      return [{ ...compact(node), dimension: p.dimension, targets: p.targets.slice(0, 4), image: p.image,
        imageId: p.imageId, confirmedAt: p.confirmedAt, expected: p.expected }];
    }).slice(0, 3);
    const fronts = items.filter(item => item.childCount && !this.row(scope, item.id)?.inbox).map(compact);
    if (!purpose && !direction && !linked && !procedures.length && !fronts.length && !relevant.length) return null;
    const selected = this.frontsFor(reg, thread, query)[0];
    const state = selected ? this.frontState(scope, selected.id) : [];
    const latest = selected && (this.store.db.prepare(`SELECT value FROM work_memory_nodes
      WHERE namespace=? AND parent=? AND deleted=0 AND kind='round' AND (json_array_length(value,'$.report.artifacts')>0 OR json_extract(value,'$.report.pending') IS NOT NULL)
      ORDER BY updated DESC,rowid DESC LIMIT 1`).get(scope, selected.id) as NodeRow | undefined);
    const round = latest && JSON.parse(latest.value) as StoredNode;
    return { procedures, front: selected ? compact(selected) : null,
      direction: state.find(item => item.kind === "direction") ?? null,
      lastDelivery: round && { id: round.id, pending: round.report?.pending?.slice(0, 350),
        historicalArtifacts: round.report?.artifacts.slice(0, 5).map(({ path, sha256 }) => ({ path, sha256 })) },
      state: state.filter(item => item.kind !== "direction").slice(0, 6),
      relevant, fronts: fronts.filter(item => item?.id !== selected?.id).map(item => ({ id: item?.id, title: item?.title })) };
  }

  frontsFor(reg: Registration, thread: string | undefined, query: string) {
    const scope = namespace(reg);
    const linked = thread && (this.store.db.prepare(`SELECT parent FROM work_memory_nodes WHERE namespace=? AND thread=?
      AND kind='round' AND deleted=0 AND json_extract(value,'$.status')='ready' ORDER BY rowid DESC LIMIT 1`)
      .get(scope, thread) as { parent: string } | undefined)?.parent;
    const terms = words(query);
    const relevant = terms.length ? (this.store.db.prepare(`SELECT n.value FROM work_memory_search
      JOIN work_memory_nodes n ON n.rowid=work_memory_search.rowid WHERE n.namespace=? AND n.deleted=0
      AND work_memory_search MATCH ? AND (n.kind<>'round' OR json_extract(n.value,'$.status')='ready' OR json_extract(n.value,'$.report') IS NOT NULL)
      ORDER BY bm25(work_memory_search,3.0,2.0,1.0),n.updated DESC LIMIT 16`)
      .all(scope, terms.map(term => '"' + term + '"').join(" OR ")) as NodeRow[])
      .map(row => JSON.parse(row.value) as StoredNode) : [];
    const rounds = relevant.map(node => node.kind === "round" ? node : node.parentId && this.get(reg, node.parentId));
    const ids = [linked, ...rounds.flatMap((node, index) => relevant[index]?.kind === "front" ? [relevant[index]!.id]
      : node && node.kind === "round" && node.parentId ? [node.parentId] : []),
      ...this.list(reg, { limit: 12 }).items.map(node => node.id)];
    return [...new Set(ids)].flatMap(id => {
      const node = id && this.row(scope, id);
      return node && !node.inbox && node.kind === "front" ? [this.project(scope, node)] : [];
    }).slice(0, 12);
  }

  correct(reg: Registration, input: WorkMemoryCorrect): WorkMemoryNode {
    const scope = namespace(reg);
    return this.store.db.transaction(() => {
      const old = this.checked(scope, input);
      if (input.frontId && (old.kind !== "round" || this.row(scope,input.frontId)?.kind !== "front"))
        throw new AgentError(errors.invalid, "Selecione uma frente deste workspace para a rodada.");
      if (input.disabled !== undefined && !old.procedure)
        throw new AgentError(errors.invalid, "Somente procedimentos verificados podem ser desativados.");
      const updated = { ...old, ...(input.disabled !== undefined ? { disabled: input.disabled } : {}), title: input.title ?? old.title, summary: input.summary ?? old.summary,
        parentId: input.frontId ?? old.parentId, corrected: true, revision: old.revision + 1,
        ...(input.summary !== undefined ? { fixedSummary: true as const } : {}),
        ...(old.status === "queued" ? { status: "ready" as const } : {}) };
      this.put(scope, updated, old);
      return this.project(scope, updated);
    })();
  }

  remove(reg: Registration, input: WorkMemoryRemove): { deleted: number } {
    const scope = namespace(reg);
    return this.store.db.transaction(() => {
      this.checked(scope, input);
      const rows = this.store.db.prepare(`WITH RECURSIVE subtree(id) AS (
        SELECT ? UNION ALL SELECT n.id FROM work_memory_nodes n JOIN subtree ON n.parent=subtree.id
        WHERE n.namespace=? AND n.deleted=0
      ) SELECT n.rowid AS cursor,n.value FROM work_memory_nodes n JOIN subtree ON subtree.id=n.id`)
        .all(input.id, scope) as NodeRow[];
      for (const row of rows) this.erase(row, JSON.parse(row.value) as StoredNode);
      return { deleted: rows.length };
    })();
  }

  private erase(row: NodeRow, node: StoredNode) {
    this.unindex(row.cursor, node);
    this.store.db.prepare("DELETE FROM work_memory_links WHERE node=?").run(node.id);
    this.store.db.prepare("UPDATE work_memory_nodes SET deleted=1,value='{}',thread=NULL WHERE rowid=?").run(row.cursor);
  }

  invalidateSources(reg: Registration, sourceId?: string) {
    const scope = namespace(reg);
    const rows = this.store.db.prepare(`SELECT DISTINCT n.rowid AS cursor,n.value FROM work_memory_nodes n
      JOIN work_memory_links l ON l.node=n.id WHERE n.namespace=? AND n.deleted=0 AND (? IS NULL OR l.source=?)`)
      .all(scope, sourceId ?? null, sourceId ?? null) as NodeRow[];
    const invalidated = new Set<string>();
    for (const row of rows) {
      const node = JSON.parse(row.value) as StoredNode;
      if (node.kind === "round") {
        this.put(scope, { ...node, title: node.request?.slice(0, 160) || "Rodada", summary: "Síntese invalidada após a remoção de uma fonte.",
          result: undefined, report: undefined, status: "unavailable", fixedSummary: undefined, corrected: false, revision: node.revision + 1 }, node);
        const dependent = this.store.db.prepare(`SELECT rowid AS cursor,value FROM work_memory_nodes
          WHERE namespace=? AND parent=? AND kind<>'direction' AND deleted=0`).all(scope, node.id) as NodeRow[];
        for (const child of dependent) {
          const record = JSON.parse(child.value) as StoredNode;
          this.erase(child, record);
          invalidated.add(record.id);
        }
      } else if (!invalidated.has(node.id)) {
        this.erase(row, node);
        invalidated.add(node.id);
      }
    }
    this.store.db.prepare(`DELETE FROM work_memory_links WHERE (? IS NULL OR source=?)
      AND node IN (SELECT id FROM work_memory_nodes WHERE namespace=?)`).run(sourceId ?? null, sourceId ?? null, scope);
  }

  private checked(scope: string, input: WorkMemoryRemove): StoredNode {
    const node = this.row(scope, input.id);
    if (!node) throw new AgentError(errors.missing, "Registro de trabalho indisponível.");
    if (node.revision !== input.revision) throw new AgentError(errors.conflict, "O registro mudou. Atualize a memória.");
    return node;
  }
}
