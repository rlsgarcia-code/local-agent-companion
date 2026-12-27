import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { isExecutionImage } from "../packages/adapter-workspace/src/docker-sandbox";
import { ArtifactReview } from "../packages/agent-core/src/artifact-validation";
import { desktopReport } from "../packages/contracts/src/desktop";
import { Store } from "../packages/agent-service/src/store";
import { WorkMemory, roundProofs } from "../packages/agent-service/src/work-memory";
import { WorkspaceMemory } from "../packages/agent-service/src/workspace-memory";
import type { Registration } from "../packages/contracts/src/index";
import { link } from "node:fs/promises";

async function fixture(t: test.TestContext, runId = "run") {
  const dir = await mkdtemp(path.join(tmpdir(), "validation-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const report = desktopReport.parse({ objective: "validate counts", criteria: ["two rows"], validationCriteria: ["c1"],
    capabilities: [], artifacts: [], checks: [], limited: false });
  const review = new ArtifactReview(dir, report, runId);
  const plan = { criterionIds: ["c1"], dimension: "behavior" as const, targets: ["data"], inputs: ["check.js"],
    image: "node:22", executable: "node", args: ["check.js"], method: "count the rows", expected: "rows=2",
    justification: "test rows", limits: "offline" };
  const options = { signal: new AbortController().signal, callId: "one", approve: async () => true,
    resolveImage: async () => "sha256:" + "a".repeat(64), publish: () => {},
    execute: async (folder: string) => "rows=" + (await readFile(path.join(folder, "data/count"), "utf8")) };
  await mkdir(path.join(dir, "data"));
  await writeFile(path.join(dir, "check.js"), "test");
  const write = (text: string) => writeFile(path.join(dir, "data/count"), text);
  await write("1");
  return { review, report, plan, options, dir, write };
}

test("validation binds current version, test inputs, criterion and run through repair and restart", async t => {
  const { review, plan, write, report, options, dir } = await fixture(t);
  assert.equal((await review.review([]))?.status, "failed");
  await assert.rejects(review.run({ ...plan, criterionIds: ["c2"] }, options));
  assert.equal((await review.run(plan, options)).status, "failed");
  let repeats = 0;
  assert.equal((await review.run(plan, { ...options, callId: "two", execute: async () => { repeats++; return ""; } })).status, "blocked");
  assert.equal(repeats, 0);
  await write("2");
  assert.equal((await review.run(plan, { ...options, callId: "three" })).status, "passed");
  assert.equal((await review.review(["other"]))?.status, "failed");
  assert.equal((await review.review(["data/count"]))?.status, "passed");
  const restored = new ArtifactReview(dir, desktopReport.parse(report), "run");
  assert.ok(await restored.current());
  assert.equal(await new ArtifactReview(dir, report, "different").current(), false);
  await writeFile(path.join(dir, "check.js"), "changed");
  assert.equal(await restored.accept(), false);
  assert.equal((await review.review([]))?.status, "failed");
});

test("isolated snapshot rejects indirect, sensitive, declined, cancelled and concurrently changed inputs", async t => {
  const { review, plan, write, options, dir } = await fixture(t);
  await writeFile(path.join(dir, ".env"), "secret");
  await symlink("data/count", path.join(dir, "indirect"));
  for (const name of [".env", "indirect", "../escape", "."]) {
    assert.equal((await review.run({ ...plan, inputs: [name] }, { ...options, callId: name })).status, "blocked");
  }
  await assert.rejects(review.run(plan, { ...options, signal: AbortSignal.abort() }));
  assert.equal((await review.run(plan, { ...options, approve: async () => false })).status, "blocked");
  assert.equal((await review.run(plan, { ...options, callId: "race", execute: async () => {
    await write("2"); return "rows=2";
  } })).status, "blocked");
  await link(path.join(dir, "data/count"), path.join(dir, "hard"));
  assert.equal((await review.run(plan, { ...options, callId: "link" })).status, "blocked");
});

test("workspace learns from confirmed checks only, preserving proof after correction and excluding disabled/deleted records", async t => {
  const store = new Store(":memory:");
  t.after(() => store.close());
  new WorkspaceMemory(store);
  const memory = new WorkMemory(store);
  const reg: Registration = { id: "memory", product: "companion-mac", profile: "test", workspace: "/project", providers: ["ollama"], hostTools: [] };
  const run = store.start(reg, store.createSession(reg, "check").id, "key", {}).run;
  memory.admit(reg, run, "original", "check rows");
  const { review, plan, write, options, report } = await fixture(t, run.id);
  await review.run(plan, options);
  await write("2");
  await review.run(plan, { ...options, callId: "two" });
  assert.ok(await review.accept());
  const round = memory.finish(reg, store.updateRun(reg, run.id, "completed"), "verified", true, false, "done", report)!;
  const ids = roundProofs(round.id, report).map(v => v.id);
  assert.ok(memory.apply(reg, round.id, round.revision, { frontTitle: "tables", frontId: null,
    title: "counts", summary: "checked", records: [] }, [], ids));
  const active = () => memory.context(reg, "new", "rows")?.procedures;
  const procedure = memory.list(reg, { procedures: "active" }).items[0]!;
  assert.deepEqual(procedure.proofIds, [ids[1]]);
  assert.equal(procedure.procedure?.failures, 1);
  assert.equal(active()?.[0]?.id, procedure.id);
  assert.equal(memory.context({ ...reg, workspace: "/elsewhere" }, "new", "rows"), null);
  const updated = memory.correct(reg, { id: procedure.id, revision: 1, title: "New", disabled: true });
  assert.deepEqual(updated.proofIds, procedure.proofIds);
  assert.deepEqual(active(), []);
  assert.equal(memory.list(reg, { procedures: "all" }).items.length, 1);
  memory.remove(reg, { id: procedure.id, revision: updated.revision });
  assert.deepEqual(active(), []);
  assert.equal(memory.list(reg, { procedures: "all" }).items.length, 0);
});

test("production validation and build have no format routing", async () => {
  for (const file of ["packages/agent-core/src/artifact-validation.ts", "packages/agent-core/src/desktop-artifacts.ts",
    "packages/agent-core/src/desktop-runtime.ts", "scripts/build-engine.mjs"]) {
    assert.doesNotMatch(await readFile(file, "utf8"), /pbip|pbir|COMPANION_VALIDATOR_IMAGE_ID|\.zip\b/i);
  }
});

test("internal validators and retagged copies cannot be selected as command images", () => {
  const digest = "sha256:" + "a".repeat(64);
  assert.equal(isExecutionImage("companion-artifact-validator", "other", ""), false);
  assert.equal(isExecutionImage("local/retagged", "a".repeat(12), digest), false);
  assert.equal(isExecutionImage("retagged", digest, digest), false);
  assert.equal(isExecutionImage("node", "b".repeat(12), digest), true);
});

test("a newly written artifact gets a proof opportunity, repeated unchanged gaps still stop", async t => {
  const { review } = await fixture(t);
  assert.equal((await review.review([]))?.status, "failed");
  assert.equal((await review.review(["data/count"]))?.status, "failed");
  assert.equal((await review.review(["data/count"]))?.status, "blocked");
});
