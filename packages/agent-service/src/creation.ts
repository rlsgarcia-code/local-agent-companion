import { promisify } from "node:util";
import { execFile, spawn } from "node:child_process";
import { statfsSync } from "node:fs";
import { freemem } from "node:os";
import { resolveReadablePath, readableFileVersion } from "../../adapter-workspace/src/workspace";
import { isSensitiveWorkspacePath } from "../../adapter-workspace/src/sensitive-files";
import { realpath, readFile } from "node:fs/promises";
import { relative } from "node:path";
import { randomUUID, createHash } from "node:crypto";
import { basename, join, extname } from "node:path";
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  renameSync,
  existsSync,
  rmSync,
  statSync,
  lstatSync,
  openSync,
  readSync,
  closeSync,
  copyFileSync,
} from "node:fs";
import { z } from "zod";
import {
  engines,
  engineKey,
  creationTools,
  videoDirection,
  videoOperations,
  id as artifactId,
  creationRequest,
  imageVariants,creationControls,
  type CreationRequest, type VisualSelection,
  type CreationTool,
  type CreationPort,
  type EngineKey,
} from "../../contracts/src/creation";
import { effects,directionGuide,brief } from "../../contracts/src/direction";
import { CreationExecutor, isSequence, normalize } from "./creation-executor";
import type { Store } from "./store";

const unavailableServices = [
  {
    name: "Prisma · difusão local HTTP",
    ready: false,
    reason: "Falta confirmar uma imagem real no serviço.",
  },
  {
    name: "Órbita · LTX 2 HTTP",
    ready: false,
    reason: "Confira os pesos e valide uma tomada com imagem inicial.",
  },
];

type Owner = { run: string; thread: string; message: string };
type State = z.infer<typeof import("../../contracts/src/creation").reviewState>;
type Item = Owner & {
  id: string;
  title: string;
  stage: string;
  engine: string;
  kind: string;
  mime: string;
  state: State;
  revision: number;
  created: number;
  hash: string;
  bytes: number;
  name: string;
  tags: string[];
  observed: string[];
  analysis: string;
  request?: CreationRequest;
  inputs: string[];
  job: string;
  pinned?: boolean;
  shared?: boolean;
  version: number;
  source?: string;
  restricted?: boolean;
  revisionId?: string;
  evidence?: {
    joins?: {frame:number; before:number; delta:number; after:number}[];
    changed?:number[];
    events?:number[];
    protected?:boolean;
    audioPreserved?:boolean;
  };
  metadata?: Record<string, unknown>;
};
type Job = Owner & {
  evidence?:Item["evidence"];
  policyVersion?:number;
  id: string;
  op: string;
  request: CreationRequest;
  status: "setup" | "approval" | "sending" | "waiting" | "working" | "complete" | "failed" | "cancelled";
  detail: string;
  items: string[];
  created: number;
  engine: EngineKey;
  revisionId: string;
  install?: boolean;
  source?: string;
  resume?: string;
  authorized?: string[];
};
type Permission = { id: string; visual?: VisualSelection; thread?:string; message?:string; start?: number; frames?: number; usage?: "camera" | "movement" | "both" };
type Command = z.infer<typeof creationControls>;
const mime: Record<string, string> = {
  ".mp4": "video/mp4",
  ".wav": "audio/wav",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".json": "application/json",
  ".txt": "text/plain",
  ".webm": "video/webm",
  ".mov": "video/quicktime",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
};
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const key = (scope: string, id: string) => scope + ":" + id;
const labels = z
  .array(
    z.object({
      file: z.string().regex(/^[a-z0-9_-]+\.(png|json|mp4|wav)$/),
      title: z.string().max(100),
      digest: z.string().regex(/^[a-f0-9]{64}$/),
    }),
  )
  .min(1)
  .max(22);
function decode<T>(row: unknown): T {
  return JSON.parse((row as { data: string }).data);
}
function check(value: unknown, message: string): asserts value {
  if (!value) throw Error(message);
}
// Only authorized geometry and timeline hints cross the model boundary.
function geometry(item: Pick<Item, "metadata" | "kind">) {
  if (item.kind !== "image" && item.kind !== "video") return {};
  const { width, height, seconds, fps, frames } = item.metadata ?? {};
  if (typeof width !== "number" || typeof height !== "number") return {};
  if (item.kind === "video" && typeof seconds === "number" && typeof fps === "string")
    return { width, height, seconds, fps, ...(typeof frames === "number" ? { frames } : {}) };
  return { width, height };
}
function publicItem(item: Item) {
  const {
    id,
    title,
    kind,
    stage,
    created,
    state,
    version,
    engine,
    tags,
    observed,
    analysis,
    revision,
    pinned,
    inputs,
    restricted,
    bytes,
    mime,
    thread,
    message,
    job,
    shared,
    metadata,
  } = item;
  return {
    id,
    title,
    kind,
    stage,
    created,
    state,
    version,
    engine,
    tags,
    observed,
    analysis,
    revision,
    pinned,
    inputs,
    restricted,
    bytes,
    mime,
    thread,
    message,
    job,
    shared,
    metadata,
    ...(!item.restricted && !["hold","discarded"].includes(item.state) ? {evidence:item.evidence} : {}),
    ...(item.request?.selection && !item.restricted?{editedFrom:item.request.selection.id}:{}),
    ...(item.request?.brief && !item.restricted && !["hold","discarded"].includes(item.state)?{brief:item.request.brief}:{}),
  };
}
export class CreationVault {
  private readonly executor: CreationExecutor;
  private readonly dir: string;
  private readonly working = new Map<string, AbortController>();
  private readonly analyzing = new Set<string>();
  private tracing = false;
  private tail: Promise<void> = Promise.resolve();
  private readonly db: Store["db"];

