import { randomUUID } from "node:crypto";
import { realpathSync, statSync, existsSync } from "node:fs";
import { AgentError, errors, projectCommand, type Registration } from "../../contracts/src";
import type { FilmChange, FilmRole } from "../../contracts/src/project-room";
import { contentHash } from "../../contracts/src/identity";
import { namespace } from "./security";
import { memoryNetwork } from "./memory-network";
import type { Store } from "./store";

import type { GameProjects } from "./game-projects";
const branches = {
  film: ["Intenção e decisões", "Cenas e planos", "Elementos", "Materiais", "Montagem"],
  game: ["Design e regras", "Fases", "Recursos visuais e sonoros", "Versões e testes"],
  code: ["Arquitetura e decisões", "Como iniciar e testar", "Problemas conhecidos"],
};
type Project = {
  id: string;
  name: string;
  type: "game" | "film" | "code";
  workspace: string;
  identity: string;
};
type Item = FilmChange & {
  role: FilmRole;
  removed?: boolean;
  linkedRevisions?: Record<string, number>;
  linkedContents?: Record<string, string>;
};
// A scene is a container. Changing one line or the display number must not
// invalidate every approved shot. Capture the actual creative inputs separately.
function content(item: Item) {
  return contentHash([
    item.kind,
    item.kind === "shot" && item.origin?.editor === "tinta"
      ? item.title.replace(/^C[0-9]+-P[0-9]+ · /, "")
      : item.title,
    item.detail,
    item.links,
    item.file ?? null,
    item.origin?.sha256 ?? null,
    item.presence ?? null,
    item.timing ?? null,
  ]);
}
function review(items: Item[]) {
  const live = new Map(items.filter((i) => !i.removed).map((i) => [i.id, i]));
  const reasons: Record<string, string[]> = {};
  const dependents = new Map<string, string[]>();
  const mark = (id: string, why: string) => {
    (reasons[id] ??= []).push(why);
  };
  for (const item of live.values())
    for (const id of item.links) {
      const target = live.get(id);
      if (!target) {
        mark(item.id, "Vínculo removido");
        continue;
      }
      if (item.kind === "shot" && target.kind === "scene") continue;
      if (
        item.kind === "presence" &&
        item.presence !== "follow" &&
        ["character", "variant"].includes(target.kind)
      )
        continue;
      const refs = dependents.get(id) ?? [];
      refs.push(item.id);
      dependents.set(id, refs);
      if (
        item.linkedContents?.[id]
          ? item.linkedContents[id] !== content(target)
          : item.linkedRevisions?.[id] !== target.revision
      )
        mark(item.id, "Mudou · " + target.title);
    }
  // A take can have been produced directly from an older reference before
  // a first adoption existed. Only flag the precise shot or presence involved.
  const adopted = new Map<string, string>();
  for (const row of live.values())
    if (row.kind === "adoption") {
      const image = row.links.find((id) => live.get(id)?.kind === "image");
      if (image)
        for (const id of row.links)
          if (["shot", "presence", "character", "variant"].includes(live.get(id)?.kind ?? "")) {
            if (adopted.has(id))
              conflict("Já existe uma imagem adotada neste destino. Edite a adoção em vez de duplicá-la.");
            adopted.set(id, image);
          }
    }
  for (const row of live.values())
    if (row.kind === "take") {
      const images = row.links.filter((id) => live.get(id)?.kind === "image");
      if (images.length)
        for (const id of row.links) {
          const active = adopted.get(id);
          if (active && !images.includes(active))
            mark(row.id, "Outra imagem adotada · " + live.get(active)!.title);
        }
    }
  const queue = Object.keys(reasons);
  for (const id of queue)
    for (const child of dependents.get(id) ?? []) {
      if (!reasons[child]) {
        mark(child, "Conferir · " + live.get(id)!.title);
        queue.push(child);
      }
    }
  return reasons;
}
type Draft = {
  external?: string;
  hash: string;
  proof: string;
  actor: string;
  reason: string;
  before: (Item | null)[];
  next: Item[];
  impact: string[];
  affectedTitles: string[];
  dependencies: Record<string, number>;
  confirmation: boolean;
  result?: { items: Item[] };
};
const rights: Record<FilmRole, string[]> = {
  direcao: ["use", "decision", "issue", "adoption"],
  tinta: ["scene", "shot", "character", "variant", "presence", "proposal"],
  prisma: ["image", "proposal"],
  orbita: ["take", "proposal"],
  eco: ["sound", "proposal"],
  chat: [],
};
function reject(message: string): never {
  throw new AgentError(errors.forbidden, message);
}
function conflict(message: string, data?: unknown): never {
  throw new AgentError(errors.conflict, message, data);
}
function folder(workspace: string) {
  if (!workspace || realpathSync(workspace) !== workspace) reject("Escolha uma pasta local.");
  const info = statSync(workspace, { bigint: true });
  if (!info.isDirectory()) reject("Pasta inválida.");
  return contentHash([String(info.dev), String(info.ino), String(info.birthtimeNs)]);
}

