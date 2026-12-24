// Disposable desktop and service. No model or downloads. Playback uses only a silent test pattern.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";
const root = await realpath(await mkdtemp(path.join(tmpdir(), "companion-home-")));
const user = path.join(root, "user");
await mkdir(user);
const project = path.join(root, "project");
await mkdir(project);
await writeFile(
  path.join(user, "desktop-state.json"),
  JSON.stringify({
    threads: [
      { id: "legacy", messages: [] },
      { id: "project", workspacePath: project, messages: [] },
    ],
  }),
);
const app = await _electron.launch({
  executablePath: electron,
  args: [path.resolve("desktop-dist"), "--user-data-dir=" + user],
  env: { ...process.env, COMPANION_DEV_ENGINE_STATE_DIRECTORY: path.join(root, "engine") },
  timeout: 25000,
});
app.process().stderr.on("data", (s) => console.log(String(s).slice(0, 180)));
try {
  const page = await app.firstWindow({ timeout: 16000 });
  page.on("pageerror", (err) => console.error(err.message));
  page.setDefaultTimeout(12000);
  await page.locator("#workspace-label").filter({ hasText: "Home" }).waitFor();
  const state = await page.evaluate(() => window.companion.snapshot());
  assert.equal(state.homeWorkspace, state.workspacePath);
  assert.ok(state.workspacePath.startsWith(root) || state.workspacePath.startsWith("/private" + root));
  assert.equal(state.threads.length, 1);
  assert.notEqual(state.threads[0].id, "legacy");
  await page.click("#context-button");
  await page.click('[data-context-destination="library"]');
  await page.waitForSelector("#home-library");
  await page.click("#home-new");
  await page.fill('#home-form input[name="title"]', "Entrevistas");
  await page.click("#home-form button:last-child");
  await page.waitForFunction(() => document.querySelector("#home-list").options.length === 2);
  await page.selectOption("#home-source", "youtube");
  await page.fill("#home-query", "Conferência");
  await page.click("#home-search button");
  await page.waitForFunction(() => /Web|chave/.test(document.querySelector("#home-status").textContent));
  await page.selectOption("#home-source", "library");
  const video = path.join(root, "Teste.webm");
  execFileSync("ffmpeg", [
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    "color=c=navy:s=160x90:r=5:d=30",
    "-an",
    "-c:v",
    "libvpx",
    video,
  ]);
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] });
  }, video);
  await page.click("#home-import");
  await page.waitForSelector(".home-item");
  await page.click(".home-item button[title^=Reproduzir]");
  await page.waitForFunction(() => document.querySelector("#home-video").currentTime > 0.1);
  await page.waitForFunction(() => document.querySelector("#home-play").textContent === "Pausar");
  await page.click("#home-play");
  await page.waitForFunction(() => document.querySelector("#home-video").paused);
  await page.screenshot({ path: ".cache/home.png", scale: "css" });
  await page.click('[data-inspector-mode="memory"]');
  await page.click('[data-memory-kind="personal"]');
  await page.locator("#memory-tree").getByText("Conhecimentos adquiridos").waitFor();
  await app.evaluate(({ dialog }, project) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [project] });
  }, project);
  await page.click("#workspace-button");
  await page.waitForFunction(() => document.querySelector("#workspace-label").textContent === "project");
  assert.equal((await page.evaluate(() => window.companion.snapshot())).threads[0].id, "project");
  assert.match(await page.locator("#mini-open").innerText(), /Teste/);
  await page.click("#select-home");
  await page.waitForFunction(() => document.querySelector("#workspace-label").textContent === "Home");
  assert.equal((await page.evaluate(() => window.companion.snapshot())).activeThreadId, state.activeThreadId);
  console.log("HOME_ELECTRON_OK");
} finally {
  await app.close();
}
