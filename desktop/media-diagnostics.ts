import { execFile } from "node:child_process";
import { access, constants, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import * as path from "node:path";
import { promisify } from "node:util";

// Only the host chooses programs and arguments. Never inherit a project PATH,
// browser session, proxy credentials, plugin, config or shell command.
export function audioPrograms() {
  if (process.platform === "linux" && process.env.FLATPAK_ID) {
    return { downloader: "/app/bin/yt-dlp", ffmpeg: "/usr/bin/ffmpeg", ffprobe: "/usr/bin/ffprobe",
      js: "node:/app/lib/companion/resources/companion-engine/node" };
  }
  const dir = process.arch === "arm64" ? "/opt/homebrew/bin" : "/usr/local/bin";
  return { downloader: dir + "/yt-dlp", ffmpeg: dir + "/ffmpeg", ffprobe: dir + "/ffprobe", js: "deno:" + dir + "/deno" };
}

export function audioEnvironment(cwd: string) {
  return { PATH: "/usr/bin:/bin:/app/bin:/opt/homebrew/bin:/usr/local/bin", HOME: cwd, TMPDIR: cwd,
      LANG: "en_US.UTF-8", PYTHONNOUSERSITE: "1", PYTHONUTF8: "1" };
}

// A regression-test reference, not a minimum supported release.
export const testedRelease = "2026.12.12";

export function releaseNumber(value: unknown) {
  if (typeof value !== "string" || !/^20\d\d\.\d{1,2}\.\d{1,2}$/.test(value)) return;
  const [year = 0, month = 0, day = 0] = value.split(".").map(Number);
  const utc = Date.UTC(year, month - 1, day);
  if (month >= 1 && month <= 12 && new Date(utc).getUTCDate() === day) return utc;
}

export function describeAudio(versionOutput: string, debug: string, encoders: string, runtime: "deno" | "node", executable: boolean, hasProbe: boolean) {
  const candidate = versionOutput.trim();
  const installed = releaseNumber(candidate);
  const version = installed ? candidate : undefined;
  const javascript = debug.match(/^\[debug\] JS runtimes: (.*)$/m)?.[1]
    ?.split(", ").find(v => v.startsWith(runtime + "-"))?.split("-")[1];
  const js = javascript && /^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(javascript) ? javascript : undefined;
  const ejs = debug.match(/^\[debug\] Optional libraries: .*?\byt_dlp_ejs-(\d{1,3}\.\d{1,3}\.\d{1,3})\b/m)?.[1];
  const ffmpeg = encoders.match(/^ffmpeg version (\d+(?:\.\d+){0,3})\b/m)?.[1];
  const mp3 = /^\s*A\S+\s+libmp3lame\s/m.test(encoders);
  // Missing verbose metadata alone must not disable working Flatpak or custom builds.
  const blocked = !candidate || !mp3 || !executable;
  // Video is remuxed, so it does not depend on an MP3 encoder.
  const videoBlocked = !candidate || !encoders.trim() || !executable || !hasProbe;
  const issues: string[] = [];
  if (!candidate) issues.push("yt-dlp indisponível.");
  else if (!version) issues.push("Versão do yt-dlp não identificada.");
  else if (installed && installed < releaseNumber(testedRelease)!) issues.push("yt-dlp anterior à versão testada.");
  if (!executable) issues.push("Runtime JavaScript indisponível.");
  else if (!js || !ejs) issues.push("Suporte JavaScript não confirmado pelo yt-dlp.");
  if (!mp3) issues.push(encoders ? "Codificador MP3 ausente." : "FFmpeg indisponível.");
  if (!hasProbe) issues.push("FFprobe indisponível para validar vídeo.");
  return { version, runtime, js, ejs, ffmpeg, hasProbe, mp3, blocked, videoBlocked, issues, testedRelease,
    homebrew: process.platform === "darwin" };
}

async function probe() {
  const cwd = await mkdtemp(path.join(tmpdir(), "companion-audio-"));
  try {
    const { downloader, ffmpeg, ffprobe, js } = audioPrograms();
    const run = async (bin: string, args: string[]) => {
      try {
        return await promisify(execFile)(bin, args, {
          cwd, env: audioEnvironment(cwd), shell: false, timeout: 6000, killSignal: "SIGKILL",
          maxBuffer: 128 * 1024, encoding: "utf8",
        });
      } catch { return { stdout: "", stderr: "" }; }
    };
    const flags = ["--ignore-config", "--no-plugin-dirs", "--no-cache-dir"];
    // Offline inventory only. Never return or persist raw verbose logs.
    const [release, inventory, codecs, probeVersion, executable] = await Promise.all([
      run(downloader, [...flags, "--version"]),
      run(downloader, [...flags, "--no-remote-components", "--no-js-runtimes", "--js-runtimes", js,
        "--verbose", "--list-impersonate-targets"]),
      run(ffmpeg, ["-nostdin", "-encoders"]),
      run(ffprobe, ["-version"]),
      access(js.slice(js.indexOf(":") + 1), constants.X_OK).then(() => true, () => false),
    ]);
    return describeAudio(release.stdout, inventory.stderr, codecs.stderr + "\n" + codecs.stdout,
      js.startsWith("node:") ? "node" : "deno", executable, /^ffprobe version /m.test(probeVersion.stdout));
  } finally {
    await rm(cwd, { recursive: true, force: true });
  }
}

// Coalesce simultaneous checks, but see replacements on the next acquisition.
let pending: ReturnType<typeof probe> | undefined;
export function inspectAudio() {
  return pending ??= probe().finally(() => { pending = undefined; });
}

export async function checkHomebrew(allowedDomains: readonly string[], get = fetch) {
  if (allowedDomains.length && !allowedDomains.includes("formulae.brew.sh"))
    throw Error("O workspace não permite consultar formulae.brew.sh.");
  try {
    const response = await get("https://formulae.brew.sh/api/formula/yt-dlp.json", {
      signal: AbortSignal.timeout(8000), redirect: "error", credentials: "omit",
    });
    if (response.ok) {
      const data = await response.json() as { name?: string; versions?: { stable?: string } };
      const stable = data.versions?.stable;
      if (data.name === "yt-dlp" && stable && releaseNumber(stable)) return stable;
    }
  } catch { /* Offline or unexpected responses do not invalidate local checks. */ }
  throw Error("Não foi possível consultar a versão do Homebrew.");
}
