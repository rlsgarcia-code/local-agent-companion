import { createHash, randomUUID } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import { link, mkdtemp, rm } from "node:fs/promises";
import {
  applicationMediaCapability,
  type AppMediaCode,
  type AppMediaRequest,
  type Acquisition,
  type ApplicationMediaPrincipal,
  type MediaAccess,
  type MediaCapabilities,
  type MediaCandidate,
  type MediaReply,
} from "@companion/client-sdk/contracts";
import { RunMediaConsent } from "./media-consent";
import { AcquisitionError } from "./audio-acquisition";
import { audioPrograms, audioEnvironment } from "./media-diagnostics";
import { ConsentDeclined, type MediaLibrary } from "./media-library";

export class BrokerMediaError extends Error {
  constructor(readonly code: AppMediaCode) {
    super(code);
  }
}
function fail(code: AppMediaCode): never {
  throw new BrokerMediaError(code);
}
type App = ApplicationMediaPrincipal;
type Action = "media_search" | "media_acquire";
type Candidate = NonNullable<Awaited<ReturnType<MediaLibrary["applicationCandidate"]>>>;
export type Prompt = { message: string; detail: string; confirm: string };
export type MediaHost = {
  root: string;
  catalog: MediaLibrary;
  invoke: (name: Action, input: unknown, operation: string, consent: RunMediaConsent) => Promise<MediaReply>;
  identify: (ticket: string, audience: string) => Promise<App>;
  policy: () => { enabled: boolean; allowed: boolean; online: boolean };
  ready: () => Promise<boolean>;
  ask: (prompt: Prompt, signal: AbortSignal) => Promise<boolean>;
};
type Active = { app: string; consent: RunMediaConsent; operation: string; job: Acquisition };

const display = (s: string) => s.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/gi, " ").slice(0, 180);
const describe = (who: App) =>
  [who.profile, who.project && "Projeto · " + display(who.project), "Registro · " + who.id]
    .filter(Boolean)
    .join("\n");
const fingerprint = (s: string) => createHash("sha256").update(s).digest("hex");
const effects: Record<MediaAccess, string> = {
  library:
    "Pesquisar os títulos, canais e referências da biblioteca local. A leitura dos arquivos tem uma permissão separada.",
  youtube:
    "Pesquisar referências públicas no YouTube. Cada consulta será enviada pelo navegador do Companion, sem conteúdo do projeto além dos termos fornecidos.",
  acquire:
    "Solicitar cópias de vídeo. Cada novo download precisa de outra confirmação com o vídeo e a declaração de direitos.",
  read: "Ler o conteúdo completo deste vídeo, incluindo som e imagem. O aplicativo poderá extrair e guardar quadros.",
};
const codeOf = (error: unknown): AppMediaCode => {
  if (error instanceof BrokerMediaError) return error.code;
  if (error instanceof AcquisitionError && error.code === "restricted") return "restricted";
  if (error instanceof ConsentDeclined || (error instanceof AcquisitionError && error.code === "cancelled"))
    return "declined";
  return "unavailable";
};

