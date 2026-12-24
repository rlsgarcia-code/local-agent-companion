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
  await app.evaluate(({dialog}) => {
    dialog.showMessageBox = async (_owner,options) => {
      if (options.buttons?.[0] !== "Pesquisar uma vez") throw Error("Unexpected prompt");
      return {response:1,checkboxChecked:false};
    };
  });
  await page.selectOption("#home-source", "youtube");
  await page.fill("#home-query", "Conferência");
  await page.click("#home-search button");
  await page.waitForFunction(() => /cancelada/.test(document.querySelector("#home-status").textContent));
  await page.selectOption("#home-source", "library");
  const videos = [
    "Noite em São Paulo",
    "Luz de inverno",
    "Horizonte azul",
    "Depois da chuva",
    "Fim de tarde",
  ].map((title) => path.join(root, title + ".webm"));
  for (const [i, video] of videos.entries())
    execFileSync("ffmpeg", [
      "-loglevel",
      "error",
      "-f",
      "lavfi",
      "-i",
      "color=c=" + ["navy", "teal", "indigo", "purple", "blue"][i] + ":s=160x90:r=5:d=30",
      "-an",
      "-c:v",
      "libvpx",
      video,
    ]);
  await app.evaluate(({ dialog }, files) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: files });
  }, videos);
  await page.click("#home-import");
  await page.waitForSelector(".home-item");
  await page.waitForFunction(() => document.querySelectorAll(".home-item").length === 5);
  await page.locator(".home-item button[title^=Reproduzir]").first().click();
  await page.waitForFunction(() => document.querySelector("#home-video").currentTime > 0.1);
  await page.waitForFunction(() => document.querySelector("#home-play").textContent === "Pausar");
  await page.waitForFunction(() => document.querySelectorAll(".home-item").length === 5);
  for (let i = 1; i < 5; i++) await page.locator(".home-item input").nth(i).check();
  await page.click("#home-enqueue");
  await page.waitForFunction(() => document.querySelector("#home-now").textContent.startsWith("1/5"));
  const floating = app.waitForEvent("window");
  await page.click("#home-detach");
  const deck = await floating;
  deck.setDefaultTimeout(6000);
  await deck.waitForSelector("body.playing");
  assert.equal(await deck.evaluate(() => typeof window.companion), "undefined");
  await deck.click("#next");
  await deck.waitForFunction(() => document.querySelector("#track").textContent.startsWith("02"));
  await deck.click("#prev");
  await deck.waitForFunction(() => document.querySelector("#track").textContent.startsWith("01"));
  assert.equal(await deck.locator("#title").textContent(), "Fim de tarde");
  await deck.click("#pin");
  await deck.waitForSelector("#pin[aria-pressed=true]");
  assert.equal(
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isAlwaysOnTop())),
    true,
  );
  await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().endsWith("/index.html")).minimize());
  await deck.click("#pause");
  await page.waitForFunction(() => document.querySelector("#home-video").paused);
  await deck.waitForSelector("body:not(.playing)");
  await deck.locator("#volume").evaluate((el) => {
    el.value = 37;
    el.dispatchEvent(new Event("input"));
  });
  await page.waitForFunction(() => document.querySelector("#home-video").volume === 0.37);
  await deck.locator("#seek").evaluate((el) => {
    el.value = 9;
    el.dispatchEvent(new Event("change"));
  });
  await page.waitForFunction(() => document.querySelector("#home-video").currentTime === 9);
  await deck.click("#loop");
  await page.waitForFunction(() => document.querySelector("#home-video").loop);
  await deck.click("#play");
  await page.waitForFunction(() => document.querySelector("#home-video").currentTime > 9.1);
  await deck.click("#library");
  await page.waitForFunction(()=>document.visibilityState==="visible");
  await deck.click("#list");
  await deck.waitForSelector("#tracks button");
  await deck.screenshot({ path: ".cache/player.png", scale: "css" });
  await deck.click("#compact");
  await deck.waitForSelector("body.compact");
  await deck.screenshot({ path: ".cache/compact.png", scale: "css" });
  await deck.click("#compact");
  await deck.locator("#tracks button").nth(3).click();
  await deck.waitForFunction(() => document.querySelector("#track").textContent.startsWith("04"));
  await deck.click("#stop");
  await page.waitForFunction(
    () =>
      document.querySelector("#home-video").paused && document.querySelector("#home-video").currentTime === 0,
  );
  await deck.click("#play");
  await page.waitForFunction(() => document.querySelector("#home-video").currentTime > 0.2);
  const before = await page.locator("#home-video").evaluate((v) => v.currentTime);
  const closed = deck.waitForEvent("close");
  await deck.click("#close");
  await closed;
  await page.waitForFunction(
    (t) =>
      document.querySelector("#home-video").currentTime > t && !document.querySelector("#home-video").paused,
    before,
  );
  assert.equal(await page.locator("#home-volume").inputValue(), "37");
  assert.equal(await page.locator("#home-loop").getAttribute("aria-pressed"), "true");
  await page.click("#home-loop");
  assert.equal(await page.locator("#home-video").evaluate((v) => v.loop), false);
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
  assert.match(await page.locator("#mini-open").innerText(), /Luz de inverno/);
  const reopening = app.waitForEvent("window");
  await page.click("#mini-detach");
  const second = await reopening;
  await second.waitForFunction(() => document.querySelector("#track").textContent.startsWith("04"));
  await second.click("#play");
  await second.waitForSelector("body.playing");
  await page.click("#select-home");
  await page.waitForFunction(() => document.querySelector("#workspace-label").textContent === "Home");
  assert.equal((await page.evaluate(() => window.companion.snapshot())).activeThreadId, state.activeThreadId);
  await second.waitForSelector("body.playing");
  await second.click("#pause");
  await page.waitForFunction(() => document.querySelector("#home-video").paused);
  await second.click("#close");
  console.log("HOME_ELECTRON_OK");
} finally {
  await app.close();
}
