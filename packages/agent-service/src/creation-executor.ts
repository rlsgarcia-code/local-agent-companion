import { spawn } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, statSync, readdirSync, statfsSync } from "node:fs";
import { createHash } from "node:crypto";
import * as path from "node:path";
import { homedir, tmpdir } from "node:os";
import {
  engines,
  imageVariants,
  engineKey,
  type EngineKey,
  type CreationRequest,
} from "../../contracts/src/creation";

const required: Partial<Record<EngineKey, string[]>> = {
  camera: ["base"],
  slice: ["clip"],
  depth: ["clip"],
  compose: ["clip", "replacement"],
  foley: ["clip"],
  whisper: ["audio"],
  df: ["audio"],
  separar: ["audio"],
  mix: ["audio"],
};
const optional: Partial<Record<EngineKey, string[]>> = {
  openai: ["base", "style"],
  flux: ["base", "style", "view1", "view2"],
  qwen: ["base", "style"],
  sd: ["base"],
  study: ["base", "style"],
  camera: ["clip"],
  ltx: ["base", "endFrame", "guide"],
  wan: ["base"],
  mix: ["second", "third", "fourth", "clip"],
};
export function parameters(key: EngineKey) {
  return { required: required[key] ?? [], optional: optional[key] ?? [] };
}
export function isSequence(r: CreationRequest) {
  return (r.engine === "ltx" || r.engine === "wan") && r.frames > 145;
}

export function normalize(r: CreationRequest) {
  const k = r.engine;
  if ((r.roles || r.cameraSource) && (!r.inputs.guide || k !== "ltx"))
    throw Error("Informe papéis e fonte de câmera apenas ao usar um guia.");
  if (k === "openai") {
    if (Object.keys(r.inputs).some((k) => !["base", "style"].includes(k)))
      throw Error("Escolha apenas base e estilo.");
    if (!r.remoteModel || !r.quality || !r.format || !r.prompt)
      throw Error("Defina variante, formato, qualidade e descrição.");
    if ((r.inputs.style && !r.inputs.base) || (r.region && !r.inputs.base))
      throw Error("Escolha a imagem base.");
    if (
      Object.keys(r).some(
        (s) =>
          ![
            "engine",
            "remoteModel",
            "title",
            "quality",
            "format",
            "prompt",
            "tags",
            "inputs",
            "region",
            "variationOf",
            "reference",
            "seed",
            "frames",
            "width",
            "height",
            "start",
          ].includes(s),
      ) ||
      r.seed !== 42 ||
      r.width !== 512 ||
      r.height !== 512 ||
      r.start !== 0 ||
      r.frames !== 49
    )
      throw Error("Informe apenas os parâmetros de saída da API.");
    const [width, height] = r.format.split("x").map(Number);
    return { ...r, steps: 1, width: width!, height: height! };
  }
  if (r.remoteModel || r.quality || r.format)
    throw Error(
      "Remova remoteModel, quality e format do pedido local. Para a resolução da imagem use width e height ou omita ambos.",
    );
  const { required, optional } = parameters(k);
  const keys = Object.keys(r.inputs);
  if (required.some((s) => !keys.includes(s)) || keys.some((s) => ![...required, ...optional].includes(s)))
    throw Error("Referências incompatíveis. Consulte creation_catalog.");
  if (["flux", "qwen", "wan", "ltx", "sd", "kokoro", "qwen-tts", "sfx", "foley"].includes(k) && !r.prompt)
    throw Error("Escreva a instrução.");
  if (r.inputs.endFrame && (!r.inputs.base || r.inputs.guide))
    throw Error("Use uma imagem inicial e uma final no LTX, sem vídeo guia.");
  if (r.inputs.guide && (!r.inputs.base || !r.roles || !r.cameraSource))
    throw Error("Defina a imagem inicial, os papéis e a câmera para usar o guia.");
  if (
    (r.region && (!r.inputs.base || !["flux", "sd", "study", "qwen"].includes(k))) ||
    (r.inputs.style && !r.inputs.base)
  )
    throw Error("Informe a imagem base e uma operação de edição.");
  if (r.width * r.height > 1572864 || r.width % 2 || r.height % 2) throw Error("Ajuste a resolução.");
  if (r.frames > 145) {
    if (!["ltx", "wan", "depth", "slice", "compose", "camera"].includes(k))
      throw Error("Duração incompatível com este perfil.");
    if (["ltx", "depth", "wan"].includes(k) && r.frames % (k === "wan" ? 4 : 8))
      throw Error("Para vídeo longo use frames = segundos inteiros × 24 ou blocos de 8 (LTX) ou 4 (Wan).");
  }
  if (["ltx", "depth"].includes(k) && (r.frames % 8 > 1 || r.width % 64 || r.height % 64))
    throw Error("Use dimensões múltiplas de 64 e 8n ou 8n+1 quadros.");
  if (k === "wan" && ((r.frames <= 145 && r.frames % 4 !== 1) || r.width % 32 || r.height % 32))
    throw Error("Use dimensões múltiplas de 32. Para Wan curto use 4n+1 quadros.");
  if (k === "qwen-tts" && r.speed !== undefined && r.speed !== 1)
    throw Error("Use direction para ajustar o ritmo.");
  if (
    k === "mix" &&
    (!r.tracks?.length || r.tracks.length !== r.offsets?.length || r.tracks.some((t) => !r.inputs[t]))
  )
    throw Error("Cada pista precisa de arquivo e deslocamento.");
  if ((k === "sfx" && (!r.duration || r.duration > 10)) || (k === "foley" && (!r.duration || r.duration < 1)))
    throw Error("Confira a duração do efeito.");
  const defaults: Partial<Record<EngineKey, number>> = {
    wan: 12,
    ltx: 8,
    qwen: 40,
    sd: 20,
    study: 24,
    sfx: 8,
    foley: 8,
  };
  const steps = r.steps ?? defaults[k] ?? 4;
  if (
    (k === "sd" && (steps < 4 || steps > 80)) ||
    (k === "sfx" && steps > 70) ||
    (k === "ltx" && steps !== 8)
  )
    throw Error("Passos incompatíveis.");
  return {
    ...r,
    steps,
    ...(k === "study" ? { width: 192, height: 192 } : k === "sd" ? { width: 512, height: 512 } : {}),
  };
}