  private readonly pauses = new Set<() => void>();
  constructor(
    store: Store,
    root: string,
    private assets: string,
    executor?: CreationExecutor,
  ) {
    this.executor = executor ?? new CreationExecutor(assets, join(root, "creation"));
    this.dir = join(root, "artifacts");
    mkdirSync(this.dir, { recursive: true, mode: 0o700 });
    this.db = store.db;
    this.db
      .exec(`CREATE TABLE IF NOT EXISTS creation_items(id TEXT PRIMARY KEY,scope TEXT NOT NULL,data TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS artifact_scope ON creation_items(scope);
      CREATE TABLE IF NOT EXISTS creation_jobs(id TEXT PRIMARY KEY,scope TEXT NOT NULL,op TEXT NOT NULL,data TEXT NOT NULL,UNIQUE(scope,op));
      CREATE TABLE IF NOT EXISTS creation_picks(scope TEXT,thread TEXT,id TEXT,data TEXT NOT NULL,PRIMARY KEY(scope,thread,id));
      CREATE TABLE IF NOT EXISTS creation_preferences(scope TEXT,task TEXT,model TEXT,version INTEGER,PRIMARY KEY(scope,task));
      CREATE TABLE IF NOT EXISTS creation_direction(scope TEXT,thread TEXT,data TEXT NOT NULL,PRIMARY KEY(scope,thread));
      CREATE TABLE IF NOT EXISTS creation_grants(scope TEXT,run TEXT,id TEXT,data TEXT NOT NULL,PRIMARY KEY(scope,run,id));`);
  }
  recover() {
    this.db.exec(
      `UPDATE creation_jobs SET data=json_set(data,'$.status','failed','$.detail','Envio interrompido. Confira o uso na OpenAI antes de confirmar outra tentativa.') WHERE json_extract(data,'$.status')='sending'`,
    );
    const rows = this.db
      .prepare(
        "SELECT scope,data FROM creation_jobs WHERE json_extract(data,'$.status') IN ('waiting','working') ORDER BY rowid",
      )
      .all() as { scope: string; data: string }[];
    for (const row of rows) {
      const job = decode<Job>(row);
      if (job.engine === "openai") {
        job.status = "failed";
        job.detail = "Confirme um novo envio no Mac.";
        this.record(row.scope, job);
      } else if (job.install) {
        job.status = "failed";
        job.detail = "Reconfirme a instalação.";
        this.record(row.scope, job);
      } else void this.schedule(row.scope, job);
    }
  }
  private file(scope: string, item: Item) {
    return join(this.dir, sha(scope), item.id, item.name);
  }
  private item(scope: string, id: string) {
    const row = this.db.prepare("SELECT data FROM creation_items WHERE scope=? AND id=?").get(scope, id);
    check(row, "Item ausente no projeto.");
    const item = decode<Item>(row);
    check(item.state !== "discarded", "Item descartado.");
    return item;
  }
  private save(scope: string, item: Item) {
    Object.assign(item, {
      indexText: [
        item.title,
        item.engine,
        item.kind,
        item.stage,
        item.request?.prompt,
        ...item.tags,
        ...item.observed,
      ]
        .join(" ")
        .toLocaleLowerCase(),
    });
    this.db
      .prepare(
        "INSERT INTO creation_items(id,scope,data) VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET data=excluded.data WHERE scope=excluded.scope",
      )
      .run(item.id, scope, JSON.stringify(item));
  }
  private update(scope: string, i: Item) {
    i.revision++;
    this.save(scope, i);
  }
  private publish(
    scope: string,
    owner: Owner,
    meta: Pick<Item, "title" | "stage" | "job" | "engine" | "name"> & Partial<Item>,
    bytes: Buffer,
  ) {
    const id = randomUUID(),
      type = mime[extname(meta.name)];
    check(type && basename(meta.name) === meta.name && bytes.length, "Saída vazia ou não suportada.");
    const item: Item = {
      id,
      thread: owner.thread,
      run: owner.run,
      message: owner.message,
      kind: type.startsWith("text/") ? "text" : type.split("/")[0]!,
      mime: type,
      state: "inbox",
      revision: 1,
      created: Date.now(),
      hash: sha(bytes),
      bytes: bytes.length,
      tags: [],
      inputs: [],
      version: 1,
      observed: [],
      analysis: "pending",
      ...meta,
    };
    if (item.request?.variationOf) {
      const prev = this.item(scope, item.request.variationOf);
      check(!prev.restricted, "Referência protegida.");
      item.version = prev.version + 1;
    }
    const target = this.file(scope, item);
    mkdirSync(join(this.dir, sha(scope), id), { mode: 0o700, recursive: true });
    writeFileSync(target, bytes, { mode: 0o600, flag: "wx" });
    this.save(scope, item);
    queueMicrotask(() => this.analyze(scope, item));
    return item;
  }
  private analyze(scope: string, item: Item) {
    if (
      this.closing ||
      !["image", "video", "audio"].includes(item.kind) ||
      !existsSync(this.file(scope, item))
    )
      return;
    if (this.analyzing.has(item.id)) return;
    this.analyzing.add(item.id);
    const child = spawn(
      "/opt/homebrew/bin/python3.12",
      ["-IB", join(this.assets, "analyze_local.py"), this.file(scope, item), item.kind],
      {
        env: { PATH: "/opt/homebrew/bin:/usr/bin:/bin" },
        timeout: 30000,
        stdio: ["ignore", "pipe", "ignore"],
      },
    );
    let json = "";
    child.stdout.on("data", (chunk) => {
      if (json.length < 6000) json += chunk;
    });
    child.on("error", () => {});
    child.once("close", (status) => {
      this.analyzing.delete(item.id);
      if (this.closing || status !== 0) return;
      try {
        const inspect = z
          .object({
            observed: z.array(z.string().max(70)).max(15),
            metadata: z.record(z.string(), z.union([z.string(), z.number()])),
          })
          .parse(JSON.parse(json));
        const current = this.item(scope, item.id);
        if (current.analysis !== "pending") return;
        Object.assign(current, inspect, { analysis: "local" });
        this.save(scope, current);
      } catch {
        /* Remains pending for a later local pass. */
      }
    });
  }
  private closing = false;
  get busy() {
    return this.working.size;
  }
  private query(
    scope: string,
    q: z.infer<typeof import("../../contracts/src/creation").creationQuery>,
    viewer?: Owner,
  ) {
    const clauses = ["scope=?", "json_extract(data,'$.state')!='discarded'", "rowid<?"];
    const values: (string | number)[] = [scope, q.until ?? Number.MAX_SAFE_INTEGER];
    if (viewer) {
      clauses.push("COALESCE(json_extract(data,'$.restricted'),0)=0");
      clauses.push(`(json_extract(data,'$.state')='accepted' OR
        (json_extract(data,'$.state')='inbox' AND json_extract(data,'$.run')=?
        AND json_extract(data,'$.thread')=? AND json_extract(data,'$.engine')!='import'))`);
      values.push(viewer.run, viewer.thread);
    }
    for (const field of ["state", "kind", "thread", "message"] as const) {
      if (q[field]) {
        clauses.push("json_extract(data,'$." + field + "')=?");
        values.push(q[field]!);
      }
    }
    for (const field of ["tag"] as const) {
      if (q[field]) {
        clauses.push("EXISTS (SELECT 1 FROM json_each(data,'$." + "tags" + "') WHERE value=?)");
        values.push(q[field]!);
      }
    }
    if (q.from) {
      clauses.push("json_extract(data,'$.created')>=?");
      values.push(q.from);
    }
    if (q.origin) {
      clauses.push("json_extract(data,'$.engine')=?");
      values.push(q.origin);
    }
    if (q.content) {
      clauses.push("EXISTS(SELECT 1 FROM json_each(data,'$.observed') WHERE instr(lower(value),?)>0)");
      values.push(q.content.toLowerCase());
    }
    if (viewer && q.search && artifactId.safeParse(q.search.trim()).success) {
      clauses.push("id=?");
      values.push(q.search.trim().toLowerCase());
    } else if (q.search) {
      const terms = q.search.toLocaleLowerCase().split(/\s+/).filter(Boolean).slice(0, 12);
      for (const term of terms) {
        clauses.push("instr(json_extract(data,'$.indexText'),?)>0");
        values.push(term);
      }
    }
    const rows = this.db
      .prepare(
        "SELECT rowid AS cursor,data FROM creation_items WHERE " +
          clauses.join(" AND ") +
          " ORDER BY rowid DESC LIMIT ?",
      )
      .all(...values, q.limit + 1) as { cursor: number; data: string }[];
    const items = rows.slice(0, q.limit).map((row) => publicItem(decode<Item>(row)));
    return { items, until: rows.length > q.limit ? rows[q.limit - 1]!.cursor : undefined };
  }
  private grants(scope: string, run: string) {
    return this.db
      .prepare("SELECT data FROM creation_grants WHERE scope=? AND run=?")
      .all(scope, run)
      .map((row) => decode<Permission>(row));
  }
  private visualSource(scope: string, m: VisualSelection) {
    const i = this.item(scope,m.id);
    check(!["discarded","hold"].includes(i.state) && i.hash===m.hash && i.revision===m.revision,
      "A origem mudou ou está em espera. Reabra a versão e marque novamente.");
    check(!i.restricted && !["slice","depth"].includes(i.engine), "Autorize a origem pelo controle de guia.");
    const still=i.kind==="image";
    check(still || i.kind==="video" && i.engine!=="import", "Use uma imagem ou uma tomada integral do projeto.");
    if(still) check(m.usage==="edit" && !m.start && m.frames===1 && m.strokes.length, "Marque uma área da imagem.");
    else {
      check(!m.strokes.length || m.width*m.height<=2097152, "Use uma máscara de vídeo de até 2 MP.");
      if(i.metadata?.fps && typeof i.metadata.fps==="string"){
        const [n,d="1"]=i.metadata.fps.split("/");
        check(Number(n)===24*Number(d) && Number(d)>0,"Use uma tomada do projeto a 24 fps.");
      }
      check(m.frames>=8 && !m.strokes.some(s=>s.tool==="sample"), "Marque ao menos 8 quadros e use um contorno de vídeo.");
      if(m.usage==="guide")check(m.frames%8<=1,"Selecione blocos de 8n ou 8n+1 quadros.");
      if(typeof i.metadata?.frames==="number")check(m.start+m.frames<=i.metadata.frames,"O intervalo excede a tomada.");
    }
    if(i.metadata?.width)check(i.metadata.width===m.width && i.metadata.height===m.height,"Dimensões alteradas.");
    return i;
  }
  private grantVisual(scope: string, owner: Owner, m: VisualSelection) {
    const i=this.visualSource(scope,m);
    const previous=this.grants(scope,owner.run).find(g=>g.visual);
    check(!previous?.visual || (previous.thread===owner.thread && previous.message===owner.message),"Pedido vinculado a outra conversa.");
    check(!previous || JSON.stringify(previous.visual)===JSON.stringify(m),"A seleção desta execução já foi fixada.");
    const p:Permission={id:i.id,visual:m,thread:owner.thread,message:owner.message,...(m.usage==="guide"?{usage:"movement",start:m.start,frames:m.frames}:{})};
    this.db.prepare("INSERT OR REPLACE INTO creation_grants VALUES(?,?,?,?)").run(scope,owner.run,i.id,JSON.stringify(p));
  }

  private resolveSelection(scope:string, owner:Owner, r:CreationRequest) {
    const grant=this.grants(scope,owner.run).find(g=>g.visual);
    check(!grant || grant.thread===owner.thread && grant.message===owner.message,"A marca pertence a outra conversa.");
    const m=grant?.visual;
    if(m?.usage==="guide"){
      if(r.engine==="depth"){
        const portion=r.inputs.clip && this.item(scope,r.inputs.clip);
        check(portion && portion.engine==="slice" && portion.request?.inputs.clip===m.id &&
          portion.request.start===m.start && portion.request.frames===m.frames && !r.start,
          "Use o recorte marcado neste pedido antes de criar o guia.");
      }
      check(!r.editSelection,"O guia não concede edição.");
      if(r.engine==="depth")check(r.motion===m.guides,"Conserve o controle escolhido pelo autor.");
    }
    if(m?.usage!=="edit"){
      check(!r.editSelection,"Selecione a origem novamente no editor.");
      return normalize(r);
    }
    check(r.editSelection && !r.region && (!r.variationOf || r.variationOf===m.id),
      "Use editSelection:true e a versão indicada pelo autor, sem region.");
    const i=this.item(scope,m.id);
    if(i.kind==="image"){
      check(r.inputs.base===m.id && !r.inputs.style && ["sd","flux","qwen"].includes(r.engine),
        "Para esta máscara use inputs.base e um editor local de imagem.");
    } else {
      check(r.inputs.clip===m.id && r.start===m.start && r.frames===m.frames &&
        (r.engine==="retake" || (r.engine==="finish" && ["light","erase","overlay"].includes(r.finish?.operation??"") && m.strokes.length)),
        "Mantenha inputs.clip, start e frames. Use retake ou acabamento local na máscara.");
    }
    return normalize({...r,variationOf:m.id,selection:m});
  }

