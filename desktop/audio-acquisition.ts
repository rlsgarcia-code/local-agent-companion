import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { audioEnvironment, audioPrograms, inspectAudio } from "./media-diagnostics";
import { createWriteStream } from "node:fs";
import { stat, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import * as path from "node:path";

const reasons = {
  cancelled: "Download cancelado. Nenhuma cópia foi feita.",
  restricted: "A fonte exige acesso ou restringiu a transferência. Nenhuma cópia foi salva.",
  unavailable: "A fonte ou o formato solicitado não está disponível publicamente.",
  transport: "Ocorreu uma falha de conexão durante a transferência. Nenhuma cópia foi salva.",
  dependency: "Confira yt-dlp, JavaScript e FFmpeg em Biblioteca → Diagnóstico de mídia.",
  limit: "A mídia excede os limites de uma hora ou 128 MiB.",
  conversion: "O FFmpeg não conseguiu preparar a cópia.",
  unknown: "O yt-dlp não retornou mídia utilizável. A causa não foi identificada.",
} as const;
// Keep the existing restricted policy for every denial, including rate limits.
// Only allowlisted text crosses the desktop/engine boundary.
const restrictions = {
  rate: "A fonte limitou a frequência de solicitações (HTTP 429).",
  authentication: "A fonte solicitou autenticação.",
  unauthorized: "A fonte exige autenticação (HTTP 401).",
  forbidden: "A fonte recusou a transferência (HTTP 403).",
  private: "O vídeo é privado.",
  members: "O acesso ao vídeo é exclusivo para membros.",
  region: "O vídeo tem restrição regional.",
  age: "O vídeo tem restrição de idade.",
  drm: "O conteúdo tem proteção DRM.",
} as const;

export class AcquisitionError extends Error {
  constructor(readonly code: keyof typeof reasons, restriction?: keyof typeof restrictions, detail?: "filter" | "video-format" | "video-integrity") {
    super(code === "restricted" && restriction
      ? restrictions[restriction] + " Nenhuma cópia foi salva."
        + (restriction === "forbidden" ? " Confira a versão em Biblioteca → Diagnóstico de mídia." : "")
        + " Se você já tem o arquivo autorizado, use Biblioteca → Importar."
      : code === "limit" && detail === "filter"
        ? "O filtro exige uma gravação de até uma hora, fora de uma transmissão ao vivo. Nenhuma cópia foi salva."
        : code === "unavailable" && detail === "video-format"
          ? "O vídeo recebido exige outro formato. É necessário MP4 com H.264 e AAC até 720p. Nenhuma cópia foi salva."
          : code === "conversion" && detail === "video-integrity"
            ? "Não foi possível verificar as trilhas de imagem e áudio. Nenhuma cópia foi salva."
            : reasons[code]);
  }
}

// Map the downloader's technical diagnostics to closed codes. Never return
// the original text (it may contain private paths, signed URLs or page data).
export function acquisitionFailure(stderr: string, exitCode?: number | null, bytes?: number): AcquisitionError {
  if (/HTTP Error 429\b/i.test(stderr)) return new AcquisitionError("restricted", "rate");
  if (/DRM.protected/i.test(stderr)) return new AcquisitionError("restricted", "drm");
  if (/private video/i.test(stderr)) return new AcquisitionError("restricted", "private");
  if (/members.only/i.test(stderr)) return new AcquisitionError("restricted", "members");
  if (/not available in your country/i.test(stderr)) return new AcquisitionError("restricted", "region");
  if (/age.restricted/i.test(stderr)) return new AcquisitionError("restricted", "age");
  if (/HTTP Error 401\b/i.test(stderr)) return new AcquisitionError("restricted", "unauthorized");
  if (/HTTP Error 403\b/i.test(stderr)) return new AcquisitionError("restricted", "forbidden");
  if (/sign in|login required/i.test(stderr)) return new AcquisitionError("restricted", "authentication");
  if (/maximum file size|max.filesize|larger than max|longer than max/i.test(stderr)) return new AcquisitionError("limit");
  if (/no supported JavaScript runtime|challenge solving failed|signature extraction failed|unsupported option|no such option/i.test(stderr)) return new AcquisitionError("dependency");
  if (/video unavailable|requested format is not available|no video formats|video has been removed/i.test(stderr)) return new AcquisitionError("unavailable");
  if (/timed out|connection (reset|refused|aborted)|temporary failure in name resolution|network is unreachable|HTTP Error 50[0234]/i.test(stderr)) return new AcquisitionError("transport");
  // The single-video invocation has no other break condition. A match
  // rejection exits 101 rather than silently succeeding with an empty file.
  // Never infer a safe skip from stderr, a partial body or a killed process.
  if (exitCode === 101 && bytes === 0 && !stderr.trim())
    return new AcquisitionError("limit", undefined, "filter");
  return new AcquisitionError("unknown");
}

const limit = 128 * 1024 * 1024;
const seconds = 3600;
export const sourceURL = (id: string) => {
  if (!/^yt-[a-zA-Z0-9_-]{11}$/.test(id)) throw Error("Referência do YouTube inválida.");
  return "https://www.youtube.com/watch?v=" + id.slice(3);
};

export function requireAudioConsent(answer: { response: number; checkboxChecked: boolean }, format: "audio" | "video" = "audio"): void {
  if (answer.response !== 0) throw new AcquisitionError("cancelled");
  if (answer.checkboxChecked !== true) throw Error("O direito de guardar o " + (format === "video" ? "vídeo" : "áudio") + " não foi confirmado. Nenhuma cópia foi feita.");
}

export type CopyFormat = "audio" | "video";

export function downloadArgs(id: string, runtime: string, format: CopyFormat = "audio") {
  return ["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
    "--no-remote-components", "--no-js-runtimes", "--js-runtimes", runtime,
    "--use-extractors", "youtube", "--no-progress", "--quiet",
    "--socket-timeout", "15", "--retries", "0", "--extractor-retries", "0",
    "--break-match-filters", "!is_live & duration <= " + seconds,
    "--max-filesize", String(limit), "--format", format === "video"
      ? "best[protocol=https][ext=mp4][vcodec^=avc1][acodec^=mp4a][height<=720]"
      : "bestaudio[protocol=https][ext=webm]/bestaudio[protocol=https][ext=m4a]",
    "--output", "-", "--", sourceURL(id)];
}

async function run(bin: string, args: string[], cwd: string, output: string, signal: AbortSignal,
  progress: (value: string) => void, fetch: boolean, format: CopyFormat = "audio") {
  signal.throwIfAborted();
  const proc = spawn(bin, args, {
    cwd, shell: false, detached: true, stdio: ["ignore", "pipe", "pipe"],
    env: audioEnvironment(cwd),
  });
  // Kill the private group, including a JS runtime started by yt-dlp.
  const cancel = () => {
    if (proc.pid && proc.exitCode === null && !proc.signalCode) {
      try { process.kill(-proc.pid, "SIGKILL"); } catch { proc.kill("SIGKILL"); }
    }
  };
  let launchFailed = false;
  const closed = new Promise<boolean>(resolve => {
    proc.once("error", () => { launchFailed = true; resolve(false); });
    proc.once("close", code => resolve(code === 0));
  });
  signal.addEventListener("abort", cancel, {once:true});
  let diagnostic = "";
  proc.stderr.setEncoding("utf8").on("data", (chunk: string) => {
    if (fetch) diagnostic = (diagnostic + chunk).slice(-8192);
  });
  let size = 0, last = 0;
  try {
    await pipeline(proc.stdout, new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > limit) return done(new AcquisitionError("limit"));
        if (fetch && Date.now() - last > 500) {
          last = Date.now();
          progress((format === "video" ? "Baixando vídeo · " : "Baixando áudio · ") + (size / 1048576).toFixed(1) + " MiB");
        }
        done(null, chunk);
      },
    }), createWriteStream(output, {flags:"wx", mode:0o600}), {signal});
    const success = await closed;
    signal.throwIfAborted();
    if (launchFailed) throw new AcquisitionError("dependency");
    if (!success || size < 512) throw fetch ? acquisitionFailure(diagnostic, proc.exitCode, size) : new AcquisitionError("conversion");
  } catch (error) {
    signal.throwIfAborted();
    if (launchFailed) throw new AcquisitionError("dependency");
    if (error instanceof AcquisitionError) throw error;
    throw new AcquisitionError(fetch ? "unknown" : "conversion");
  } finally {
    cancel();
    await closed;
    signal.removeEventListener("abort", cancel);
  }
}

