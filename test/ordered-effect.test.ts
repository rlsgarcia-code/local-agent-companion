import test from "node:test";
import assert from "node:assert/strict";
import { confirmsOrderedChange } from "../packages/agent-core/src/ordered-effect";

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
