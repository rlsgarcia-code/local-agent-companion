import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import vm from "node:vm";
import { AcknowledgementWindow } from "../desktop/acknowledgement-window";

async function renderer() {
  const source = await readFile("desktop/renderer/media.js", "utf8");
  const calls: string[] = [];
  const errors: unknown[] = [];
  const starts: Array<{ finish: () => void; abort: () => void }> = [];
  const node = { addEventListener() {}, removeEventListener() {} };
  const video = {
    ...node,
    HAVE_METADATA: 1, readyState: 0, src: "", ended: false, error: false,
    paused: true,
    pauses: 0,
    play() {
      this.paused = false;
      return new Promise<void>((resolve, reject) => {
        starts.push({ finish: resolve, abort: () => reject(Error("late rejection")) });
      });
    },
    pause() { this.pauses++; this.paused = true; },
  };
  const companion = {
    home: async (action: string, input: { id: string }) => {
      calls.push(action + "/" + input.id);
      return true;
    },
    onHomeControl: (fn: typeof control) => { control = fn; },
    onHomeControlCancelled: (fn: typeof cancel) => { cancel = fn; },
  };
  let control!: (id: string, q: typeof queue) => Promise<void>;
  let cancel!: (id: string) => void;
  const queue = { playing: true, index: 0, ids: ["item"], position: 0, revision: 0 };
  const panel = vm.runInNewContext(source.replace(/^export /gm, "") + "\nlibraryPanel", {
    window: { companion },
    document: { getElementById: (id: string) => id === "home-video" ? video : {} },
  });
  panel(() => {}, (error: unknown) => errors.push(error), () => {});
  return { start: (id: string) => control(id, queue), cancel, video, calls, errors, starts };
}

test("an expired operation withdraws pending playback before a late start or rejection", async t => {
  for (const end of ["finish", "abort"] as const) {
    const r = await renderer();
    t.mock.timers.enable({ apis: ["setTimeout"] });
    const replies: boolean[] = [];
    const receipt = new AcknowledgementWindow(true, ok => {
      replies.push(ok);
      if (!ok) r.cancel("first");
    });
    const pending = r.start("first");
    receipt.progress(undefined);
    t.mock.timers.tick(24000);
    assert.equal(r.video.paused, true);
    assert.equal(r.video.pauses, 1);
    r.starts[0]![end]();
    await pending;
    r.cancel("first");
    assert.equal(r.video.pauses, 1);
    assert.deepEqual(replies, [false]);
    assert.deepEqual(r.calls, []);
    assert.deepEqual(r.errors, []);
    t.mock.timers.reset();
  }
});

test("an obsolete cancellation and a late rejection cannot interrupt the same item under a new command", async () => {
  const r = await renderer();
  const first = r.start("old");
  const next = r.start("new");
  r.cancel("old");
  r.starts[0]!.abort();
  await first;
  assert.equal(r.video.paused, false);
  r.starts[1]!.finish();
  await next;
  r.cancel("old");
  r.cancel("new");
  assert.equal(r.video.pauses, 0);
  assert.deepEqual(r.calls, ["control-progress/new", "control-result/new"]);
  assert.deepEqual(r.errors, []);
});


test("new invocation on an already prepared item reports preparation once and still requires actual playback", async t => {
  const r = await renderer();
  const prior = r.start("expired");
  r.video.readyState = 1;
  r.cancel("expired");
  r.starts[0]!.abort();
  await prior;
  const src = r.video.src;
  const next = r.start("explicit");
  assert.deepEqual(r.calls, ["control-progress/explicit"]);
  assert.equal(r.video.src, src);
  assert.equal(r.starts.length, 2);
  r.starts[1]!.finish();
  await next;
  assert.deepEqual(r.calls, ["control-progress/explicit","control-progress/explicit","control-result/explicit"]);
  assert.deepEqual(r.errors, []);
});

test("a reset, a damaged source or a pending load never reuse a preparation receipt", async () => {
  for (const change of [{ readyState: 0 }, { ended: true }, { error: true }, { src: "" }]) {
    const r = await renderer();
    const old = r.start("old");
    r.cancel("old");
    r.starts[0]!.abort();
    await old;
    Object.assign(r.video,{readyState:4},change);
    const attempt = r.start("retry");
    assert.deepEqual(r.calls, []);
    r.cancel("retry");
    r.starts[1]!.abort();
    await attempt;
    assert.deepEqual(r.calls, []);
    assert.deepEqual(r.errors, []);
  }
});
