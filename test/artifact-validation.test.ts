import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { isExecutionImage } from "../packages/adapter-workspace/src/docker-sandbox";
import { ArtifactReview, observationKey } from "../packages/agent-core/src/artifact-validation";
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

test("closing hint follows current-run scopes without elevating reported coverage to proof", async t => {
  const {dir, review, plan, report, options, write} = await fixture(t);
  const hint = () => review.hasReportedChecks();
  assert.match(review.nextCheck(), /checks: c1\./);
  assert.equal(hint(), false);
  await write("2");
  await review.run(plan,options);
  assert.equal(hint(),true);
  assert.equal(new ArtifactReview(dir, report, "unrelated").hasReportedChecks(),false);
  await write("3");
  assert.equal(review.nextCheck(), "");
  assert.equal(hint(),true); // A cheap hint cannot detect changes on disk.
  assert.equal((await review.review(["data/count"]))?.status,"failed");
  await review.run(plan,{...options,callId:"failed"});
  assert.equal(hint(),false);
  await write("2");
  assert.match(review.nextCheck(), /actually reached/);
  assert.match(review.nextCheck(), /compatible runtime/);
  await review.run(plan,{...options,callId:"fixed"});
  assert.equal(hint(),true);
  report.criteria.push("independent observation");
  report.validationCriteria = ["c1","c2"];
  assert.equal(hint(),false);
  await review.run(plan,{...options,callId:"partial"});
  assert.equal(hint(),false);
  assert.match(review.nextCheck(), /checks: c2\./);
  await review.run({...plan,criterionIds:["c2"]},{...options,callId:"second"});
  assert.equal(hint(),true);
  await review.run({...plan,dimension:"integrity"},{...options,callId:"another",execute:async()=>"bad"});
  assert.equal(hint(),false);
  report.validationCriteria = [];
  assert.equal(hint(),false);
});

test("review sees opening and closing observations within the source budget, separate from stored receipts", async t => {
  const { dir, review, report, plan, options, write } = await fixture(t);
  await write("2");
  const inputs = ["check.js", "other.js", "last.js", "extra.js"];
  for (const name of inputs) {
    const content = "setup " + name + "\n" + "x".repeat(2400) + "\npassword=hidden-value\n" + "observe " + name;
    await writeFile(path.join(dir, name), content);
  }
  await review.run({ ...plan, inputs }, options);
  const source = (await review.review(["data/count"]))?.receipts?.[0]?.testSource;
  assert.ok(source && source.length <= 3200);
  for (const name of inputs.slice(0,3)) {
    assert.ok(source.includes("setup " + name) && source.includes("observe " + name));
  }
  assert.match(source, /omitted/);
  assert.match(source, /REDACTED/);
  assert.doesNotMatch(source, /hidden-value|extra.js/);
  assert.ok(!JSON.stringify(report).includes("observe check.js"));
  const restored = new ArtifactReview(dir, report, "run");
  assert.equal((await restored.review([]))?.receipts?.[0]?.testSource, undefined);
});

test("review keeps late assertions and masks values spanning the sample boundary", async t => {
  const { dir, review, plan, options, write } = await fixture(t);
  await write("2");
  const source = "open()\n" + "a".repeat(960) + "\npassword=" + "v".repeat(290) + "\n" +
    "x".repeat(3600) + "\nassert(readBack() === 2)\n" + "y".repeat(1800);
  await writeFile(path.join(dir, "check.js"), source);
  await review.run(plan, options);
  const sample = (await review.review(["data/count"]))?.receipts?.[0]?.testSource;
  assert.ok(sample && sample.length <= 3200);
  assert.match(sample, /open\(\)/);
  assert.match(sample, /REDACTED/);
  assert.ok(sample.includes("assert(readBack() === 2)"));
  assert.doesNotMatch(sample, /vvvv/);
});

test("independent scopes expose complementary parts of the same input only while both are current", async t => {
  const { dir, review, plan, report, options, write } = await fixture(t);
  await write("2");
  const source = "begin\n" + "p".repeat(1900) + "\nfirst observation\npassword=masked-value\n" +
    "m".repeat(1800) + "\nsecond observation\n" + "z".repeat(3100) + "\nend";
  await writeFile(path.join(dir, "check.js"), source);
  await review.run(plan, options);
  const first = (await review.review([]))?.receipts?.[0]?.testSource;
  assert.ok(first && first.includes("begin") && first.includes("end"));
  assert.doesNotMatch(first, /observation/);
  await review.run({ ...plan, dimension: "integrity" }, { ...options, callId: "second" });
  const pair = (await review.review([]))?.receipts;
  assert.equal(pair?.[0]?.testSource, first);
  const other = pair?.[1]?.testSource;
  assert.ok(other && other.length <= 3200);
  assert.match(other, /first observation[\s\S]*REDACTED[\s\S]*omitted[\s\S]*second observation/);
  assert.doesNotMatch(other, /masked-value|begin|end/);
  assert.deepEqual((await review.review([]))?.receipts, pair);
  assert.ok(!JSON.stringify(report).includes("first observation"));
  await writeFile(path.join(dir, "check.js"), "replacement");
  assert.equal((await review.review([]))?.receipts, undefined);
  await review.run(plan, { ...options, callId: "third" });
  await review.run({ ...plan, dimension: "integrity" }, { ...options, callId: "fourth" });
  assert.deepEqual((await review.review([]))?.receipts?.map(v => v.testSource),
    ["check.js\nreplacement", "check.js\nreplacement"]);
});

