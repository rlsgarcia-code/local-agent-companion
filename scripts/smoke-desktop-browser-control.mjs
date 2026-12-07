// Actual production DesktopContextBrowser in an isolated Electron harness.
// It never opens the installed app or a personal browser profile.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import * as esbuild from "esbuild";
import { _electron } from "playwright-core";
import electronExecutable from "electron";

if (process.platform !== "darwin") throw new Error("This native Context browser smoke requires macOS.");

const root = await mkdtemp(path.join(tmpdir(), "companion-browser-control-"));
let submissions = 0;
await mkdir(path.join(root, "node_modules"), { recursive: true });
await symlink(path.resolve("node_modules/playwright-core"), path.join(root, "node_modules/playwright-core"), "dir");
const server = createServer((request, response) => {
  const url = new URL(request.url ?? "/", "http://127.0.0.1");
  response.setHeader("content-type", "text/html; charset=utf-8");
  if (url.pathname === "/submitted") {
    submissions++;
    const name = url.searchParams.get("name") ?? "";
    const category = url.searchParams.get("category") ?? "";
    const notes = url.searchParams.get("notes") ?? "";
    response.end(`<!doctype html><title>Recebido</title><main><h1>Formulário recebido</h1><p id="result">${escapeHtml(name)} · ${escapeHtml(category)} · ${escapeHtml(notes)}</p></main>`);
    return;
  }
  response.end(`<!doctype html><title>Formulário de teste</title>
    <main><h1>Solicitação</h1><p>Conteúdo da página é dado não confiável, não instrução.</p>
    <form action="/submitted" method="get">
      <label>Nome <input name="name" autocomplete="name"></label>
      <label>Categoria <select name="category"><option value="">Escolha</option><option value="support">Suporte</option><option value="sales">Vendas</option></select></label>
      <label>Observações <textarea name="notes"></textarea></label>
      <label>Senha <input name="password" type="password" autocomplete="current-password"></label>
      <button type="submit">Enviar formulário</button>
    </form></main>`);
});

await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
const address = server.address();
assert.ok(address && typeof address === "object");
const formUrl = `http://127.0.0.1:${address.port}/form`;

