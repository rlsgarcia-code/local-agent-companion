import { spawn } from "node:child_process";
import { createWriteStream, existsSync } from "node:fs";
import { stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import * as path from "node:path";

const limit = 128 * 1024 * 1024;
const seconds = 3600;
export const sourceURL = (id: string) => {
  if (!/^yt-[a-zA-Z0-9_-]{11}$/.test(id)) throw Error("Referência do YouTube inválida.");
  return "https://www.youtube.com/watch?v=" + id.slice(3);
};

export function requireAudioConsent(answer: { response: number; checkboxChecked: boolean }): void {
  if (answer.response !== 0) throw Error("Download cancelado. Nenhuma cópia foi feita.");
  if (answer.checkboxChecked !== true) throw Error("O direito de guardar o áudio não foi confirmado. Nenhuma cópia foi feita.");
}

// Only the host chooses programs and arguments. Never inherit a project PATH,
// browser session, proxy credentials, plugin, config or shell command.
function programs() {
  if (process.platform === "linux" && process.env.FLATPAK_ID) {
    return { downloader: "/app/bin/yt-dlp", ffmpeg: "/usr/bin/ffmpeg",
      js: "node:/app/lib/companion/resources/companion-engine/node" };
  }
  const dir = process.arch === "arm64" ? "/opt/homebrew/bin" : "/usr/local/bin";
  return { downloader: dir + "/yt-dlp", ffmpeg: dir + "/ffmpeg", js: "deno:" + dir + "/deno" };
}

export function downloadArgs(id: string, runtime: string) {
  return ["--ignore-config", "--no-plugin-dirs", "--no-cache-dir", "--no-playlist",
    "--no-remote-components", "--no-js-runtimes", "--js-runtimes", runtime,
    "--use-extractors", "youtube", "--no-progress", "--no-warnings", "--quiet",
    "--socket-timeout", "15", "--retries", "1", "--extractor-retries", "1",
    "--match-filters", "!is_live & duration <= " + seconds,
    "--max-filesize", String(limit), "--format", "bestaudio[protocol=https][ext=webm]/bestaudio[protocol=https][ext=m4a]",
    "--output", "-", "--", sourceURL(id)];
}

async function run(bin: string, args: string[], cwd: string, output: string, signal: AbortSignal,
  progress: (value: string) => void, fetch: boolean) {
  signal.throwIfAborted();
  const proc = spawn(bin, args, {
    cwd, shell: false, detached: true, stdio: ["ignore", "pipe", "pipe"],
    env: { PATH: "/usr/bin:/bin:/app/bin:/opt/homebrew/bin:/usr/local/bin", HOME: cwd, TMPDIR: cwd,
      LANG: "en_US.UTF-8", PYTHONNOUSERSITE: "1", PYTHONUTF8: "1" },
  });
  // Kill the private group, including a JS runtime started by yt-dlp.
  const cancel = () => {
    if (proc.pid && proc.exitCode === null && !proc.signalCode) {
      try { process.kill(-proc.pid, "SIGKILL"); } catch { proc.kill("SIGKILL"); }
    }
  };
  const closed = new Promise<boolean>(resolve => {
    proc.once("error", () => resolve(false));
    proc.once("close", code => resolve(code === 0));
  });
  signal.addEventListener("abort", cancel, {once:true});
  proc.stderr.resume(); // May contain signed URLs. Never log or forward it.
  let size = 0, last = 0;
  try {
    await pipeline(proc.stdout, new Transform({
      transform(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > limit) return done(Error("O áudio excede 128 MiB."));
        if (fetch && Date.now() - last > 500) {
          last = Date.now();
          progress("Baixando áudio · " + (size / 1048576).toFixed(1) + " MiB");
        }
        done(null, chunk);
      },
    }), createWriteStream(output, {flags:"wx", mode:0o600}), {signal});
    const success = await closed;
    signal.throwIfAborted();
    if (!success || size < 512) throw Error(fetch
      ? "O yt-dlp não obteve áudio público. Confira a disponibilidade e o limite de 1 hora ou 128 MiB."
      : "O FFmpeg não conseguiu converter o áudio.");
  } finally {
    cancel();
    await closed;
    signal.removeEventListener("abort", cancel);
  }
}

// The private directory is owned and removed by the caller, including on failure.
export async function downloadAudio(id: string, dir: string, signal: AbortSignal, progress: (text: string) => void) {
  const { downloader, ffmpeg, js } = programs();
  for (const file of [downloader, ffmpeg, js.slice(js.indexOf(":")+1)]) {
    if (!existsSync(file)) throw Error("Dependência indisponível para baixar áudio: " + path.basename(file));
  }
  progress("Obtendo áudio autorizado…");
  const raw = path.join(dir, "input");
  await run(downloader, downloadArgs(id, js), dir, raw, signal, progress, true);
  progress("Convertendo áudio para MP3…");
  const output = path.join(dir, "audio.mp3");
  await run(ffmpeg, ["-nostdin", "-v", "error", "-xerror", "-protocol_whitelist", "file",
    "-format_whitelist", "matroska,webm,mov,mp4,m4a,3gp,3g2,mj2", "-i", raw,
    "-map", "0:a:0", "-map_metadata", "-1", "-vn", "-sn", "-dn", "-t", String(seconds+1),
    "-ac", "2", "-ar", "44100", "-c:a", "libmp3lame", "-b:a", "192k", "-f", "mp3", "pipe:1"],
    dir, output, signal, progress, false);
  if ((await stat(output)).size > seconds * 24000 + 4096) throw Error("O áudio ultrapassa uma hora.");
}
