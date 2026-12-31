import assert from "node:assert/strict";
import test from "node:test";
import { AcknowledgementWindow } from "../desktop/acknowledgement-window";

test("only new milestones extend the wait, never beyond the absolute deadline", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let elapsed = 0;
  t.mock.method(performance, "now", () => elapsed);
  const tick = (ms: number) => { elapsed += ms; t.mock.timers.tick(ms); };
  const results: boolean[] = [];
  const request = new AcknowledgementWindow(true, ok => results.push(ok));
  tick(10);
  request.progress(undefined);
  tick(13000);
  request.progress("started");
  tick(11000);
  request.progress("started");
  request.progress(undefined);
  tick(11989);
  assert.deepEqual(results, []);
  tick(1);
  assert.deepEqual(results, [false]);
  assert.equal(request.finish(true), false);
  request.progress("started");
  tick(36000);
  assert.deepEqual(results, [false]);
});

test("a late receipt with observed progress is consumed just once and belongs to its operation", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const results: string[] = [];
  const a = new AcknowledgementWindow(true, ok => results.push("a:" + ok));
  const b = new AcknowledgementWindow(true, ok => results.push("b:" + ok));
  const c = new AcknowledgementWindow(false, ok => results.push("c:" + ok));
  a.progress(undefined);
  t.mock.timers.tick(5000);
  a.progress("started");
  b.progress("unknown");
  c.progress("started");
  t.mock.timers.tick(7000);
  assert.deepEqual(results, ["b:false","c:false"]);
  t.mock.timers.tick(13000);
  assert.ok(a.finish(true));
  assert.equal(a.finish(true), false);
  t.mock.timers.tick(36000);
  assert.deepEqual(results, ["b:false","c:false","a:true"]);
});

test("a missing receipt times out even with repeated or out-of-order progress", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settled: boolean[] = [];
  const request = new AcknowledgementWindow(true, ok => settled.push(ok));
  request.progress("started");
  t.mock.timers.tick(29000);
  request.progress("started");
  request.progress(undefined);
  t.mock.timers.tick(1000);
  assert.deepEqual(settled,[false]);
});

test("preparation alone cannot keep the operation pending after 24 seconds", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const settled: boolean[] = [];
  const request = new AcknowledgementWindow(true, ok => settled.push(ok));
  request.progress(undefined);
  t.mock.timers.tick(23000);
  request.progress(undefined);
  t.mock.timers.tick(1000);
  assert.deepEqual(settled, [false]);
});

test("a delayed event loop cannot revive expired work before its timer runs", t => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0;
  t.mock.method(performance, "now", () => now);
  const results: boolean[] = [];
  const a = new AcknowledgementWindow(true, ok => results.push(ok));
  const b = new AcknowledgementWindow(true, ok => results.push(ok));
  now = 12000;
  a.progress("started");
  assert.equal(a.finish(true), false);
  assert.equal(b.finish(true), false);
  t.mock.timers.tick(36000);
  assert.deepEqual(results, [false, false]);
});