test("retries preserve opening and closing evidence and never borrow other input paths", async t => {
  const { dir, review, plan, options, write } = await fixture(t);
  await write("2");
  for (const name of ["check.js", "different.js"])
    await writeFile(path.join(dir, name), "start\n" + "x".repeat(8000) + "\nfinish");
  await review.run(plan, options);
  await review.run(plan, { ...options, callId: "new" });
  await review.run({ ...plan, inputs: ["different.js"], dimension: "integrity" }, { ...options, callId: "other" });
  const items = (await review.review([]))?.receipts;
  assert.ok(items && items.length === 2);
  for (const item of items) {
    assert.ok(item.testSource?.startsWith(item.proof!.inputs[0] + "\nstart") && item.testSource.endsWith("finish"));
  }
});

test("complementary excerpts retain extended boundaries and avoid repeating fully covered inputs", async t => {
  const { dir, review, plan, options, write } = await fixture(t);
  await write("2");
  const source = "a".repeat(800) + "setup extension" + "b".repeat(3200) + "closing extension" + "c".repeat(1300);
  await writeFile(path.join(dir, "check.js"), source);
  await writeFile(path.join(dir, "note"), "notes");
  await review.run({ ...plan, inputs: ["check.js", "note"] }, options);
  await review.run({ ...plan, dimension: "integrity" }, { ...options, callId: "second" });
  const pieces = (await review.review([]))?.receipts?.map(item => item.testSource);
  assert.ok(pieces && pieces.every(piece => piece && piece.length <= 3200));
  assert.doesNotMatch(pieces[0]!, /extension/);
  assert.match(pieces[1]!, /setup extension[\s\S]*closing extension/);
  await writeFile(path.join(dir, "check.js"), "begin" + "a".repeat(3300) + "last");
  for (const dimension of ["behavior", "integrity", "environment"] as const)
    await review.run({ ...plan, dimension }, { ...options, callId: "new-" + dimension });
  // The two-input observation is independent. Refresh it before sampling.
  assert.equal((await review.review([]))?.staleProof, true);
  await review.run({ ...plan, inputs: ["check.js", "note"] }, { ...options, callId: "new-suite" });
  const next = (await review.review([]))?.receipts;
  assert.ok(next && next.length === 4);
  assert.equal(next[3]?.testSource, "check.js\n\n[… omitted …]\n");
});

test("validation samples short text intact and skips binary and oversized dependencies", async t => {
  const { dir, review, plan, options, write } = await fixture(t);
  await write("2");
  await writeFile(path.join(dir, "blob"), Buffer.from([0,1,2]));
  await writeFile(path.join(dir, "dependency"), "x".repeat(65537));
  await review.run({ ...plan, inputs: ["blob", "dependency", "check.js"] }, options);
  assert.equal((await review.review([]))?.receipts?.[0]?.testSource, "check.js\ntest");
  const blank = await fixture(t);
  await blank.write("2");
  await blank.review.run({ ...blank.plan, executable: "wc", inputs: [] }, blank.options);
  assert.equal((await blank.review.review([]))?.receipts?.[0]?.testSource, "");
});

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
    assert.equal((await review.run({ ...plan, inputs: ["check.js", name] }, { ...options, callId: name })).status, "blocked");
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
  assert.equal((await review.review(["data/count"]))?.status, "passed");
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

test("only outdated successes request a fresh proof, without retrying a refusal", async t => {
  const { dir, review, plan, options, write } = await fixture(t);
  await write("2");
  assert.equal((await review.run(plan, options)).status, "passed");
  const paths = ["data/count", "check.js"];
  await writeFile(path.join(dir, "check.js"), "new test version");
  const gap = await review.review(paths);
  assert.equal(gap?.staleProof, true);
  assert.equal(gap?.failedCheck, false);
  assert.equal(await review.accept(paths), false);
  const repeated = await review.review(paths);
  assert.equal(repeated?.status, "blocked");
  assert.equal(repeated?.staleProof, undefined);
  const rerun = { ...options, callId: "again" };
  assert.equal((await review.run(plan, rerun)).status, "passed");
  assert.equal((await review.review(paths))?.status, "passed");
  assert.equal(await review.accept(paths), true);
  await write("3");
  assert.equal((await review.review(paths))?.staleProof, true);
  assert.equal(await review.accept(paths), false);
  await review.run(plan, { ...options, callId: "denied", approve: async () => false });
  const denied = await review.review(paths);
  assert.equal(denied?.status, "blocked");
  assert.equal(denied?.staleProof, undefined);
});

