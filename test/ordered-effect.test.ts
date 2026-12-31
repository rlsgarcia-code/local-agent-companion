import test from "node:test";
import assert from "node:assert/strict";
import { EffectObservation, inspectUnconfirmedChange, inspectStoppedOrder, confirmsOrderedChange, confirmsOrderedTransition, orderedProgress, orderedPrerequisites, orderedSnapshot } from "../packages/agent-core/src/ordered-effect";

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

test("independent progress counts occurrences and never infers a terminal outcome", () => {
  const valid=()=>true;
  assert.equal(orderedProgress(undefined),undefined);
  for (let length=0; length<=6; length++) {
    for (let index=0; index<Math.max(length,1); index++) {
      for (const active of [true,false]) {
        const value=orderedSnapshot({revision:17,ids:Array(length).fill("target"),playing:active,index},valid);
        if (!length && active) {
          assert.equal(value,undefined);
          continue;
        }
        const position=length ? index+1 : 0;
        assert.deepEqual(orderedProgress(value),{revision:17, position,total:length,active,remaining:length-position});
      }
    }
  }
});

test("ordered observations compare the actual sequence without passing through object identifiers", () => {
  const original = {ids:["Q","R","R","Q"],revision:51,playing:true,index:0};
  for (const ids of [original.ids,["Q","R","Q","R"],["Q","R","Q"],[],["Q","X","X","Q"]]) {
    const read = orderedSnapshot({ids,revision:52,playing:false,index:0},()=>true);
    const evidence = orderedProgress(read,original);
    assert.equal(evidence?.sameSequence,ids===original.ids);
    assert.doesNotMatch(JSON.stringify(evidence),/["](Q|R|X)["]/);
  }
});

test("ordered prerequisites preserve repeated targets, partial reads and uncertainty", () => {
  const s={revision:1,ids:["t","t","b","x","b","c","d"],index:1,playing:false};
  const rows=[{id:"b",available:false,title:"misleading"}, {id:"t",available:true}, {id:"c"}];
  const requested=["x","c","t","b"];
  const gap=orderedPrerequisites(s,requested,rows);
  assert.deepEqual(gap,{available:1,unavailable:[3,5],unavailableCount:2,unknown:3});
  assert.deepEqual(orderedPrerequisites(s,requested,rows.reverse()),gap);
  for(const bad of [[...rows,{id:"b",available:true}],[{id:"b",available:"false"}],[{id:"e",available:false}],[],
       [{id:"b",available:false},null],{items:rows},undefined])
    assert.equal(orderedPrerequisites(s,requested,bad),undefined);
  assert.equal(orderedPrerequisites({...s,index:5},["b"],[rows[2]]),undefined);
  assert.deepEqual(orderedPrerequisites(s,["t"],[{id:"t",available:true}]),
    {available:1,unavailable:[],unavailableCount:0,unknown:5});
  const many=orderedPrerequisites({...s,ids:Array(500).fill("b"),index:0},["b"],[{id:"b",available:false}]);
  assert.equal(many?.unavailableCount,500);
  assert.deepEqual(many?.unavailable,Array.from({length:20},(_,i)=>i+1));
});

test("terminal observations require continuity across repeated targets and every revision", () => {
  const initial = {ids:["a","b","b"],revision:5,index:0,playing:true,completedCount:0};
  const final = {...initial,revision:8,index:2,playing:false,completedCount:3};
  const observe = (patch:Partial<typeof final>) => orderedProgress(orderedSnapshot({...final,...patch},()=>true), initial);
  assert.equal(observe({})?.completed,3);
  assert.equal(observe({playing:true}),undefined);
  assert.equal(observe({index:1}),undefined);
  assert.equal(observe({completedCount:1.1}),undefined);
  assert.equal(observe({ids:["a","a","b"]})?.completed,undefined);
  assert.equal(observe({revision:9})?.completed,undefined);
  assert.equal(observe({completedCount:undefined})?.completed,undefined);
});

test("a stopped batch checks each remaining dependency once and rejects mixed versions", async () => {
  const initial={revision:8,playing:true,ids:["a","b","c","c"],index:0,completedCount:0};
  const stop={revision:10,playing:false,ids:initial.ids,index:1};
  const expected={available:1, unavailable:[3,4],unavailableCount:2,unknown:0};
  const rows=[{id:"c",available:false},{id:"b",available:true}];
  for (const next of [stop,{...stop,revision:11},{...stop,index:2},{...stop,playing:true},
    {...stop,ids:["a","c","c","b"]},undefined]) {
    const calls:(string[]|undefined)[]=[];
    const check=await inspectStoppedOrder(stop,initial,async ids=>{
      calls.push(ids);
      return ids ? rows : next;
    },()=>true,new AbortController().signal);
    assert.deepEqual(calls,[["b","c"],undefined]);
    assert.deepEqual(check,next===stop ? expected : undefined);
  }
  for (const skipped of [initial,{...stop,ids:["a","c","b","c"]},
    {...stop,revision:12,index:3,completedCount:4}]) {
    assert.equal(await inspectStoppedOrder(skipped,initial,async()=>assert.fail("inspection outside scope"),
      ()=>true,new AbortController().signal),undefined);
  }
  const cancel = new AbortController();
  await assert.rejects(inspectStoppedOrder(stop,initial,async ids=>{
    assert.ok(ids);
    cancel.abort();
    return rows;
  },()=>true,cancel.signal),{name:"AbortError"});
});