  bind(scope: string, owner: Owner, selection?: VisualSelection) {
    this.db.transaction(() => {
      if(selection)this.grantVisual(scope,owner,selection);
      this.db
        .prepare(
          "INSERT OR IGNORE INTO creation_grants SELECT scope,?,id,data FROM creation_picks WHERE scope=? AND thread=?",
        )
        .run(owner.run, scope, owner.thread);
      this.db.prepare("DELETE FROM creation_picks WHERE scope=? AND thread=?").run(scope, owner.thread);
    })();
    return this.grants(scope, owner.run).flatMap((p) => {
      try {
        const i = this.item(scope, p.id);
        const {visual:m,thread:_thread,message:_message,...grant}=p;
        const selection=m && {
          usage:m.usage, input:i.kind==="video"?"clip":"base", revision:m.revision, start:m.start,frames:m.frames,
          width:m.width,height:m.height, ...(m.usage==="guide"?{motion:m.guides,route:"slice → depth"}:{
            editSelection:true, route:i.kind==="image"?"sd, flux, qwen":"retake or finish.light/erase/overlay with mask",
            regions:m.strokes.slice(0,12).map(s=>{
              const points=s.keys.flatMap(k=>k.points);
              const xs=points.map(p=>p[0]), ys=points.map(p=>p[1]);
              return {tool:s.tool,role:s.protect?"preserve":"mark",boundsPct:
                [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)].map(v=>Math.round(v*100))};
            }),
            mask:m.strokes.length, protected:m.strokes.filter(s=>s.protect).length, invert:m.invert,
            margin:m.margin, feather:m.feather, anchors:[...new Set(m.strokes.flatMap(s=>s.keys.map(k=>k.at)))].sort((a,b)=>a-b),
          })
        };
        return [{ ...grant, ...(selection?{selection}:{}), ...geometry(i), title: i.title, engine: i.engine, kind: i.kind, stage: i.stage, version: i.version }];
      } catch {
        return [];
      }
    });
  }
  private dependsOn(scope: string, r: CreationRequest, id: string) {
    const refs = new Set(Object.values(r.inputs));
    for (const ref of refs) {
      if (ref === id) return true;
      if (!ref) continue;
      try {
        const source = this.item(scope, ref);
        if (["slice", "depth"].includes(source.engine)) for (const input of source.inputs) refs.add(input);
      } catch {
        return true;
      }
    }
    return false;
  }
  private checkInputs(scope: string, j: Job) {
    const paths: Record<string, string> = {};
    const r = j.request;
    const grants = this.grants(scope, j.run);
    const active=grants.find(g=>g.visual)?.visual;
    if(active?.usage==="guide" && r.engine==="depth")check(active.guides===r.motion,"Confira o tipo de guia.");
    if(active){
      const bound=grants.find(g=>g.visual)!;
      check(bound.thread===j.thread && bound.message===j.message,"A origem pertence a outra conversa.");
    }
    if(r.editSelection || r.selection || active?.usage==="edit"){
      check(active && r.selection && r.editSelection && active.usage==="edit" &&
        JSON.stringify(active)===JSON.stringify(r.selection),"Seleção revogada ou alterada.");
      const source=this.item(scope,active.id);
      check(source.revision===active.revision && source.hash===active.hash && !source.restricted &&
        !["hold","discarded"].includes(source.state),"A versão mudou durante a edição.");
    }
    for (const [role, id] of Object.entries(r.inputs)) {
      if (!id) continue;
      const i = this.item(scope, id),
        grant = grants.find((g) => g.id === id);
      const expected = ["base", "endFrame", "keyframe", "style", "view1", "view2"].includes(role) || (role==="replacement"&&r.engine==="finish"&&i.kind==="image")
        ? "image"
        : ["clip", "guide", "replacement"].includes(role)
          ? "video"
          : "audio";
      if(grant?.visual?.usage==="guide")check(r.engine==="slice" && role==="clip","A autorização cobre apenas o guia.");
      if (i.engine === "import" && ["audio", "video"].includes(i.kind))
        check(grant, "Indique este arquivo para o pedido atual.");
      if(r.engine==="finish") check(!i.restricted && !["slice","depth"].includes(i.engine),"Use material integral autorizado para acabamento.");
      if (role === "guide" && i.kind === "image")
        throw Error("guide exige vídeo de controle do perfil depth. Para duas imagens use ltx com base e endFrame, sem guide.");
      check(i.kind === expected, "Tipo incorreto para " + role);

      if (["base", "endFrame", "keyframe"].includes(role) && ["ltx", "wan", "a2v", "camera"].includes(r.engine))
        check(
          i.state === "accepted" || grant || (i.state === "inbox" && j.authorized?.includes(i.id)),
          role === "keyframe" ? "Escolha a pose intermediária antes de animar."
            : role === "endFrame" ? "Escolha a imagem final antes de animar."
            : "Escolha a personagem ou imagem inicial antes de animar.",
        );
      if (role === "guide") {
        check(
          ((i.engine === "depth" && i.name==="guide.mp4") ||
           (i.engine==="finish" && i.request?.finish?.operation==="trajectory" && i.name==="take.mp4" && (r.frames%8===1 || r.frames%8===0 && r.frames===i.request.frames))) &&
          i.request?.width===r.width && i.request?.height===r.height && i.request?.frames===r.frames,
          "Use um guia autorizado na resolução exata da tomada.",
        );
      }
      if(role==="guide"&&i.engine==="finish"){
        const source=this.item(scope,i.request!.inputs.clip!);
        check(source.state==="accepted"&&!source.restricted&&source.engine!=="import"&&r.cameraSource==="fixed",
          "Para uma trajetória use uma base de tempo local aceita e câmera fixa.");
      }
      if (r.engine === "camera" && role === "clip")
        check(
          i.engine === "slice" && i.name === "clip.mp4",
          "Escolha o recorte mudo autorizado para a câmera.",
        );
      if (r.engine === "slice" && role === "clip") {
        check(
          grant?.frames && grant.start === r.start && grant.frames === r.frames,
          "Confirme o trecho nesta conversa para este pedido.",
        );
      }
      if (["slice", "depth"].includes(i.engine))
        check(!["hold", "discarded"].includes(i.state), "Guia suspenso.");
      if (i.restricted && !["slice", "depth"].includes(i.engine)) {
        check(
          grant?.frames && r.engine === "slice" && grant.start === r.start && grant.frames === r.frames,
          "Autorize este intervalo para o pedido atual.",
        );
      } else {
        check(
          i.state === "accepted" ||
            grant ||
            (i.state === "inbox" && j.authorized?.includes(id)) ||
            (i.run === j.run && i.state === "inbox" && i.engine !== "import"),
          "Escolha esta versão no chat ou em Artefatos primeiro.",
        );
      }
      if (r.engine === "depth" && i.engine === "slice")
        check(i.kind === "video" && i.name === "clip.mp4", "Use o trecho sem som para criar o guia.");
      if (["slice", "depth"].includes(i.engine)) {
        const origin = i.engine === "slice" ? i : this.item(scope, i.request!.inputs.clip!);
        check(origin.engine === "slice" && origin.request?.inputs.clip, "Guia sem origem confirmada.");
        const permitted = grants.find(
          (g) => g.frames && g.id === origin.request!.inputs.clip && g.start === origin.request!.start,
        );
        check(permitted?.frames === origin.request.frames, "Intervalo original não autorizado.");
        if(permitted.visual){
          const m=permitted.visual, source=this.item(scope,m.id);
          check(source.hash===m.hash && source.revision===m.revision && source.state!=="hold" &&
            (i.engine!=="depth" || i.request?.motion===m.guides),"O guia ou a origem mudou.");
        }
        if (r.engine === "camera") {
          check(permitted.usage === "camera" || permitted.usage === "both", "Autorize o uso da câmera.");
        } else {
          check(
            permitted.usage !== "camera" && (r.engine === "depth" || r.engine === "ltx"),
            "Este trecho só pode ser usado para o movimento de câmera 2D.",
          );
        }
        check(
          permitted?.frames && permitted.frames === r.frames,
          "Reautorize a origem e a duração exata do guia.",
        );
        if (r.engine === "ltx") {
          check(
            role === "guide" && i.engine === "depth",
            "A personagem inicial e o guia têm papéis distintos.",
          );
          check(
            permitted.usage !== "movement" || r.cameraSource === "fixed",
            "O guia não tem permissão de câmera.",
          );
          for (const row of this.db
            .prepare(
              "SELECT data FROM creation_jobs WHERE scope=? AND json_extract(data,'$.run')=? AND json_extract(data,'$.request.inputs.guide')=?",
            )
            .all(scope, j.run, i.id)) {
            const prior = decode<Job>(row);
            check(
              prior.request.cameraSource === r.cameraSource,
              "A finalidade da câmera mudou. Confirme outro pedido.",
            );
          }
        }
      }
      const file = this.file(scope, i);
      check(existsSync(file) && statSync(file).size === i.bytes, "Arquivo indisponível.");
      check(sha(readFileSync(file)) === i.hash, "Versão de origem alterada.");
      paths[role] = file;
    }
    if (r.variationOf) {
      const prev = this.item(scope, r.variationOf);
      check(
        !prev.restricted &&
          (prev.state === "accepted" ||
            grants.some((g) => g.id === prev.id) ||
            (prev.state === "inbox" && j.authorized?.includes(prev.id)) ||
            (prev.run === j.run && prev.state === "inbox")),
        "Indique a versão exata para variar.",
      );
    }
    if (r.reference)
      check(Object.values(r.inputs).includes(r.reference), "Identifique o papel da referência.");
    return paths;
  }

  // Do not echo prompts, file locations or IDs of granted references in reusable settings.
  private recipe(scope:string,id:string){
    const source=this.item(scope,id); const r=source.request;
    if(!r)return {};
    return {
      profile:source.revisionId,seed:r.seed,width:r.width,height:r.height,steps:r.steps,
      frames:engines[r.engine][1]==="video"?r.frames:undefined,
      controlStrength:r.controlStrength,adapterScale:r.adapterScale,
      cameraSource:r.cameraSource,finish:r.finish,region:r.region
    };
  }
  private preference(scope:string,task:string){
    const row=this.db.prepare("SELECT model,version FROM creation_preferences WHERE scope=? AND task=?").get(scope,task);
    return row as {model:string|null;version:number}|undefined;
  }
  private external(scope:string,r:CreationRequest){
    const task=r.inputs.base?"edit":"create";
    const policy=this.preference(scope,task);
    check(policy?.model && policy.model===r.remoteModel, "Ative o modelo escolhido para esta tarefa em Artefatos · Geradores.");
    return policy.version;
  }
  direction(scope:string,thread:string){
    type Choice={links?:Record<string,string>,revision:number,plan:import("zod").infer<typeof brief>|null,source?:string,scopeOfChoice:string};
    const read=(key:string)=>{
      const row=this.db.prepare("SELECT data FROM creation_direction WHERE scope=? AND thread=?").get(scope,key);
      if (!row) return;
      const d=decode<Choice>(row);
      if(!d.source||!d.plan)return d;
      // Recheck the version and its linked inputs on every read (hold and discard take effect immediately).
      const hidden:Choice={revision:d.revision,plan:null,scopeOfChoice:d.scopeOfChoice};
      try{
        const origin=this.item(scope,d.source);
        if(origin.restricted || origin.state!=="accepted") return hidden;
        const links:Record<string,string>={};
        for(const control of d.plan.controls)if(control.input){
          const id=origin.request?.inputs[control.input];
          if(!id)return hidden;
          const item=this.item(scope,id);
          if(item.state!=="accepted" || item.restricted)return hidden;
          links[control.input]=id;
        }
        return {...d,links};
      }catch{return hidden}
    };
    return {current:read("thread:"+thread)??{revision:0,plan:null,scopeOfChoice:"scene",links:undefined},project:read("*")??null};
  }
  async invoke(
    scope: string,
    owner: Owner,
    op: CreationTool,
    input: unknown,
    call: string,
    signal: AbortSignal,
  ): ReturnType<CreationPort["invoke"]> {
    signal.throwIfAborted();
    if (op === "creation_catalog") {
      const { engine, effects:goals } = creationTools.creation_catalog.parse(input);
      const priority={create:this.preference(scope,"create")?.model??"local",edit:this.preference(scope,"edit")?.model??"local"};
      const enabled=[...new Set(Object.values(priority).filter(m=>m!=="local"))];
      let profiles = this.executor.catalog(engine).filter(p=>p.key!=="openai"||enabled.length).map(p=>p.key==="openai"?{...p,guideVariants:p.guideVariants.filter(m=>enabled.includes(m))}:p);
      const requested=goals??[];
      const routes=requested.map(goal=>{
        const [label,...known]=effects[goal];
        const candidates=known.map(key=>({key,ready:profiles.some(p=>p.key===key&&p.ready)}));
        return {goal,label,candidates,review:"unverified"};
      });
      if(!engine && goals?.length){
        const desired=new Set<string>(goals.flatMap(effect=>effects[effect].slice(1)));
        if(goals.includes("still")||goals.includes("appearance"))desired.add("openai");
        profiles=profiles.filter(p=>desired.has(p.key));
      }
      const structural=requested.some(k=>["motion","trajectory"].includes(k));
      const staged=structural && requested.some(k=>["arrival","moment"].includes(k))
        ? "Preview a guided pass then use its selected exit still for an anchored LTX pass. Mark the handoff. Guide cannot constrain the final pass. Wait for review." : undefined;
      const optional = unavailableServices;
      if (engine) {
        const operations = videoOperations[engine];
        return { ok: true, detail: JSON.stringify(operations ? profiles.map((p) => ({ ...p, operations })) : profiles) };
      }
      const ranked = profiles.sort((a, b) => Number(b.ready) - Number(a.ready));
      const summary = ranked.map((p) => ({
        engine: p.key,
        name: p.name,
        kind: p.kind,
        ready: p.ready,
        guide: p.guide,
        cost: p.cost,
      }));
      return {
        ok: true,
        detail: JSON.stringify({
          directionGuide,priority,direction:this.direction(scope,owner.thread),routes,staged,
          effects:Object.keys(effects),
          boundaries:{unavailable:Object.entries(effects).filter(([,v])=>v.length===1).map(([k])=>k),
            timing:"use finish for exact frame events, a2v for expressive influence",
            guide:"With arrival or moment preview two passes. A guide cannot constrain the anchored pass. Show the seam and wait.",
            finish:"24 fps full authorized SDR clip. Inspect review.json; verifyProtectedPixels is technical, not artistic.",
            reuse:"Only accepted project recipes. Do not transfer source grants. Compare identical seeds and vary one control."},
          inputCompatibility:{
            still:"Edit a still with base and style if supported. For different roles, use qwen/flux base and style. The second image can guide colors, not exact pixels.",
            transition:"For two stills with an ongoing change choose LTX, inputs.base and endFrame. Use a short study to assess movement.",
            cut:"For a cut between two stills choose camera with inputs.base, endFrame and cutAt (second shot start), strength:0. compose requires two actual videos: inputs.clip and replacement. Never substitute an image UUID for clip.",
            roles:"controls.input must be supplied to this call in inputs. Other design intent can omit input. If a profile rejects an input, re-read its required and optional roles and revise the routing."
          },
          combinations:{
            structural:["slice.clip → depth.clip → ltx.guide + base","inspect movement and exit before adding an anchor"],
            trajectory:["finish.trajectory → visual motion study","silent generated guide signal; no automatic object lock"],
            palette:["finish.palette style + clip","match average chroma; no arrival constraint"],
            timing:["finish.timing clip + audio + region","event:last or all, 24 fps. Markers are not mixed; use mix for a separate track."],
            delivery:["finish.delivery clip → SDR at width × height; pad instead of cropping; keep master"],
          },
          stagedOperation:staged?"ltx + base, guide, endFrame, handoffAt and handoffPrompts; guide covers [0,handoffAt], anchors cover [handoffAt,frames). Preview only.":undefined,
          videoDirection,
          available: summary.filter((p) => p.ready),
          optional: summary.filter((p) => !p.ready),
          blocked: optional,
        }),
      };
    }
    if (op === "artifact_search") {
      const { query } = creationTools.artifact_search.parse(input);
      const results = this.query(scope, { search: query, limit: 100 }, owner).items
        .sort((a, b) => Number(b.pinned) - Number(a.pinned))
        .slice(0, 20);
      return {
        ok: true,
        detail: JSON.stringify(
          results.map((i) => ({
            id: i.id,
            title: i.title,
            state: i.state,
            version: i.version,
            engine: i.engine,
            kind: i.kind,
            stage: i.stage,
            pinned: i.pinned,
            observed: i.observed,
            ...geometry(i),
            ...(i.state==="accepted"&&!i.restricted&&i.brief?{recipe:{
              summary:i.brief.summary,controls:i.brief.controls,
              ...this.recipe(scope,i.id)
            }}:{}),
            inputs: i.inputs,
          })),
        ),
      };
    }
    const parsed=creationRequest.parse(input);
    if(!parsed.brief && (engines[parsed.engine][1]==="image"||engines[parsed.engine][1]==="video") && parsed.prompt.trim()){
      // Old clients can submit a plain proposal. Do not infer reference roles or approval.
      parsed.brief=brief.parse({summary:parsed.title,stage:"preview",recommendation:parsed.title,
        controls:[{effect:engines[parsed.engine][1]==="image"?"still":"action",intent:parsed.prompt.trim().slice(0,280),rule:"guide"}],
        review:["Conferir a prévia com o autor. Direção parcial, sem detalhamento por papel."]});
    }
    const req = this.resolveSelection(scope,owner,parsed);
    const choice=this.direction(scope,owner.thread);
    if(req.brief && !req.brief.shot && choice.current.scopeOfChoice==="shot" &&
       choice.current.plan?.scene===req.brief.scene && choice.current.plan.shot)req.brief.shot=choice.current.plan.shot;
    const job = this.start(scope, owner, req, sha(JSON.stringify([owner.run, call])));
    if (job.status === "setup" || job.status === "approval" || job.status === "sending") {
      return {
        ok: false,
        job: job.id,
        detail: job.detail + " Informe o estado ao usuário e encerre. Não repita a operação.",
      };
    }
    const cancel = () => this.working.get(key(scope, job.id))?.abort();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      await this.schedule(scope, job);
      signal.throwIfAborted();
      return {
        ok: job.status === "complete",
        detail: JSON.stringify({
          job: job.id,
          state: job.status,
          detail: job.detail,
          ...(job.status==="complete"&&req.cutAt?{cutAt:req.cutAt,finalVideoId:job.items.at(-1),fps:24,frames:req.frames}:{}),
          ...(job.status==="complete"&&req.handoffAt?{seam:req.handoffAt,finalVideoId:job.items.at(-1),fps:24,frames:req.frames}:{}),
          ...(job.status==="complete"&&job.evidence?{evidence:job.evidence}:{}),
          ...(job.status === "complete" && (req.brief||req.finish)?{review:{technical:"files-validated",artistic:"pending",checks:req.brief?.review,finalItemId:job.items.at(-1)}}:{}),
          ...(job.status === "complete" && (req.engine === "a2v" || req.nativeAudio)
            ? { finalVideoId: job.items.at(-1), fps: 24, frames: req.frames }
            : {}),
          ...(job.status==="complete" && req.selection ? {finalItemId:job.items.at(-1),source:req.selection.id,
             selection:{revision:req.selection.revision,start:req.selection.start,frames:req.selection.frames,
               mask:req.selection.strokes.length,verifiedExterior:job.evidence?.protected??(engines[req.engine][1]==="image"),
               process:req.engine==="retake"?"temporal generation + local compositing":req.engine,
               artisticReview:"pending"}}:{}),
          ...(job.status === "complete" && ["retake", "extend"].includes(req.engine)
            ? { finalVideoId: job.items.at(-1), fps: 24, editedFrames: req.frames }
            : {}),
          ...(job.status === "complete" && isSequence(req)
            ? {
                finalVideoId: job.items.at(-1),
                frames: req.frames,
                fps: 24,
              }
            : {}),
          items: job.items.map((id) => {
            const i = this.item(scope, id);
            return {
              id,
              title: i.title,
              state: i.state,
              stage: i.stage,
              kind: i.kind,
              version: i.version,
              inputs: i.inputs,
              ...geometry(i),
            };
          }),
        }),
        ids: job.status === "complete" ? job.items : [],
        job: job.id,
      };
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  }
  private start(
    scope: string,
    owner: Owner,
    request: CreationRequest,
    op: string,
    install = false,
    source?: string,
    authorized?: string[],
  ) {
    const row = this.db.prepare("SELECT data FROM creation_jobs WHERE scope=? AND op=?").get(scope, op);
    if (row) {
      const job = decode<Job>(row);
      check(
        JSON.stringify(job.request) === JSON.stringify(request),
        "Identificador de operação repetido com outros parâmetros.",
      );
      return job;
    }
    if (!install && request.brief) {
      const {current,project}=this.direction(scope,owner.thread);
      const b=request.brief;
      const local = current.plan?.scene===b.scene && (current.scopeOfChoice!=="shot" || current.plan.shot===b.shot);
      const active = local ? current : project;
      if(active?.plan && b.stage==="final"){
        check(!active.plan.decision && !active.plan.uncertainty && !active.plan.concession,
          "A direção guarda uma escolha pendente. Revise os controles com o autor antes de finalizar.");
        for(const saved of active.plan.controls.filter(c=>c.rule==="preserve")){
          check(b.controls.some(c=>c.effect===saved.effect && c.intent===saved.intent && c.rule==="preserve" && JSON.stringify(saved.interval)===JSON.stringify(c.interval) &&
            (!saved.input || (c.input===saved.input && active.links?.[saved.input]===request.inputs[c.input]))),
            "Reveja a direção salva. Falta conservar: "+saved.intent);
        }
      }
    }
    const profile = this.executor.catalog(request.engine)[0]!;
    check(
      request.engine !== "openai" || !install,
      "Instale " + profile.name + " na aba Artefatos · Geradores.",
    );
    const job: Job = {
      thread: owner.thread,
      run: owner.run,
      message: owner.message,
      id: randomUUID(),
      op,
      request,
      status: "waiting",
      detail: "Na fila",
      created: Date.now(),
      engine: request.engine,
      items: [],
      revisionId: profile.revision,
      install,
      source,
      authorized,
    };
    if (!install) this.checkInputs(scope, job);
    if (!install && request.engine !== "openai" && !profile.ready) {
      job.status = "setup";
      job.detail =
        "Instale " +
        profile.name +
        " · " +
        Math.ceil(profile.bytes / 1024 ** 2) +
        " MB de pesos. O pedido ficará salvo.";
    }
    if (request.engine === "openai") {
      job.policyVersion=this.external(scope,request);
      job.status = "approval";
      job.detail = "Aguardando sua revisão em Artefatos · Geradores. Nenhum envio realizado.";
    }
    this.db.prepare("INSERT INTO creation_jobs VALUES(?,?,?,?)").run(job.id, scope, op, JSON.stringify(job));
    return job;
  }
  private record(scope: string, j: Job) {
    this.db
      .prepare("UPDATE creation_jobs SET data=? WHERE id=? AND scope=?")
      .run(JSON.stringify(j), j.id, scope);
  }
  private readonly running = new Map<string, Promise<void>>();
  private schedule(scope: string, j: Job) {
    const token = key(scope, j.id);
    const inFlight = this.running.get(token);
    if (inFlight)
      return inFlight.then(() => {
        Object.assign(j, this.getJob(scope, j.id));
      });
    if (j.status !== "waiting" && j.status !== "working") return Promise.resolve();
    check(j.engine !== "openai", "O envio exige confirmação individual na prévia.");
    const controller = new AbortController();
    this.working.set(token, controller);
    const signal = controller.signal;
    const task = this.tail.then(async () => {
      const stage = join(this.dir, sha(scope), "stage", j.id);
      const progress = (s: string) => {
        if (!signal.aborted && s) {
          j.detail = s;
          this.record(scope, j);
        }
      };
      try {
        signal.throwIfAborted();
        const restarting = j.status === "working";
        if (j.install && restarting) throw Error("Confirme a instalação novamente.");
        j.status = "working";
        progress(
          restarting ? "Verificando arquivos da etapa interrompida" : "Preparando · " + engines[j.engine][0],
        );
        if (j.install) {
          check(j.source, "Selecione o pacote de pesos novamente.");
          check(
            this.executor.catalog(j.engine)[0]?.revision === j.revisionId,
            "Confirme a nova revisão antes de instalar.",
          );
          await this.executor.install(j.engine, j.source, signal, progress);
          delete j.source;
          signal.throwIfAborted();
          check(this.executor.catalog(j.engine)[0]?.ready, "Instalação incompleta.");
          if (j.resume) {
            const saved = this.getJob(scope, j.resume);
            if (saved.status === "setup") {
              check(
                saved.engine === j.engine && saved.revisionId === j.revisionId,
                "Modelo alterado. Revise o pedido.",
              );
              this.checkInputs(scope, saved);
              saved.status = "waiting";
              saved.detail = "Pronto após instalação";
              this.record(scope, saved);
              void this.schedule(scope, saved);
            }
          }
        } else {
          const files = this.checkInputs(scope, j);
          check(
            this.executor.catalog(j.engine)[0]!.revision === j.revisionId,
            "Revisão do motor mudou. Revise os parâmetros.",
          );
          const marker = join(stage, "complete.json");
          if (restarting)
            for (const id of Object.values(j.request.inputs)) {
              const i = this.item(scope, id!);
              check(sha(readFileSync(this.file(scope, i))) === i.hash, "Uma entrada recuperada mudou.");
            }
          if (!restarting || !existsSync(marker)) {
            const volume = statfsSync(this.dir);
            check(volume.bavail * volume.bsize >= 512 * 1024 * 1024, "Libere espaço e repita o pedido.");
            if (freemem() < 300 * 1024 * 1024) {
              progress("Aguardando memória");
              await new Promise<void>((resolve) => {
                const tick = () => {
                  clearTimeout(timer);
                  signal.removeEventListener("abort", tick);
                  this.pauses.delete(tick);
                  resolve();
                };
                const timer = setTimeout(tick, 5000);
                this.pauses.add(tick);
                signal.addEventListener("abort", tick, { once: true });
              });
              signal.throwIfAborted();
              check(freemem() > 128 * 1024 * 1024, "Pressão de memória. Libere memória antes de prosseguir.");
            }
            if (restarting) progress("Reiniciando apenas a etapa local interrompida");
            if (!restarting || !isSequence(j.request)) rmSync(stage, { force: true, recursive: true });
            else {
              progress("Conferindo trechos já gerados");
              rmSync(join(stage, "take.mp4"), { force: true });
            }
            await this.executor.run(j.request, files, stage, signal, progress);
          } else progress("Conferindo resultados recuperados");
          signal.throwIfAborted();
          const outputs = labels.parse(JSON.parse(readFileSync(join(stage, "complete.json"), "utf8")));
          if(j.request.cutAt){
            check(outputs.at(-1)?.file==="take.mp4" && outputs.some(v=>v.file==="cut.json"),"Falta o registro do corte.");
          }
          if(j.request.handoffAt || isSequence(j.request)){
            const path=j.request.handoffAt?"handoff.json":"sequence.json";
            const receipt=outputs.find(o=>o.file===path);
            check(receipt,"Falta o registro da montagem.");
            check(lstatSync(join(stage,path)).isFile(),"Registro de montagem inválido.");
            const content=readFileSync(join(stage,path));
            check(sha(content)===receipt.digest,"Registro da montagem divergente.");
            const report=JSON.parse(content.toString("utf8"));
            if (j.request.handoffAt) {
              const guide = j.request.inputs.guide;
              check(guide && report.sourceGuide === this.item(scope, guide).hash,
                "A emenda não corresponde ao guia autorizado.");
              check(outputs.find(o => o.file === "control.mp4")?.digest === report.passes[0].inference.guide,
                "O sinal da primeira passagem diverge do guia registrado.");
            }
            // Completed jobs staged by a previous engine can lack measurements.
            if(report.continuity){
              check((j.request.handoffAt?report.final:report.output)===outputs.at(-1)?.digest && report.frames===j.request.frames,
                "A montagem não corresponde ao registro.");
              const joins=z.array(z.object({frame:z.number().int().positive(),before:z.number().nonnegative(),after:z.number().nonnegative(),delta:z.number().nonnegative()})).min(1).max(17).parse(report.continuity.joins);
              check(joins.length===(j.request.handoffAt?1:Math.ceil(j.request.frames/120)-1) &&
                joins.every((x,n)=>x.frame===(j.request.handoffAt?j.request.handoffAt+1:report.parts[n+1].start)),
                  "Confira os pontos de montagem.");
              j.evidence={joins};
            }
          }
          if(j.request.handoffAt){
            check(outputs.at(-1)?.file==="take.mp4" && outputs.some(v=>v.file==="handoff.json")&&outputs.some(v=>v.file==="exit.png"),"Falta a emenda.");
          }
          if(j.engine==="finish"){
            check(outputs.map(x=>x.file).join(",")==="review.json,take.mp4","Relatório de conferência ou vídeo ausente.");
            const file=join(stage,"review.json");
            check(lstatSync(file).isFile(),"Registro de acabamento inválido.");
            const content=readFileSync(file);
            check(sha(content)===outputs[0]!.digest,"Registro de acabamento divergente.");
            const report=JSON.parse(content.toString("utf8"));
            j.evidence={
              changed:z.array(z.number().int().nonnegative()).max(2160).optional().parse(report.changed),
              events:z.array(z.number().int().nonnegative()).max(2160).optional().parse(report.events),
              protected:report.verifiedProtectedPixels===true,
              audioPreserved:!!report.audio
            };
            check(report.sha256===outputs[1]!.digest && report.operation===j.request.finish?.operation,"Relatório divergente.");
          }
          if (j.engine === "a2v" || j.request.nativeAudio)
            check(
              outputs.at(-1)?.file === "scene.mp4" && outputs.some((o) => o.file === "take.mp4") &&
                outputs.some((o) => o.file === (j.engine === "a2v" ? "source.wav" : "sound.wav")),
              "Confira a cena, a tomada muda e a pista de áudio.",
            );
          if (j.engine==="retake" && j.request.selection?.strokes.length) {
            const receipt=outputs.find(o=>o.file==="mask-review.json");
            check(receipt,"Falta a verificação da máscara.");
            const path=join(stage,receipt.file);
            check(lstatSync(path).isFile(),"Relatório de proteção inválido.");
            const bytes=readFileSync(path);
            check(sha(bytes)===receipt.digest,"Relatório de proteção alterado.");
            const report=JSON.parse(bytes.toString("utf8"));
            const changed=z.array(z.number().int().nonnegative()).nonempty().max(96).parse(report.changed);
            check(report.protected===true && changed.every(f=>f>=j.request.start && f<j.request.start+j.request.frames),
              "O modelo alterou quadros protegidos.");
            j.evidence={changed,protected:true,audioPreserved:report.audioPreserved===true};
          }
          if (j.engine === "retake" || j.engine === "extend")
            check(
              outputs.map((o) => o.file).join(",") === (j.request.selection?.strokes.length ? "context.mp4,model.mp4,mask-review.json,patch.mp4,take.mp4" : "context.mp4,model.mp4,patch.mp4,take.mp4"),
              "A edição não entregou todas as etapas.",
            );
          if (isSequence(j.request))
            check(
              outputs.at(-1)?.file === "take.mp4" && outputs.length === Math.ceil(j.request.frames / 120) + 2,
              "Montagem incompleta. Confira os trechos e o vídeo final.",
            );
          this.db.transaction(() => {
            this.checkInputs(scope, j);
            for (const result of outputs) {
              const file = join(stage, result.file);
              check(lstatSync(file).isFile(), "O gerador não entregou um arquivo.");
              const bytes = readFileSync(file);
              check(sha(bytes) === result.digest, "A saída mudou desde a validação.");
              const item = this.publish(
                scope,
                j,
                {
                  title: j.request.title,
                  restricted: ["slice", "depth"].includes(j.engine) ||
                    (!!j.request.selection && ["context.mp4","model.mp4"].includes(result.file)) ||
                    (!!j.request.handoffAt && result.file === "control.mp4"),
                  stage: result.title,
                  name: result.file,
                  engine: j.engine,
                  job: j.id,
                  revisionId: j.revisionId,
                  tags: j.request.tags,
                  ...(result.file==="take.mp4" && j.evidence?{evidence:j.evidence}:{}),
                  request: j.request,
                  inputs: Object.values(j.request.inputs) as string[],
                },
                bytes,
              );
              j.items.push(item.id);
            }
            j.status = "complete";
            j.detail = "Arquivos conferidos";
            this.record(scope, j);
          })();
        }
        j.status = "complete";
        j.detail = j.install ? "Instalação concluída" : "Arquivos conferidos";
      } catch (e) {
        j.status = this.closing && !j.install ? "working" : signal.aborted ? "cancelled" : "failed";
        j.detail = signal.aborted && !this.closing ? "Geração interrompida antes da entrega. Confira as referências e tente novamente." : (e as Error).message.slice(0, 320);
        j.items = [];
      } finally {
        this.record(scope, j);
        if (!this.closing) rmSync(stage, { force: true, recursive: true });
        this.working.delete(token);
        this.running.delete(token);
      }
    });
    this.tail = task.catch(() => {});
    this.running.set(token, task);
    return task;
  }

  private related(scope: string, id: string) {
    return this.db
      .prepare(
        "SELECT data FROM creation_items WHERE scope=? AND json_extract(data,'$.state')!='discarded' AND EXISTS (SELECT 1 FROM json_each(data,'$.inputs') WHERE value=?) ORDER BY rowid DESC LIMIT 100",
      )
      .all(scope, id)
      .map((v) => publicItem(decode<Item>(v)));
  }
  private copy(scope: string, dest: string, item: Item) {
    check(item.state === "accepted" && !item.restricted, "Aceite o item e confira as permissões.");
    const bytes = readFileSync(this.file(scope, item));
    check(sha(bytes) === item.hash, "Conteúdo alterado.");
    const copy = this.publish(
      dest,
      { run: "", thread: "", message: "" },
      {
        title: item.title,
        stage: "Compartilhado · " + item.stage,
        engine: item.engine,
        job: randomUUID(),
        name: item.name,
        tags: item.tags,
        state: "accepted",
        source: item.id,
        shared: true,
      },
      bytes,
    );
    return publicItem(copy);
  }
  async dispatch(scope: string, c: Command, read: () => Buffer | undefined = () => undefined, home?: string) {
    switch (c.action) {
      case "editor-mask": {
        const m=c.selection;
        check(m.usage==="edit" && m.strokes.length && c.at>=m.start && c.at<m.start+m.frames,
          "Escolha um quadro marcado dentro do trecho.");
        const source=this.visualSource(scope,m);
        const path=this.file(scope,source);
        const python=join(this.executor.root,"env","sd","bin","python");
        check(existsSync(python),"Instale o ambiente SD em Artefatos · Geradores para conferir a máscara.");
        check(!this.tracing && !this.closing, "Aguarde a conferência em andamento.");
        check(sha(readFileSync(path))===m.hash,"A origem mudou.");
        this.tracing=true;
        try {
          const data=await new Promise<Buffer>((resolve,reject)=>{
            const child=spawn(python,["-IB",join(this.assets,"edit_mask.py")],{
              timeout:30000,env:{PATH:"/opt/homebrew/bin:/usr/bin:/bin"},stdio:"pipe"
            });
            const parts:Buffer[]=[];
            let length=0;
            child.stdout.on("data",b=>{
              length+=b.length;
              if(length>1024*1024)child.kill();
              else parts.push(b);
            });
            child.stderr.resume();
            child.once("error",reject);
            child.once("close",code=>code===0 && length<=1024*1024 ? resolve(Buffer.concat(parts)) :
              reject(Error("Máscara indisponível ou vazia. Confira a área, as proteções e o ambiente SD.")));
            child.stdin.on("error",reject);
            child.stdin.end(JSON.stringify({selection:m,at:c.at,path,kind:source.kind,root:this.executor.root}));
          });
          this.visualSource(scope,m);
          check(data.length>8 && data.readUInt32BE(0)===0x89504e47,"Mapa de opacidade inválido.");
          return {png:data.toString("base64")};
        } finally {this.tracing=false}
      }
      case "editor-contour": {
        const source = this.item(scope, c.id);
        const {at, until, width, height, box} = c;
        const [[x,y],[u,v]] = box;
        check(x<u && y<v && Math.abs(at-until)<24, "Use uma caixa e até 24 quadros.");
        const assertSource = () => {
          const i = this.item(scope,c.id);
          check(i.revision===c.revision && i.hash===c.hash && !i.restricted && i.state!=="hold" &&
            !["depth","slice"].includes(i.engine), "Reabra uma versão atual e liberada.");
          if(i.kind==="image")check(!at && !until && width*height<=32000000, "Imagem fora dos limites.");
          else {
            check(i.kind==="video" && i.engine!=="import" && width*height<=2097152, "Use uma tomada de projeto de até 2 MP.");
            if(typeof i.metadata?.frames==="number")check(Math.max(at,until)<i.metadata.frames,"Quadro fora da tomada.");
            if(typeof i.metadata?.fps==="string"){
              const [n,d="1"]=i.metadata.fps.split("/");
              check(Number(n)===24*Number(d) && Number(d)>0,"Use uma tomada a 24 fps.");
            }
          }
          if(i.metadata?.width)check(i.metadata.width===width && i.metadata.height===height,"Geometria alterada.");
          check(sha(readFileSync(this.file(scope,i)))===c.hash,"A origem mudou.");
        };
        check(!this.tracing && !this.closing, "Aguarde o contorno em andamento.");
        assertSource();
        const python=join(this.executor.root,"env","sd","bin","python");
        check(existsSync(python),"Instale o ambiente SD em Artefatos · Geradores para segmentar localmente.");
        this.tracing=true;
        try {
          const {stdout}=await promisify(execFile)(python,["-IB",join(this.assets,"subject_track.py"),
            this.executor.root,this.file(scope,source),source.kind,JSON.stringify({at,until,width,height,box})],
            {timeout:45000,maxBuffer:128*1024,env:{PATH:"/opt/homebrew/bin:/usr/bin:/bin"}})
            .catch(()=>{throw Error("Segmentação local indisponível. Confira o ambiente SD e a mídia de origem.")});
          assertSource();
          return z.object({
            keys:z.array(z.object({at:z.number().int().min(Math.min(at,until)).max(Math.max(at,until)),
              points:z.array(z.tuple([z.number().min(0).max(1),z.number().min(0).max(1)])).length(40)})).max(24),
            issue:z.number().int().min(Math.min(at,until)).max(Math.max(at,until)).optional(),
            detail:z.string().max(256).optional(),
          }).parse(JSON.parse(stdout));
        } finally {this.tracing=false}
      }
      case "editor-frame": {
        const source = this.item(scope, c.id);
        const assertSource = (i: Item) => {
          if(i.metadata?.fps && typeof i.metadata.fps==="string"){
            const [n,d="1"]=i.metadata.fps.split("/");
            check(Number(n)===24*Number(d) && Number(d)>0,"Use vídeo de projeto a 24 fps.");
          }
          check(i.kind === "video" && i.revision === c.revision && !i.restricted &&
            i.state !== "hold" && !["slice","depth","import"].includes(i.engine),
            "Selecione uma tomada de projeto liberada e atual.");
          check(i.hash===source.hash && sha(readFileSync(this.file(scope,i)))===source.hash,"A origem mudou.");
        };
        assertSource(source);
        const {stdout} = await promisify(execFile)(join(this.executor.root, "bin", "ffmpeg"), [
          "-nostdin", "-v", "error", "-protocol_whitelist", "file,pipe", "-i", this.file(scope,source),
          "-map", "0:v:0", "-vf", "trim=start_frame="+c.at+":end_frame="+(c.at+1),
          "-frames:v", "1", "-an", "-c:v", "png", "-f", "image2pipe", "pipe:1",
        ], {encoding:"buffer",timeout:30000,maxBuffer:32*1024*1024});
        check(stdout.length > 8 && stdout.readUInt32BE(0)===0x89504e47, "O quadro solicitado não existe.");
        assertSource(this.item(scope,c.id));
        const item=this.publish(scope,{run:randomUUID(),thread:c.thread,message:""},{
          engine:"frame", title:("Quadro "+c.at+" · "+source.title).slice(0,132),
          stage:"Quadro para retoque", job:randomUUID(),name:"frame.png",inputs:[source.id],
          metadata:{frame:c.at,sourceHash:source.hash,sourceRevision:source.revision},
        },stdout);
        return publicItem(item);
      }
      case "editor-preview": {
        const m=c.selection;
        check(m.usage==="edit","Para preparar o guia, use o chat.");
        const owner={run:c.op,thread:c.thread,message:""};
        check(["light","erase"].includes(c.operation)||c.prompt,"Descreva a alteração.");
        check(!c.gain||c.operation==="light","O ganho altera somente luz.");
        const profile=this.executor.catalog(c.operation==="light"||c.operation==="erase"?"finish":c.operation)[0]!;
        check(profile.ready,"Instale "+profile.name+" em Artefatos · Geradores antes de renderizar.");
        const finish=c.operation==="light"||c.operation==="erase";
        const request=creationRequest.parse({
          engine:finish?"finish":c.operation, title:("Prévia · "+this.item(scope,m.id).title).slice(0,132),
          inputs:["sd","qwen","flux"].includes(c.operation)?{base:m.id}:{clip:m.id},
          editSelection:true,start:m.start,frames:Math.max(8,m.frames),prompt:c.prompt,
          ...(finish?{finish:{operation:c.operation,...(c.operation==="light"?{gain:c.gain??1.35}:{})}}:{})
        });
        const job=this.db.transaction(()=>{
          this.grantVisual(scope,owner,m);
          return this.start(scope,owner,this.resolveSelection(scope,owner,request),sha(JSON.stringify(["editor",c.thread,c.op])));
        })();
        void this.schedule(scope,job);
        return {id:job.id,status:job.status,detail:job.detail};
      }
      case "preferences":
        return {models:imageVariants.options,create:this.preference(scope,"create")?.model??null,edit:this.preference(scope,"edit")?.model??null};
      case "prefer":
        this.db.prepare("INSERT INTO creation_preferences VALUES(?,?,?,1) ON CONFLICT(scope,task) DO UPDATE SET model=excluded.model,version=version+1").run(scope,c.task,c.model);
        return true;
      case "read-direction":return this.direction(scope,c.thread);
      case "direct":return this.db.transaction(()=>{
        const project=c.scopeOfChoice==="project";
        check(!c.source||c.plan,"Retire o vínculo ao limpar a direção.");
        const d=this.direction(scope,c.thread);
        const version=(project?d.project:d.current)?.revision??0;
        check(c.expected===version,"A direção mudou. Reabra os controles.");
        if(c.source){
          check(c.plan,"Direção ausente.");
          const i=this.item(scope,c.source);
          check(i.state==="accepted"&&!i.restricted,"Aceite a referência antes de reutilizar.");
        }
        if(c.plan?.controls.some(control=>control.input))check(c.source,"Aceite e selecione a origem dos papéis antes de reutilizar.");
        check(c.scopeOfChoice!=="shot"||c.plan?.shot||!c.plan,"Escolha o plano.");
        if(c.plan?.stage==="final" && (c.plan.decision||c.plan.uncertainty||c.plan.concession))throw Error("Valide a escolha antes de finalizar.");
        if(c.plan?.controls.some(x=>x.input)){
          check(c.source,"Escolha a versão de origem.");
          const origin=this.item(scope,c.source);
          for(const x of c.plan.controls)if(x.input){
            const input=origin.request?.inputs[x.input];
            check(input,"Papel sem vínculo na versão de origem.");
            const item=this.item(scope,input);
            check(item.state==="accepted"&&!item.restricted,"A referência precisa estar aceita e liberada.");
          }
        }
        const value={revision:version+1,plan:c.plan,scopeOfChoice:c.scopeOfChoice,source:c.source};
        this.db.prepare("INSERT OR REPLACE INTO creation_direction VALUES(?,?,?)").run(scope,project?"*":"thread:"+c.thread,JSON.stringify(value));
        return value;
      })();
      case "list": {
        const page = this.query(scope, c.filter);
        for (const item of page.items)
          if (item.analysis === "pending" && item.created < Date.now() - 60000)
            this.analyze(scope, this.item(scope, item.id));
        return page;
      }
      case "inspect": {
        const i = this.item(scope, c.id);
        return {
          ...publicItem(i),
          request: i.request,
          hash: i.hash,
          revisionId: i.revisionId,
          dependents: this.related(scope, i.id),
        };
      }
      case "read": {
        const i = this.item(scope, c.id);
        check(c.offset <= i.bytes, "Posição fora do arquivo.");
        const size = Math.min(c.length, i.bytes - c.offset),
          buf = Buffer.alloc(size);
        const fd = openSync(this.file(scope, i), "r");
        try {
          check(readSync(fd, buf, 0, size, c.offset) === size, "Prévia incompleta.");
        } finally {
          closeSync(fd);
        }
        return { data: buf.toString("base64"), end: c.offset + size, total: i.bytes, mime: i.mime };
      }
      case "review": {
        const { ids, state, expected } = c.change;
        check(ids.length === expected.length && ids.length === new Set(ids).size, "Seleção inconsistente.");
        const items = this.db.transaction(() => {
          const all = ids.map((id) => this.item(scope, id));
          all.forEach((i, k) => {
            check(i.revision === expected[k], "Esta versão mudou. Atualize a galeria.");
            i.state = state;
            if (state !== "accepted") i.pinned = false;
            if (state === "hold" || state === "discarded") {
              for (const table of ["creation_grants", "creation_picks"])
                this.db.prepare("DELETE FROM " + table + " WHERE scope=? AND id=?").run(scope, i.id);
              for (const [token, controller] of this.working) {
                if (!token.startsWith(scope + ":")) continue;
                const job = this.getJob(scope, token.slice(scope.length + 1));
                if (this.dependsOn(scope, job.request, i.id)) controller.abort();
              }
            }
            this.update(scope, i);
          });
          return all;
        })();
        if (state === "discarded")
          for (const item of items)
            rmSync(join(this.dir, sha(scope), item.id), { recursive: true, force: true });
        return items.map(publicItem);
      }
      case "tag": {
        const item = this.item(scope, c.id);
        check(item.revision === c.expected, "Atualize para editar.");
        item.tags = [...new Set(c.tags)];
        this.update(scope, item);
        return publicItem(item);
      }
      case "pin": {
        const item = this.item(scope, c.id);
        check(item.state === "accepted" && !item.restricted, "Aceite primeiro.");
        const previous = this.db
          .prepare(
            "SELECT data FROM creation_items WHERE scope=? AND json_extract(data,'$.pinned')=1 AND json_extract(data,'$.kind')=? AND json_extract(data,'$.title')=?",
          )
          .all(scope, item.kind, item.title)
          .map((v) => decode<Item>(v))
          .filter((i) => i.id !== item.id);
        this.db.transaction(() => {
          for (const i of previous) {
            i.pinned = false;
            this.update(scope, i);
          }
          item.pinned = true;
          this.update(scope, item);
        })();
        return previous.map((i) => ({ before: i.id, after: item.id, dependents: this.related(scope, i.id) }));
      }
      case "rerun": {
        const target = this.item(scope, c.after);
        check(target.pinned && target.state === "accepted", "Defina a referência primeiro.");
        const jobs = this.db.transaction(() =>
          c.ids.map((id) => {
            const i = this.item(scope, id);
            check(i.state !== "hold" && i.request && i.inputs.includes(c.before), "Dependência ausente.");
            check(!i.request.editSelection,"Marque a nova versão para refazer uma edição local.");
            const inputs = Object.fromEntries(
              Object.entries(i.request.inputs).map(([k, v]) => [k, v === c.before ? c.after : v]),
            );
            const request = normalize({ ...i.request, inputs, variationOf: i.id, reference: c.after });
            return this.start(
              scope,
              { run: randomUUID(), thread: i.thread, message: "" },
              request,
              sha(JSON.stringify([id, c.before, c.after])),
              false,
              undefined,
              Object.values(inputs) as string[],
            );
          }),
        )();
        for (const job of jobs) void this.schedule(scope, job);
        return jobs.map((j) => j.id);
      }
      case "revoke": {
        this.item(scope, c.id);
        this.db.transaction(() => {
          for (const t of ["creation_grants", "creation_picks"])
            this.db.prepare("DELETE FROM " + t + " WHERE scope=? AND id=?").run(scope, c.id);
        })();
        for (const [token, ctrl] of this.working)
          if (token.startsWith(scope + ":")) {
            const job = this.getJob(scope, token.slice(scope.length + 1));
            if (job.run && this.dependsOn(scope, job.request, c.id)) ctrl.abort();
          }
        return true;
      }
      case "guide":
      case "attach": {
        const i = this.item(scope, c.id);
        if (c.action === "guide")
          check(
            i.kind === "video" && !["slice", "depth"].includes(i.engine),
            "Escolha uma fonte autorizada.",
          );
        else check(!i.restricted, "Autorize o trecho primeiro.");
        const permission: Permission =
          c.action === "guide"
            ? { id: c.id, start: c.start, frames: c.frames, usage: c.usage }
            : { id: c.id };
        this.db
          .prepare("INSERT OR REPLACE INTO creation_picks VALUES(?,?,?,?)")
          .run(scope, c.thread, c.id, JSON.stringify(permission));
        return permission;
      }
      case "outbound":
      case "begin-send": {
        const j = this.getJob(scope, c.id);
        check(j.engine === "openai" && j.status === "approval", "Envio encerrado ou em andamento.");
        check(this.external(scope,j.request)===j.policyVersion,"Preferência alterada. Prepare um novo pedido.");
        this.checkInputs(scope, j);
        const refs = Object.values(j.request.inputs).map((id) => {
          const i = this.item(scope, id!);
          check(
            i.kind === "image" && !i.restricted && i.bytes <= 12 * 1024 * 1024,
            "Use imagens liberadas de até 12 MB.",
          );
          return { ...publicItem(i), hash: i.hash };
        });
        const revision = sha(JSON.stringify([scope, j.id, j.request, refs.map((i) => [i.hash, i.revision])]));
        if (c.action === "begin-send") {
          check(c.revision === revision, "A prévia mudou. Confira novamente.");
          j.status = "sending";
          j.detail = "Enviando uma imagem à OpenAI";
          this.record(scope, j);
          return true;
        }
        return { request: j.request, revision, refs };
      }
      case "fail-send": {
        const j = this.getJob(scope, c.id);
        check(j.status === "sending", "Operação encerrada.");
        j.status = "failed";
        j.detail = "Envio sem entrega confirmada. Confira o consumo antes de repetir.";
        this.record(scope, j);
        return true;
      }
      case "finish-send": {
        const j = this.getJob(scope, c.id);
        check(j.engine === "openai" && j.status === "sending", "Envio não confirmado ou já recebido.");
        this.checkInputs(scope, j);
        const bytes = read();
        check(
          bytes && bytes.length <= 32 * 1024 * 1024 && bytes.toString("hex", 0, 8) === "89504e470d0a1a0a",
          "Retorno PNG inválido.",
        );
        return this.db.transaction(() => {
          const result = this.publish(
            scope,
            j,
            {
              title: j.request.title,
              stage: "Imagem · OpenAI",
              engine: j.engine,
              job: j.id,
              name: "image.png",
              revisionId: j.revisionId,
              tags: j.request.tags,
              request: j.request,
              metadata: { receipt: c.receipt },
              inputs: Object.values(j.request.inputs) as string[],
            },
            bytes,
          );
          j.items = [result.id];
          j.status = "complete";
          j.detail = "Resposta recebida";
          this.record(scope, j);
          return publicItem(result);
        })();
      }
      case "blocked":
        return unavailableServices;
      case "catalog":
        return this.executor.catalog(c.engine);
      case "jobs": {
        const jobs = this.db
          .prepare(
            "SELECT data FROM creation_jobs WHERE scope=? ORDER BY json_extract(data,'$.status') IN ('setup','approval','sending','waiting','working') DESC,rowid DESC LIMIT 50",
          )
          .all(scope)
          .map((v) => decode<Job>(v));
        for (const job of jobs) {
          if ((job.status !== "waiting" && job.status !== "working") || this.running.has(key(scope, job.id)))
            continue;
          if (job.install || job.engine === "openai") {
            job.status = "failed";
            job.detail = "Reconfirme a instalação.";
            this.record(scope, job);
          } else void this.schedule(scope, job);
        }
        return jobs.map(({ id, status, created, engine, detail, request, items }) => ({
          id,
          status,
          created,
          engine,
          detail,
          title: request.title,
          items,
        }));
      }
      case "cancel": {
        const job = this.getJob(scope, c.id);
        if (
          job.status === "setup" ||
          job.status === "approval" ||
          job.status === "waiting" ||
          job.status === "working"
        ) {
          this.working.get(key(scope, c.id))?.abort();
          job.status = "cancelled";
          job.detail = "Você cancelou este pedido. Revise as referências antes de tentar novamente.";
          this.record(scope, job);
        }
        return job.status;
      }
      case "install": {
        check(c.engine !== "openai", "Provedor externo sem instalação local.");
        const profile = this.executor.catalog(c.engine)[0]!;
        check(profile.free! >= profile.tempBytes!, "Libere espaço para instalar os pesos e o ambiente.");
        check(c.source.startsWith("/"), "Escolha uma pasta de modelos.");
        if (c.resume) {
          const saved = this.getJob(scope, c.resume);
          check(saved.status === "setup" && saved.engine === c.engine, "Pedido anterior encerrado.");
        }
        const job = this.start(
          scope,
          { run: randomUUID(), message: "", thread: "" },
          creationRequest.parse({ title: "Instalar · " + engines[c.engine][0], engine: c.engine }),
          randomUUID(),
          true,
          c.source,
        );
        if (c.resume) {
          job.resume = c.resume;
          this.record(scope, job);
        }
        void this.schedule(scope, job);
        return { job: job.id };
      }
      case "shared": {
        check(home, "Vincule a Home.");
        return this.query("personal:" + home, { state: "accepted", limit: 100 });
      }
      case "copy": {
        check(home, "Vincule a Home.");
        return this.copy("personal:" + home, scope, this.item("personal:" + home, c.id));
      }
      case "share": {
        check(home, "Vincule a Home.");
        return this.copy(scope, "personal:" + home, this.item(scope, c.id));
      }
      case "import": {
        const bytes = read();
        check(bytes, "Transferência não disponível.");
        const owner = { run: randomUUID(), thread: c.thread, message: "" };
        const ext =
          c.kind === "image" ? (bytes[0] === 255 ? ".jpg" : ".png") : c.kind === "audio" ? ".wav" : ".mp4";
        const i = this.publish(
          scope,
          owner,
          {
            title: c.title,
            stage: "Referência local",
            engine: "import",
            job: owner.run,
            name: "input" + ext,
            restricted: c.kind === "video",
            metadata: c.origin,
          },
          bytes,
        );
        return publicItem(i);
      }
    }
  }
  private getJob(scope: string, id: string) {
    const row = this.db.prepare("SELECT data FROM creation_jobs WHERE scope=? AND id=?").get(scope, id);
    check(row, "Trabalho ausente.");
    return decode<Job>(row);
  }
  async snapshotChanges(
    scope: string,
    owner: Owner,
    workspace: string,
    changes: { kind: string; path: string }[],
    redact: (s: string) => string,
  ) {
    const root = await realpath(workspace);
    for (const change of changes.slice(0, 100)) {
      if (isSensitiveWorkspacePath(change.path)) continue;
      let body = change.kind + " · " + change.path + "\n";
      if (change.kind !== "deleted") {
        try {
          const target = await resolveReadablePath(root, change.path);
          if (
            isSensitiveWorkspacePath(relative(root, await realpath(target))) ||
            statSync(target).size > 1024 * 1024
          )
            continue;
          const version = await readableFileVersion(target);
          const data = await readFile(target);
          if (!version || version !== (await readableFileVersion(target)) || data.includes(0)) continue;
          body += redact(data.toString("utf8"));
        } catch {
          continue;
        }
      }
      this.capture(scope, owner, change.path.slice(-140), "changes", body);
    }
  }
  capture(scope: string, owner: Owner, title: string, kind: "report" | "changes", body: string) {
    if (!body.trim() || Buffer.byteLength(body) > 4 * 1024 * 1024) return;
    if (
      this.db
        .prepare(
          "SELECT 1 FROM creation_items WHERE scope=? AND json_extract(data,'$.run')=? AND json_extract(data,'$.engine')=? AND json_extract(data,'$.hash')=?",
        )
        .get(scope, owner.run, kind, sha(body))
    )
      return;
    const item = this.publish(
      scope,
      owner,
      {
        job: owner.run,
        title: title.slice(0, 140),
        engine: kind,
        stage: kind === "report" ? "Relatório" : "Cópia das mudanças",
        name: kind + ".txt",
        kind,
      },
      Buffer.from(body),
    );
    item.observed = [...new Set(body.match(/[\p{L}]{5,}/gu)?.map((w) => w.toLowerCase()) ?? [])].slice(0, 30);
    item.analysis = "text";
    this.update(scope, item);
  }
  async close() {
    this.closing = true;
    for (const resume of this.pauses) resume();
    for (const c of this.working.values()) c.abort();
    await this.tail;
  }
}