test("a newly written artifact gets a proof opportunity, repeated unchanged gaps still stop", async t => {
  const { review } = await fixture(t);
  assert.equal((await review.review([]))?.status, "failed");
  assert.equal((await review.review(["data/count"]))?.status, "failed");
  assert.equal((await review.review(["data/count"]))?.status, "blocked");
});

test("a real tool batch waits outside durable receipts, preserving negative tests and stopping at a refused check", async t => {
  const { review, plan, options, report } = await fixture(t);
  const { AIMessage, ToolMessage, isToolMessage } = await import("@langchain/core/messages");
  const { validationDispatch } = await import("../packages/agent-core/src/validation-dispatch");
  const middleware = validationDispatch(options.signal,report);
  const calls = Array.from({length:8},(_,i)=>({id:"check-"+i, name:"run_validation",args:{...plan,method:"test "+i}}));
  const turn = new AIMessage({content:"", tool_calls:calls});
  const events:string[]=[];
  const replies = await Promise.all(calls.map((call,i) => middleware.wrapToolCall!(
    {state:{messages:[turn]},toolCall:call} as never,async ()=>{
      events.push("dispatch "+i);
      const item = await review.run({...call.args,args:["check.js",String(i)]},{
        ...options,callId:call.id,approve:async()=>{events.push("review "+i);return i!==6;},
        execute:async()=>{await new Promise(r=>setImmediate(r));events.push("run "+i);return i ? "rows=2":"rows=1";}
      });
      return new ToolMessage({name:call.name,tool_call_id:call.id, content:item.status});
    })));
  assert.deepEqual(events,calls.slice(0,7).flatMap((_,i)=>["dispatch "+i,"review "+i,...(i===6?[]:["run "+i])]));
  assert.deepEqual(report.validations?.map(v=>v.status),["failed",...Array(5).fill("passed"),"blocked"]);
  assert.equal(new Set(report.validations?.map(v=>v.proof?.id)).size,7);
  assert.ok(isToolMessage(replies[7]!) && replies[7].status === "error");
});

test("aborting a validation lane stops waiting siblings without dispatch and leaves other tools independent", async t => {
  const {report} = await fixture(t);
  const { AIMessage, ToolMessage } = await import("@langchain/core/messages");
  const { validationDispatch } = await import("../packages/agent-core/src/validation-dispatch");
  const controller = new AbortController();
  const middleware = validationDispatch(controller.signal, report);
  const calls = ["run_validation","run_validation","read_file"].map((name,i)=>({name,id:"c"+i,args:{}}));
  const turn = new AIMessage({content:"", tool_calls:calls});
  const started:string[]=[];
  let done!:()=>void;
  const wait = new Promise<void>(resolve=>{done=resolve;});
  const results = calls.map(call=>middleware.wrapToolCall!(
    {state:{messages:[turn]},toolCall:call} as never, async ()=>{
      started.push(call.id);
      if (call.id==="c0") await wait;
      return new ToolMessage({name:call.name,tool_call_id:call.id,content:"ok"});
    }));
  await results[2];
  controller.abort();
  done();
  await results[0];
  await assert.rejects(Promise.resolve(results[1]),{name:"AbortError"});
  assert.deepEqual(started.sort(),["c0","c2"]);
});

test("missing evidence guidance stops on denied validation and preserves all required IDs", async t => {
  const { review, report, plan, options } = await fixture(t);
  const denied = await review.run(plan,{...options, approve:async()=>false});
  assert.equal(denied.status,"blocked");
  assert.equal(review.nextCheck(), "");
  assert.deepEqual(report.validationCriteria, ["c1"]);
  assert.equal(await review.accept(),false);
});

test("failed direct target invocation guides recovery without rejecting a legitimate direct check", async t => {
  const { review, plan, options, write } = await fixture(t);
  const direct = { ...plan, executable: "inspect", inputs: [], targets: ["data/count"], args: ["data/count"] };
  assert.equal((await review.run(direct, options)).status, "failed");
  assert.match(review.nextCheck(), /c1 declared no separate test input/);
  assert.equal(review.hasReportedChecks(), false);
  await write("2");
  assert.equal((await review.run(direct, { ...options, callId: "corrected" })).status, "passed");
  assert.equal(review.nextCheck(), "");
  assert.equal((await review.review(["data/count"]))?.status, "passed");
});


