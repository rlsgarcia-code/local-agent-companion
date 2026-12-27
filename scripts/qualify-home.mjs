// Disposable desktop and service. No model or downloads. Playback uses only a silent test pattern.
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { _electron } from "playwright-core";
import electron from "electron";
const root = await realpath(await mkdtemp(path.join(tmpdir(), "companion-home-")));
console.log("QUALIFICATION_ROOT",root);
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
  // Reproduce clicking a rendered answer without contacting an external site.
  const link = "https://example.org/docs?item=1&key=2";
  await app.evaluate(({ dialog, session }) => {
    const browser = session.fromPartition("local-companion-visual-context");
    browser.protocol.handle("https", () => new Response("<title>Offline fixture</title>", {
      headers: { "Content-Type": "text/html" },
    }));
    const prompts = [];
    dialog.navigationPrompts = prompts;
    dialog.showMessageBox = async (_owner, options) => {
      prompts.push([options.buttons?.[0], options.defaultId, options.cancelId]);
      return { response: prompts.length === 2 ? 0 : 1, checkboxChecked: false };
    };
  });
  const clickAnswer = () => page.evaluate((href) => {
    const button = document.createElement("button");
    button.className = "message-link";
    button.dataset.linkKind = "web";
    button.dataset.linkTarget = href;
    document.querySelector("#conversation").append(button);
    button.click();
  }, link);
  await clickAnswer();
  await page.waitForSelector("#context-view");
  await page.waitForFunction(() => document.querySelector("#toast").textContent.includes("navegação externa foi cancelada"));
  assert.equal(await page.inputValue("#context-input"), link);
  assert.equal(await page.getAttribute("#context-external-toggle", "aria-pressed"), "false");
  assert.deepEqual(await app.evaluate(({dialog}) => dialog.navigationPrompts), [["Ativar e abrir", 1, 1]]);
  assert.equal(await page.evaluate(async () => (await window.companion.snapshot()).context.tabs.length), 0);
  // Same path for a pasted URL and a staged link. Only the requested page opens.
  await page.click("#context-open-form button");
  await page.waitForFunction(() => document.querySelector("#context-input").value === "");
  const browser = await page.evaluate(async () => window.companion.snapshot());
  assert.equal(browser.context.externalAccess, true);
  assert.equal(browser.context.agentControl, false);
  assert.equal(browser.webResearch?.enabled, state.webResearch?.enabled);
  assert.equal(browser.context.tabs.length, 1);
  assert.equal(browser.context.tabs[0].url, link);
  assert.equal(browser.context.tabs[0].included, false);
  assert.equal(browser.context.tabs[0].status, "ready");
  await clickAnswer();
  assert.equal(await page.evaluate(async () => (await window.companion.snapshot()).context.tabs.length), 1);
  await page.fill("#context-input", "https://example.net/");
  await page.press("#context-input", "Enter");
  await page.waitForFunction(() => !document.querySelector("#context-open-form button").disabled);
  assert.deepEqual(await app.evaluate(({dialog}) => dialog.navigationPrompts), [
    ["Ativar e abrir", 1, 1], ["Ativar e abrir", 1, 1], ["Permitir este domínio", 1, 1],
  ]);
  assert.equal(await page.inputValue("#context-input"), "https://example.net/");
  assert.equal(await page.evaluate(async () => (await window.companion.snapshot()).context.tabs.length), 1);
  await page.click("#context-external-toggle");
  await page.waitForSelector('#context-external-toggle[aria-pressed="false"]');
  assert.equal(await page.evaluate(async () => (await window.companion.snapshot()).context.tabs.length), 0);
  // An approval answered after a revocation must not re-enable navigation.
  await app.evaluate(({dialog}) => {
    dialog.showMessageBox = () => new Promise(resolve => { dialog.replyLater = resolve; });
  });
  const late = page.evaluate(href => window.companion.openContext(href).then(() => "opened", e => e.message), link);
  await app.evaluate(async ({dialog}) => {
    for (let i = 0; i < 100 && !dialog.replyLater; i++) await new Promise(resolve => setTimeout(resolve, 10));
    if (!dialog.replyLater) throw Error("Missing navigation confirmation");
  });
  await page.evaluate(() => window.companion.setContextExternalAccess(false));
  await app.evaluate(({dialog}) => dialog.replyLater({response:0, checkboxChecked:false}));
  assert.match(await late, /navegação externa foi cancelada/);
  const revoked = await page.evaluate(async () => (await window.companion.snapshot()).context);
  assert.equal(revoked.externalAccess, false);
  assert.equal(revoked.tabs.length, 0);
  await app.evaluate(({session}) => session.fromPartition("local-companion-visual-context").protocol.unhandle("https"));
  await page.click("#context-close");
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
  await page.waitForSelector('#environment-assistant[aria-pressed="true"]');
  await page.click("#environment-game");
  await page.waitForSelector('#environment-game[aria-pressed="true"]');
  assert.equal(await page.inputValue("#environment"), "game-design");
  await page.selectOption("#environment", "assistant");
  await page.waitForSelector('#environment-assistant[aria-pressed="true"]');
  // With a queue and project active the compact rail must still expose all actions.
  await page.click("#context-close");
  if ((await page.getAttribute("#execution-toggle", "aria-expanded")) !== "true")
    await page.click("#execution-toggle");
  for (const [width, height, theme] of [[1070, 875, "dark"], [980, 680, "light"]]) {
    await app.evaluate(({ BrowserWindow }, [w, h]) => {
      BrowserWindow.getAllWindows().find(win => win.webContents.getURL().endsWith("/index.html")).setContentSize(w, h);
    }, [width, height]);
    await page.evaluate(value => { document.documentElement.dataset.theme = value; }, theme);
    await page.click("#sidebar-collapse");
    await page.waitForFunction(() => document.querySelector(".sidebar").offsetWidth < 100);
    await page.locator(".sidebar").screenshot({ path: ".cache/sidebar-" + theme + ".png", scale: "css", animations: "disabled" });
    const ids = ["new-thread", "environment-assistant", "environment-game", "environment-media",
      "open-game-studio", "mini-open", "mini-play", "mini-next", "mini-detach",
      "select-home", "workspace-button", "workspace-files-shortcut"];
    const layout = await page.evaluate(ids => {
      const rail = document.querySelector(".sidebar");
      const rect = rail.getBoundingClientRect();
      return {
        fits: rail.scrollWidth <= rail.clientWidth && rail.scrollHeight <= rail.clientHeight,
        labels: [...rail.querySelectorAll(".sidebar-label,#mini-title")].filter(node => node.offsetWidth).length,
        buttons: ids.map(id => {
          const button = document.getElementById(id);
          const b = button.getBoundingClientRect();
          const x = b.left + b.width / 2;
          const y = b.top + b.height / 2;
          return b.left >= rect.left && b.right <= rect.right && b.bottom <= rect.bottom &&
            b.width >= 32 && b.height >= 32 && Math.abs(x - rect.width / 2) < 2 &&
            !!button.ariaLabel && !!button.title && button.contains(document.elementFromPoint(x, y)) &&
            [...button.children].some(child => child.getBoundingClientRect().width > 0);
        }),
      };
    }, ids);
    assert.equal(layout.fits, true);
    assert.equal(layout.labels, 0);
    assert.deepEqual(ids.filter((_, i) => !layout.buttons[i]), []);
    await page.focus("#environment-media");
    await page.keyboard.press("Enter");
    await page.waitForSelector('#environment-media[aria-pressed="true"]');
    await page.waitForSelector("#home-library");
    assert.equal(await page.inputValue("#environment"), "media");
    assert.equal(await page.locator('.environment-switcher [aria-pressed="true"]').count(), 1);
    await page.click("#context-close");
    await page.click("#environment-assistant");
    await page.waitForSelector('#environment-assistant[aria-pressed="true"]');
    assert.ok(await page.locator("#sidebar-reveal").isVisible());
    await page.click("#sidebar-reveal");
    await page.waitForSelector("#thread-list");
    await page.locator(".sidebar").screenshot({ path: ".cache/sidebar-expanded-" + theme + ".png", scale: "css", animations: "disabled" });
    assert.equal(await page.locator("#home-mini").evaluate(row => row.scrollWidth <= row.clientWidth), true);
    assert.match(await page.locator("#mini-open").innerText(), /Luz de inverno/);
  }
  await page.click("#sidebar-collapse");
  await page.click("#mini-play");
  await page.waitForSelector('#mini-play[aria-label="Pausar"]');
  await page.click("#mini-play");
  await page.waitForSelector('#mini-play[aria-label="Reproduzir"]');
  await page.click("#workspace-files-shortcut");
  await page.waitForSelector("#workspace-tree");
  await page.click("#mini-open");
  await page.waitForSelector("#home-library");
  await page.click("#context-close");
  const reopening = app.waitForEvent("window");
  await page.click("#mini-detach");
  const second = await reopening;
  await second.waitForFunction(() => document.querySelector("#track").textContent.startsWith("04"));
  await second.click("#play");
  await second.waitForSelector("body.playing");
  await page.click("#environment-game");
  await page.waitForSelector('#environment-game[aria-pressed="true"]');
  await page.click("#select-home");
  await page.waitForFunction(() => document.querySelector("#workspace-label").textContent === "Home");
  assert.equal((await page.evaluate(() => window.companion.snapshot())).activeThreadId, state.activeThreadId);
  await page.waitForSelector('#environment-assistant[aria-pressed="true"]');
  await page.click("#workspace-button");
  await page.waitForSelector('#environment-game[aria-pressed="true"]');
  assert.equal((await page.evaluate(() => window.companion.snapshot())).activeThreadId, "project");
  await second.waitForSelector("body.playing");
  await second.click("#pause");
  await page.waitForFunction(() => document.querySelector("#home-video").paused);
  await second.click("#close");
  console.log("HOME_ELECTRON_OK");
} finally {
  await app.close();
}
