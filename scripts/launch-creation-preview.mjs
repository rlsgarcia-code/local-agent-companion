import electron from "electron";
import { spawn } from "node:child_process";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { verifyBundle } from "../dist-tests/packages/client-ts/src/bootstrap.js";
import { prepareInstallation } from "../dist-tests/packages/client-ts/src/installation.js";

// The unsigned local build and its data belong only to this development profile.
const sandbox = path.resolve(".cache/creation-preview");
const engine = path.join(sandbox, "engine");
const profile = path.join(sandbox, "userdata");
const runtime = path.join(engine, "runtime.json");
const marker = path.resolve("desktop-dist/main.cjs");
const entry = path.join(sandbox, "manual.cjs");
const env = { HOME: profile, PATH: process.env.PATH, TMPDIR: process.env.TMPDIR };
if (!env.TMPDIR || process.platform !== "darwin") throw Error("Requer TMPDIR do Mac.");
for (const dir of [engine, profile]) await mkdir(dir, { recursive: true, mode: 0o700 });

const modified = async () => (await stat(runtime).catch(() => null))?.mtimeMs;
const previous = await modified();
if (previous) {
  const { pid } = JSON.parse(await readFile(runtime, "utf8"));
  if (Number.isSafeInteger(pid) && pid > 0) {
    try {
      process.kill(pid, 0);
      throw Error("Encerre a instância de teste antes de abrir outra.");
    } catch (err) {
      if (err.code !== "ESRCH") throw err;
    }
  }
}
const resources = path.resolve("engine-dist");
const prepared = await prepareInstallation(resources, engine, dir => verifyBundle(dir, undefined, true));
const service = spawn(
  path.join(prepared.directory, "node"),
  [path.join(prepared.directory, "service.cjs"), engine],
  { cwd: sandbox, env, stdio: ["ignore", "inherit", "inherit"] }
);

async function run() {
  for (let i = 0; i < 130; i++) {
    if (service.exitCode !== null || service.signalCode) throw Error("O motor encerrou durante a abertura.");
    const updated = await modified();
    if (updated && updated !== previous) {
      const { pid } = JSON.parse(await readFile(runtime, "utf8"));
      if (pid === service.pid) return openDesktop();
    }
    await new Promise(resolve => setTimeout(resolve, 200));
  }
  throw Error("Tempo esgotado ao iniciar o motor.");
}

async function openDesktop() {
  const userPaths = [
    'const {app}=require("electron")',
    'app.setPath("userData",'+JSON.stringify(profile)+')',
    'app.setPath("sessionData",'+JSON.stringify(profile)+')',
    'app.setPath("logs",'+JSON.stringify(path.join(profile,"logs"))+')',
    'app.on("window-all-closed",()=>app.quit())',
    'require('+JSON.stringify(marker)+')'
  ];
  await writeFile(entry, userPaths.join("\n"), { mode: 0o600 });
  const desktop = spawn(electron, [entry], {
    env: { ...env, COMPANION_DEV_ENGINE_STATE_DIRECTORY: engine },
    stdio: "inherit"
  });
  return new Promise((resolve, reject) => {
    desktop.once("error", reject);
    desktop.once("close", code => resolve(code ?? 1));
  });
}

try {
  process.exitCode = await run();
} finally {
  if (service.exitCode === null) service.kill("SIGTERM");
}
