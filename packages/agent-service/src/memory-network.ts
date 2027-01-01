import { z } from "zod";
import { AgentError, errors, type Registration } from "../../contracts/src";
import { contentHash } from "../../contracts/src/identity";
import { namespace } from "./security";
import type { Store } from "./store";

type Node = { id: string; kind: string; title: string; detail: string; time: number; parent?: string };
type Edge = { from: string; to: string; relation: string };
const normalize = (text: string) => text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const querySchema = z
  .object({
    query: z.string().max(500).default(""),
    focus: z.string().max(128).optional(),
    offset: z.number().int().nonnegative().default(0),
  })
  .strict();

// Derived on demand. Removing a source or correcting a record invalidates its links immediately.
export function memoryNetwork(store: Store, reg: Registration, raw: unknown, compact = false) {
  if (reg.product !== "companion-mac" || !reg.workspace)
    throw new AgentError(errors.forbidden, "Selecione uma pasta no Companion.");
  const scope = namespace(reg);
  const { query, focus, offset } = querySchema.parse(raw);
  const cap = compact ? 2000 : -1;
  const nodes = new Map<string, Node>(),
    edges: Edge[] = [];
  const pathId = (path: string, time: number) => {
    const id = "path:" + contentHash([scope, path]);
    if (!nodes.has(id)) nodes.set(id, { id, kind: "path", title: path, detail: "Arquivo do projeto", time });
    return id;
  };
  const work = store.db
    .prepare(
      `SELECT id,parent,kind,updated AS time,json_extract(value,'$.title') AS title,
    substr(json_extract(value,'$.summary'),1,800) AS detail,json_extract(value,'$.report.artifacts') AS files
    FROM work_memory_nodes WHERE namespace=? AND deleted=0 AND coalesce(json_extract(value,'$.disabled'),0)=0
    AND coalesce(json_extract(value,'$.sensitive'),0)=0 AND coalesce(json_extract(value,'$.title'),'')<>'Rodada com leitura sensível'
    ORDER BY updated DESC,rowid DESC LIMIT ?`
    )
    .all(scope, cap) as (Node & { files?: string })[];
  for (const { files, ...n } of work) {
    nodes.set(n.id, n);
    if (n.parent) edges.push({ from: n.parent, to: n.id, relation: "registrou" });
    for (const f of (JSON.parse(files || "[]") as { path: string }[]).slice(0, 40))
      if (f.path) edges.push({ from: n.id, to: pathId(f.path, n.time), relation: "produziu" });
  }
  const sources = store.db
    .prepare(
      `SELECT id,kind,created AS time,coalesce(path,query,question) AS title,
    substr(question||' '||excerpt,1,800) AS detail FROM workspace_memory WHERE namespace=? ORDER BY rowid DESC LIMIT ?`
    )
    .all(scope, cap) as Node[];
  for (const n of sources) {
    nodes.set(n.id, n);
    if (n.kind === "file") edges.push({ from: n.id, to: pathId(n.title, n.time), relation: "leitura de" });
  }
  for (const link of store.db
    .prepare(
      `SELECT l.node AS "from",l.source AS "to",
      CASE WHEN n.kind='round' THEN 'consultou' ELSE 'apoia-se em' END AS relation
      FROM work_memory_links l JOIN work_memory_nodes n ON l.node=n.id JOIN workspace_memory s ON s.id=l.source
      WHERE n.namespace=? AND s.namespace=? AND n.deleted=0 ORDER BY n.updated DESC,l.node,l.source LIMIT ?`
    )
    .all(scope, scope, compact ? 16000 : -1) as Edge[])
    edges.push(link);
  if (
    !compact &&
    store.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='mac_notes'").get()
  ) {
    const project = store.db
      .prepare("SELECT id FROM mac_projects WHERE owner=? AND workspace=?")
      .get(namespace({ ...reg, workspace: "" }), reg.workspace) as { id: string } | undefined;
    if (project)
      for (const row of store.db
        .prepare("SELECT branch,text,updated FROM mac_notes WHERE project=? AND text<>''")
        .all(project.id) as { branch: string; text: string; updated: number }[]) {
        const id = "note:" + contentHash([project.id, row.branch]);
        nodes.set(id, { id, kind: "note", title: row.branch, detail: row.text, time: row.updated });
      }
  }
  const adjacent = new Map<string, Edge[]>();
  for (const e of edges) {
    if (!nodes.has(e.from) || !nodes.has(e.to)) continue;
    for (const id of [e.from, e.to]) {
      if (!adjacent.has(id)) adjacent.set(id, []);
      adjacent.get(id)!.push(e);
    }
  }
  const ignore = new Set([
    "qual",
    "que",
    "para",
    "como",
    "onde",
    "por",
    "com",
    "dos",
    "das",
    "uma",
    "foi",
    "nos",
    "nas",
    "aos",
  ]);
  const tokens = [...new Set(normalize(query).match(/[\p{L}\p{N}]+/gu))];
  const relevant = tokens.filter((t) => !ignore.has(t) && (t.length > 1 || /\d/.test(t)));
  const terms = (relevant.length ? relevant : tokens).slice(0, 16);
  const score = new Map<string, number>(),
    via = new Map<string, string>();
  for (const n of nodes.values()) {
    const title = normalize(n.title || ""),
      detail = normalize(n.detail || "");
    const value = terms.reduce((v, t) => v + (title.includes(t) ? 5 : detail.includes(t) ? 2 : 0), 0);
    if (value || !terms.length) score.set(n.id, value);
  }
  // Two hops cover a reading and its file, without ranking all descendants as direct matches.
  if (terms.length)
    for (let i = 0; i < 2; i++)
      for (const [id, v] of Array.from(score)) {
        for (const e of adjacent.get(id) || []) {
          const other = e.from === id ? e.to : e.from;
          if (v * 0.3 > (score.get(other) ?? 0)) {
            score.set(other, v * 0.3);
            via.set(other, id);
          }
        }
      }
  if (focus && !nodes.has(focus))
    throw new AgentError(errors.missing, "Registro indisponível. Atualize a rede.");
  const links = focus ? adjacent.get(focus) || [] : [];
  const ids = focus
    ? [focus, ...new Set(links.map((e) => (e.from === focus ? e.to : e.from)))]
    : [...score.keys()].sort(
        (a, b) => score.get(b)! - score.get(a)! || nodes.get(b)!.time - nodes.get(a)!.time
      );
  const ordered = focus ? ids.slice(1) : ids;
  const selected = new Set([...(focus ? [focus] : []), ...ordered.slice(offset, offset + 50)]);
  return {
    truncated: ordered.length > offset + 50,
    next: ordered.length > offset + 50 ? offset + 50 : null,
    items: [...selected].map((id) => ({
      ...nodes.get(id)!,
      via: nodes.get(via.get(id) || "")?.title,
      count: adjacent.get(id)?.length || 0,
    })),
    links: (focus ? links : edges).filter((e) => selected.has(e.from) && selected.has(e.to)).slice(0, 150),
  };
}

// Only the existing local Mac model context receives a compact navigation hint.
// No excerpts, paths, personal records, or new model calls are added.
export function relatedOrigins(store: Store, reg: Registration, query: string) {
  if (reg.product !== "companion-mac" || !reg.workspace || !query.trim()) return [];
  const graph = memoryNetwork(store, reg, { query: query.slice(0, 500) }, true);
  const valid = new Set(graph.items.filter((n) => n.kind !== "path").map((n) => n.id));
  return graph.items
    .slice(0, 8)
    .flatMap((item) =>
      graph.links
        .filter(
          (e) => e.from === item.id && valid.has(e.from) && valid.has(e.to) && e.relation !== "registrou"
        )
        .map((e) => ({ recordId: e.from, sourceId: e.to, relation: e.relation }))
    )
    .slice(0, 4);
}
