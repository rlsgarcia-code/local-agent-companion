import type { RunMediaConsent } from "./media-consent";
import { AcquisitionError, sourceURL, type CopyFormat } from "./audio-acquisition";
import type { VideoReference } from "./youtube-results";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import { createWriteStream, constants } from "node:fs";
import { open, mkdir, realpath, stat, link, unlink, readdir, mkdtemp, rm } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import * as path from "node:path";
import {
  mediaTools,
  mediaRead,
  type MediaInput,
  type MediaTool,
  type MediaReply,
} from "@companion/client-sdk/contracts";

const mime: Record<string, string> = {
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".m4a": "audio/mp4",
  ".flac": "audio/flac",
  ".ogg": "audio/ogg",
  ".opus": "audio/ogg",
  ".aac": "audio/aac",
  ".mp4": "video/mp4",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4v": "video/mp4",
};
// Check the container signature before admitting a file. Codec support is confirmed by playback.
function validContainer(ext: string, b: Buffer) {
  const starts = (s: string) => b.subarray(0, s.length).toString("latin1") === s;
  switch (ext) {
    case ".wav":
      return (starts("RIFF") || starts("RF64")) && b.toString("ascii", 8, 12) === "WAVE";
    case ".ogg":
    case ".opus":
      return starts("OggS");
    case ".flac":
      return starts("fLaC");
    case ".webm":
      return b.readUInt32BE(0) === 0x1a45dfa3;
    case ".mp3":
    case ".aac":
      return starts("ID3") || (b[0] === 255 && (b[1]! & 224) === 224);
    default:
      return ["ftyp", "moov", "wide", "mdat", "free"].includes(b.toString("ascii", 4, 8));
  }
}
type Filter = NonNullable<MediaInput<"media_search">["filters"]>;
type Item = {
  id: string;
  title: string;
  artist?: string;
  tags?: string[];
  year?: number;
  related?: string[];
  manual?: string[];
  inferred?: string[];
  mode: "copy" | "link" | "reference";
  type: "audio" | "video" | "link";
  url?: string;
  duration?: string;
  sourceId?: string;
  expires?: number;
  revision: number;
  available?: boolean;
};
type Entry = { item: Item; file?: string; identity?: string; mime?: string };
type Collection = {
  id: string;
  title: string;
  kind: "fixed" | "smart" | "playlist";
  filters?: Filter;
  members: string[];
  revision: number;
};
export type Queue = { ids: string[]; index: number; position: number; playing: boolean; revision: number;
  // Natural ends in this exact sequence, including repeated IDs.
  completedCount?: number;
};
const ok = (data: unknown, detail: string): MediaReply => ({ ok: true, data, detail });
function matches(item: Item, query: string, f?: Filter) {
  const words = [item.title, item.artist, ...(item.tags ?? [])].join(" ").toLowerCase();
  return (
    [query, f?.text].every((q) => !q || words.includes(q.toLowerCase())) &&
    (!f?.tag || item.tags?.some((t) => t.toLowerCase() === f.tag!.toLowerCase())) &&
    (!f?.artist || item.artist?.toLowerCase().includes(f.artist.toLowerCase())) &&
    (!f?.year || item.year === f.year) &&
    (!f?.type || item.type === f.type)
  );
}
const identity = (s: { dev: number; ino: number; size: number; mtimeMs: number }) =>
  [s.dev, s.ino, s.size, s.mtimeMs].join(":");
