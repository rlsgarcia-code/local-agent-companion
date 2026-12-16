import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";
import { BaseChatModel } from "@langchain/core/language_models/chat_models";
import { AIMessage, type BaseMessage } from "@langchain/core/messages";
import { createAgent, tool } from "langchain";
import { z } from "zod";
import { isExecutionImage } from "../packages/adapter-workspace/src/docker-sandbox";
import { ArtifactReview } from "../packages/agent-core/src/artifact-validation";
import { completionGateResult, createTaskCompletionMiddleware } from "../packages/agent-core/src/task-completion";
import { desktopReport } from "../packages/contracts/src/desktop";
import { roundProofs } from "../packages/agent-service/src/work-memory";

async function fixture(t: test.TestContext) {
  const dir = await mkdtemp(path.join(tmpdir(), "validation-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const report = desktopReport.parse({ objective: "", criteria: [], capabilities: [], artifacts: [], checks: [], limited: false });
  const review = new ArtifactReview(dir, report);
  const write = (text: string) => writeFile(path.join(dir, "deliverable.pbip"), text);
  const settings = {
    enabled: true, configured: true, signal: AbortSignal.timeout(15000), approve: async () => true, publish: () => {},
    validate: async (folder: string) => {
      assert.notEqual(folder, dir);
      await assert.rejects(readFile(path.join(folder, "unrelated.txt")));
      const actual = await readFile(path.join(folder, "deliverable.pbip"), "utf8");
      return actual === "good" ? { status: "passed", detail: "verified snapshot" } : { status: "failed", detail: "invalid reference" };
    },
  };
  await writeFile(path.join(dir, "unrelated.txt"), "private");
  return { dir, report, review, write, settings };
}

for (const repair of [true, false]) test("independent diagnostics preempt a confident verifier, repair=" + repair, async t => {
  const { report, review, write, settings } = await fixture(t);
  let attempts = 0, reviews = 0, validations = 0, approvals = 0;
  class Executor extends BaseChatModel {
    _llmType() { return "artifact-test"; }
    bindTools() { return this; }
    async _generate(messages: BaseMessage[]) {
      const generation = ++attempts;
      if (generation === 3) assert.match(messages.at(-1)!.text, /invalid reference/);
      const message = generation % 2 ? new AIMessage({ content: "", tool_calls: [
        { name: "build", args: { fix: repair && generation === 3 }, id: "build-" + generation },
      ] }) : new AIMessage("Tudo pronto.");
      return { generations: [{ message, text: message.text }] };
    }
  }
  const evaluator = { withStructuredOutput: (_: unknown, { name }: { name: string }) => ({
    invoke: async (messages: BaseMessage[]) => {
      if (name === "completion_verdict") {
        reviews++;
        assert.equal(JSON.parse(messages.at(-1)!.text).validation.status, "passed");
        return { verdict: "satisfied", reason: "OK" };
      }
      return { outcome: "workspace_change", objective: "generate", requiredEvidence: "none", decision: "confirm_workspace_change" };
    },
  }) } as unknown as BaseChatModel;
  const agent = createAgent({
    model: new Executor({}),
    tools: [tool(async ({ fix }: { fix: boolean }) => { await write(fix ? "good" : "bad"); return "exit 0"; },
      { name: "build", description: "build", schema: z.object({ fix: z.boolean() }) })],
    middleware: [createTaskCompletionMiddleware({
      model: evaluator, structuredOutput: true, mode: "execute", conversation: [{ role: "user", content: "gere" }],
      signal: settings.signal, onRetry: async () => {}, changes: () => [{ path: "deliverable.pbip", kind: "created" }],
      reviewArtifacts: () => review.review(["deliverable.pbip"], { ...settings,
        approve: async () => { approvals++; return true; }, validate: async dir => { validations++; return settings.validate(dir); } }),
    })],
  });
  const result = await agent.invoke({ messages: [{ role: "user", content: "gere" }] });
  assert.equal(completionGateResult(result).completionOutcome, repair ? "complete" : "incomplete");
  assert.equal(reviews, repair ? 1 : 0);
  assert.equal(validations, repair ? 2 : 1);
  assert.equal(approvals, validations);
  assert.equal(attempts, 4);
  assert.deepEqual(report.validations?.map(item => item.status), ["failed", repair ? "passed" : "blocked"]);
  assert.equal(roundProofs("r", desktopReport.parse(report))[0]?.type, "validation");
});

test("declined, disabled, unavailable, unsafe or stale snapshots never validate", async t => {
  const { dir, review, write, settings } = await fixture(t);
  await write("good");
  const names = ["deliverable.pbip"];
  let calls = 0;
  const check = { ...settings, validate: async (folder: string) => { calls++; return settings.validate(folder); } };
  assert.equal(await review.review(["unrelated.txt"], check), undefined);
  for (const overrides of [{ enabled: false }, { configured: false }, { approve: async () => false }]) {
    assert.equal((await review.review(names, { ...check, ...overrides }))?.status, "blocked");
  }
  assert.equal(calls, 0);
  const report = path.join(dir, "deliverable.Report");
  await mkdir(report);
  const visual = path.join(report, "visual.json");
  await writeFile(visual, "1");
  assert.equal((await review.review(names, check))?.status, "passed");
  assert.ok(await review.current());
  await writeFile(visual, "2");
  assert.equal(await review.current(), false);
  assert.equal((await review.review(names, { ...settings, validate: async folder => {
    await writeFile(visual, "3");
    return settings.validate(folder);
  } }))?.status, "blocked");
  await symlink(path.join(dir, "unrelated.txt"), path.join(report, "indirect"));
  assert.equal((await review.review(names, check))?.status, "blocked");
  assert.equal(calls, 1);
  assert.equal((await review.review([], check))?.status, "blocked");
  await assert.rejects(review.review(names, { ...check, signal: AbortSignal.abort() }), /abort/i);
});

test("internal validators and retagged copies cannot be selected as command images", () => {
  const digest = "sha256:" + "a".repeat(64);
  assert.equal(isExecutionImage("companion-artifact-validator", "other", ""), false);
  assert.equal(isExecutionImage("local/retagged", "a".repeat(12), digest), false);
  assert.equal(isExecutionImage("retagged", digest, digest), false);
  assert.equal(isExecutionImage("node", "b".repeat(12), digest), true);
});
