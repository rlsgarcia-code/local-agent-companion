import { chromium, type Browser, type Page } from "playwright-core";
import playwrightPackage from "playwright-core/package.json";
import { GAME_BROWSER_COLLECTION_MS, checkGameBrowserRecipe, gameBrowserRecipeSizeCheck, gameBrowserRecipeFailureMessage, type GameBrowserTestSuite } from "../../contracts/src/game-browser-tests";
import type { GameArtifact, GameObservation } from "../../contracts/src/game-production";
import { GameProductionFailure, GameProductionUncertain, type CollectedGameObservation, type ProducedGameFile } from "../../game-production/src/index";
import type { QualifiedBrowser } from "./browser";
import { hasRenderedPixels, imageDifference } from "./pixels";
import { serveArtifactResources } from "./resources";
import { openGameArtifactPage as openCase } from "./isolation";
export type CollectionAccess = { job: { id: string; testSuite?: string }; artifact: GameArtifact;
  designScenarios: { id: string; category: string }[]; signal: AbortSignal; readFile(path: string): Promise<Uint8Array> };
type Trace = { observedText?: string; action: unknown; status: "passed" | "failed"; elapsedMs: number; detail?: string; changedRatio?: number };
const detail = (error: unknown) => {
  const message = error instanceof Error ? error.message : "Browser observation failed";
  // Playwright prints a long fixed command before browser stderr. Keep the
  // actual launch reason inside the same bound, rather than only its flags.
  const lines = message.split(/\r?\n/);
  const stderr = lines.filter(line => /^\[pid=\d+\]\[err\]/.test(line));
  return (stderr.length ? [lines[0], ...stderr].join("\n") : message).slice(0, 2000);
};

