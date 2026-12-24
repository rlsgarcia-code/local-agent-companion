import type { Store } from "./store";
import {
  homeKinds,
  personalFact,
  homeEdit,
  homeQuery,
  type HomeNode,
  type HomePage,
  type PersonalFact,
} from "../../contracts/src/home";
import { contentHash } from "../../contracts/src/identity";
import { redactSensitiveText } from "../../agent-core/src/redaction";

type Row = PersonalFact & { id: string; updated: number; revision: number; pinned: number; manual: number };
const key = (s: string) => s.normalize("NFKC").toLowerCase().trim();
const fields = (f: PersonalFact) => [f.topic, f.title, f.summary].join(" ");
function safe(s: string) {
  return (
    !/\[[^\]]*redact[^\]]*\]|[\r\n\/\\@]|https?:|(?:\w+\.)+(?:com|org|net|io|ts|md|js|py)\b|[A-Za-z0-9_-]{32,}/i.test(
      s,
    ) && redactSensitiveText(s) === s
  );
}
export class PersonalMemory {
  constructor(private readonly store: Store) {
    store.db.exec(
      "CREATE TABLE IF NOT EXISTS personal_facts (scope TEXT,id TEXT PRIMARY KEY,kind TEXT,topic TEXT,title TEXT,summary TEXT,updated INTEGER,revision INTEGER,pinned INTEGER,manual INTEGER); CREATE INDEX IF NOT EXISTS personal_scope ON personal_facts(scope); CREATE TABLE IF NOT EXISTS personal_sources (scope TEXT, source TEXT, PRIMARY KEY(scope,source))",
    );
  }
  learn(scope: string, source: string, facts: PersonalFact[]) {
    const db = this.store.db;
    db.transaction(() => {
      // A source remains consumed even when a user deletes its projection.
      if (
        !db.prepare("INSERT OR IGNORE INTO personal_sources VALUES(?,?)").run(scope, contentHash(source))
          .changes
      )
        return;
      for (const value of facts.slice(0, 4)) {
        const result = personalFact.safeParse(value);
        if (!result.success || !safe(fields(result.data))) continue;
        const f = result.data;
        const id = contentHash([scope, f.kind, key(f.topic), key(f.title)]);
        db.prepare(
          "INSERT INTO personal_facts VALUES(?,?,?,?,?,?,?,1,0,0) ON CONFLICT(id) DO UPDATE SET summary=excluded.summary,updated=excluded.updated,revision=revision+1 WHERE manual=0 AND pinned=0 AND summary<>excluded.summary",
        ).run(scope, id, f.kind, f.topic, f.title, f.summary, Date.now());
      }
    })();
  }
  edit(scope: string, input: unknown) {
    const v = homeEdit.parse(input);
    if (v.action === "edit" && (!v.summary || !safe(v.summary)))
      throw Error("Remova caminhos e dados sensíveis da lembrança.");
    const where = " WHERE scope=? AND id=? AND revision=?";
    const db = this.store.db;
    const args = [scope, v.id, v.revision];
    const result =
      v.action === "delete"
        ? db.prepare("DELETE FROM personal_facts" + where).run(...args)
        : v.action === "edit"
          ? db
              .prepare("UPDATE personal_facts SET manual=1,summary=?,updated=?,revision=revision+1" + where)
              .run(personalFact.shape.summary.parse(v.summary), Date.now(), ...args)
          : db
              .prepare("UPDATE personal_facts SET pinned=?,revision=revision+1" + where)
              .run(Number(v.action === "pin"), ...args);
    if (!result.changes) throw Error("A lembrança mudou. Atualize a árvore.");
    return { ok: true };
  }
  query(scope: string, input: unknown): HomePage {
    const { mode, nodeId, query = "", cursor = 0, limit = 12 } = homeQuery.parse(input);
    const rows = this.store.db
      .prepare("SELECT * FROM personal_facts WHERE scope=? ORDER BY pinned DESC,updated DESC,id")
      .all(scope) as Row[];
    const nodes = new Map<string, HomeNode>();
    // Derive parents from live records, never from transcripts or cached copies.
    function branch(id: string, title: string, parent?: HomeNode) {
      let n = nodes.get(id);
      if (!n) {
        n = {
          id,
          title,
          parentId: parent?.id ?? null,
          path: [...(parent?.path ?? []), title],
          childCount: 0,
          summary: "",
          updated: 0,
          revision: 0,
          pinned: false,
          manual: false,
          leaf: false,
        };
        nodes.set(id, n);
        if (parent) parent.childCount++;
      }
      return n;
    }
    for (const [kind, title] of Object.entries(homeKinds)) branch(contentHash([scope, kind]), title);
    for (const r of rows) {
      const root = nodes.get(contentHash([scope, r.kind]))!;
      const topic = branch(contentHash([scope, r.kind, key(r.topic)]), r.topic, root);
      for (const p of [root, topic]) {
        p.summary = [p.summary, r.summary].filter(Boolean).join(" · ").slice(0, 340);
        p.updated = Math.max(p.updated, r.updated);
        p.revision += r.revision;
      }
      topic.childCount++;
      nodes.set(r.id, {
        id: r.id,
        parentId: topic.id,
        title: r.title,
        summary: r.summary,
        path: [...topic.path, r.title],
        updated: r.updated,
        revision: r.revision,
        pinned: !!r.pinned,
        manual: !!r.manual,
        childCount: 0,
        leaf: true,
      });
    }
    const terms = [
      ...new Set(
        key(query)
          .split(/[^\p{L}\p{N}]+/u)
          .filter((t) => t.length > 1),
      ),
    ];
    const rank = (n: HomeNode) => {
      const s = key([...n.path, n.summary].join(" "));
      return terms.filter((t) => s.includes(t)).length;
    };
    const items = [...nodes.values()].filter((n) => {
      if (mode === "overview") return !n.parentId;
      if (mode === "children") return n.parentId === nodeId;
      if (mode === "get") return n.id === nodeId;
      return (
        n.leaf &&
        (!nodeId || n.parentId === nodeId || nodes.get(n.parentId!)?.parentId === nodeId) &&
        (!terms.length || rank(n) > 0)
      );
    });
    if (mode === "search") items.sort((a, b) => rank(b) - rank(a));
    return {
      items: items.slice(cursor, cursor + limit),
      next: items.length > cursor + limit ? cursor + limit : null,
    };
  }
  context(scope: string, query: string) {
    const pinned = this.query(scope, { mode: "search", limit: 3 }).items.filter((n) => n.pinned);
    const relevant = this.query(scope, { mode: "search", query: query.slice(0, 500), limit: 6 }).items;
    const result: unknown[] = [];
    for (const n of new Set([...pinned, ...relevant].map((n) => n.id))) {
      const item = [...pinned, ...relevant].find((i) => i.id === n)!;
      const row = { id: n, path: item.path, summary: item.summary, revision: item.revision };
      if (JSON.stringify([...result, row]).length <= 1500) result.push(row);
    }
    return result.length ? JSON.stringify(result) : "";
  }
}