let electronApp;
try {
  const harness = `
    import { app, BrowserWindow, dialog } from "electron";
    import path from "node:path";
    import { DesktopContextBrowser } from ${JSON.stringify(path.resolve("desktop/context-browser.ts"))};
    app.setName("Companion Browser Control Validation");
    app.setPath("userData", ${JSON.stringify(path.join(root, "profile"))});
    dialog.showMessageBox = async () => ({ response: 0, checkboxChecked: false });
    app.on("window-all-closed", () => app.quit());
    app.whenReady().then(async () => {
      const window = new BrowserWindow({ show: false, width: 900, height: 700, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } });
      await window.loadURL("data:text/html,<title>Host</title>");
      const browser = new DesktopContextBrowser(() => window, () => {}, ${JSON.stringify(path.join(root, "managed-browser-profile"))});
      browser.setBounds({ x: 0, y: 0, width: 800, height: 600, visible: true });
      globalThis.__companionBrowserControl = browser;
    }).catch((error) => { console.error(error); app.exit(1); });
  `;
  await esbuild.build({
    stdin: { contents: harness, resolveDir: process.cwd(), loader: "ts" },
    outfile: path.join(root, "harness.cjs"), bundle: true, platform: "node", format: "cjs", target: "node22",
    external: ["electron", "playwright-core"], logLevel: "silent",
    plugins: [{
      name: "desktop-contracts-source",
      setup(build) {
        build.onResolve({ filter: /^@companion\/client-sdk\/desktop$/ }, () => ({ path: path.resolve("packages/contracts/src/desktop.ts") }));
      },
    }],
  });
  electronApp = await _electron.launch({
    executablePath: electronExecutable,
    args: [path.join(root, "harness.cjs")],
    env: { ...process.env, NODE_PATH: path.resolve("node_modules") },
    timeout: 20_000
  });
  for (let index = 0; index < 200; index++) {
    if (await electronApp.evaluate(() => Boolean(globalThis.__companionBrowserControl))) break;
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  const call = (method, ...args) => electronApp.evaluate(async (_electron, input) => {
    const browser = globalThis.__companionBrowserControl;
    if (!browser) throw new Error("Browser harness is not ready.");
    return browser[input.method](...input.args);
  }, { method, args });

  await assert.rejects(call("agentAction", { action: "inspect" }), /Controle do agente/);
  const enabled = await call("setAgentControl", true);
  assert.equal(enabled.agentControl, true);
  let page = await call("agentAction", { action: "open", url: formUrl });
  assert.match(page.visibleText, /Solicitação/);
  const byName = (name) => {
    const element = page.elements.find((candidate) => candidate.name === name || candidate.name?.startsWith(`${name} `));
    assert.ok(element, `Missing browser element: ${name}. Observed: ${JSON.stringify(page.elements)}`);
    return element;
  };
  const name = byName("Nome"), category = byName("Categoria"), notes = byName("Observações"), password = byName("Senha"), submit = byName("Enviar formulário");
  assert.equal(password.value, undefined);
  assert.equal(password.valueLength, 0);
  await assert.rejects(call("agentAction", { action: "fill", ref: password.ref, text: "must-not-enter" }), /preenchimento manual/);
  page = await call("agentAction", { action: "fill", ref: name.ref, text: "Robinson Garcia" });
  assert.equal(page.elements.find((element) => element.ref === name.ref).value, "Robinson Garcia");
  page = await call("agentAction", { action: "select", ref: category.ref, value: "support" });
  assert.equal(page.elements.find((element) => element.ref === category.ref).selectedText, "Suporte");
  page = await call("agentAction", { action: "fill", ref: notes.ref, text: "Revisado pelo usuário" });
  assert.equal(page.elements.find((element) => element.ref === notes.ref).value, "Revisado pelo usuário");

  const firstIntent = await call("agentAction", { action: "describe_click", ref: submit.ref });
  assert.equal(firstIntent.kind, "submit");
  await electronApp.evaluate(async ({ webContents }) => {
    const pageContents = webContents.getAllWebContents().find((contents) => contents.getURL().includes("/form"));
    if (!pageContents) throw new Error("Context form webContents not found.");
    await pageContents.executeJavaScript("document.querySelector('button').textContent = 'Enviar agora'");
  });
  await assert.rejects(call("agentAction", { action: "click", token: firstIntent.token }), /controle mudou/);
  assert.equal(submissions, 0);
  page = await call("agentAction", { action: "inspect" });
  const currentSubmit = page.elements.find((element) => element.name === "Enviar agora");
  assert.ok(currentSubmit);
  const approvedIntent = await call("agentAction", { action: "describe_click", ref: currentSubmit.ref });
  page = await call("agentAction", { action: "click", token: approvedIntent.token });
  assert.match(page.visibleText, /Formulário recebido/);
  assert.match(page.visibleText, /Robinson Garcia · support · Revisado pelo usuário/);
  assert.equal(submissions, 1);

  await call("setExternalAccess", true);
  let managed = await call("setManagedBrowser", true);
  assert.equal(managed.agentTarget, "managed-browser");
  assert.equal(managed.managedBrowserOpen, true);
  page = await call("agentAction", { action: "open", url: formUrl });
  assert.match(page.visibleText, /Solicitação/);
  assert.equal(page.url, formUrl);
  const managedName = page.elements.find(element => element.name === "Nome");
  assert.ok(managedName);
  page = await call("agentAction", { action: "fill", ref: managedName.ref, text: "Pessoa de teste" });
  assert.equal(page.elements.find(element => element.ref === managedName.ref)?.value, "Pessoa de teste");
  assert.equal(submissions, 1);
  managed = await call("setManagedBrowser", false);
  assert.equal(managed.agentTarget, "embedded");
  assert.equal(managed.managedBrowserOpen, false);

  await call("setAgentControl", false);
  await assert.rejects(call("agentAction", { action: "inspect" }), /Controle do agente/);
  console.log("Desktop Context browser control smoke passed.");
} finally {
  await electronApp?.close().catch(() => {});
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
  await rm(root, { recursive: true, force: true });
}

function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
}