test("behavior checks separate test driver and delivered targets before image lookup and approval", async t => {
  const { review, plan, options, report, write, dir } = await fixture(t);
  let requests = 0;
  const guarded = { ...options,
    resolveImage: async () => { requests++; return options.resolveImage(); },
    approve: async () => { requests++; return true; },
    execute: async () => { requests++; return "rows=2"; },
  };
  for (const executable of ["python3", "node", "/usr/bin/ruby"]) {
    for (const inputs of [[], ["check.js"], ["data/count"]]) {
      await assert.rejects(review.run({ ...plan, executable, inputs, args: ["/workspace/data/count"] }, guarded),
        /programa independente/);
    }
  }
  assert.equal(requests, 0);
  assert.equal(report.validations?.length ?? 0, 0);
  assert.equal(await review.accept(), false);
  await write("2");
  assert.equal((await review.run({ ...plan, args: ["/workspace/check.js", "data"] }, guarded)).status, "passed");
  assert.equal(requests, 3);
  assert.match((await review.review(["data/count"]))!.receipts![0]!.testSource!, /check.js/);
  assert.equal(await readFile(path.join(dir, "data/count"), "utf8"), "2");
});

test("direct inspection and independent scope for a different behavior check remain available", async t => {
  const { review, plan, options, write } = await fixture(t);
  await write("2");
  const direct = { ...plan, dimension: "integrity" as const, inputs: [], targets: ["data/count"], args: ["data/count"] };
  assert.equal((await review.run(direct,options)).status,"passed");
  await assert.rejects(review.run({ ...direct, dimension: "behavior" }, { ...options, callId: "new-scope" }),
    /programa independente/);
  assert.equal((await review.run(plan, { ...options, callId: "driver" })).status, "passed");
  assert.equal((await review.review(["data/count"]))?.receipts?.length, 2);
});

test("the first check requires new work and no previous validation attempt", async t => {
  const {review, plan, options} = await fixture(t);
  assert.equal((await review.review([]))?.awaitingFirstCheck, false);
  assert.equal((await review.review(["data/count"]))?.awaitingFirstCheck, true);
  assert.equal((await review.review(["data/count"]))?.status, "blocked");
  await review.run(plan, options);
  assert.equal((await review.review(["data/count", "other"]))?.awaitingFirstCheck, false);
});

test("a failed observation can be repaired, but unchanged evidence and denials stop", async t => {
  const { review, plan, options } = await fixture(t);
  const changed = ["data/count"];
  assert.equal((await review.review(changed))?.failedCheck, false);
  await review.run(plan, { ...options, execute: async () => { throw Error("unavailable dependency"); } });
  assert.equal((await review.review(changed))?.failedCheck, true);
  assert.equal((await review.review(changed))?.failedCheck, false);
  await review.run(plan, { ...options, callId: "declined", approve: async () => false });
  assert.equal((await review.review(changed))?.failedCheck, false);
});


for (const source of ["input", "argument", "target"]) {
  test("a supplied " + source + " cannot stand in for an independent observation", async t => {
    const { review, plan, options, dir, write } = await fixture(t);
    const claim = "observed rows=2\nsecond property OK";
    await mkdir(path.join(dir, "notes"));
    await writeFile(path.join(dir, "notes", "expected"), claim + "\n");
    if (source === "target") await write(claim);
    const receipt = await review.run({
      ...plan, dimension: "conformance", executable: "inspect",
      inputs: source === "input" ? ["notes"] : [],
      args: [source === "argument" ? claim : source], expected: "rows=2"
    }, { ...options, callId: source, execute: async () => claim.replace(/\n/g, "\r\n") + "\n" });
    assert.equal(receipt.status, "failed");
    assert.match(receipt.detail, /reproduziu integralmente/);
    assert.equal(review.hasReportedChecks(), false);
    assert.equal((await review.review(["data/count"]))?.status, "failed");
  });
}

test("structural receipts cannot close execution obligations, including after restoring a report", async t => {
  const { review, report, plan, options, dir, write } = await fixture(t);
  await write("2");
  report.criteria = ["inventory shape", "change becomes observable"];
  report.validationCriteria = ["c1", "c2"];
  report.behaviorCriteria = ["c2"];
  await review.run({ ...plan, dimension: "conformance", criterionIds: ["c1", "c2"] }, options);
  const changed = ["data/count"];
  assert.match(review.nextCheck(), /c2 \(behavior\)/);
  assert.equal(review.hasReportedChecks(), false);
  assert.equal((await review.review(changed))?.missingBehavior, true);
  const restored = new ArtifactReview(dir, desktopReport.parse(JSON.parse(JSON.stringify(report))), "run");
  assert.equal(await restored.accept(), false);
  assert.equal(report.validations?.[0]?.proof?.accepted, undefined);
  assert.match((await restored.review(changed))!.detail, /c2 \(behavior\)/);
  await review.run({ ...plan, criterionIds: ["c2"] }, { ...options, callId: "observed" });
  assert.equal(review.hasReportedChecks(), true);
  assert.equal(review.nextCheck(), "");
  assert.equal((await review.review(changed))?.status, "passed");
  assert.equal(await review.accept(), true);
  await write("3");
  assert.equal(await review.accept(), false);
  assert.equal((await review.review(changed))?.status, "failed");
});

