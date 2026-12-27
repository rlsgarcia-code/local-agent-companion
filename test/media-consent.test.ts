import test from "node:test";
import assert from "node:assert/strict";
import { mediaButtons, RunMediaConsent } from "../desktop/media-consent";
import type { ApprovalRequest } from "../desktop/contracts";

const yes = () => true;
const choose = (response: number, checkboxChecked = true) => async () => ({ response, checkboxChecked });
const noPrompt = async (): Promise<never> => assert.fail("unexpected permission prompt");
const approval: ApprovalRequest = {
  id: "req", kind: "file", risk: "standard", scope: "media-library", mediaOperation: "media_acquire",
  title: "untrusted label", detail: "not an authority", confirmLabel: "ok",
};

test("five includes the first action, then asks again, separately for search and audio", async () => {
  for (const kind of ["search", "audio"] as const) {
    const run = new RunMediaConsent(yes, () => {});
    await run.authorize(kind, choose(2), yes);
    assert.equal(run.snapshot()[kind], 4);
    assert.equal(run.coversReview(approval), kind === "audio");
    assert.equal(run.snapshot()[kind === "audio" ? "search" : "audio"], 0);
    for (let n = 3; n >= 0; n--) {
      await run.authorize(kind, noPrompt, yes);
      assert.equal(run.snapshot()[kind], n);
    }
    assert.equal(run.coversReview(approval), false);
    await assert.rejects(run.authorize(kind, choose(1), yes), /cancelad/);
  }
});

test("only checked native selections enable authorized audio, and only structured review requests match", async () => {
  const run = new RunMediaConsent(yes, () => {});
  assert.equal(mediaButtons("audio", false).length, 2);
  assert.equal(mediaButtons("search", true).length, 4);
  for (const answer of [0, 2, 3]) {
    await assert.rejects(run.authorize("audio", choose(answer, false), yes), /não foi confirmado/);
    assert.equal(run.snapshot().audio, 0);
  }
  for (const response of [1, -1, 4]) await assert.rejects(run.authorize("audio", choose(response), yes), /cancelado/);
  await run.authorize("audio", choose(0), yes);
  assert.equal(run.snapshot().audio, 0);
  await run.authorize("audio", choose(3), yes);
  for (let i=0;i<10;i++) await run.authorize("audio", noPrompt, yes);
  assert.equal(run.coversReview(approval), true);
  assert.equal(run.coversReview({...approval, mediaOperation: undefined, detail:'{"sourceId":"yt-0123456789a"}'}), false);
  assert.equal(run.coversReview({...approval, scope:"workspace-file"}), false);
  assert.equal(run.coversReview({...approval, risk:"sensitive"}), false);
  assert.equal(run.coversReview({...approval, kind:"command"}), false);
  assert.equal(run.snapshot().search, 0);
});

test("revocation invalidates outstanding dialogs and grants, closing a run aborts its authority", async () => {
  let active = true;
  const run = new RunMediaConsent(() => active, () => {});
  await run.authorize("search", choose(3, false), yes);
  await assert.rejects(run.authorize("search", noPrompt, () => false), /encerrada/);
  await assert.rejects(run.authorize("audio", async () => {
    run.revoke();
    return choose(3)();
  }, yes), /encerrada/);
  assert.deepEqual(run.snapshot(), { search:0, audio:0 });
  await run.authorize("audio", choose(3), yes);
  active = false;
  assert.equal(run.coversReview(approval), false);
  await assert.rejects(run.authorize("audio", noPrompt, yes), /encerrada/);
  active = true;
  run.close();
  assert.equal(run.signal.aborted, true);
  await assert.rejects(run.authorize("search", choose(3), yes), /encerrada/);
});

test("only known item failures within a live audio grant can leave other targets eligible", async () => {
  const run = new RunMediaConsent(yes, () => {});
  await run.authorize("search", choose(3), yes);
  assert.equal(run.canSkipTarget("unavailable"), false);
  await run.authorize("audio", choose(2), yes);
  for (const code of ["unavailable","limit","conversion"]) assert.equal(run.canSkipTarget(code), true);
  for (const code of ["transport","restricted","cancelled","dependency","unknown","other"])
    assert.equal(run.canSkipTarget(code), false);
  for (let i=0;i<4;i++) await run.authorize("audio", noPrompt, yes);
  assert.equal(run.canSkipTarget("limit"), false);
  await run.authorize("audio", choose(3), yes);
  run.revoke();
  assert.equal(run.canSkipTarget("conversion"), false);
  await run.authorize("audio", choose(3), yes);
  run.close();
  assert.equal(run.canSkipTarget("unavailable"), false);
});
