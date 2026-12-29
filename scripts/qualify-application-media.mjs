// Disposable profile. Stub the provider page, native decisions and bytes at the
// process boundary. The catalog, FFmpeg, service, SDK, CLI and broker are real.
import { _electron } from "playwright-core";
import electron from "electron";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { mkdtemp, writeFile, access, mkdir, realpath, symlink, readFile, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { promisify } from "node:util";

const dir = await realpath(await mkdtemp("/private/tmp/lac-mac-media-"));
const user = join(dir, "user");
const state = join(dir, "state");
if (process.platform !== "darwin" || !process.argv[2] || !process.argv[3] || !process.argv[4])
  throw Error("Passe o motor, o desktop dev e o client.js compilado do exemplo, nesta ordem.");
const bundle = resolve(process.argv[2]);
console.log("test directory", dir);
await mkdir(user);
await mkdir(state, { mode: 0o700 });
await writeFile(
  join(user, "desktop-state.json"),
  JSON.stringify({ webResearch: { enabled: true, allowedDomains: ["www.youtube.com"] } }),
);
await symlink(bundle, join(dir, "engine-dist"));
const env = {
  HOME: process.env.HOME,
  USER: process.env.USER,
  LANG: "en_US.UTF-8",
  PATH: process.env.PATH,
  TMPDIR: process.env.TMPDIR,
  COMPANION_DEV_ENGINE_STATE_DIRECTORY: state,
  COMPANION_MEDIA_DESCRIPTOR: join(user, "interface-broker.json"),
  COMPANION_ENGINE_BUNDLE: bundle,
  COMPANION_MEDIA_DEV: "1",
};
const child = spawn(join(bundle, "node"), [join(bundle, "service.cjs"), state], {
  env,
  stdio: ["ignore", "ignore", "inherit"],
});
async function wait(file) {
  for (let i = 0; i < 180; i++) {
    try {
      await access(file);
      return;
    } catch {
      await delay(100);
    }
  }
  throw Error("timeout " + file);
}
let app;
try {
  await wait(join(state, "runtime.json"));
  await promisify(execFile)("/bin/cp", ["-R", resolve(process.argv[3]), join(dir, "desktop")]);
  app = await _electron.launch({
    executablePath: electron,
    args: [join(dir, "desktop"), "--user-data-dir=" + user],
    env,
    timeout: 25000,
  });
  const page = await app.firstWindow({ timeout: 20000 });
  page.on("pageerror", (e) => console.log(e.message.slice(0, 130)));
  await wait(env.COMPANION_MEDIA_DESCRIPTOR);
  await page.waitForSelector("#workspace-label", { timeout: 12000 });
  const cli = async (...args) => {
    const { stdout } = await promisify(execFile)(join(bundle, "node"), [resolve(process.argv[4]), ...args], {
      env,
      timeout: 55000,
    });
    return JSON.parse(stdout);
  };
  const caps = await cli("tinta", "capabilities");
  console.log(caps);
  assert.equal(caps.capability, "app-media-v1");
  assert.equal(caps.youtube, "permission_required");
  assert.equal(caps.acquire, "permission_required");
  const clip = join(dir, "fixture.mp4");
  await promisify(execFile)("ffmpeg", [
    "-v",
    "error",
    "-nostdin",
    "-f",
    "lavfi",
    "-i",
    "testsrc2=size=128x96:rate=12:d=2",
    "-f",
    "lavfi",
    "-i",
    "anullsrc=r=16000:cl=mono:d=2",
    "-c:a",
    "aac",
    "-c:v",
    "libx264",
    "-pix_fmt",
    "yuv420p",
    "-movflags",
    "+faststart",
    clip,
  ]);
  const source = "yt-fixture0030";
  await app.evaluate(({ dialog, session }, clip) => {
    const search = session.fromPartition("companion-public-video-search", { cache: false });
    // The isolated session is served entirely by the test. Never submit a request outside it.
    search.protocol.handle(
      "https",
      () =>
        new Response(
          '<html><body><ytd-video-renderer><a id="video-title" href="/watch?v=fixture0030">Movimento</a></ytd-video-renderer></body></html>',
          { headers: { "Content-Type": "text/html" } },
        ),
    );
    dialog.showMessageBox = async (_owner, options) => {
      if (options.message.includes("org.videomaker.") && options.buttons[0] === "Permitir") return { response: 0 };
      if (
        options.detail?.includes("youtube.com/watch?v=fixture0030") &&
        options.buttons[0] === "Baixar vídeo" &&
        options.checkboxChecked === false
      ) {
        if (!globalThis.allowFixtureCopy) return { response: options.cancelId ?? 1, checkboxChecked: false };
        console.log("SYNTHETIC_CONSENT");
        return { response: 0, checkboxChecked: true };
      }
      if (options.buttons[0] === "Compartilhar referência") return { response: 0 };
      return { response: options.cancelId ?? 1 };
    };
    const cp = process.getBuiltinModule("node:child_process"),
      spawn = cp.spawn;
    cp.spawn = function (bin, args, opts) {
      if (!bin.endsWith("/yt-dlp")) return spawn(bin, args, opts);
      if (
        args.at(-1) !== "https://www.youtube.com/watch?v=fixture0030" ||
        !args.includes("--no-playlist") ||
        !args.includes("--output")
      )
        throw Error("Outside test");
      globalThis.transfers = (globalThis.transfers || 0) + 1;
      return spawn("/bin/cat", [clip], opts);
    };
  }, clip);
  await cli("tinta", "authorize", "library");
  assert.deepEqual((await cli("tinta", "search", "library", "Movimento")).items, []);
  await cli("tinta", "authorize", "youtube");
  const search = await cli("tinta", "search", "youtube", "Movimento");
  console.log("REFERENCE", search);
  if (search.items[0]?.id !== source) throw Error("Unexpected candidate");
  await cli("tinta", "authorize", "acquire");
  const candidates = join(dir, "candidates.json");
  await writeFile(candidates, JSON.stringify(search));
  const ref = await cli("tinta", "link", candidates, source);
  assert.equal(ref.sourceId, source);
  const denied = await cli("tinta", "acquire", source);
  let deniedResult;
  try {
    deniedResult = await cli("tinta", "wait", denied.requestId);
  } catch (e) {
    deniedResult = JSON.parse(e.stdout);
  }
  assert.equal(deniedResult.status, "declined");
  assert.deepEqual(await cli("tinta", "link", candidates, source), ref);
  assert.equal(await app.evaluate(() => globalThis.transfers ?? 0), 0);
  assert.equal((await cli("tinta", "search", "library", "Movimento")).items.length, 0);
  console.log("DECLINED_LINK_RETAINED", deniedResult.status);
  await app.evaluate(() => {
    globalThis.allowFixtureCopy = true;
  });
  const operation = await cli("tinta", "acquire", source);
  console.log("SUBMITTED", operation);
  const resultJob = await cli("tinta", "wait", operation.requestId);
  assert.equal(resultJob.status, "completed");
  assert.match(resultJob.itemId, /^[a-f0-9]{64}$/);
  console.log("ACQUIRED", resultJob);
  const repeated = await cli("tinta", "acquire", source, operation.requestId);
  if (repeated.itemId !== resultJob.itemId) throw Error("Replay");
  const copy = await cli("tinta", "acquire", source);
  const reused = await cli("tinta", "wait", copy.requestId);
  if (
    !reused.duplicate ||
    reused.itemId !== resultJob.itemId ||
    (await app.evaluate(() => globalThis.transfers)) !== 1
  )
    throw Error("Duplicate");
  console.log("DUPLICATE", reused);
  const result = await cli("tinta", "search", "library", "Movimento");
  console.log("LIBRARY", result);
  assert.equal(result.items.length, 1);
  const id = result.items[0].itemId;
  assert.equal(id, resultJob.itemId);
  await cli("tinta", "authorize", "read", id);
  assert.equal((await cli("tinta", "search", "youtube", "Movimento")).items[0].itemId, id);
  console.log("MATCHED_LOCAL", !!result.items[0].local);
  console.log("TINTA", await cli("tinta", "inspect", id));
  await cli("tinta", "frames", id, "100", "1600", join(dir, "tinta"));
  try {
    await cli("orbita", "inspect", id);
    throw Error("Access leak");
  } catch (e) {
    if (!e.message.includes("permission_required")) throw e;
    console.log("ISOLATED");
  }
  await cli("orbita", "authorize", "read", id);
  console.log("ORBITA", await cli("orbita", "frames", id, "100", "1600", join(dir, "frames")));
  const frames = await Promise.all(["100", "1600"].map((t) => readFile(join(dir, "frames", t + ".png"))));
  if (frames[0].equals(frames[1])) throw Error("Frames iguais");
  for (const [i, ms] of ["100", "1600"].entries())
    assert.deepEqual(frames[i], await readFile(join(dir, "tinta", ms + ".png")));

  console.log(
    "TWO_FRAMES",
    frames.map((x) => x.length),
  );
  await app.evaluate(({ dialog }) => {
    dialog.showMessageBox = async (_o, opt) => ({ response: opt.buttons.indexOf("Revogar todos") });
  });
  await page.evaluate(() => window.companion.home("application-permissions"));
  try {
    await cli("orbita", "inspect", id);
    throw Error("Revoke failed");
  } catch (e) {
    if (!e.message.includes("permission_required")) throw e;
    console.log("REVOKED");
  }
  await app.close();
  app = undefined;
  const local = await cli("tinta", "link", candidates, source);
  assert.deepEqual(local, ref);
  console.log("OFFLINE_LINK_RETAINED");
} catch (error) {
  console.error(error.message.slice(0, 780));
  process.exitCode = 1;
} finally {
  await app?.close().catch(() => {});
  if (child.exitCode === null && child.signalCode === null) {
    const stopped = new Promise((resolve) => child.once("exit", resolve));
    child.kill("SIGTERM");
    await stopped;
  }
  await rm(dir, { recursive: true, force: true });
}