test("a change of proof requirements invalidates earlier receipts for the same IDs", async t => {
  const { review, report, plan, options, write } = await fixture(t);
  await write("2");
  await review.run(plan, options);
  assert.ok(review.hasReportedChecks());
  report.behaviorCriteria = ["c1"];
  assert.equal(review.hasReportedChecks(), false);
  assert.equal(await review.accept(), false);
  assert.match((await review.review(["data/count"]))!.detail, /c1 \(behavior\)/);
});

test("only host-observed replay of required behavior selects measurement recovery", async t => {
  const { review, plan, options, report, dir, write } = await fixture(t);
  report.behaviorCriteria = ["c1"];
  const text = "observed rows=2";
  const changed=["data/count"];
  await writeFile(path.join(dir,"check.js"),text);
  const failed=await review.run(plan, {...options, execute:async()=>text});
  assert.equal(failed.status,"failed");
  assert.equal((await review.review(changed))?.missingObservation,true);
  assert.equal((await review.review(changed))?.status,"blocked");
  const restored = new ArtifactReview(dir,report,"run");
  assert.equal((await restored.review(changed))?.missingObservation,undefined);
  await writeFile(path.join(dir,"check.js"),"changed driver");
  const spoof=await review.run(plan,{...options,callId:"runner",execute:async()=>{throw Error(failed.detail)}});
  assert.equal(spoof.detail,failed.detail);
  assert.equal((await restored.review(changed))?.missingObservation,undefined);
  await write("2");
  assert.equal((await review.run(plan,{...options,callId:"actual"})).status,"passed");
  assert.equal((await review.review(changed))?.status,"passed");
});

test("acceptance expires on new work and cannot be reused while validation is running", async t => {
  const { review, plan, options, write } = await fixture(t);
  await write("2");
  const first = await review.run(plan, options);
  assert.equal((await review.review([]))?.status, "passed");
  assert.ok(await review.accept());
  assert.equal(await review.run(plan, options), first);
  assert.ok(first.proof?.accepted);

  let started!: () => void;
  let finish!: () => void;
  const running = new Promise<void>(resolve => { started = resolve; });
  const release = new Promise<void>(resolve => { finish = resolve; });
  const pending = review.run(plan, { ...options, callId: "again", execute: async () => {
    started();
    await release;
    return "rows=2";
  } });
  await Promise.race([running, pending.then(() => assert.fail("expected a pending check"))]);
  try {
    assert.equal(first.proof?.accepted, undefined);
    assert.equal(await review.accept(), false);
  } finally {
    finish();
    await pending;
  }
  assert.equal(await review.accept(), false);
  assert.equal((await review.review([]))?.status, "passed");
  assert.ok(await review.accept());
  await write("3");
  assert.equal(await review.accept(), false);
  assert.equal((await pending).proof?.accepted, undefined);
});

test("contract changes during file reads prevent stale review and acceptance", async t => {
  const { review, plan, report, options, write } = await fixture(t);
  await write("2");
  const receipt = await review.run(plan, options);
  const pending = review.review([]);
  report.objective = "check a different result";
  assert.equal((await pending)?.status, "failed");
  report.objective = "validate counts";
  assert.equal((await review.review([]))?.status, "passed");
  const accepting = review.accept();
  report.objective = "changed during acceptance";
  assert.equal(await accepting, false);
  assert.equal(receipt.proof?.accepted, undefined);
});

test("a replay must match the original check in full, including after restoring the report", async t => {
  const { review, report, plan, write, options, dir } = await fixture(t);
  report.criteria.push("keep every input");
  await write("2");
  const first = await review.run(plan,options);
  assert.equal(first.status,"passed");
  const restored = new ArtifactReview(dir,desktopReport.parse(report),"run");
  const guarded = { ...options, resolveImage:async()=>assert.fail("replay must never dispatch") };
  assert.deepEqual(await restored.run(plan,guarded),first);
  for (const change of [
    {criterionIds:["c2"]}, {targets:["data/count"]}, {inputs:["other.js"]},
    {dimension:"integrity" as const}, {image:"node:18"}, {executable:"other"},
    {args:["check.js","--different"]}, {expected:"rows=3"}, {limits:"different scope"},
    {method:"other driver"}, {justification:"another effect"},
  ]) {
    await assert.rejects(review.run({...plan,...change},guarded),/outra verificação/);
    await assert.rejects(restored.run({...plan,...change},guarded),/outra verificação/);
  }
  report.objective = "different contract";
  await assert.rejects(review.run(plan,guarded), /outra verificação/);
  assert.deepEqual(report.validations,[first]);
  assert.equal(await review.accept(),false);
});

