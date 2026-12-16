// Explicit integration run after compile:tests. Only synthetic input, local Docker and Chromium.
// This exercises execution and memory with prescribed plans. It does not simulate model quality.
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright-core";
import { DockerSandboxManager } from "../dist-tests/packages/adapter-workspace/src/docker-sandbox.js";
import { ArtifactReview } from "../dist-tests/packages/agent-core/src/artifact-validation.js";
import { createWorkMemoryTool } from "../dist-tests/packages/agent-core/src/work-memory.js";
import { Store } from "../dist-tests/packages/agent-service/src/store.js";
import { WorkspaceMemory } from "../dist-tests/packages/agent-service/src/workspace-memory.js";
import { WorkMemory, roundProofs } from "../dist-tests/packages/agent-service/src/work-memory.js";

const docker = new DockerSandboxManager();
const store = new Store(":memory:");
new WorkspaceMemory(store);
const memory = new WorkMemory(store);
const root = await mkdtemp(path.join(tmpdir(), "companion-controls-"));
let browser;
try {
  const images = await docker.listImages();
  const image = images.find(i => i.alias.startsWith("node:"));
  assert.ok(image, "An installed Node.js image is required");
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage();
  await page.route("**/*", route => route.abort());
  const fixtures = [
    { key: "api", valid: "exports.total = (n) => n * 2;", broken: "exports.total = (n) => n;",
      test: "const n = require('./subject.js').total(3); console.log('total='+n); if(n!==6) process.exit(1)",
      expected: "total=6", dimension: "behavior" },
    { key: "web", valid: "button.onclick = () => { button.textContent = 'done' };",
      broken: "button.onclick = () => { button.textContent = 'pending' };",
      test: "global.button={}; require('./subject.js'); button.onclick(); console.log('click='+button.textContent); if(button.textContent!=='done') process.exit(1)",
      expected: "click=done", dimension: "behavior" },
    { key: "package", valid: "module.exports = { revision: 2 };", broken: "module.exports = { revision: 1 };",
      test: "const rev=require('./subject.js').revision; console.log('revision='+rev); if(rev!==2) process.exit(1)",
      expected: "revision=2", dimension: "conformance" },
  ];
  for (const fixture of fixtures) {
    const dir = await mkdtemp(path.join(root, fixture.key));
    const reg = { id: fixture.key, product: "companion-mac", profile: "smoke", workspace: dir, providers: ["ollama"], hostTools: [] };
    const target = path.join(dir, "subject.js");
    const check = path.join(dir, "verify.js");
    await writeFile(check, fixture.test);
    const recall = createWorkMemoryTool({
      list: query => memory.list(reg, query), get: id => memory.get(reg, id),
      overview: () => memory.overview(reg), context: query => memory.context(reg, "new", query),
    });
    let prior;
    for (const phase of ["first", "reuse", "version"]) {
      const start = performance.now();
      const remembered = memory.context(reg, phase, fixture.key)?.procedures ?? [];
      if (!prior) assert.equal(remembered.length, 0);
      else assert.ok(remembered.some(p => p.id === prior));
      const run = store.start(reg, store.createSession(reg, phase).id, phase, {}).run;
      memory.admit(reg, run, phase, fixture.key);
      const report = { objective: fixture.key, criteria: [fixture.expected], validationCriteria: ["c1"],
        artifacts: [], checks: [], capabilities: [], limited: false };
      const review = new ArtifactReview(dir, report, run.id);
      const plan = { criterionIds: ["c1"], dimension: fixture.dimension, targets: ["subject.js"],
        inputs: ["verify.js"], image: image.alias, executable: "node", args: ["verify.js"],
        method: fixture.key + " test", justification: "exercise observable result", limits: "synthetic", expected: fixture.expected };
      if (prior) {
        const choices = await recall.invoke({ procedures: "active" });
        assert.equal(choices.items[0].id, prior);
        const { node } = await recall.invoke({ id: prior });
        const p = node.procedure;
        // Only the known synthetic test is allowed. No untrusted command replay.
        assert.deepEqual(p.step, ["node", "{input1}"]);
        assert.deepEqual(p.inputs, ["verify.js"]);
        assert.deepEqual(p.targets, ["subject.js"]);
        assert.equal(p.imageId, image.id);
        assert.equal(p.expected, fixture.expected);
        Object.assign(plan, { method: p.method, targets: p.targets, inputs: p.inputs,
          expected: p.expected, executable: p.step[0], args: [p.inputs[0]] });
      }
      const validate = (callId, args = plan.args) => review.run({ ...plan, args }, {
        callId, signal: AbortSignal.timeout(75000), resolveImage: async () => image.id, approve: async () => true,
        execute: (snapshot, id) => docker.runValidation(snapshot, id, plan.executable, args, AbortSignal.timeout(65000)),
        publish() {},
      });
      if (phase !== "reuse") {
        await writeFile(target, fixture.broken);
        // Valid syntax / a green build is insufficient for a behavioral check.
        if (phase === "first") assert.equal((await validate("syntax", ["--check", "subject.js"])).status, "failed");
        assert.equal((await validate("broken")).status, "failed");
        assert.notEqual((await review.review([])).status, "passed");
        if (fixture.key === "web") {
          await page.setContent("<button id=button>start</button><script>" + await readFile(target, "utf8") + "</script>");
          await page.click("button");
          assert.equal(await page.textContent("button"), "pending");
        }
        await writeFile(target, fixture.valid);
      }
      const item = await validate("good");
      assert.equal(item.status, "passed", item.detail);
      assert.equal((await review.review([])).status, "passed");
      if (phase === "version") {
        await writeFile(check, fixture.test + "\n// revision 2");
        assert.equal(await review.accept(), false);
        assert.equal((await validate("retest")).status, "passed");
      }
      if (fixture.key === "web") {
        await page.setContent("<button id=button>start</button><script>" + await readFile(target, "utf8") + "</script>");
        await page.click("button");
        assert.equal(await page.textContent("button"), "done");
      }
      assert.equal(await review.accept(), true);
      const round = memory.finish(reg, store.updateRun(reg, run.id, "completed"), "verified", true, false, "ok", report);
      const ids = roundProofs(round.id, report).map(p => p.id);
      assert.ok(memory.apply(reg, round.id, round.revision, { frontId: null, frontTitle: fixture.key,
        title: phase, summary: fixture.expected, records: [] }, [], ids));
      const latest = memory.list(reg, { procedures: "active", limit: 1 }).items[0];
      assert.equal(latest.runId, run.id);
      assert.notEqual(latest.id, prior);
      prior = latest.id;
      console.log(fixture.key, phase, Math.round(performance.now()-start), "ms", report.validations.map(v => v.status));
    }
  }
} finally {
  await browser?.close();
  await docker.shutdown();
  store.close();
  await rm(root, { recursive: true, force: true });
}