export async function collect(access: CollectionAccess, qualified: QualifiedBrowser, headless: boolean, onStopped: () => Promise<void>, onLaunched: (browser: Browser, origin: string) => Promise<void>): Promise<CollectedGameObservation[]> {
  const suitePath = access.job.testSuite ?? "data/playtests.json";
  const suiteFile = access.artifact.files.find((file) => file.path === suitePath);
  let suite: GameBrowserTestSuite | undefined;
  if (suiteFile) {
    const result = gameBrowserRecipeSizeCheck(suiteFile.size) ?? checkGameBrowserRecipe(await access.readFile(suitePath), access.designScenarios);
    if (!result.valid) throw new GameProductionFailure(gameBrowserRecipeFailureMessage(result));
    suite = result.suite;
  } else if (access.job.testSuite) throw new GameProductionFailure("The requested test suite is not packaged in this exact build.");
  let browser: Browser | undefined;
  let launchAttempted = false;
  let collectionFailure: unknown;
  let resources: Awaited<ReturnType<typeof serveArtifactResources>> | undefined;
  const signal = AbortSignal.any([access.signal, AbortSignal.timeout(GAME_BROWSER_COLLECTION_MS)]);
  const stop = () => { void browser?.close().catch(() => {}); };
  signal.addEventListener("abort", stop, { once: true });
  const reports: CollectedGameObservation[] = [], blocked: string[] = [], errors: string[] = [];
  let bytes = 0, screenshots = 0;
  const environment: GameObservation["environment"] = { platform: process.platform, device: "Isolated automated desktop viewport", browser: qualified.version, input: [], scope: "automated" };
  const evidence = (files: ProducedGameFile[], path: string, data: Buffer, mime = "image/png") => {
    if (bytes + data.byteLength > 64 * 1024 * 1024 || (mime === "image/png" && screenshots >= 100)) throw new Error("Collector evidence budget reached; split this suite into smaller named suites.");
    bytes += data.byteLength; if (mime === "image/png") screenshots++;
    files.push({ path, data, mime });
  };
  try {
    signal.throwIfAborted();
    resources = await serveArtifactResources({ artifact: access.artifact, readFile: access.readFile, signal });
    launchAttempted = true;
    browser = await chromium.launch({ executablePath: qualified.executablePath, headless, chromiumSandbox: true, timeout: 10000,
      args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--webrtc-ip-handling-policy=disable_non_proxied_udp"] });
    if (!qualified.version.includes(browser.version())) throw new Error("The running browser differs from its qualified version.");
    await onLaunched(browser, resources.origin);
    const viewport = suite?.viewport ?? { width: 960, height: 540 };
    const bootFiles: ProducedGameFile[] = [];
    const boot = await openCase(browser, access, viewport, errors, blocked, signal, resources);
    let rendered = false;
    try {
      const canvas = boot.page.locator("canvas").first();
      for (let i = 0; i < 20; i++) {
        signal.throwIfAborted();
        try {
          const shot = await canvas.screenshot({ timeout: 1500 });
          if (hasRenderedPixels(shot)) { rendered = true; evidence(bootFiles, "boot.png", shot); break; }
        } catch { /* Still waiting for the initial canvas; no game-provided readiness signal. */ }
        await delay(100, signal);
      }
      if (!rendered) evidence(bootFiles, "boot.png", await boot.page.screenshot({ timeout: 1500 }));
    } finally { await boot.context.close(); }
    const root: CollectedGameObservation = { category: "runtime", environment, metrics: { renderedPixelsObserved: rendered, testSuitePresent: Boolean(suite) },
      checks: [{ id: "boots", status: rendered ? "passed" : "failed", detail: rendered ? "Browser-composited canvas contains rendered pixels; screenshot attached. This does not prove gameplay completeness." : "No rendered game canvas was observed." }], evidenceFiles: bootFiles };
    reports.push(root);
    if (suite) for (const [index, scenario] of suite.scenarios.entries()) {
      signal.throwIfAborted();
      const files: ProducedGameFile[] = [], trace: Trace[] = [], baselines = new Map<string, Buffer>();
      const beforeErrors = errors.length;
      const opened = await openCase(browser, access, viewport, errors, blocked, signal, resources);
      const held=new Set<string>();
      const inputs = new Set<GameObservation["environment"]["input"][number]>();
      let passed = true, failedStep: number | undefined, hitNote = "";
      try {
        for (const [stepIndex, step] of scenario.steps.entries()) {
          signal.throwIfAborted(); const started = Date.now();
          let observedText: string | undefined;
          try {
            let changedRatio: number | undefined;
            if (step.action === "press") await opened.page.keyboard.press(step.key);
            else if(step.action==="key-down"){await opened.page.keyboard.down(step.key);held.add(step.key);}
            else if(step.action==="key-up"){await opened.page.keyboard.up(step.key);held.delete(step.key);}
            else if (step.action === "click") { const size = opened.page.viewportSize()!; await opened.page.mouse.click(step.x * size.width, step.y * size.height, { button: step.button }); }
            else if (step.action === "tap") { const size = opened.page.viewportSize()!; await opened.page.touchscreen.tap(step.x * size.width, step.y * size.height); }
            else if (step.action === "click-element" || step.action === "tap-element") {
              // Strict locator, actionability and hit testing. Never dispatch directly to hidden controls.
              const control = opened.page.locator(`css=${step.selector}`);
              if (step.action === "tap-element") await control.tap({ timeout: 2000 });
              else await control.click({ timeout: 2000 });
            }
            else if (step.action === "hold-touch") await holdTouch(opened.page, step.selectors, step.ms, signal);
            else if (step.action === "wait") await delay(step.ms, signal);
            else if (step.action === "resize") await opened.page.setViewportSize({ width: step.width, height: step.height });
            else if (step.action === "reload") await opened.page.reload({ waitUntil: "load", timeout: 5000 });
            else if (step.action === "expect-separated") {
              // Measure only the requested visible DOM boxes, without scrolling
              // or relying on hit testing (overlays can ignore pointer events).
              const [a,b] = await Promise.all([step.selector,step.other].map(async selector => {
                const target = opened.page.locator(`css=${selector}`);
                await target.waitFor({state:"visible",timeout:2000});
                return target.boundingBox({timeout:2000});
              }));
              if (!a || !b) throw new Error("Both visible elements are required.");
              const dx = Math.min(a.x+a.width,b.x+b.width)-Math.max(a.x,b.x);
              const dy = Math.min(a.y+a.height,b.y+b.height)-Math.max(a.y,b.y);
              if (dx > 0 && dy > 0) throw new Error(`Element boxes overlap by ${dx} x ${dy} CSS pixels.`);
            }
            else if (step.action === "expect-in-viewport") {
              // Do not click, capture or scroll before measuring the original layout.
              const target = opened.page.locator(`css=${step.selector}`);
              await target.waitFor({ state: "visible", timeout: 2000 });
              const rect = await target.boundingBox({ timeout: 2000 });
              const size = opened.page.viewportSize()!;
              if (!rect || rect.x < 0 || rect.y < 0 || rect.x + rect.width > size.width || rect.y + rect.height > size.height)
                throw new Error(`Element outside ${size.width}x${size.height} viewport: ${JSON.stringify(rect)}`);
            }
            else if (step.action === "expect-visible") await opened.page.locator(`css=${step.selector}`).first().waitFor({ state: "visible", timeout: step.timeoutMs ?? 2000 });
            else if (step.action === "expect-text") {
              // innerText falls back to textContent for a hidden root. Require
              // one visible match too, so dormant result screens cannot pass.
              const locator = opened.page.locator(`css=${step.selector}`);
              let found = false;
              for (let i = 0; i < 20; i++) {
                if (await locator.isVisible()) {
                  const text = await locator.innerText({ timeout: 2000 });
                  if (await locator.isVisible()) {
                    // Keep only complete, short visible values. A preview is never a new assertion.
                    observedText = text.length <= 160 ? text : undefined;
                    if (step.match === "exact" ? text === step.value : text.includes(step.value)) {
                      found = true;
                      break;
                    }
                  }
                }
                await delay(100, signal);
              }
              if (!found) throw new Error("The externally observed DOM text did not match the saved expectation.");
            } else {
              const shot = await opened.page.locator(`css=${step.selector}`).first().screenshot({ timeout: 2000 });
              evidence(files, `step-${String(stepIndex).padStart(2, "0")}.png`, shot);
              if (step.action === "capture") baselines.set(step.name, shot);
              else {
                changedRatio = imageDifference(baselines.get(step.baseline)!, shot);
                if (step.comparison === "changed" ? changedRatio <= step.threshold : changedRatio > step.threshold)
                  throw new Error(`Observed pixel difference ${changedRatio.toFixed(6)} did not meet ${step.comparison} threshold ${step.threshold}.`);
              }
            }
            // Only completed dispatches are evidence of an input modality.
            if (step.action === "press" || step.action === "key-down" || step.action === "key-up") inputs.add("keyboard");
            if (step.action === "click" || step.action === "click-element") inputs.add("pointer");
            if (step.action === "tap" || step.action === "tap-element" || step.action === "hold-touch") inputs.add("touch");
            trace.push({ action: step, status: "passed", elapsedMs: Date.now() - started, ...(changedRatio === undefined ? {} : { changedRatio }) });
          } catch (error) {
            passed = false;
            failedStep = stepIndex;
            if (step.action === "click-element" || step.action === "tap-element")
              hitNote = await failedHitNote(opened.page,step.selector,signal);
            trace.push({ action: step, status: "failed", elapsedMs: Date.now() - started, detail: detail(error),
            ...(observedText !== undefined ? {observedText} : {}) }); break; }
        }
      } finally {try{for(const key of held)await opened.page.keyboard.up(key).catch(()=>{});}finally{await opened.context.close();} }
      passed &&= errors.length === beforeErrors;
      evidence(files, "trace.json", Buffer.from(JSON.stringify({ suite: suitePath, scenarioId: scenario.id, trace,
        errors: errors.slice(beforeErrors), observation: "DOM/input/pixel observations; not semantic certification or human acceptance" }, null, 2)), "application/json");
      reports.push({ category: "runtime", environment: { ...environment, input: [...inputs] },
        testCase: { suite: suitePath, id: scenario.id }, checks: [{ id: "scenario", status: passed ? "passed" : "failed", detail: passed ? "Saved actions and external assertions were observed; trace/screenshots attached." : failedStep === undefined
          ? "A browser runtime error was observed. Inspect trace.json."
          : `Step ${failedStep + 1} (${scenario.steps[failedStep]!.action}) failed.${hitNote} Inspect trace.json before changing the game or test.` }],
        metrics: { observedSteps: trace.length, scenarioIndex: index, ...(scenario.designScenarioId ? { declaredDesignScenario: scenario.designScenarioId } : {}) }, evidenceFiles: files,
        // A recipe names its intended scenario, but generic DOM/pixel checks do
        // not independently establish that scenario's gameplay semantics.
        coverage: { contentIds: [], scenarioIds: [] } });
    }
    root.checks.push({ id: "console", status: errors.length || blocked.length ? "failed" : "passed", detail: errors.length || blocked.length ? `${errors.length} runtime/resource errors and ${blocked.length} blocked requests were observed.` : "No page errors, console errors or missing/blocked resources were observed." });
    evidence(bootFiles, "runtime.json", Buffer.from(JSON.stringify({ errors, blockedRequests: blocked, screenshots, evidenceBytes: bytes, playwright: playwrightPackage.version }, null, 2)), "application/json");
    return reports;
  } catch (error) {
    collectionFailure = error;
    access.signal.throwIfAborted();
    throw new GameProductionFailure(`Disposable browser collection stopped: ${detail(error)}`);
  } finally {
    signal.removeEventListener("abort", stop);
    try {
      try { await browser?.close(); } finally { await resources?.close(); }
      if (launchAttempted && !browser) throw new Error("Browser launch was not acknowledged.");
      await onStopped();
    } catch {
      const launchDetail = launchAttempted && !browser && collectionFailure
        ? ` Original browser launch failed: ${detail(collectionFailure)}` : "";
      throw new GameProductionUncertain("Browser/resource shutdown was not confirmed. Preserve this job for reconciliation before repeating its observation." + launchDetail);
    }
  }
}

// Fixed, read-only DOM observation after an actual failed gesture. No project
// code, selector text, DOM labels or arbitrary attributes enter the summary.
async function failedHitNote(page: Page, selector: string, signal: AbortSignal): Promise<string> {
  if (signal.aborted || page.isClosed()) return "";
  try {
    const probe = await page.locator(`css=${selector}`).evaluate(element => {
      const box = element.getBoundingClientRect();
      const x = box.left + box.width/2, y = box.top + box.height/2;
      if (box.width <= 0 || box.height <= 0 || x < 0 || x >= innerWidth || y < 0 || y >= innerHeight) return;
      const hit = document.elementFromPoint(x,y);
      if (!hit || element.contains(hit)) return;
      return hit instanceof HTMLCanvasElement ? "canvas" : "other";
    }, undefined, {timeout:250});
    if (probe !== "canvas" && probe !== "other") return "";
    const layer = probe === "canvas" ? "a canvas" : "another element";
    return ` After failure, the control center hit ${layer}. Check layering and pointer events.`;
  } catch { return ""; } // An optional observation must preserve the original failure.
}

async function delay(ms: number, signal: AbortSignal) {
  signal.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const aborted = () => { clearTimeout(timer); reject(signal.reason); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", aborted); resolve(); }, ms);
    signal.addEventListener("abort", aborted, { once: true });
  });
}

// Chromium's tap releases immediately. Use a fixed, page-local gesture for sustained
// controls. No protocol methods, coordinates or code come from the game recipe.
async function holdTouch(page: Page, selectors: string[], ms: number, signal: AbortSignal) {
  const viewport = page.viewportSize()!;
  const controls = selectors.map(selector => page.locator(`css=${selector}`));
  const points: {x:number; y:number; id:number}[] = [];
  for (const [index, control] of controls.entries()) {
    await control.waitFor({state:"visible", timeout:2000});
    const rect = await control.boundingBox({timeout:2000});
    if (!rect || rect.x < 0 || rect.y < 0 || rect.x + rect.width > viewport.width || rect.y + rect.height > viewport.height)
      throw new Error("Touch target outside viewport.");
    const x = rect.x + rect.width / 2, y = rect.y + rect.height / 2;
    if (points.some(p => Math.hypot(p.x-x,p.y-y) < 1)) throw new Error("Touch targets must have distinct centers.");
    // Trial checks actionability without tapping. Recheck both centers before dispatch:
    // even a trial on another element can move the layout.
    await control.click({trial:true,timeout:2000});
    points.push({x,y,id:index+1});
  }
  for (const [index,control] of controls.entries()) {
    const rect = await control.boundingBox({timeout:2000});
    const point = points[index]!;
    if (!rect || rect.x + rect.width/2 !== point.x || rect.y + rect.height/2 !== point.y)
      throw new Error("Touch target moved before dispatch.");
  }
  const session = await page.context().newCDPSession(page);
  try {
    signal.throwIfAborted();
    await session.send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:points});
    await delay(ms,signal);
    await session.send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});
  } finally {
    // A failed step ends the scenario and closes its isolated context.
    await session.detach().catch(() => {});
  }
}