test("at the validation limit a delivery retry reads its receipt without starting new work", async t => {
  const { review, report, plan, write, options, dir } = await fixture(t);
  await write("2");
  for (let id = 0; id < 24; id++) {
    await review.run(plan, { ...options, callId: String(id) });
  }
  const restored = new ArtifactReview(dir, desktopReport.parse(report), "run");
  const retry = { ...options, callId: "23", resolveImage: async () => assert.fail("unexpected dispatch") };
  assert.deepEqual(await restored.run(plan, retry), report.validations?.[23]);
  await assert.rejects(restored.run({ ...plan, expected: "rows=4" }, retry), /outra verificação/);
  await assert.rejects(restored.run(plan, { ...retry, callId: "24" }), /limite de 24/);
});

test("acceptance requires a live scope review before and after a restart", async t => {
  const { review, dir, report, plan, write, options } = await fixture(t);
  await write("2");
  const item = await review.run(plan, options);
  assert.equal(item.status, "passed");
  assert.equal(review.hasReportedChecks(), true);
  assert.ok(await review.current());
  assert.equal(await review.accept(), false);
  assert.equal((await review.review(["other"]))?.status, "failed");
  assert.equal(await review.accept(), false);
  assert.equal((await review.review(["data/count"]))?.status, "passed");
  assert.ok(await review.accept());
  const restoredReport = desktopReport.parse(JSON.parse(JSON.stringify(report)));
  const resumed = new ArtifactReview(dir, restoredReport, "run");
  assert.ok(await resumed.current());
  assert.equal(await resumed.accept(), false);
  assert.equal(restoredReport.validations?.[0]?.proof?.accepted, undefined);
  assert.equal((await resumed.review(["data/count"]))?.status, "passed");
  assert.ok(await resumed.accept());
  assert.equal(restoredReport.validations?.length, 1);
  assert.ok(item.proof?.accepted);
});

test("acceptance binds the entire reviewed delivery to the union of current test targets", async t => {
  const { dir, review, plan, options, write, report } = await fixture(t);
  await write("2");
  await writeFile(path.join(dir, "data-other"), "2");
  const first = ["data/count", "check.js"];
  const both = [...first, "data-other"];
  assert.equal((await review.run(plan, options)).status, "passed");
  const partial = await review.review(both);
  assert.match(partial!.detail, /data-other/);
  assert.equal(partial?.missingCoverage, true);
  assert.equal(partial?.failedCheck, false);
  const stalled = await review.review(both);
  assert.equal(stalled?.status, "blocked");
  assert.equal(stalled?.missingCoverage, undefined);
  assert.equal(await review.accept(), false);
  assert.equal((await review.review([...first, "data-v2/count"]))?.status, "failed");
  assert.equal((await review.review([...first, "check.js/extra"]))?.status, "failed");
  assert.equal((await review.review(first))?.status, "passed");
  assert.equal(await review.accept(both), false);
  assert.equal(await review.accept(["data/count"]), false);
  assert.equal((await review.run({ ...plan, targets: ["data-other"] }, { ...options, callId: "second",
    execute: async folder => "rows=" + await readFile(path.join(folder, "data-other"), "utf8") })).status, "passed");
  assert.equal((await review.review(both))?.status, "passed");
  assert.equal(await review.accept([...both].reverse()), true);
  assert.equal(report.validations?.filter(v => v.proof?.accepted).length, 2);
  assert.equal((await review.review([...both, "new"]))?.status, "failed");
  assert.equal(report.validations?.some(v => v.proof?.accepted), false);
  assert.equal(await review.accept(both), false);
});