const modules: Record<string, string> = {
  flux: "mflux",
  eco: "mlx_audio",
  ltx: "ltx_pipelines_mlx",
  wan: "mlx_video",
  sd: "torch, torchvision, diffusers",
  separar: "mlx_audio_separator.hf_mel_roformer",
};
const utility = new Set(["slice", "camera", "mix", "compose"]);
type ModelIndex = Record<string, Record<string, [number, string]>>;
export class CreationExecutor {
  constructor(
    readonly assets: string,
    readonly root: string,
  ) {}
  private manifest() {
    return JSON.parse(readFileSync(path.join(this.assets, "models.json"), "utf8")) as ModelIndex;
  }
  private versions(k: EngineKey) {
    return utility.has(k) ? [] : k === "ltx" ? [k, "union"] : [k];
  }
  catalog(focus?: EngineKey) {
    const index = this.manifest();
    const volume = statfsSync(existsSync(this.root) ? this.root : homedir());
    const free = volume.bavail * volume.bsize;
    return engineKey.options
      .filter((k) => !focus || k === focus)
      .map((key) => {
        const [name, kind, env, guide] = engines[key];
        if (key === "openai")
          return {
            key,
            name,
            kind,
            guide,
            guideVariants: imageVariants.options,
            ready: false,
            free,
            tempBytes: 0,
            revision: "images-v1",
            models: [] as string[],
            bytes: 0,
            missing: 0,
            ...parameters(key),
            system: "OpenAI · verifique a conta e o acesso",
            cost: "Cobrança por envio",
          };
        const models = this.versions(key);
        const parts = models.flatMap((name) =>
          Object.entries(index[name]!).map(([file, [bytes]]) => ({
            file: path.join(this.root, "weights", name, file),
            bytes,
          })),
        );
        const missing = parts.filter((p) => !existsSync(p.file) || statSync(p.file).size !== p.bytes);
        const runtimeReady =
          !missing.length &&
          ["env/" + env + "/bin/python", "bin/ffmpeg", "bin/ffprobe"].every((p) =>
            existsSync(path.join(this.root, p)),
          );
        const revision = createHash("sha256")
          .update(readFileSync(path.join(this.assets, "locks", env + ".txt")))
          .update(JSON.stringify(models.map((m) => index[m])))
          .digest("hex");
        const ready = runtimeReady && existsSync(path.join(this.root, "env", env, "ready-" + revision));
        const tempBytes = parts.reduce((sum, p) => sum + p.bytes, 0) + 2 * 1024 ** 3;
        return {
          key,
          name,
          kind,
          guide,
          ready,
          revision,
          models,
          free,
          tempBytes,
          bytes: parts.reduce((a, b) => a + b.bytes, 0),
          missing: missing.length,
          ...parameters(key),
          ...(focus === "study"
            ? { profile: JSON.parse(readFileSync(path.join(this.assets, "study.json"), "utf8")) }
            : {}),
          system: "Mac Apple Silicon · Python 3.12 · FFmpeg · uv · local",
          cost: "Processamento local",
        };
      });
  }
  install(key: EngineKey, source: string, signal: AbortSignal, progress: (s: string) => void) {
    const env = engines[key][2];
    return this.launch(
      "/opt/homebrew/bin/python3.12",
      "install.py",
      this.root,
      {
        env,
        source,
        models: this.versions(key),
        check: modules[env],
        revision: this.catalog(key)[0]!.revision,
      },
      signal,
      progress,
      true,
    );
  }
  run(
    r: CreationRequest,
    files: Record<string, string>,
    stage: string,
    signal: AbortSignal,
    progress: (s: string) => void,
  ) {
    const env = engines[r.engine][2];
    return this.launch(
      path.join(this.root, "env", env, "bin/python"),
      "worker.py",
      stage,
      { ...normalize(r), files },
      signal,
      progress,
      false,
      isSequence(r) ? Math.ceil(r.frames / 120) : 1,
    );
  }
  private async launch(
    python: string,
    script: string,
    cwd: string,
    request: unknown,
    signal: AbortSignal,
    progress: (s: string) => void,
    install = false,
    passes = 1,
  ) {
    signal.throwIfAborted();
    mkdirSync(cwd, { recursive: true, mode: 0o700 });
    if (!install)
      for (const p of ["weights", "env", "bin"])
        if (!existsSync(path.join(this.root, p))) throw Error("Perfil incompleto.");
    const cache = path.join(this.root, "cache");
    mkdirSync(cache, { recursive: true, mode: 0o700 });
    const env = {
      PATH: path.join(this.root, "bin") + ":/opt/homebrew/bin:/usr/bin:/bin",
      HOME: install ? homedir() : cache,
      HF_HUB_DISABLE_TELEMETRY: "1",
      HF_HUB_OFFLINE: "1",
      HF_HOME: path.join(cache, "hf"),
      TRANSFORMERS_OFFLINE: "1",
      MPLCONFIGDIR: path.join(cache, "mpl"),
      NUMBA_CACHE_DIR: path.join(cache, "numba"),
      XDG_CACHE_HOME: cache,
      PYTORCH_ENABLE_MPS_FALLBACK: "1",
      TMPDIR: tmpdir(),
    };
    await new Promise<void>((resolve, reject) => {
      const child = spawn(python, ["-IBu", path.join(this.assets, script), this.root], {
        cwd,
        env,
        detached: true,
        stdio: "pipe",
      });
      let tail = "";
      const terminate = () => {
        if (child.pid)
          try {
            process.kill(-child.pid, "SIGKILL");
          } catch {}
      };
      signal.addEventListener("abort", terminate, { once: true });
      const timer = setTimeout(terminate, passes * 90 * 60 * 1000);
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify(request));
      let segment = "";
      child.stdout.on("data", (raw) => {
        const detail = String(raw).trim().split(/[\n\r]/).pop()!.slice(-120);
        const current = detail.match(/^Trecho \d+\/\d+/);
        if (current) segment = current[0] + " · ";
        if (detail.startsWith("Montando ")) segment = "";
        progress((current ? detail : segment + detail).slice(0, 120));
      });
      child.stderr.on("data", (raw) => {
        tail = (tail + raw).slice(-500);
        const percent = tail.match(/(\d+)%\|[^\n]*$/);
        if (percent) progress(segment + percent[1] + "%");
      });
      child.once("error", reject);
      child.once("close", (code) => {
        clearTimeout(timer);
        signal.removeEventListener("abort", terminate);
        if (code === 0 && !signal.aborted) return resolve();
        const reason = tail
          .trim()
          .split("\n")
          .pop()
          ?.replace(/\/[^ ]+/g, "…")
          .slice(0, 220);
        reject(
          Error(
            signal.aborted ? "Cancelado." : reason || "Confira Python, FFmpeg, memória e pesos do perfil.",
          ),
        );
      });
    });
  }
}