// Only a failed private staging read can be retried. Never replay the
// catalog operation, change source or retry an ambiguous/denied transfer.
export async function stageTransfer(signal: AbortSignal, attempt: () => Promise<void>, discard: () => Promise<void>) {
  signal.throwIfAborted();
  try {
    await attempt();
  } catch (error) {
    signal.throwIfAborted();
    if (!(error instanceof AcquisitionError) || error.code !== "transport") throw error;
    await discard();
    signal.throwIfAborted();
    await attempt();
  }
}

// The private directory is owned and removed by the caller, including on failure.
export async function downloadMedia(id: string, dir: string, signal: AbortSignal, progress: (text: string) => void, format: CopyFormat = "audio") {
  const video = format === "video";
  signal.throwIfAborted();
  const { downloader, ffmpeg, js } = audioPrograms();
  progress("Verificando ferramentas de mídia…");
  const check = await inspectAudio();
  signal.throwIfAborted();
  if (video ? check.videoBlocked : check.blocked) throw new AcquisitionError("dependency");
  progress((video ? "Obtendo vídeo autorizado… · yt-dlp " : "Obtendo áudio autorizado… · yt-dlp ") + (check.version ?? "sem versão identificada"));
  const raw = path.join(dir, "input");
  const args = downloadArgs(id, js, format);
  await stageTransfer(signal, () => run(downloader, args, dir, raw, signal, progress, true, format), async () => {
    await unlink(raw);
    progress("Conexão interrompida. Tentando a mesma transferência mais uma vez…");
  });
  if (video) {
    progress("Preparando vídeo MP4…");
    await prepareVideo(ffmpeg, dir, signal);
    return;
  }
  progress("Convertendo áudio para MP3…");
  const output = path.join(dir, "audio.mp3");
  await run(ffmpeg, ["-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
    "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2", "-i", raw,
    "-map", "0:a:0", "-map_metadata", "-1", "-vn", "-sn", "-dn", "-t", String(seconds+1),
    "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3", "pipe:1"],
    dir, output, signal, progress, false);
  if ((await stat(output)).size > seconds * 24000 + 4096) throw new AcquisitionError("limit");
}

