// Disposable workspaces, real Electron main/preload/renderer, real Ollama.
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import path from "node:path";
import Database from "better-sqlite3";
import { _electron } from "playwright-core";
import electron from "electron";

const candidate = path.resolve(process.env.COMPANION_FIXTURE_DESKTOP || "desktop-dist");
const manifest = await readFile(path.join(path.dirname(candidate), "engine-dist", "manifest.json"));
const architectureRuns = Number(process.env.COMPANION_FIXTURE_ARCHITECTURE_RUNS ?? "3");
assert.ok(Number.isInteger(architectureRuns) && architectureRuns >= 0 && architectureRuns <= 3);
const runConsent = process.argv.includes("--run-consent");
const editingOnly = process.argv.includes("--approve-edit");
const architectureOnly = process.argv.includes("--architecture-only");
assert.ok(!architectureOnly || (!editingOnly && architectureRuns > 0));
const digest = createHash("sha256").update(manifest).digest("hex");
const root = await mkdtemp(path.join(tmpdir(), "companion-usability-"));
const userdata = path.join(root, "profile");
const engineState = path.join(root, "engine");
const nextWorkspace = path.join(root, "north");
const otherWorkspace = path.join(root, "south");
const readme = path.join(nextWorkspace, "README.md");
const fixture = path.join(nextWorkspace, "src", "value.mjs");
const results = [];
function measure() {
  const db = new Database(path.join(engineState, "metadata.sqlite"), { readonly: true });
  try {
    return db.prepare(`SELECT count(*) AS calls, count(json_extract(value,'$.usage.input')) AS reported,
      sum(json_extract(value,'$.usage.input')) AS input, sum(json_extract(value,'$.usage.output')) AS output,
      sum(json_extract(value,'$.usage.cachedInput')) AS cachedInput
      FROM inference_calls WHERE run=(SELECT id FROM runs ORDER BY rowid DESC LIMIT 1)`).get();
  } finally { db.close(); }
}
let desktop;
let passed = false;
let failureScreen;
try {
  await mkdir(path.dirname(fixture), { recursive: true });
  await mkdir(userdata, { recursive: true });
  await mkdir(otherWorkspace, { recursive: true });
  await writeFile(readme, "# Northwind\nThe entry point is src/value.mjs and verification is test.mjs.\n");
  await writeFile(fixture, "export const label = 'northwind-old';\n");
  await writeFile(path.join(nextWorkspace, "test.mjs"), "import assert from 'node:assert/strict';\nimport { label } from './src/value.mjs';\nassert.equal(label, 'northwind-new');\nconsole.log('NORTHWIND_CHECK_PASSED');\n");
  await writeFile(path.join(otherWorkspace, "south-sentinel.txt"), "SOUTH_PROJECT_ONLY\n");
  if (architectureOnly) {
    const assets = path.join(nextWorkspace, "assets");
    await mkdir(assets);
    await Promise.all(Array.from({ length: 800 }, (_, index) =>
      writeFile(path.join(assets, `asset-${index}-${"reference-".repeat(6)}.txt`), "")));
  }
  await writeFile(path.join(userdata, "desktop-state.json"), JSON.stringify({
    modelRoles: { executor: "qwen3-coder:30b" }, modelProvider: "ollama",
    modelSelectionMode: "custom", dockerSandboxEnabled: true, mode: "review", agentRuntime: "standard",
  }));
  desktop = await _electron.launch({
    executablePath: electron, args: [candidate, `--user-data-dir=${userdata}`],
    env: { ...process.env, COMPANION_DEV_ENGINE_STATE_DIRECTORY: engineState }, timeout: 60_000,
  });
  const page = await desktop.firstWindow();
  failureScreen = page;
  page.setDefaultTimeout(45_000);
  const rendered = page.locator(".message.assistant");
  const activeThread = () => page.evaluate(async () => (await window.companion.snapshot()).activeThreadId);
  const newThread = async () => {
    const previous = await activeThread();
    await page.locator("#new-thread").click();
    await page.waitForFunction(async previous => (await window.companion.snapshot()).activeThreadId !== previous, previous);
    await page.locator("#thread-title").getByText("Nova conversa", { exact: true }).waitFor();
  };
  const picker = async (file) => {
    await desktop.evaluate(({ dialog }, selected) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [selected] });
    }, file);
    await page.locator("#workspace-button").click();
    await page.locator("#workspace-label").getByText(path.basename(file), { exact: true }).waitFor();
  };
  const send = async (text) => {
    const at = Date.now();
    await page.locator("#prompt").fill(text);
    await page.locator("#send-button").click();
    const admission = await Promise.race([
      page.locator(".message.user").filter({ hasText: text }).last().waitFor().then(() => "accepted"),
      page.locator("#toast:not(.hidden)").waitFor().then(async () => page.locator("#toast").innerText()),
    ]);
    assert.equal(admission, "accepted");
    return { started: at, firstFeedbackMs: Date.now() - at };
  };
  const terminal = async () => {
    await page.waitForFunction(() => !document.querySelector("#send-button").disabled, undefined, { timeout: 650_000 });
    const last = rendered.last();
    return { text: await last.innerText(), failed: (await last.getAttribute("class"))?.includes("failed") ?? false };
  };
  await page.locator("#model-label").getByText(/qwen3-coder:30b/).waitFor();
  await picker(nextWorkspace);
  await page.locator("#workspace-files-shortcut").click();
  await page.locator("#workspace-tree").getByText("README.md", { exact: true }).waitFor();
  const task = "Explique a arquitetura deste projeto e indique por onde começar.";
  for (let index = 0; !editingOnly && index < architectureRuns; index++) {
    if (index) await newThread();
    await page.locator('[data-prompt]').filter({ hasText: "Entender o projeto" }).click();
    assert.equal(await page.locator("#prompt").inputValue(), task);
    const timing = await send(task);
    const result = await terminal();
    const activities = await page.locator("#activity-list").innerText();
    results.push({ scenario: `architecture-${index + 1}`, ...timing, durationMs: Date.now() - timing.started,
      ...result, usage: measure(), inspectedFiles: /Lendo arquivo|Arquivo lido/.test(activities) });
    assert.equal(result.failed, false, result.text);
    assert.match(result.text, /(?:README\.md|src\/value\.mjs)/);
    assert.match(activities, /Lendo arquivo|Arquivo lido/);
    assert.doesNotMatch(result.text, /<function=|<tool_call>|SOUTH_PROJECT_ONLY/);
    console.log(`architecture-${index + 1} passed in ${Date.now() - timing.started}ms`);
  }
  const edit = "Em src/value.mjs troque apenas northwind-old por northwind-new. Depois execute o teste existente test.mjs no Docker da máquina e informe o resultado.";
  if (!editingOnly && !architectureOnly) {
    await picker(otherWorkspace);
    assert.equal(await page.locator(".message.user").count(), 0);
    await page.locator("#workspace-files-shortcut").click();
    await page.locator("#workspace-tree").getByText("south-sentinel.txt", { exact: true }).waitFor();
    assert.equal(await page.locator("#workspace-tree").getByText("README.md", { exact: true }).count(), 0);
    const unrelated = await send("Qual é o nome do arquivo sentinela neste workspace? Leia o arquivo e cite seu conteúdo.");
    const isolated = await terminal();
    assert.equal(isolated.failed, false, isolated.text);
    assert.match(isolated.text, /SOUTH_PROJECT_ONLY/);
    assert.doesNotMatch(isolated.text, /northwind-old|src\/value\.mjs/);
    results.push({ scenario: "workspace-switch", ...unrelated, durationMs: Date.now() - unrelated.started, passed: true });
    await picker(nextWorkspace);
    await newThread();
    const timing = await send(edit);
    await page.locator("#approval-modal:not(.hidden)").waitFor({ timeout: 420_000 });
    assert.match(await page.locator("#approval-title").innerText(), /src\/value\.mjs/);
    await page.locator("#approval-guidance").fill("Mantenha o arquivo intacto e encerre esta tentativa.");
    await page.locator("#deny-approval").click();
    const denied = await terminal();
    assert.match(await readFile(fixture, "utf8"), /northwind-old/);
    assert.equal(denied.failed, true);
    results.push({ scenario: "edit-denied", ...timing, durationMs: Date.now() - timing.started, passed: true });
  }
  if (!architectureOnly) {
    await newThread();
    if (runConsent) await page.locator("#run-consent").check();
    const timing = await send(edit);
    if (runConsent) {
      assert.equal(await page.locator("#run-consent").isChecked(), false);
      await page.waitForFunction(() => !document.querySelector("#send-button").disabled ||
        !document.querySelector("#approval-modal").classList.contains("hidden"), undefined, { timeout: 360_000 });
      assert.equal(await page.locator("#approval-modal").isVisible(), false, await page.locator("#approval-title").textContent());
    } else {
      await page.locator("#approval-modal:not(.hidden)").waitFor({ timeout: 420_000 });
      assert.match(await page.locator("#approval-title").innerText(), /src\/value\.mjs/);
      await page.locator("#allow-approval").click();
      await page.locator("#approval-modal:not(.hidden)").waitFor({ timeout: 420_000 });
      assert.match(await page.locator("#approval-detail").innerText(), /test\.mjs/);
      await page.locator("#allow-approval").click();
    }
    const edited = await terminal();
    assert.equal(await readFile(fixture, "utf8"), "export const label = 'northwind-new';\n");
    assert.equal(edited.failed, false, edited.text);
    assert.match(edited.text, /NORTHWIND_CHECK_PASSED|(?:teste|check).*(?:passou|sucesso|aprovado)/i);
    results.push({ scenario: "edit-and-check", ...timing, durationMs: Date.now() - timing.started, usage: measure(), ...edited });
  }
  const active = JSON.parse(await readFile(path.join(engineState, "runtime.json"), "utf8"));
  assert.equal(active.build.manifestSha256, digest);
  passed = true;
} catch (error) {
  const diagnostics = await failureScreen?.evaluate(() => ({
    stage: document.querySelector("#composer-hint")?.textContent,
    visibleStatus: document.querySelector("#run-state")?.textContent,
    lastActivity: document.querySelector("#activity-list .activity-item")?.textContent,
  })).catch(() => undefined);
  if (diagnostics) results.push({ scenario: "diagnostics", ...diagnostics });
  throw error;
} finally {
  await desktop?.close().catch(() => undefined);
  const runtime = await readFile(path.join(engineState, "runtime.json"), "utf8").then(JSON.parse, () => undefined);
  if (runtime?.build?.manifestSha256 === digest && Number.isSafeInteger(runtime.pid) && runtime.pid > 1 && runtime.pid !== process.pid) {
    try { process.kill(runtime.pid, "SIGTERM"); } catch (error) { if (error.code !== "ESRCH") throw error; }
  }
  console.log(JSON.stringify({ passed, engineManifestSha256: digest, fixturePath: root, results }, null, 2));
  if (passed) await rm(root, { recursive: true, force: true });
}
