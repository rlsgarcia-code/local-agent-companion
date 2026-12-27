import test from "node:test";
import assert from "node:assert/strict";
import { ResourceScheduler, dispatchHost } from "../packages/agent-service/src/resource-scheduler";

test("resource capacity is scoped, FIFO, cancellation and errors release slots", async () => {
  const scheduler = new ResourceScheduler();
  const policy = {resource: "fixture", capacity: 1};
  const signal = new AbortController().signal, abort = new AbortController();
  const events: string[] = [];
  let release!: () => void;
  const lock = new Promise<void>(r => {release = r;});
  const first = scheduler.run("A", policy, signal, async () => {
    events.push("first");
    await lock;
    throw Error("fixture");
  });
  const cancelled = scheduler.run("A", policy, abort.signal, async () => events.push("cancelled"));
  const next = ["second","third"].map(name => scheduler.run("A", policy, signal, async () => events.push(name)));
  await scheduler.run("B", policy, signal, async () => events.push("independent"));
  await scheduler.run("A", undefined, signal, async () => events.push("unbound"));
  abort.abort();
  await assert.rejects(cancelled, {name:"AbortError"});
  assert.deepEqual(events, ["first","independent","unbound"]);
  release();
  await assert.rejects(first, /fixture/);
  await Promise.all(next);
  assert.deepEqual(events.slice(3), ["second","third"]);
  await scheduler.run("A", {...policy, capacity: 2}, signal, async () => {});
});

test("only explicit pre-dispatch busy reads can retry and abort interrupts backoff", async () => {
  const busy = {ok:false,code:"busy_before_dispatch"};
  const controller = new AbortController();
  let count = 0;
  await dispatchHost(false,controller.signal,async()=>{count++; return busy;});
  await dispatchHost(true,controller.signal,async()=>{count++; return {ok:false};});
  await assert.rejects(dispatchHost(true,controller.signal,async()=>{count++; throw Error("unknown");}));
  const pending = dispatchHost(true,controller.signal,async()=>{count++; return busy;});
  controller.abort();
  await assert.rejects(pending,{name:"AbortError"});
  assert.equal(count,4);
  let attempts=0;
  assert.deepEqual(await dispatchHost(true,new AbortController().signal,async()=>{attempts++;return busy;}),busy);
  assert.equal(attempts,4);
});

test("retry one typed transport read through the host, preserving refusal and excluding mutations", async () => {
  const signal = new AbortController().signal;
  const transient = { ok:false, code:"transient_read" };
  const denied = { ok:false, code:"denied" };
  for (const reply of [transient, denied, {ok:true}]) {
    let calls = 0;
    assert.deepEqual(await dispatchHost(true, signal, async () => ++calls === 1 ? transient : reply), reply);
    assert.equal(calls, 2);
  }
  const sequence = [{ok:false,code:"busy_before_dispatch"}, transient, {ok:true}];
  assert.deepEqual(await dispatchHost(true, signal, async () => sequence.shift()!), {ok:true});
  let writes = 0;
  await dispatchHost(false, signal, async () => { writes++; return transient; });
  assert.equal(writes, 1);
  const abort = new AbortController();
  const result = dispatchHost(true, abort.signal, async () => transient);
  abort.abort();
  await assert.rejects(result, {name:"AbortError"});
});