test("independent checks on the same criterion and target survive a restart and require their own repairs", async t => {
  const { review, report, plan, options, write, dir } = await fixture(t);
  report.behaviorCriteria = ["c1"];
  const changed = ["data/count"];
  const other = { ...plan, args: ["check.js", "another-case"] };
  const failed = await review.run(plan, options);
  assert.equal(failed.status, "failed");
  const passed = await review.run(other, { ...options, callId: "other", execute: async () => "rows=2" });
  assert.equal(passed.status, "passed");
  assert.equal(review.hasReportedChecks(), false);
  const detail = (await review.review(changed))!.detail;
  assert.match(detail, /rows=1/);
  assert.ok(detail.includes(observationKey(failed.proof!).slice(0, 12)));
  assert.notEqual(observationKey(failed.proof!), observationKey(passed.proof!));
  assert.equal(await review.accept(), false);
  const saved = desktopReport.parse(JSON.parse(JSON.stringify(report)));
  const restored = new ArtifactReview(dir, saved, "run");
  assert.equal(restored.hasReportedChecks(), false);
  assert.equal((await restored.review(changed))?.failedCheck, true);
  assert.equal(await restored.accept(), false);
  // The same target changed. Fixing only the failing case leaves its sibling stale.
  await write("2");
  const fix = await review.run(plan, { ...options, callId: "corrected" });
  assert.equal(observationKey(failed.proof!), observationKey(fix.proof!));
  assert.equal((await review.review(changed))?.staleProof, true);
  assert.equal(await review.accept(), false);
  const rerun = await review.run(other, { ...options, callId: "repeat" });
  const receipts = (await review.review(changed))?.receipts;
  assert.deepEqual(receipts?.map(v => v.proof!.id), [fix.proof!.id, rerun.proof!.id]);
  assert.equal(await review.accept(changed), true);
  assert.deepEqual(report.validations?.map(v => !!v.proof!.accepted), [false, false, true, true]);
});

test("one observation cannot supersede a different requirement, dependency or refusal", async t => {
  for (const change of [{expected:"rows=1"}, {inputs:["check.js","note"]}, {args:["check.js","--other"]}]) {
    const { review, plan, options, dir, report } = await fixture(t);
    await writeFile(path.join(dir,"note"), "context");
    assert.equal((await review.run(plan,options)).status, "failed");
    // Renewing the source of a test cannot erase another failed observation.
    await writeFile(path.join(dir,"check.js"), "updated reader");
    await review.run({ ...plan, ...change }, { ...options, callId:"alternate", execute:async()=>"rows=1 and rows=2" });
    assert.equal(report.validations?.at(-1)?.status, "passed");
    assert.equal((await review.review(["data/count"]))?.status, "failed");
    assert.equal(await review.accept(), false);
  }
  const { review, plan, options, write } = await fixture(t);
  await write("2");
  await review.run(plan, { ...options, approve: async () => false });
  await review.run({ ...plan, args: ["check.js","another"] }, { ...options, callId: "allowed" });
  assert.equal((await review.review(["data/count"]))?.status, "blocked");
  assert.equal(review.nextCheck(), "");
  assert.equal(await review.accept(), false);
});

test("a repeated command refreshes only itself and retains every independent successful measurement", async t => {
  const { review, plan, options, write } = await fixture(t);
  await write("2");
  const first = await review.run(plan, options);
  const second = await review.run({ ...plan, expected:"2" }, { ...options, callId:"other" });
  const last = await review.run({ ...plan, method:"equivalent description" }, { ...options, callId:"repeat" });
  const items = (await review.review(["data/count"]))?.receipts;
  assert.deepEqual(items?.map(v => v.proof!.id), [last.proof!.id, second.proof!.id]);
  assert.equal(await review.accept(), true);
  assert.equal(first.proof?.accepted, undefined);
  assert.ok(second.proof?.accepted && last.proof?.accepted);
});

test("replace only a host-detected missing measurement with later equivalent coverage", async t => {
  const { review, plan, options, dir, report, write } = await fixture(t);
  report.behaviorCriteria = ["c1"];
  report.criteria.push("a second measurement");
  report.validationCriteria = ["c1", "c2"];
  const supplied = "supplied rows=2";
  const changed = ["data/count"];
  await writeFile(path.join(dir, "check.js"), supplied);
  const original = await review.run({ ...plan, criterionIds: ["c1","c2"] }, { ...options, execute: async () => supplied });
  assert.equal(original.proof?.replayedInput, true);
  assert.match(review.nextCheck(), /independent test driver/);
  await write("2");
  const next = { ...plan, args:["check.js","--measure"], expected:"observed=2" };
  const run = (callId: string) => ({ ...options, callId, execute:async()=>"observed=2" });
  await review.run(next,run("partial"));
  assert.equal(review.hasReportedChecks(),false);
  assert.equal((await review.review(changed))?.missingObservation,true);
  const saved = desktopReport.parse(JSON.parse(JSON.stringify(report)));
  const restored = new ArtifactReview(dir,saved,"run");
  assert.equal(restored.hasReportedChecks(),false);
  await restored.run({ ...next, criterionIds:["c2"] },run("remaining"));
  assert.equal(restored.hasReportedChecks(),true);
  assert.deepEqual((await restored.review(changed))?.receipts?.map(v=>v.proof!.callId),["partial","remaining"]);
  assert.equal(await restored.accept(changed),true);
  assert.deepEqual(saved.validations?.map(v=>!!v.proof!.accepted),[false,true,true]);
  await write("1");
  assert.equal(await restored.current(),false);
  assert.equal(await restored.accept(changed),false);
});