export class ProjectRoom {
  constructor(
    private readonly store: Store,
    private readonly games?: GameProjects
  ) {
    store.db.exec(`
      CREATE TABLE IF NOT EXISTS mac_projects(id TEXT PRIMARY KEY,owner TEXT,name TEXT,type TEXT,workspace TEXT,identity TEXT,updated INTEGER,
        UNIQUE(owner,workspace),UNIQUE(owner,identity));
      CREATE TABLE IF NOT EXISTS mac_hidden(project TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS mac_notes(project TEXT,branch TEXT,revision INTEGER,text TEXT,updated INTEGER,PRIMARY KEY(project,branch));
      CREATE TABLE IF NOT EXISTS mac_game_links(project TEXT PRIMARY KEY,namespace TEXT UNIQUE,game TEXT UNIQUE);
      CREATE TABLE IF NOT EXISTS film_grants(project TEXT,client TEXT,role TEXT,PRIMARY KEY(project,client,role));
      CREATE TABLE IF NOT EXISTS film_items(project TEXT,id TEXT,value TEXT,PRIMARY KEY(project,id));
      CREATE TABLE IF NOT EXISTS film_requests(project TEXT,key TEXT,value TEXT,PRIMARY KEY(project,key));
      CREATE TABLE IF NOT EXISTS film_events(cursor INTEGER PRIMARY KEY AUTOINCREMENT,project TEXT,key TEXT,value TEXT);
      CREATE INDEX IF NOT EXISTS film_history ON film_events(project,cursor);
    `);
  }
  command(reg: Registration, raw: unknown): unknown {
    const p = projectCommand.parse(raw),
      db = this.store.db,
      mac = reg.product === "companion-mac";
    if (
      !mac &&
      (reg.product !== "companion-app" ||
        reg.id === "embedded" ||
        !("role" in p) ||
        p.role === "chat" ||
        p.action === "grant")
    )
      reject("Operação exclusiva do Companion.");
    const owner = namespace({ ...reg, workspace: "" });
    if (p.action === "network") {
      const existing = db
        .prepare("SELECT identity FROM mac_projects WHERE owner=? AND workspace=?")
        .get(owner, reg.workspace) as { identity: string } | undefined;
      if (existing && existing.identity !== folder(reg.workspace)) conflict("Confira a pasta do projeto.");
      return memoryNetwork(this.store, reg, { query: p.query, focus: p.focus, offset: p.offset });
    }
    if (p.action === "list") {
      if (reg.workspace) reject("Abra o seletor do Companion.");
      return db
        .prepare(
          "SELECT id,name,type,workspace,exists(SELECT 1 FROM mac_hidden WHERE project=id) AS hidden FROM mac_projects WHERE owner=? ORDER BY updated DESC,rowid DESC"
        )
        .all(owner);
    }
    return db.transaction(() => {
      const identity = folder(reg.workspace);
      const current = db
        .prepare("SELECT * FROM mac_projects WHERE owner=? AND workspace=?")
        .get(owner, reg.workspace) as Project | undefined;
      if (current && current.identity !== identity)
        conflict("A pasta foi substituída. Confira o vínculo antes de continuar.");
      if (p.action === "current") {
        if (!current) return null;
        db.prepare("UPDATE mac_projects SET updated=? WHERE id=?").run(Date.now(), current.id);
        return current;
      }
      if (p.action === "create") {
        if (
          current ||
          db.prepare("SELECT id FROM mac_projects WHERE owner=? AND identity=?").get(owner, identity)
        )
          conflict("Pasta já cadastrada. Use o seletor de projetos.");
        const id = randomUUID();
        db.prepare("INSERT INTO mac_projects VALUES(?,?,?,?,?,?,?)").run(
          id,
          owner,
          p.name,
          p.type,
          reg.workspace,
          identity,
          Date.now()
        );
        if (p.type === "game") {
          if (!this.games) reject("Game Studio indisponível.");
          const found = this.games.list(reg, 0, 2).projects;
          if (found.length > 1) conflict("Há vários jogos nesta pasta. Abra uma pasta com um só jogo.");
          const dimension = p.dimension ?? "2d";
          const game =
            found[0] ??
            this.games.create(reg, {
              requestId: id,
              document: {
                title: p.name,
                schemaVersion: 2,
                engine: dimension === "2d" ? "phaser" : "babylon",
                design: null,
                files: [],
                assets: [],
                brief: {
                  request: p.name,
                  audience: "A definir",
                  genre: "A definir",
                  dimension,
                  playMode: "single-player",
                  players: { min: 1, max: 1 },
                  devices: ["desktop"],
                  inputs: ["keyboard", "pointer"],
                },
              },
            });
          db.prepare("INSERT INTO mac_game_links VALUES(?,?,?)").run(id, namespace(reg), game.id);
        }
        return { id, name: p.name, type: p.type, workspace: reg.workspace };
      }
      const project = db.prepare("SELECT * FROM mac_projects WHERE id=?").get(p.project) as
        | (Project & { owner: string })
        | undefined;
      if (!project || project.identity !== identity || (mac && project.owner !== owner))
        reject("Confira o projeto e a pasta.");
      if (p.action === "reconnect") {
        if (
          current ||
          existsSync(project.workspace) ||
          this.store.workspaceStatus(project.workspace).busy ||
          this.store.workspaceStatus(reg.workspace).busy
        )
          conflict("O caminho anterior ainda existe ou há trabalho ativo.");
        const old = namespace({ ...reg, workspace: project.workspace }),
          next = namespace(reg);
        for (const table of ["work_memory_nodes", "workspace_memory", "app_decision_history"]) {
          if (db.prepare("SELECT 1 FROM " + table + " WHERE namespace=? LIMIT 1").get(next))
            conflict("O destino já tem memória.");
          db.prepare("UPDATE " + table + " SET namespace=? WHERE namespace=?").run(next, old);
        }
        if (project.type === "game") {
          const binding = db.prepare("SELECT game FROM mac_game_links WHERE project=?").get(project.id) as
            | { game: string }
            | undefined;
          if (binding) {
            if (db.prepare("SELECT 1 FROM game_file_references WHERE project=? LIMIT 1").get(binding.game))
              conflict("Jogo com arquivos vinculados. Volte à pasta original para preservar os materiais.");
            if (db.prepare("SELECT 1 FROM game_projects WHERE namespace=? LIMIT 1").get(next))
              conflict("O destino já tem jogos.");
            for (const table of [
              "mac_game_links",
              "game_projects",
              "game_project_events",
              "game_project_mutations",
            ])
              db.prepare("UPDATE " + table + " SET namespace=? WHERE namespace=?").run(next, old);
          }
        }
        db.prepare("DELETE FROM film_grants WHERE project=?").run(project.id);
        db.prepare("UPDATE mac_projects SET workspace=?,updated=? WHERE id=?").run(
          reg.workspace,
          Date.now(),
          project.id
        );
        return { previous: project.workspace };
      }
      if (project.workspace !== reg.workspace) reject("Abra a pasta do projeto.");
      if (p.action === "archive") {
        if (p.hidden) db.prepare("INSERT OR IGNORE INTO mac_hidden VALUES(?)").run(project.id);
        else db.prepare("DELETE FROM mac_hidden WHERE project=?").run(project.id);
        return { hidden: p.hidden };
      }
      if (p.action === "note") {
        if (!branches[project.type].includes(p.branch)) reject("Ramo de outro tipo de projeto.");
        const previous = db
          .prepare("SELECT revision FROM mac_notes WHERE project=? AND branch=?")
          .get(project.id, p.branch) as { revision: number } | undefined;
        if ((previous?.revision ?? 0) !== p.revision)
          conflict("Esta nota mudou. Reabra o projeto para comparar.");
        db.prepare("INSERT OR REPLACE INTO mac_notes VALUES(?,?,?,?,?)").run(
          project.id,
          p.branch,
          p.revision + 1,
          p.text.trim(),
          Date.now()
        );
        return { revision: p.revision + 1 };
      }
      if (p.action === "branches") {
        const rows = branches[project.type].map((branch) => {
          const note = db
            .prepare("SELECT text,revision FROM mac_notes WHERE project=? AND branch=?")
            .get(project.id, branch) as { text: string; revision: number } | undefined;
          return { branch, text: note?.text ?? "", revision: note?.revision ?? 0, entries: [] as string[] };
        });
        const push = (index: number, text: string) => rows[index]!.entries.push(text);
        if (project.type === "film") {
          for (const row of db
            .prepare("SELECT value FROM film_items WHERE project=? ORDER BY rowid")
            .all(project.id) as { value: string }[]) {
            const i = JSON.parse(row.value) as Item;
            if (!i.removed)
              push(
                ["scene", "shot"].includes(i.kind)
                  ? 1
                  : ["character", "presence", "variant"].includes(i.kind)
                    ? 2
                    : ["image", "take", "sound"].includes(i.kind)
                      ? 3
                      : ["adoption", "use"].includes(i.kind)
                        ? 4
                        : 0,
                i.title + " · v" + i.revision
              );
          }
        } else if (project.type === "game") {
          const link = db.prepare("SELECT game FROM mac_game_links WHERE project=?").get(project.id) as
            | { game: string }
            | undefined;
          if (link && this.games) {
            const game = this.games.get(reg, link.game);
            push(0, game.title + " · " + game.dimension.toUpperCase() + " · " + game.engine);
            push(3, "Game Studio · revisão " + game.revision);
            const current = db
              .prepare("SELECT value FROM game_revisions WHERE project=? AND revision=?")
              .get(game.id, game.revision) as { value: string };
            const { document } = JSON.parse(current.value);
            for (const asset of document.assets) push(2, asset.name || asset.id);
            for (const level of document.design?.levels ?? []) push(1, level.name || level.id);
          }
        } else {
          for (const row of db
            .prepare(
              "SELECT kind,value FROM work_memory_nodes WHERE namespace=? AND deleted=0 AND coalesce(json_extract(value,'$.disabled'),0)=0 AND kind IN ('direction','procedure','blocker','decision','finding') ORDER BY updated DESC LIMIT 100"
            )
            .all(namespace(reg)) as { kind: string; value: string }[]) {
            const v = JSON.parse(row.value);
            push(
              row.kind === "procedure" ? 1 : row.kind === "blocker" ? 2 : 0,
              [v.title, v.summary].filter(Boolean).join(" · ")
            );
          }
        }
        return rows;
      }
      if (project.type !== "film") reject("Abra o projeto de filme.");
      if (p.action === "grant") {
        if (p.role === "chat") reject("A conversa pertence ao Companion.");
        if (!p.enabled)
          db.prepare("DELETE FROM film_grants WHERE project=? AND client=? AND role=?").run(
            p.project,
            p.client,
            p.role
          );
        else {
          const client = this.store.clientRegistration(p.client);
          if (
            p.client !== "embedded" &&
            (!client || client.product !== "companion-app" || client.workspace !== reg.workspace)
          )
            reject("Editor sem registro nesta pasta.");
          db.prepare("INSERT OR IGNORE INTO film_grants VALUES(?,?,?)").run(p.project, p.client, p.role);
        }
        return { enabled: p.enabled };
      }
      const actor = contentHash([reg.id, p.role]);
      const authorized = (client: string, role: string) =>
        !!db
          .prepare("SELECT 1 FROM film_grants WHERE project=? AND client=? AND role=?")
          .get(p.project, client, role);
      if (p.role !== "chat" && !authorized(mac ? "embedded" : reg.id, p.role))
        reject("Autorize este editor no projeto.");
      const all = () =>
        (
          db.prepare("SELECT value FROM film_items WHERE project=?").all(p.project) as { value: string }[]
        ).map((r) => JSON.parse(r.value) as Item);
      if (p.action === "read") {
        const page = db
          .prepare(
            "SELECT cursor,value FROM film_events WHERE project=? AND cursor>? ORDER BY cursor LIMIT 101"
          )
          .all(p.project, p.after ?? 0) as { cursor: number; value: string }[];
        const events = page.slice(0, 100);
        const pending = mac
          ? (db
              .prepare(
                `SELECT key,json_extract(value,'$.external') AS client,
          json_extract(value,'$.next[0].role') AS role, json_extract(value,'$.reason') AS reason,
          json_extract(value,'$.proof') AS proof,json_extract(value,'$.next') AS changes
          FROM film_requests WHERE project=? AND json_extract(value,'$.external') IS NOT NULL
          AND json_extract(value,'$.result') IS NULL AND json_extract(value,'$.confirmation')=1
          ORDER BY rowid DESC LIMIT 20`
              )
              .all(p.project) as {
              key: string;
              client: string;
              role: string;
              reason: string;
              proof: string;
              changes: string;
            }[])
          : [];
        return {
          items: events.map((e) => JSON.parse(e.value)),
          cursor: events.at(-1)?.cursor ?? p.after ?? 0,
          more: page.length > 100,
          ...(page.length <= 100 ? { review: review(all()) } : {}),
          ...(mac
            ? {
                pending: pending
                  .filter((d) => authorized(d.client, d.role))
                  .map(({ changes, ...d }) => ({ ...d, next: JSON.parse(changes) })),
                grants: db.prepare("SELECT client,role FROM film_grants WHERE project=?").all(p.project),
              }
            : {}),
        };
      }
      const request = (key: string): Draft | undefined => {
        const row = db
          .prepare("SELECT value FROM film_requests WHERE project=? AND key=?")
          .get(p.project, key) as { value: string } | undefined;
        if (row) {
          const draft = JSON.parse(row.value) as Draft;
          if (
            draft.actor !== actor &&
            !(
              mac &&
              p.role === "chat" &&
              p.action === "apply" &&
              draft.external &&
              draft.confirmation &&
              authorized(draft.external, draft.next[0]!.role) &&
              this.store.clientRegistration(draft.external)?.workspace === reg.workspace
            )
          )
            reject("Pedido de outro editor.");
          return draft;
        }
      };
      const get = (id: string): Item | null => {
        const row = db.prepare("SELECT value FROM film_items WHERE project=? AND id=?").get(p.project, id) as
          | { value: string }
          | undefined;
        return row ? JSON.parse(row.value) : null;
      };
      const impact = (items: Item[]) => {
        const original = all(),
          byId = new Map(original.map((i) => [i.id, i]));
        const prior = review(original);
        for (const item of items) byId.set(item.id, item);
        const after = review([...byId.values()]);
        const affected = new Set(
          Object.keys(after).filter(
            (id) => contentHash(prior[id] ?? []) !== contentHash(after[id]) && !items.some((i) => i.id === id)
          )
        );
        return [...affected].sort();
      };
      const existing = request(p.key);
      if (p.action === "apply") {
        if (!existing || existing.proof !== p.proof) reject("Prepare a mudança novamente.");
        if (existing.result) return existing.result;
        if (existing.confirmation && (!p.confirmed || !mac)) reject("Confirme esta mudança no Companion.");
        for (const [id, revision] of Object.entries(existing.dependencies)) {
          const actual = get(id);
          if ((actual?.revision ?? 0) !== revision)
            conflict("O item mudou. Compare as versões.", { actual, proposed: existing.next });
        }
        if (contentHash(impact(existing.next)) !== contentHash(existing.impact))
          conflict("Os vínculos mudaram. Revise o alcance.");
        for (const item of existing.next) {
          const value = JSON.stringify(item);
          db.prepare("INSERT OR REPLACE INTO film_items VALUES(?,?,?)").run(p.project, item.id, value);
          db.prepare("INSERT INTO film_events(project,key,value) VALUES(?,?,?)").run(p.project, p.key, value);
        }
        existing.result = { items: existing.next };
        db.prepare("UPDATE film_requests SET value=? WHERE project=? AND key=?").run(
          JSON.stringify(existing),
          p.project,
          p.key
        );
        return existing.result;
      }
      const hash = contentHash(p);
      if (existing) {
        if (existing.hash !== hash) conflict("Identificador já utilizado.");
        return existing;
      }
      let next: Item[];
      if (p.action === "undo") {
        const original = request(p.original);
        if (!original?.result) conflict("Mudança indisponível.");
        next = original.next.map((item, i) => ({
          ...(original.before[i] ?? { ...item, removed: true }),
          revision: item.revision + 1,
        }));
      } else next = p.changes.map((c) => ({ ...c, revision: c.revision + 1, role: p.role }));
      const ids = new Set(next.map((i) => i.id));
      if (ids.size !== next.length) conflict("Item repetido.");
      const dependencies: Record<string, number> = {};
      const before = next.map((item) => {
        if (p.role !== "chat" && !rights[p.role].includes(item.kind))
          reject("Tipo de alteração fora do escopo do editor.");
        const old = get(item.id);
        if ((old?.revision ?? 0) !== item.revision - 1 || (old && item.kind !== old.kind))
          conflict("Revisão divergente.", { actual: old, proposed: item });
        dependencies[item.id] = item.revision - 1;
        if (item.removed) return old;
        if (p.action === "prepare") {
          if (
            item.origin &&
            (!mac ||
              (item.origin.editor !== p.role &&
                (!old?.origin || contentHash(item.origin) !== contentHash(old.origin))))
          )
            reject("A origem pertence a outro editor.");
          if (
            old?.origin &&
            (item.origin?.document !== old.origin.document ||
              item.origin.native !== old.origin.native ||
              item.origin.editor !== old.origin.editor)
          )
            reject("Preserve a origem do documento.");
          if (item.origin?.sha256 && item.file && item.file.sha256 !== item.origin.sha256)
            reject("O material difere da origem.");
          if (item.presence && item.kind !== "presence") reject("Modo de presença inválido.");
        }
        if (item.kind === "use" && (!item.timing || !item.links.length))
          reject("Indique material, faixa e duração.");
        if (["proposal", "adoption", "presence"].includes(item.kind) && !item.links.length)
          reject("Selecione o item relacionado.");
        for (const link of item.links) {
          const target = next.find((i) => i.id === link) ?? get(link);
          if (link === item.id || !target || target.removed) conflict("Vínculo inválido.");
          if (!ids.has(link)) dependencies[link] = target.revision;
        }
        return old;
      });
      if (p.action !== "undo")
        for (const item of next) {
          const linked = item.links.map((id) => (next.find((i) => i.id === id) ?? get(id))!);
          if (
            item.kind === "presence" &&
            (!item.presence ||
              !linked.some((i) => i.kind === "shot") ||
              !linked.some((i) => ["character", "variant"].includes(i.kind)))
          )
            reject("Escolha um plano, uma ficha e o modo de presença.");
          if (
            item.kind === "adoption" &&
            (!linked.some((i) => ["shot", "presence", "character", "variant"].includes(i.kind)) ||
              !linked.some((i) => ["image", "take", "sound"].includes(i.kind)))
          )
            reject("Escolha o destino e o material da adoção.");
          item.linkedContents = Object.fromEntries(linked.map((i) => [i.id, content(i)]));
          item.linkedRevisions = Object.fromEntries(
            item.links.map((id) => [id, next.find((i) => i.id === id)?.revision ?? dependencies[id]!])
          );
          if (
            item.kind === "use" &&
            !item.links.some((id) =>
              ["image", "take", "sound"].includes((next.find((i) => i.id === id) ?? get(id))!.kind)
            )
          )
            reject("O uso exige uma imagem, tomada ou som.");
        }
      const affected = impact(next);
      for (const id of affected) dependencies[id] = get(id)!.revision;
      const draft: Draft = {
        ...(!mac ? { external: reg.id } : {}),
        actor,
        hash,
        reason: p.action === "prepare" ? p.reason : "Desfazer",
        before,
        next,
        dependencies,
        impact: affected,
        affectedTitles: affected.map((id) => get(id)!.title),
        confirmation:
          p.role === "chat" ||
          next.length > 1 ||
          !!affected.length ||
          next.some((item) => ["use", "adoption", "character", "decision"].includes(item.kind)),
        proof: contentHash({ hash, actor, dependencies, affected }),
      };
      db.prepare("INSERT INTO film_requests VALUES(?,?,?)").run(p.project, p.key, JSON.stringify(draft));
      return draft;
    })();
  }
}