// Probe a hard link to a managed copy in a private temporary folder. Never
// follow catalog paths supplied by an app or parse public metadata as a file.
async function measure(filename: string, signal: AbortSignal) {
  const dir = await mkdtemp(join(tmpdir(), "companion-video-metadata-"));
  try {
    await link(filename, join(dir, "input"));
    const { stdout } = await promisify(execFile)(
      audioPrograms().ffprobe,
      [
        "-v",
        "error",
        "-protocol_whitelist",
        "file",
        "-format_whitelist",
        "mov,mp4,m4a,3gp,3g2,mj2,matroska,webm",
        "-show_entries",
        "format=duration",
        "-of",
        "default=nokey=1:noprint_wrappers=1",
        "input",
      ],
      { cwd: dir, env: audioEnvironment(dir), timeout: 4000, maxBuffer: 512, signal },
    );
    const seconds = Number(stdout);
    if (Number.isFinite(seconds) && seconds > 0 && Number.isSafeInteger(Math.round(seconds * 1000)))
      return Math.round(seconds * 1000);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export class ApplicationMediaHost {
  private readonly db: DatabaseSync;
  private active?: Active;
  private busyPrompt = false;
  private closed = false;
  private readonly sessions = new Map<string, Set<RunMediaConsent>>();
  private readonly displayed = new Map<string, Set<string>>();
  private readonly cursors = new Map<
    string,
    { owner: string; source: string; query: string; next: string; expires: number }
  >();
  private readonly durations = new Map<string, number>();
  private readonly probes = new Map<string, Promise<number | undefined>>();
  readonly identify: MediaHost["identify"];

  constructor(private readonly host: MediaHost) {
    this.identify = host.identify;
    this.db = new DatabaseSync(join(host.root, "application-media.sqlite"));
    this.db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE IF NOT EXISTS permissions(app TEXT,scope TEXT,profile TEXT,project TEXT,PRIMARY KEY(app,scope));
      CREATE TABLE IF NOT EXISTS transfers(app TEXT,key TEXT,record TEXT,PRIMARY KEY(app,key));`);
    for (const row of this.db
      .prepare(
        "SELECT app,key,record FROM transfers WHERE json_extract(record,'$.status') IN ('pending','transferring')",
      )
      .all()) {
      const job = JSON.parse(String(row.record)) as Acquisition;

      const receipt = this.host.catalog.applicationReceipt(String(row.key));
      this.save(
        String(row.app),
        String(row.key),
        receipt?.sourceId === job.sourceId
          ? { ...job, status: "completed", itemId: receipt.itemId, duplicate: receipt.duplicate, progress: undefined }
          : { ...job, status: "interrupted", progress: undefined, code: "interrupted" },
      );
    }
  }

  private grant(app: string, scope: string) {
    return !!this.db.prepare("SELECT 1 FROM permissions WHERE app=? AND scope=?").get(app, scope);
  }
  permissions() {
    return this.db
      .prepare("SELECT app,profile,project,scope FROM permissions ORDER BY profile,scope")
      .all()
      .map((row) => ({
        app: String(row.app),
        profile: String(row.profile),
        project: String(row.project),
        scope: String(row.scope),
      }));
  }
  revoke(app: string, scope?: string) {
    if (scope) this.db.prepare("DELETE FROM permissions WHERE app=? AND scope=?").run(app, scope);
    else this.db.prepare("DELETE FROM permissions WHERE app=?").run(app);
    this.reset(app);
  }
  reset(app?: string) {
    for (const [id, sessions] of this.sessions)
      if (!app || app === id) for (const session of sessions) session.close();
    for (const [key, value] of this.cursors) if (!app || value.owner === app) this.cursors.delete(key);
    if (app) this.displayed.delete(app);
    else this.displayed.clear();
  }
  dispose() {
    if (this.closed) return;
    this.closed = true;
    this.reset();
    this.db.close();
  }

  private policy() {
    const p = this.host.policy();
    if (this.closed || !p.online) fail("desktop_unavailable");
    return p;
  }
  private web() {
    const p = this.policy();
    if (!p.enabled) fail("web_disabled");
    if (!p.allowed) fail("domain_blocked");
  }
  private session(who: App, online: boolean, progress = (_s: string) => {}) {
    const id = who.id;
    const list = this.sessions.get(id) ?? new Set<RunMediaConsent>();
    if (list.size >= 12 || (this.sessions.size >= 128 && !list.size)) fail("busy");
    const consent = new RunMediaConsent(
      () => {
        const p = this.host.policy();
        return !this.closed && p.online && (!online || (p.enabled && p.allowed));
      },
      () => {},
      { application: describe(who), progress },
    );
    this.sessions.set(id, list);
    list.add(consent);
    return {
      consent,
      finish: () => {
        consent.close();
        list.delete(consent);
        if (!list.size) this.sessions.delete(id);
      },
    };
  }
  private async confirm(who: App, prompt: Prompt) {
    if (this.busyPrompt) fail("busy");
    const session = this.session(who, false);
    this.busyPrompt = true;
    try {
      const yes = await this.host.ask(
        { ...prompt, detail: describe(who) + "\n\n" + prompt.detail },
        session.consent.signal,
      );
      if (!session.consent.active) fail("revoked");
      if (!yes) fail("declined");
    } finally {
      this.busyPrompt = false;
      session.finish();
    }
  }
  private require(id: string, scope: string) {
    this.policy();
    if (!this.grant(id, scope)) fail("permission_required");
  }
  private async authorize(who: App, permission: MediaAccess, itemId?: string) {
    if ((permission === "read") !== !!itemId) fail("invalid_request");
    if (permission === "youtube" || permission === "acquire") this.web();
    const scope = itemId ? "read:" + itemId : permission;
    if (this.grant(who.id, scope)) return { granted: true };
    if (permission === "acquire" && !(await this.host.ready())) fail("missing_dependency");
    const video = itemId ? await this.host.catalog.applicationCandidate(itemId) : undefined;
    if (itemId && (!video?.local || video.itemId !== itemId)) fail("not_found");
    await this.confirm(who, {
      message: "Permitir acesso à mídia para " + who.profile + "?",
      detail: [
        effects[permission],
        ...(video ? [display(video.title), itemId] : []),
        "A permissão vale neste Mac até você revogá-la em Biblioteca → Aplicativos.",
      ].join("\n"),
      confirm: "Permitir",
    });
    if (permission === "youtube" || permission === "acquire") this.web();
    this.db
      .prepare("INSERT OR REPLACE INTO permissions VALUES(?,?,?,?)")
      .run(who.id, scope, who.profile, who.project);
    return { granted: true };
  }

  private async metadata(id: string) {
    const entry = await this.host.catalog.applicationVideo(id).catch(() => fail("not_found"));
    try {
      let duration = this.durations.get(entry.version);
      const raw = this.host.catalog.applicationItem(id);
      if (duration === undefined && raw?.mode === "copy") {
        const { file } = await this.host.catalog.resolve(id);
        let pending = this.probes.get(entry.version);
        if (!pending && this.probes.size < 3) {
          pending = measure(file, AbortSignal.timeout(5000))
            .catch(() => undefined)
            .finally(() => this.probes.delete(entry.version));
          this.probes.set(entry.version, pending);
        }
        duration = await pending;
        if (duration !== undefined) {
          if (this.durations.size >= 512) this.durations.clear();
          this.durations.set(entry.version, duration);
        }
      }
      return { itemId: id, version: entry.version, mime: entry.mime, size: entry.size, measuredDurationMs: duration };
    } finally {
      await entry.file.close();
    }
  }

  private async search(who: App, request: Extract<AppMediaRequest, { op: "media_search" }>) {
    const { source, query, cursor } = request;
    const remote = source === "youtube";
    if (remote) this.web();
    if (remote && !query) fail("invalid_request");
    if (/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/.test(query)) fail("invalid_request");
    this.require(who.id, source);
    const page = cursor ? this.cursors.get(cursor) : undefined;
    if (
      cursor &&
      (!page || page.owner !== who.id || page.query !== query || page.source !== source || page.expires < Date.now())
    )
      fail("invalid_request");
    const session = this.session(who, remote);
    try {
      const input = { source, query, cursor: page?.next, ...(!remote && { filters: { type: "video" } }) };
      const response = await this.host.invoke("media_search", input, randomUUID(), session.consent);
      if (!session.consent.active) fail("revoked");
      if (!response.ok) fail(response.code === "busy_before_dispatch" ? "busy" : "unavailable");
      const result = response.data as { items: { id: string }[]; next?: string };
      const items: MediaCandidate[] = [];
      const seen = this.displayed.get(who.id) ?? new Set<string>();
      for (const { id } of result.items) {
        const item = await this.host.catalog.applicationCandidate(id);
        if (!session.consent.active) fail("revoked");
        if (!item || (remote && !item.reference) || (!remote && item.reference)) continue;
        if (item.reference && !this.grant(who.id, "library")) {
          delete item.itemId;
          item.local = false;
        }
        const duration = item.itemId
          ? (await this.metadata(item.itemId).catch(() => undefined))?.measuredDurationMs
          : undefined;
        items.push({
          id: item.id,
          title: item.title,
          artist: item.artist,
          url: item.url,
          advertisedDuration: item.advertisedDuration,
          local: item.local,
          itemId: item.itemId,
          measuredDurationMs: duration,
        });
        if (item.reference && item.sourceId) seen.add(item.sourceId);
      }
      if (!session.consent.active) fail("revoked");
      this.require(who.id, source);
      while (seen.size > 300) seen.delete(seen.values().next().value!);
      if (seen.size) {
        this.displayed.set(who.id, seen);
        if (this.displayed.size > 256) this.displayed.delete(this.displayed.keys().next().value!);
      }
      if (cursor) this.cursors.delete(cursor);
      const next = result.next ? randomUUID() : undefined;
      if (next && result.next) {
        this.cursors.set(next, { owner: who.id, query, source, next: result.next, expires: Date.now() + 600000 });
        if (this.cursors.size > 256) this.cursors.delete(this.cursors.keys().next().value!);
      }
      return { items, next };
    } finally {
      session.finish();
    }
  }
  private save(app: string, key: string, job: Acquisition) {
    if (!this.closed)
      this.db.prepare("INSERT OR REPLACE INTO transfers VALUES(?,?,?)").run(app, key, JSON.stringify(job));
    return { ...job };
  }
  private async acquire(who: App, sourceId: string, requestId: string, key: string) {
    this.require(who.id, "acquire");
    this.require(who.id, "youtube");
    this.web();
    if (!this.displayed.get(who.id)?.has(sourceId)) fail("not_found");
    const candidate = await this.host.catalog.applicationCandidate(sourceId);
    if (!candidate?.reference || candidate.sourceId !== sourceId) fail("not_found");
    if (!candidate.local && !(await this.host.ready())) fail("missing_dependency");
    this.require(who.id, "acquire");
    this.require(who.id, "youtube");
    this.web();
    if (!this.displayed.get(who.id)?.has(sourceId)) fail("revoked");
    const prior = this.lookup(who.id, key);
    if (prior) {
      if (prior.sourceId !== sourceId) fail("invalid_request");
      return prior;
    }
    if (this.active || this.host.catalog.isTransferring()) fail("busy");
    const job: Acquisition = { requestId, sourceId, format: "video", status: "pending" };
    const session = this.session(who, true, (progress) => {
      job.status = "transferring";
      // Only structured numeric progress may cross the broker. Worker messages
      // can include file paths, tool versions and diagnostics.
      const size = progress.match(/(?:^|\s)([0-9]{1,4}(?:[.,][0-9]+)?) MiB/);
      job.progress = size ? size[1] + " MiB" : "Transferência em andamento";
    });
    try {
      this.save(who.id, key, job);
    } catch (error) {
      session.finish();
      throw error;
    }
    const active = (this.active = { app: who.id, operation: key, job, consent: session.consent });
    const run = async () => {
      try {
        if (candidate.local && candidate.itemId) {
          await this.confirm(who, {
            message: "Usar uma cópia existente?",
            detail: [display(candidate.title), candidate.url].join("\n"),
            confirm: "Compartilhar referência",
          });
        }
        if (!session.consent.active) fail("revoked");
        this.require(who.id, "acquire");
        this.require(who.id, "youtube");
        const result = await this.host.invoke("media_acquire", { sourceId, format: "video" }, key, session.consent);
        if (!result.ok) fail(result.code === "restricted" ? "restricted" : "unavailable");
        const receipt = this.host.catalog.applicationReceipt(key);
        if (!receipt || receipt.sourceId !== sourceId) fail("unavailable");
        job.itemId = receipt.itemId;
        job.duplicate = receipt.duplicate;
        job.status = "completed";
      } catch (error) {
        const code = session.consent.signal.aborted ? "cancelled" : codeOf(error);
        job.code = code;
        job.status = code === "declined" ? "declined" : code === "cancelled" ? "cancelled" : "failed";
      } finally {
        delete job.progress;
        try {
          this.save(who.id, key, job);
        } finally {
          if (this.active === active) this.active = undefined;
          session.finish();
        }
      }
    };
    void run().catch(() => {});
    return { ...job };
  }
  private lookup(app: string, key: string) {
    if (this.active?.app === app && this.active.operation === key) return { ...this.active.job };
    const saved = this.db.prepare("SELECT record FROM transfers WHERE app=? AND key=?").get(app, key);
    return saved ? (JSON.parse(String(saved.record)) as Acquisition) : undefined;
  }
  async handle(who: App, request: AppMediaRequest): Promise<unknown> {
    this.policy();
    const id = who.id;
    const r = request;
    switch (r.op) {
      case "capabilities": {
        const supported = await this.host.ready();
        const { allowed, enabled } = this.policy();
        const grant = (permission: string) => (this.grant(id, permission) ? "ready" : "permission_required");
        const blocked = !enabled ? "web_disabled" : !allowed ? "domain_blocked" : undefined;
        return {
          capability: applicationMediaCapability,
          library: grant("library"),
          youtube: blocked ?? grant("youtube"),
          acquire: blocked ?? (!supported ? "missing_dependency" : grant("acquire")),
          allowed,
          read: "per_item",
          acquisitionConfirmation: "per_video",
        } satisfies MediaCapabilities;
      }
      case "authorize":
        return this.authorize(who, r.permission, r.itemId);
      case "media_search":
        return this.search(who, r);
      case "media_acquire":
      case "status":
      case "cancel": {
        const key = "app-video:" + fingerprint(id + "|" + r.requestId);
        const job = this.lookup(id, key);
        if (r.op === "media_acquire") {
          if (job && r.sourceId !== job.sourceId) fail("invalid_request");
          if (!job) return this.acquire(who, r.sourceId, r.requestId, key);
        }
        if (!job) fail("not_found");
        this.require(id, "acquire");
        if (r.op === "cancel" && this.active?.operation === key) {
          this.active.consent.close();
          this.host.catalog.cancelAcquisition(key);
          job.progress = "Cancelamento solicitado";
        }
        return job;
      }
      case "inspect":
      case "read": {
        const scope = "read:" + r.itemId;
        this.require(id, scope);
        if (r.op === "inspect") {
          const meta = await this.metadata(r.itemId);
          this.require(id, scope);
          return meta;
        }
        const current = await this.host.catalog.applicationVideo(r.itemId).catch(() => fail("not_found"));
        try {
          if (current.version !== r.version) fail("interrupted");
          if (r.offset >= current.size) fail("invalid_request");
          const bytes = Buffer.alloc(Math.min(current.size - r.offset, r.length));
          const { bytesRead } = await current.file.read(bytes, 0, bytes.length, r.offset);
          if (bytesRead !== bytes.length) fail("interrupted");
          this.require(id, scope);
          return { version: current.version, offset: r.offset, data: bytes.toString("base64") };
        } finally {
          await current.file.close();
        }
      }
    }
  }
}