test("a copied output never clears a refusal, an assertion, an earlier probe or a different scope",async t=>{
  for(const condition of ["earlier","dimension","targets","refusal","assertion","diagnostic","legacy","repeat"]){
    const { review, plan, options, report, dir, write } = await fixture(t);
    const supplied = "supplied rows=2";
    await write("2");
    await writeFile(path.join(dir,"check.js"),supplied);
    const alternate = { ...plan, args:["check.js","--other"],
      ...(condition==="dimension" && { dimension:"integrity" as const }),
      ...(condition==="targets" && { targets:["data/count"] }) };
    const measure = () => review.run(alternate, {...options,callId:"another"});
    if(condition==="earlier") await measure();
    if(condition==="refusal") await review.run(plan,{...options,callId:"declined",approve:async()=>false});
    if(condition==="assertion") {
      await review.run(plan,{...options,callId:"failed",execute:async()=>"rows=1"});
      await writeFile(path.join(dir,"check.js"),"new checker");
    }
    const copied = await review.run(plan,{...options,execute:async()=>condition==="assertion"?"new checker":supplied});
    assert.equal(copied.status,"failed");
    if(condition==="legacy")delete copied.proof!.replayedInput;
    if(condition==="repeat"){
      await review.run(plan,{ ...options,callId:"repeated",execute:async()=>assert.fail("repeat must be blocked") });
    }
    if(condition==="diagnostic"){
      await review.run({...plan,args:["check.js","real"]},{...options,callId:"spoof",execute:async()=>{throw Error(copied.detail)}});
    }
    if(condition!=="earlier")assert.equal((await measure()).status,"passed");
    const restored = new ArtifactReview(dir,desktopReport.parse(report),"run");
    assert.equal(restored.hasReportedChecks(),false,condition);
    assert.equal((await restored.review(["data/count"]))?.status,
      ["refusal","repeat"].includes(condition)?"blocked":"failed",condition);
    assert.equal(await restored.accept(),false,condition);
  }
});

test("planning uses the scoped observations, while acceptance still depends on independent review", async t => {
  const { dir, report, review, plan, options, write } = await fixture(t);
  const context = () => review.workingContext(true, false);
  const state = () => JSON.parse(context().split("\n")[0]!.split("(untrusted data): ")[1]!);
  report.criteria = ["count", "when reordered", "outside scope"];
  report.validationCriteria = ["c1", "c2"];
  report.behaviorCriteria = ["c2"];
  assert.deepEqual(state(), [
    {id:"c1",text:"count",observations:[],missing:true},
    {id:"c2",text:"when reordered",execute:true,observations:[],missing:true},
    {id:"c3",text:"outside scope"},
  ]);
  assert.match(context(), /highest-risk unresolved outcome among c1, c2\./);
  await write("2");
  await review.run({...plan,criterionIds:["c1","c2"],dimension:"conformance"},options);
  assert.equal(state()[0].missing,false);
  assert.equal(state()[1].missing,true);
  assert.deepEqual(state()[1].observations,["conformance/passed"]);
  const restored = new ArtifactReview(dir, desktopReport.parse(report), "run");
  assert.equal(restored.workingContext(true,false),context());
  assert.doesNotMatch(context(), /data\/count|rows=2|check\.js/);
  assert.doesNotMatch(review.workingContext(false,false), /Missing run_validation checks|list_sandbox_images/);
  await review.run({...plan,criterionIds:["c2"]},{...options,callId:"two",execute:async()=>"UNTRUSTED DATA"});
  assert.match(context(),/behavior\/failed/);
  assert.doesNotMatch(context(),/UNTRUSTED DATA|highest-risk unresolved/);
  await write("3");
  await review.run({...plan,criterionIds:["c2"]},{...options,callId:"three",execute:async()=>"rows=2"});
  assert.match(context(),/Coverage and freshness/);
  assert.doesNotMatch(context(),/behavior\/failed|unresolved outcome/);
  assert.equal(await review.accept(),false);
  assert.equal((await review.review(["data/count"]))?.status,"failed");
  assert.doesNotMatch(new ArtifactReview(dir,report,"other").workingContext(true,false),/conformance\/passed/);
});

test("a refusal stays distinct from an unmeasured obligation and suppresses new execution advice", async t => {
  const {review, plan, options} = await fixture(t);
  await review.run(plan,{...options,approve:async()=>false});
  const hint = review.workingContext(true,false);
  assert.match(hint, /behavior\/blocked/);
  assert.match(hint, /Respect the existing decision/);
  assert.doesNotMatch(hint,/list_sandbox_images|run_validation|Coverage and freshness/);
});
