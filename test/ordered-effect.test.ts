import test from "node:test";
import assert from "node:assert/strict";
import { confirmsOrderedChange, confirmsOrderedTransition, orderedSnapshot } from "../packages/agent-core/src/ordered-effect";

test("ordered changes require the next version and every intended occurrence", () => {
  const requested = ["a","b","a"];
  assert.ok(confirmsOrderedChange(0, requested, 1, [...requested]));
  for (const actual of [["a","b"], ["a","a","b"], ["a","b","a","b"], undefined, "aba", {length:3}])
    assert.equal(confirmsOrderedChange(0, requested, 1, actual), false);
  for (const version of [0,2,undefined,"1",NaN])
    assert.equal(confirmsOrderedChange(0, requested, version, requested), false);
  for (const old of [undefined, -1, Number.MAX_SAFE_INTEGER, Infinity])
    assert.equal(confirmsOrderedChange(old, requested, Number(old)+1, requested), false);
  assert.equal(confirmsOrderedChange(0, [], 1, []), false);
  assert.equal(confirmsOrderedChange(0, undefined, 1, requested), true);
  assert.equal(confirmsOrderedChange(0, [], 1, requested), true);
  assert.equal(confirmsOrderedChange(0, undefined, 0, requested), false);
});

test("relative changes preserve the entire versioned sequence and active occurrence", () => {
  const ids=["x","x","y"], valid=(s:string)=>s==="x"||s==="y";
  const record={ids,revision:8,index:1,playing:false};
  const before=orderedSnapshot(record,valid)!;
  const current={...record,revision:9};
  const check=(target:Parameters<typeof confirmsOrderedTransition>[3],patch:object={})=>
    confirmsOrderedTransition(before,8,orderedSnapshot({...current,...patch},valid),target);
  assert.ok(check({kind:"continue",active:false}));
  assert.ok(check({kind:"continue",active:true},{playing:true}));
  assert.ok(check({kind:"advance",active:true},{index:2,playing:true}));
  assert.ok(check({kind:"replace",targets:["y"],active:false},{ids:["y"],index:0}));
  assert.ok(check({kind:"append",additions:["y","x"]},{ids:[...ids,"y","x"]}));
  assert.ok(!check({kind:"append",additions:["y","x"]},{ids:["x","x","x","y","x"]}));
  for(const patch of [{playing:true},{index:0},{revision:8},{ids:["y","x","y"]},{ids:["x","x"]}])
    assert.ok(!check({kind:"continue",active:false},patch));
  assert.ok(!confirmsOrderedTransition(undefined,8,current,{kind:"continue",active:false}));
  assert.ok(!confirmsOrderedTransition(before,7,current,{kind:"continue",active:false}));
  assert.ok(!check({kind:"advance",active:true},{playing:true,index:1}));
  for(const patch of [{revision:-1},{playing:1},{ids:[]},{ids:["x","x","z"]},{index:1.5},{index:3},
    {ids:Array(2)}])
    assert.equal(orderedSnapshot({...record,...patch},valid),undefined);
  assert.ok(!check({kind:"replace",targets:[],active:false}));
  assert.ok(!check({kind:"append",additions:[]}));
  ids[1]="y";
  assert.equal(before.ids[1],"x");
});