test("a lost acknowledgement permits one observation, never an inferred mutation or completion", async () => {
  const before={revision:1,ids:["a","a"],index:0,playing:false};
  const valid=(id:string)=>id==="a";
  const ctl=new AbortController();
  let reads=0;
  const inspect=(data:unknown)=>inspectUnconfirmedChange(before,async()=>{reads++;return data},valid,ctl.signal);
  assert.deepEqual(await inspect({...before,revision:2,index:1,playing:true}),
    {sameVersion:false,active:true,total:2,position:2});
  assert.deepEqual(await inspect({...before,ids:[]}),{sameVersion:true,active:false,total:0,position:0});
  assert.equal(await inspect({...before,revision:0}),undefined);
  assert.equal(await inspect({...before,ids:["other"]}),undefined);
  assert.equal(await inspect(undefined),undefined);
  assert.equal(reads,5);
  await assert.rejects(inspectUnconfirmedChange(before,async()=>{ctl.abort();return before},valid,ctl.signal),{name:"AbortError"});
  await assert.rejects(inspectUnconfirmedChange(before,async()=>assert.fail("late read"),valid,ctl.signal),{name:"AbortError"});
});

test("a command consumes its observation even before the revision changes", () => {
  const scope = new EffectObservation<{revision:number; data:string}>();
  const start = {revision:2, data:"original"};
  assert.ok(scope.startRead()!(start));
  const late = scope.startRead()!;
  const finish = scope.dispatch(start,2)!;
  assert.equal(scope.current(),undefined);
  assert.equal(late(start),false);
  assert.equal(scope.current(),undefined);
  assert.equal(scope.startRead(),undefined);
  assert.equal(scope.dispatch(start,2),undefined);
  finish({revision:3,data:"saved"});
  assert.equal(scope.startRead()!(start),false);
  const newer = {revision:3,data:"saved"};
  assert.equal(scope.startRead()!(newer),true);
  const next = scope.dispatch(newer,3)!;
  finish();
  assert.equal(scope.startRead(),undefined);
  next();
  assert.equal(scope.current(),undefined);
  assert.equal(scope.startRead()!(newer),true);
});

test("an intervening observation supersedes pending approvals, even at the same revision", () => {
  const scope = new EffectObservation<{revision:number}>();
  const old = scope.startRead()!;
  const current = {revision:6};
  assert.equal(scope.startRead()!(current),true);
  assert.equal(old({revision:5}),false);
  assert.equal(scope.current(),current);
  const refreshed = {...current};
  assert.equal(scope.startRead()!(refreshed),true);
  assert.equal(scope.dispatch(current,6),undefined);
  assert.equal(scope.dispatch(refreshed,5),undefined);
  assert.equal(scope.current(),refreshed);
  assert.equal(scope.startRead()!(undefined),false);
  assert.equal(scope.dispatch(refreshed,6),undefined);
});

test("a new version with matching cursor and size cannot prove the requested sequence or its author", async () => {
  const prior = {revision:4,ids:["a","b"],index:1,playing:false};
  const valid = (id: string) => id==="a" || id==="b";
  const signal = new AbortController().signal;
  const observed = {revision:6, ids:["a","a","b"],index:0,playing:true};
  const read = async () => observed;
  const change = {kind:"replace" as const,targets:["a","b","a"],active:true};
  const result = await inspectUnconfirmedChange(prior, read, valid, signal, change);
  assert.deepEqual(result,{sameVersion:false,active:true,total:3,position:1,sameOrder:false});
  assert.ok(!JSON.stringify(result).includes('"a"'));
  assert.equal((await inspectUnconfirmedChange(prior, read, valid, signal,
    {...change,targets:observed.ids}))?.sameOrder,true);
  assert.equal((await inspectUnconfirmedChange(prior,read,valid,signal,
    {kind:"append",additions:["a"]}))?.sameOrder,false);
  assert.equal((await inspectUnconfirmedChange(prior,async()=>prior,valid,signal,
    {kind:"continue",active:true}))?.sameOrder,true);
  assert.equal(confirmsOrderedTransition(prior,4,observed,{...change,targets:observed.ids}),false);
});