export function overlaps(a: string, b: string) {
  const inside = (p: string, q: string) => p === q || p.startsWith(q.endsWith(path.sep) ? q : q + path.sep);
  return inside(a, b) || inside(b, a);
}
type WebOptions = {
  allowed: () => boolean;
  confirmReferences?: (title: string, items: readonly Readonly<Item>[]) => Promise<boolean>;
  acquire?: (source: Readonly<Item>, directory: string, signal: AbortSignal, consent: RunMediaConsent | undefined, format: CopyFormat) => Promise<void>;
  search: (query:string, consent?: RunMediaConsent) => Promise<VideoReference[]>;
};
export class MissingInputError extends Error {}
export class ConsentDeclined extends Error {}
export class MediaLibrary {
  private db: DatabaseSync;
  private candidates = new Map<string, Item>();
  constructor(
    private root: string,
    private web: WebOptions,
  ) {
    this.db = new DatabaseSync(path.join(root, "catalog.sqlite"));
    this.db.exec(
      "PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS entries (id TEXT PRIMARY KEY,record TEXT NOT NULL); CREATE TABLE IF NOT EXISTS collections (id TEXT PRIMARY KEY,record TEXT NOT NULL); CREATE TABLE IF NOT EXISTS player (id INTEGER PRIMARY KEY, record TEXT NOT NULL); CREATE TABLE IF NOT EXISTS operations (id TEXT PRIMARY KEY,result TEXT NOT NULL)",
    );
    this.db.exec(`
      CREATE INDEX IF NOT EXISTS expires ON entries(json_extract(record,'$.item.expires'));
      CREATE VIRTUAL TABLE IF NOT EXISTS search_items USING fts5(words,tokenize='trigram');
      CREATE TRIGGER IF NOT EXISTS search_insert AFTER INSERT ON entries BEGIN
        INSERT INTO search_items(rowid,words) VALUES(new.rowid,
          json_extract(new.record,'$.item.title') || ' ' ||
          coalesce(json_extract(new.record,'$.item.artist'),'') || ' ' ||
          coalesce((SELECT group_concat(value,' ') FROM json_each(new.record,'$.item.tags')),''));
      END;
      CREATE TRIGGER IF NOT EXISTS search_delete AFTER DELETE ON entries BEGIN
        DELETE FROM search_items WHERE rowid=old.rowid;
      END;
      PRAGMA recursive_triggers=ON;
    `);
    this.deleteExpired();
    const queue = this.queue();
    delete queue.completedCount;
    this.persist({ ...queue, playing: false, revision: queue.revision + Number(queue.playing) });
  }
  close() {
    this.cancelAcquisition();
    this.db.close();
  }
  private get(id: string) {
    const r = this.db.prepare("SELECT record FROM entries WHERE id=?").get(id);
    return r ? (JSON.parse(String(r.record)) as Entry) : undefined;
  }
  private put(e: Entry) {
    this.db.prepare("INSERT OR REPLACE INTO entries VALUES(?,?)").run(e.item.id, JSON.stringify(e));
  }
  private search(query: string, filters: Filter | undefined, offset: number, limit: number) {
    // The parameter is a literal phrase, never an FTS expression from the agent.
    const term = [query, filters?.text, filters?.tag, filters?.artist].find((t) => t && [...t].length >= 3);
    const where = term ? " WHERE rowid IN (SELECT rowid FROM search_items WHERE words MATCH ?)" : "";
    const params = term ? ['"' + term.replaceAll('"', '""') + '"'] : [];
    const rows = this.db.prepare("SELECT record FROM entries" + where + " ORDER BY rowid DESC");
    let count = 0;
    const items: Item[] = [];
    for (const row of rows.iterate(...params)) {
      const item = (JSON.parse(String(row.record)) as Entry).item;
      if (!matches(item, query, filters)) continue;
      if (count++ >= offset && items.length < limit) items.push(item);
    }
    return { items, count };
  }
  collections(): Collection[] {
    return this.db
      .prepare("SELECT record FROM collections ORDER BY rowid DESC")
      .all()
      .map((r) => JSON.parse(String(r.record)));
  }
  private deleteExpired() {
    // Keep the user's bookmark, tags and edits even after provider metadata expires.
    const expired = this.db
      .prepare("SELECT record FROM entries WHERE json_extract(record,'$.item.expires')<=?")
      .all(Date.now());
    for (const row of expired) {
      const entry = JSON.parse(String(row.record)) as Entry;
      const item = entry.item;
      const own = (field: string) => item.manual?.includes(field) || item.inferred?.includes(field);
      if (!own("title")) item.title = "YouTube · " + (item.sourceId ?? item.id).slice(3);
      if (!own("artist")) delete item.artist;
      delete item.duration;
      delete item.expires;
      item.revision++;
      this.put(entry);
    }
    for (const [id, v] of this.candidates) if (v.expires! <= Date.now()) this.candidates.delete(id);
  }
  private async lookup(file: string, root?: string) {
    const name = await realpath(file);
    if ((root && name !== root && !name.startsWith(root + path.sep)) || overlaps(this.root, name))
      throw Error("Fora da seleção.");
    const ext = path.extname(name).toLowerCase();
    if (!Object.hasOwn(mime, ext)) throw Error("Formato não suportado.");
    return { name, ext };
  }
  async importLocal(
    file: string,
    mode: "copy" | "link",
    signal?: AbortSignal,
    root?: string,
    replace?: string,
  ) {
    const { name, ext } = await this.lookup(file, root);
    const handle = await open(name, constants.O_RDONLY | constants.O_NOFOLLOW);
    const tmp = path.join(this.root, "staging", randomUUID());
    try {
      const s = await handle.stat();
      if (!s.isFile() || s.size < 12) throw Error("Arquivo inválido.");
      const header = Buffer.alloc(12);
      if ((await handle.read(header, 0, 12, 0)).bytesRead !== 12 || !validContainer(ext, header))
        throw Error("Formato inválido.");
      signal?.throwIfAborted();
      let target = name;
      if (mode === "copy") {
        await mkdir(path.dirname(tmp), { recursive: true, mode: 0o700 });
        const hash = createHash("sha256");
        await pipeline(
          handle.createReadStream({ autoClose: false }),
          new Transform({
            transform(chunk, _enc, callback) {
              hash.update(chunk);
              callback(null, chunk);
            },
          }),
          createWriteStream(tmp, { flags: "wx", mode: 0o600 }),
          { signal },
        );
        if (identity(await handle.stat()) !== identity(s)) throw Error("Arquivo alterado durante a cópia.");
        target = path.join(this.root, "media", hash.digest("hex"));
        await mkdir(path.dirname(target), { recursive: true, mode: 0o700 });
        await link(tmp, target).catch((e: NodeJS.ErrnoException) => {
          if (e.code !== "EEXIST") throw e;
        });
      }
      const id =
        replace ??
        createHash("sha256")
          .update(mode + target)
          .digest("hex");
      const version = identity(await stat(target));
      const old = this.get(id);
      if (replace && old?.item.mode !== "link") throw Error("Vínculo inválido.");
      if (old && !replace) return { item: old.item, duplicate: true };
      const item: Item = {
        ...old?.item,
        id,
        mode,
        title: old?.item.title ?? path.basename(name, ext).slice(0, 120),
        type: mime[ext]!.startsWith("audio") ? "audio" : "video",
        revision: (old?.item.revision ?? 0) + 1,
      };
      this.put({ item, file: target, identity: version, mime: mime[ext] });
      return { item, duplicate: false };
    } finally {
      await handle.close();
      await unlink(tmp).catch(() => {});
    }
  }
  async importSelection(
    files: string[],
    mode: "copy" | "link",
    signal: AbortSignal,
    progress: (text: string) => void,
  ) {
    let added = 0,
      duplicates = 0,
      failed = 0;
    const walk = async (file: string, root?: string): Promise<void> => {
      signal.throwIfAborted();
      try {
        const name = await realpath(file);
        if ((root && !name.startsWith(root + path.sep)) || overlaps(this.root, name))
          throw Error("Fora da seleção.");
        if ((await stat(name)).isDirectory()) {
          for (const e of await readdir(name, { withFileTypes: true })) {
            if (
              !e.name.startsWith(".") &&
              !e.isSymbolicLink() &&
              (e.isDirectory() || (e.isFile() && Object.hasOwn(mime, path.extname(e.name).toLowerCase())))
            )
              await walk(path.join(name, e.name), root ?? name);
          }
          return;
        }
        progress("Importando " + path.basename(file));
        const r = await this.importLocal(name, mode, signal, root);
        if (r.duplicate) duplicates++;
        else added++;
      } catch {
        signal.throwIfAborted();
        failed++;
      }
    };
    for (const file of files) await walk(file);
    return { added, duplicates, failed };
  }
  // A saved ID identifies a record even when its backing file has moved.
  // Probe each distinct local object once per request, never persist a probe.
  private async checkAvailability(items: Item[]) {
    const probes = new Map<string, Promise<boolean>>();
    for (const item of items) {
      if (item.mode === "reference") {
        delete item.available;
        continue;
      }
      if (probes.has(item.id)) continue;
      probes.set(item.id, this.resolve(item.id).then(() => true, () => false));
    }
    for (const item of items) {
      if (item.mode === "reference") continue;
      const probe = probes.get(item.id);
      if (probe) item.available = await probe;
    }
  }
  private async matchesFile(file: string, expected: string | undefined) {
    try {
      return await realpath(file) === file && identity(await stat(file)) === expected;
    } catch {
      // The catalog path is private. Surface one actionable, path-free error.
      return false;
    }
  }
  async resolve(id: string) {
    const e = this.get(id);
    if (!e?.file || !e.mime || e.item.mode === "reference" ||
        !await this.matchesFile(e.file, e.identity))
      throw Error("Arquivo indisponível. Confira se a cópia local está acessível.");
    return { file: e.file, mime: e.mime };
  }
  // Chromium probes byte ranges before it knows a local track's duration.
  // Keep the validated descriptor open for exactly one bounded stream.
  async stream(id: string, request: Request): Promise<Response> {
    if (!["GET","HEAD"].includes(request.method)) return new Response(null, {status:405});
    const entry = this.get(id);
    if (!entry?.file || !entry.mime || entry.item.mode === "reference" ||
        await realpath(entry.file) !== entry.file) throw Error("Arquivo indisponível.");
    const file = await open(entry.file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    let streaming = false;
    const close = () => {
      request.signal.removeEventListener("abort", close);
      return file.close();
    };
    try {
      const info = await file.stat();
      if (!info.isFile() || identity(info) !== entry.identity) throw Error("Arquivo alterado.");
      const size = info.size;
      const headers = new Headers({
        "Accept-Ranges":"bytes", "Content-Type":entry.mime, "Cache-Control":"no-store",
      });
      const range = request.method === "GET" ? request.headers.get("range") : null;
      let start = 0, end = size - 1;
      if (range !== null) {
        const match = /^bytes=(\d*)-(\d*)$/i.exec(range);
        if (match?.[1]) {
          start = Number(match[1]);
          if (match[2]) end = Math.min(end, Number(match[2]));
        } else if (match?.[2]) start = Math.max(0, size - Number(match[2]));
        else start = size;
        if (start > end) {
          headers.set("Content-Range", "bytes */" + size);
          return new Response(null, {status:416, headers});
        }
        headers.set("Content-Range", "bytes " + start + "-" + end + "/" + size);
      }
      headers.set("Content-Length", String(end - start + 1));
      if (request.method === "HEAD" || !size) return new Response(null,{headers});
      request.signal.throwIfAborted();
      request.signal.addEventListener("abort", close, {once:true});
      const body = new ReadableStream<Uint8Array>({
        async pull(controller) {
          try {
            request.signal.throwIfAborted();
            const buffer = new Uint8Array(Math.min(65536, end - start + 1));
            const { bytesRead } = await file.read(buffer,0,buffer.length,start);
            if (!bytesRead) throw Error("Fim de arquivo inesperado.");
            start += bytesRead;
            controller.enqueue(buffer.subarray(0,bytesRead));
            if (start > end) { controller.close(); await close(); }
          } catch (error) { controller.error(error); await close(); }
        },
        cancel:close,
      });
      const response = new Response(body, {status:range === null ? 200 : 206, headers});
      streaming = true;
      return response;
    } finally {
      if (!streaming) await close();
    }
  }

  async remove(id: string, erase: boolean) {
    const entry = this.get(id);
    if (!entry) return;
    if (erase && entry.item.mode !== "copy") throw Error("O original é protegido.");
    if (this.queue().ids.includes(id)) throw Error("Retire o item da fila antes de remover.");
    this.db.prepare("DELETE FROM entries WHERE id=?").run(id);
    for (const c of this.collections())
      if (c.members.includes(id)) {
        c.members = c.members.filter((m) => m !== id);
        c.revision++;
        this.saveCollection(c);
      }
    if (erase && entry.file && path.dirname(entry.file) === path.join(this.root, "media"))
      await unlink(entry.file);
  }
  // The broker exposes the same private catalog, never its paths. Project
  // only verified local videos and canonical references, including cache hits.
  async applicationCandidate(id:string) {
    this.deleteExpired();
    const entry = this.get(id);
    const item = entry?.item ?? this.candidates.get(id);
    if (!item || (item.expires && item.mode === "reference" && item.expires <= Date.now())) return;
    const sourceId = item.mode === "reference" ? item.id : item.sourceId;
    const url = sourceId && /^yt-[A-Za-z0-9_-]{11}$/.test(sourceId) ? sourceURL(sourceId) : undefined;
    if (item.mode === "reference" && (!url || item.url !== url)) return;
    const video = item.mode === "reference" ? this.db.prepare(
      "SELECT id FROM entries WHERE json_extract(record,'$.item.sourceId')=? AND json_extract(record,'$.item.type')='video'"
    ).get(id) : undefined;
    const local = video ? this.get(String(video.id)) : item.type === "video" ? entry : undefined;
    const live = local?.item.mode==="copy" && local.file && await this.matchesFile(local.file,local.identity);
    const latest = this.get(id)?.item ?? this.candidates.get(id);
    if (!latest || latest.revision !== item.revision || latest.mode !== item.mode) return;
    return { id, title:item.title, artist:item.artist, url, advertisedDuration:item.duration,
      local:!!live, ...(live && {itemId:local!.item.id}), sourceId:url ? sourceId : undefined,
      reference:item.mode === "reference", mime:live ? local!.mime : undefined };
  }

  async applicationVideo(id:string) {
    const entry = this.get(id);
    if (entry?.item.type !== "video" || !entry.file || !entry.identity || !entry.mime?.startsWith("video/") ||
        entry.item.mode !== "copy" || await realpath(entry.file) !== entry.file)
      throw Error("Vídeo indisponível.");
    const file = await open(entry.file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await file.stat();
      if (!stat.isFile() || identity(stat) !== entry.identity || this.get(id)?.identity !== entry.identity)
        throw Error("Mídia alterada.");
      const version = createHash("sha256").update(id + ":" + entry.identity).digest("hex");
      return {file, mime:entry.mime, size:stat.size, version};
    } catch (e) { await file.close(); throw e; }
  }

  /** Separate readers from the desktop player and the catalog writer. */
  applicationItem(id:string) {
    const item = this.get(id)?.item ?? this.candidates.get(id);
    return item && {...item};
  }

  private readonly pages = new Map<string, { query: string; items: Item[] }>();
  private async youtube(input: MediaInput<"media_search">, consent?: RunMediaConsent) {
    if (!this.web.allowed()) throw Error("O YouTube não está nos domínios permitidos da Web.");
    let items: Item[];
    if (input.cursor) {
      const page = this.pages.get(input.cursor);
      if (!page || input.query !== page.query)
        throw Error("Pesquisa expirada. Pesquise novamente.");
      items = page.items;
      this.pages.delete(input.cursor);
    } else {
      const rows = await this.web.search(input.query, consent);
      if (!this.web.allowed()) throw Error("Acesso Web revogado.");
      items = rows.map(r => ({
        id: "yt-" + r.id, type: "link", mode: "reference", title: r.title, artist: r.artist,
        url: "https://www.youtube.com/watch?v=" + r.id,
        duration: r.duration, revision: 1, expires: Date.now() + 30 * 86400000,
      }));
    }
    const current = items.slice(0,10);
    const next = items.length > 10 ? randomUUID() : undefined;
    if (next) {
      this.pages.set(next, {query: input.query, items: items.slice(10)});
      if (this.pages.size > 30) this.pages.delete(this.pages.keys().next().value!);
    }
    for (const item of current) {
      this.candidates.set(item.id, item);
      if (this.candidates.size > 300) this.candidates.delete(this.candidates.keys().next().value!);
    }
    return ok({ items: current, next }, current.length + " resultados no YouTube");
  }
  clearSearch() {
    this.pages.clear();
    this.candidates.clear();
  }
  private saveCollection(c: Collection) {
    this.db.prepare("INSERT OR REPLACE INTO collections VALUES(?,?)").run(c.id, JSON.stringify(c));
  }
  // Resolve only the explicitly selected, still-live results. Never trust a
  // model-supplied URL, or open a database transaction during UI consent.
  private async prepareReferences(q: MediaInput<"media_collection">, manual: boolean) {
    if (q.action !== "create" || q.kind !== "playlist") return [];
    if (manual && q.members?.length === 0) return [];
    if (!q.members?.length) throw new MissingInputError("Selecione os itens da playlist.");
    if (!q.title || q.id) throw Error("Informe título e tipo.");
    if (this.collections().some(c => c.title.toLowerCase() === q.title!.toLowerCase()))
      throw new MissingInputError("Coleção já existente. Confira a biblioteca antes de continuar.");
    const missing = [...new Set(q.members)].filter(id => !this.get(id));
    if (!missing.length) return [];
    const items = missing.map(id => {
      const item = this.candidates.get(id);
      if (!item || item.mode !== "reference" || item.url !== sourceURL(id))
        throw new MissingInputError("Referência indisponível. Consulte novamente a origem e use os IDs retornados.");
      return item;
    });
    if (!this.web.allowed() || !this.web.confirmReferences ||
        !await this.web.confirmReferences(q.title, items.map(item => ({...item}))))
      throw new ConsentDeclined("A inclusão de referências foi cancelada.");
    return items;
  }
  private collection(q: MediaInput<"media_collection">) {
    const list = this.collections();
    if (q.action === "list")
      return ok(
        list.map(({ id, title, kind, revision }) => ({ id, title, kind, revision })),
        list.length + " coleções",
      );
    const current = list.find((c) => c.id === q.id);
    if (q.action === "create" && (!q.title || !q.kind || q.id)) throw Error("Informe título e tipo.");
    const c: Collection =
      q.action === "create"
        ? { id: randomUUID(), title: q.title!, kind: q.kind!, members: [], filters: q.filters, revision: 0 }
        : (current ??
          (() => {
            throw Error("Coleção não encontrada.");
          })());
    if (q.action !== "get") {
      if (current && q.revision !== c.revision) throw Error("Coleção alterada. Atualize a seleção.");
      if (q.action === "create" && list.some((o) => o.title.toLowerCase() === c.title.toLowerCase()))
        throw Error("Coleção já existente.");
      if (c.kind === "smart") {
        if (q.action === "add" || !q.filters || !Object.keys(q.filters).length || q.members?.length)
          throw Error("Use filtros para a coleção dinâmica.");
        c.filters = q.filters;
      } else {
        if (!q.members || q.members.some((id) => !this.get(id)))
          throw Error("Importe os itens antes de adicioná-los.");
        c.members = [...new Set([...(q.action === "add" ? c.members : []), ...q.members])];
      }
      c.revision++;
      this.saveCollection(c);
    }
    const start = q.cursor ?? 0;
    const members = c.members.slice(start, start + 100);
    const { items, count } =
      c.kind === "smart"
        ? this.search("", c.filters, start, 100)
        : { items: members.flatMap((id) => this.get(id)?.item ?? []), count: c.members.length };
    return ok(
      {
        ...c,
        members,
        items,
        next: start + 100 < count ? start + 100 : undefined,
        count,
      },
      c.title + " · " + count + " itens",
    );
  }
  queue(): Queue {
    const row = this.db.prepare("SELECT record FROM player WHERE id=1").get();
    return row
      ? JSON.parse(String(row.record))
      : { ids: [], index: 0, playing: false, revision: 0, position: 0 };
  }
  persist(q: Queue) {
    this.db.prepare("INSERT OR REPLACE INTO player VALUES(1,?)").run(JSON.stringify(q));
  }
  // The only end witness is the native end event for this occurrence.
  // A pause, manual advance, seek, stale update or failure breaks continuity.
  recordPosition(id: string, position: number, revision: unknown, stopped: boolean, ended: boolean, seek = false) {
    const q = this.queue();
    if (q.ids[q.index] !== id || !Number.isFinite(position) || position < 0 ||
        (revision !== undefined && revision !== q.revision)) return false;
    if (stopped && !q.playing) return false;
    if (q.completedCount !== undefined && revision !== q.revision) return false;
    if (stopped && ended && !seek && revision === q.revision && q.index === q.ids.length - 1 &&
        q.completedCount === q.index) q.completedCount++;
    else if (stopped || seek || !q.playing) delete q.completedCount;
    q.position = position;
    if (stopped) {
      q.playing = false;
      q.revision++;
    }
    this.persist(q);
    return stopped;
  }
  playerView() {
    const { ids, index, playing, revision, position } = this.queue();
    const tracks = ids.map((id) => {
      const item = this.get(id)?.item;
      return { title: item?.title ?? "Indisponível", artist: item?.artist, type: item?.type };
    });
    return { tracks, index, playing, revision, position };
  }

  // Local physical controls share the agent's writer queue. Selection uses
  // an index so repeated tracks remain distinct and the order stays intact.
  transport(
    action: "select" | "stop" | "play" | "pause",
    revision: number,
    index: number | undefined,
    send: (q: Queue) => Promise<boolean>,
  ) {
    const work = this.tail.then(async () => {
      if (
        action === "select" &&
        (!Number.isInteger(index) || index === undefined || index < 0 || index >= this.queue().ids.length)
      )
        throw Error("Faixa inválida.");
      const result = await this.control(
        { action: action === "stop" || action === "pause" ? "pause" : "play", expectedRevision: revision },
        send,
        action === "select" ? index : undefined,
        action === "stop",
      );
      this.persist(result.data as Queue);
      this.recordCommit(result.data as Queue);
    });
    this.tail = work.catch(() => {});
    return work;
  }

  private async control(
    q: MediaInput<"media_player">,
    send: (queue: Queue) => Promise<boolean>,
    selection?: number,
    stop = false,
    naturalAdvance = false,
  ) {
    const next = this.queue();
    if (q.action === "state") return ok(next, "Estado do player");
    if (next.revision !== q.expectedRevision) throw Error("A fila mudou. Consulte o estado atual.");
    if (q.action === "play" && q.itemIds?.length) next.completedCount = 0;
    else if (naturalAdvance && q.action === "next" && next.playing && next.completedCount === next.index)
      next.completedCount++;
    else if (q.action !== "enqueue" || !next.playing) delete next.completedCount;
    const incoming = q.itemIds ?? [];
    if (incoming.some((id) => !this.get(id)?.file)) throw Error("A fila aceita somente arquivos locais.");
    if (q.action === "enqueue" && !incoming.length) throw Error("Selecione arquivos.");
    if (q.action === "enqueue") next.ids.push(...incoming);
    if (q.action === "play" && incoming.length) {
      next.ids = incoming;
      next.index = 0;
      next.position = 0;
    }
    if (q.action === "next") {
      next.index++;
      next.position = 0;
    }
    if (selection !== undefined) {
      next.index = selection;
      next.position = 0;
    }
    if (stop) next.position = 0;
    if (next.ids.length > 500) throw Error("Limite da fila atingido.");
    const active = next.ids[next.index];
    if (!active) throw Error("Fim da fila.");
    if (q.action !== "enqueue") {
      if (q.action !== "pause") await this.resolve(active);
      next.playing = q.action !== "pause";
      if (!(await send(next))) throw Error("O player não confirmou a operação.");
      if (q.action === "pause" && !stop) next.position = this.queue().position;
    }
    if (this.queue().revision !== next.revision) throw Error("A fila mudou.");
    next.revision++;

    return ok(
      next,
      "Fila · " + (next.index + 1) + " de " + next.ids.length + (next.playing ? " · tocando" : " · pausada"),
    );
  }
  private transfer?: { operation: string; sourceId: string; format: CopyFormat; controller: AbortController; result: Promise<MediaReply> };
  isTransferring() { return !!this.transfer; }
  cancelAcquisition(operation?: string) {
    if (operation === undefined || this.transfer?.operation === operation) this.transfer?.controller.abort();
  }

  private acquire(sourceId: string, operation: string, format: CopyFormat, consent?: RunMediaConsent) {
    if (this.transfer) {
      if (this.transfer.operation === operation && this.transfer.sourceId === sourceId && this.transfer.format === format) return this.transfer.result;
      throw Error("Já existe um download em andamento.");
    }
    const controller = new AbortController();
    const result = this.acquireOnce(sourceId, operation, controller.signal, format, consent).finally(() => {
      this.transfer = undefined;
    });
    this.transfer = {operation, sourceId, format, controller, result};
    return result;
  }

  applicationReceipt(operation:string) {
    const saved = this.db.prepare("SELECT result FROM operations WHERE id=?").get(operation);
    if (!saved) return;
    const result = JSON.parse(String(saved.result)) as MediaReply;
    const data = result.data as {itemId:string; sourceId:string; duplicate:boolean; format:string};
    return result.ok && data.format === "video" ? data : undefined;
  }

  private async acquireOnce(sourceId: string, operation: string, signal: AbortSignal, format: CopyFormat, consent?: RunMediaConsent): Promise<MediaReply> {
    const video = format === "video";
    const extension = video ? ".mp4" : ".mp3";
    const prior = this.db.prepare("SELECT result FROM operations WHERE id=?").get(operation);
    if (prior) {
      const reply = JSON.parse(String(prior.result));
      if (reply.data?.sourceId !== sourceId || (reply.data.format ?? "audio") !== format) throw Error("Operação incompatível.");
      return reply;
    }
    this.deleteExpired();
    const receipt = (itemId: string, duplicate: boolean) => {
      const reply = ok({itemId, sourceId, duplicate, ...(video ? {format} : {})},
        (video ? "Vídeo" : "Áudio") + (duplicate ? " já disponível na biblioteca" : " salvo na biblioteca"));
      this.db.prepare("INSERT INTO operations VALUES(?,?)").run(operation, JSON.stringify(reply));
      return reply;
    };
    const existing = this.db.prepare("SELECT id FROM entries WHERE json_extract(record,'$.item.sourceId')=? AND json_extract(record,'$.item.type')=?").get(sourceId, format);
    if (existing) {
      const id = String(existing.id);
      await this.resolve(id);
      signal.throwIfAborted();
      if (!consent?.external && !this.web.allowed()) throw Error("Domínio não permitido.");
      return receipt(id, true);
    }
    if (!this.web.allowed()) throw Error("Domínio não permitido.");
    const source = this.get(sourceId)?.item ?? this.candidates.get(sourceId);
    const confirm = this.web.acquire;
    if (!confirm || !source || source.mode !== "reference" || source.url !== sourceURL(sourceId))
      throw new MissingInputError("Escolha uma referência da biblioteca ou de uma pesquisa recente.");
    const staging = path.join(this.root, "staging");
    await mkdir(staging, {recursive:true, mode:0o700});
    const directory = await mkdtemp(path.join(staging, format + "-"));
    let created: string | undefined;
    try {
      signal.throwIfAborted();
      await confirm({...source}, directory, signal, consent, format);
      signal.throwIfAborted();
      const file = path.join(directory, format + extension);
      const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW);
      const hash = createHash("sha256");
      try {
        const info = await handle.stat();
        const header = Buffer.alloc(12);
        if (!info.isFile() || info.size < 512 || info.size > 128 * 1024 * 1024 ||
            (await handle.read(header, 0, 12, 0)).bytesRead !== 12 || !validContainer(extension,header))
          throw Error(video ? "O resultado não é um vídeo MP4 válido." : "O resultado não é um áudio MP3 válido.");
        for await (const chunk of handle.createReadStream({autoClose:false,signal})) hash.update(chunk);
        if (identity(info) !== identity(await handle.stat())) throw Error("A mídia mudou durante a importação.");
      } finally { await handle.close(); }
      const target = path.join(this.root, "media", hash.digest("hex"));
      const itemId = createHash("sha256").update("copy" + target).digest("hex");
      const fresh = () => {
        signal.throwIfAborted();
        const now = this.get(sourceId)?.item ?? this.candidates.get(sourceId);
        if (!this.web.allowed() || !now || now.revision !== source.revision || now.url !== source.url)
          throw Error("O acesso ou a referência mudou.");
      };
      fresh();
      if (this.get(itemId)) {
        await this.resolve(itemId);
        fresh();
        return receipt(itemId,true);
      }
      try {
        await link(file, target);
        created = target;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
        // A retained copy (or an interrupted commit) must match the digest.
        const saved = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW);
        try {
          const check = createHash("sha256");
          for await (const chunk of saved.createReadStream({autoClose:false,signal})) check.update(chunk);
          if (check.digest("hex") !== path.basename(target)) throw Error("Cópia local inconsistente.");
        } finally { await saved.close(); }
      }
      const version = identity(await stat(target));
      fresh();
      const {url: _url, ...metadata} = source;
      this.db.exec("BEGIN IMMEDIATE");
      try {
        const duplicate = !!this.get(itemId);
        if (!duplicate) this.put({file:target, identity:version, mime:mime[extension]!,
          item:{...metadata, sourceId, id:itemId, mode:"copy", type:format, revision:1}});
        const result = receipt(itemId, duplicate);
        this.db.exec("COMMIT");
        created = undefined;
        return result;
      } catch (error) { this.db.exec("ROLLBACK"); throw error; }
    } catch (error) {
      if (created) await unlink(created).catch(() => {});
      if (signal.aborted) throw Error("Download cancelado.");
      if (error instanceof AcquisitionError) throw error;
      if ((error as NodeJS.ErrnoException).code) throw Error("Falha ao importar a mídia. Confira o espaço disponível.");
      throw error;
    } finally {
      await rm(directory,{recursive:true,force:true}).catch(() => {});
    }
  }

  private tail = Promise.resolve();
  // Bind a renderer acknowledgement to the exact in-flight proposal. A later
  // write may have identical contents and the same predicted revision.
  private readonly controlIds = new WeakMap<Queue, string>();
  private committedControl?: { id: string; revision: number; playing: boolean };

  identifyControl(proposal: Queue, id: string) {
    this.controlIds.set(proposal, id);
  }

  private recordCommit(proposal: Queue) {
    const id = this.controlIds.get(proposal);
    this.committedControl = id ? { id, revision: proposal.revision, playing: proposal.playing } : undefined;
  }

  async confirmsControl(id: string) {
    await this.tail;
    const receipt = this.committedControl;
    if (!receipt || receipt.id !== id) return false;
    const current = this.queue();
    return current.playing === receipt.playing && current.revision === receipt.revision;
  }

  async invoke(
    name: MediaTool,
    input: unknown,
    operation: string,
    manual = false,
    send: (queue: Queue) => Promise<boolean> = async () => false,
    consent?: RunMediaConsent,
    naturalAdvance = false,
  ): Promise<MediaReply> {
    if (!Object.hasOwn(mediaTools, name)) throw Error("Ferramenta inválida.");
    const parsed = mediaTools[name].parse(input);
    if (name === "media_acquire") {
      const {sourceId, format = "audio"} = mediaTools.media_acquire.parse(parsed);
      return this.acquire(sourceId, operation, format, manual ? undefined : consent);
    }
    // Network searches do not hold the writer queue or delay pause/stop.
    if (name === "media_search" && "source" in parsed && parsed.source === "youtube")
      return this.youtube(parsed, manual ? undefined : consent);
    const task = this.tail.then(async () => {
      const read = mediaRead(name, parsed);
      this.deleteExpired();
      if (!read) {
        const prior = this.db.prepare("SELECT result FROM operations WHERE id=?").get(operation);
        if (prior) return JSON.parse(String(prior.result)) as MediaReply;
      }
      // Never hold a SQLite transaction across IPC or filesystem I/O.
      const player =
        name === "media_player" ? await this.control(mediaTools.media_player.parse(parsed), send, undefined, false, manual && naturalAdvance) : undefined;
      const references = name === "media_collection" ? await this.prepareReferences(mediaTools.media_collection.parse(parsed), manual) : [];
      let reply: MediaReply;
      if (!read) this.db.exec("BEGIN IMMEDIATE");
      try {
        if (player) {
          if (!read) this.persist(player.data as Queue);
          reply = player;
        } else if (name === "media_search") {
          const q = mediaTools.media_search.parse(parsed);

          const offset = Number(q.cursor ?? 0);
          if (!Number.isSafeInteger(offset) || offset < 0) throw Error("Página inválida.");
          const { items, count } = this.search(q.query, q.filters, offset, 30);
          await this.checkAvailability(items);
          return ok(
            { items, next: count > offset + 30 ? String(offset + 30) : undefined },
            count + " itens locais ou referências",
          );
        } else if (name === "media_get") {
          const ids = mediaTools.media_get.parse(parsed).ids;
          const items = ids.flatMap((id) => this.get(id)?.item ?? []);
          await this.checkAvailability(items);
          return ok(items, items.length + " itens");
        } else if (name === "media_import") {
          const sourceIds = mediaTools.media_import.parse(parsed).sourceIds;
          const added: string[] = [],
            duplicates: string[] = [],
            failed: string[] = [];
          for (const id of sourceIds) {
            const item = this.candidates.get(id);
            if (this.get(id)) duplicates.push(id);
            else if (item) {
              this.put({ item });
              added.push(id);
            } else failed.push(id);
          }
          reply = {
            ...ok(
              { added, duplicates, failed },
              added.length +
                " adicionados · " +
                duplicates.length +
                " repetidos · " +
                failed.length +
                " pendentes",
            ),
            ok: added.length + duplicates.length > 0,
          };
        } else if (name === "media_update") {
          const { itemId, revision, patch } = mediaTools.media_update.parse(parsed);
          const entry = this.get(itemId);
          if (!entry || entry.item.revision !== revision) throw Error("Item alterado. Consulte novamente.");
          const item = entry.item;
          const keys = Object.keys(patch);
          if (
            !keys.length ||
            (!manual && keys.some((k) => item.manual?.includes(k))) ||
            patch.related?.some((id) => !this.get(id))
          )
            throw Error("Metadados inválidos ou protegidos.");
          Object.assign(item, patch);
          if (manual) {
            item.manual = [...new Set([...(item.manual ?? []), ...keys])];
            item.inferred = item.inferred?.filter((k) => !keys.includes(k));
          } else item.inferred = [...new Set([...(item.inferred ?? []), ...keys])];
          item.revision++;
          this.put(entry);
          reply = ok(item, "Metadados atualizados");
        } else {
          for (const item of references) {
            if (!this.web.allowed() || this.candidates.get(item.id) !== item || !(item.expires! > Date.now()))
              throw Error("A seleção mudou. Nenhuma referência foi salva.");
            if (!this.get(item.id)) this.put({item});
          }
          reply = this.collection(mediaTools.media_collection.parse(parsed));
        }
        if (!read) {
          // Receipts never retain provider metadata or a full collection of personal items.
          const value = reply.data as Record<string, unknown>;
          const receipt =
            name === "media_update" || name === "media_collection"
              ? { ...reply, data: { id: value.id, revision: value.revision, replayed: true } }
              : reply;
          this.db.prepare("INSERT INTO operations VALUES(?,?)").run(operation, JSON.stringify(receipt));
          this.db.exec("COMMIT");
          if (player) this.recordCommit(player.data as Queue);
        }
        return reply;
      } catch (error) {
        if (!read) this.db.exec("ROLLBACK");
        throw error;
      }
    });
    this.tail = task.then(
      () => {},
      () => {},
    );
    return task;
  }
}