const videoIntegrityError = () => new AcquisitionError("conversion", undefined, "video-integrity");

// Parse only ffprobe's selected fields. No filenames, metadata or stderr
// from external media ever cross the adapter boundary.
export function videoInventory(text: string, source: boolean) {
  let info;
  try { info = JSON.parse(text); } catch { throw videoIntegrityError(); }
  if (!Array.isArray(info?.streams)) throw videoIntegrityError();
  const v = info.streams.find((s: {codec_type?:string}) => s?.codec_type === "video");
  const a = info.streams.find((s: {codec_type?:string}) => s?.codec_type === "audio");
  if (!v || !a || (!source && info.streams.length !== 2)) throw videoIntegrityError();
  if (![v.width, v.height].every(n => Number.isSafeInteger(n) && n > 0)) throw videoIntegrityError();
  if (v.codec_name !== "h264" || a.codec_name !== "aac" || v.height > 720)
    throw new AcquisitionError("unavailable", undefined, "video-format");
  const durations = [v.duration, a.duration, info?.format?.duration];
  for (const duration of durations) {
    if (typeof duration !== "string" || !Number.isFinite(Number(duration)) || Number(duration) <= 0) throw videoIntegrityError();
    // Fragmented MP4 can include preroll. Enforce the source limit before remux.
    if (source && Number(duration) > seconds) throw new AcquisitionError("limit");
  }
  const packets = [v.nb_read_packets, a.nb_read_packets];
  if (!packets.every(n => typeof n === "string" && /^[1-9][0-9]*$/.test(n) && Number.isSafeInteger(Number(n))))
    throw videoIntegrityError();
  return { video: String(v.nb_read_packets), audio: String(a.nb_read_packets) };
}

async function inspectVideo(dir: string, signal: AbortSignal, source: boolean) {
  signal.throwIfAborted();
  try {
    const {stdout, stderr} = await promisify(execFile)(audioPrograms().ffprobe, [
      "-v", "error", "-protocol_whitelist", "file", "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2",
      "-count_packets", "-show_entries", "stream=codec_type,codec_name,width,height,nb_read_packets,duration:format=duration",
      "-of", "json", "-i", path.join(dir, source ? "input" : "video.mp4"),
    ], {cwd:dir, env:audioEnvironment(dir), shell:false, signal, timeout:30000,
      killSignal:"SIGKILL", maxBuffer:64 * 1024, encoding:"utf8"});
    signal.throwIfAborted();
    // A partial MP4 can produce a successful exit and a short packet count.
    if (stderr.trim()) throw videoIntegrityError();
    return videoInventory(stdout, source);
  } catch (error) {
    signal.throwIfAborted();
    if (error instanceof AcquisitionError) throw error;
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "EACCES") throw new AcquisitionError("dependency");
    throw videoIntegrityError();
  }
}

// Require both streams, drop auxiliary data and never follow external references.
// A single multiplexed HTTPS rendition keeps both byte limits enforceable.
export async function prepareVideo(ffmpeg: string, dir: string, signal: AbortSignal) {
  const before = await inspectVideo(dir, signal, true);
  await run(ffmpeg, ["-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
    "-format_whitelist", "mov,mp4,m4a,3gp,3g2,mj2", "-i", path.join(dir,"input"),
    "-map", "0:v:0", "-map", "0:a:0", "-map_metadata", "-1", "-map_chapters", "-1",
    "-sn", "-dn", "-c", "copy", "-movflags", "frag_keyframe+delay_moov+default_base_moof",
    // Delay the header to preserve the initial track offsets. Limit fragments
    // even when keyframes are sparse (large offsets on non-seekable output).
    "-frag_duration", "2000000", "-f", "mp4", "pipe:1"], dir, path.join(dir,"video.mp4"), signal, () => {}, false);
  const after = await inspectVideo(dir, signal, false);
  if (before.video !== after.video || before.audio !== after.audio) throw videoIntegrityError();
}

export const downloadAudio = downloadMedia;
