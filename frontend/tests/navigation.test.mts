import { test } from "node:test";
import assert from "node:assert/strict";
import { hashForPage, pageFromHash } from "../src/navigation.ts";

test("landing and planner are separate hash views", () => {
  assert.equal(pageFromHash(""), "landing");
  assert.equal(pageFromHash("#overview"), "landing");
  assert.equal(pageFromHash("#planner"), "planner");
  assert.equal(hashForPage("landing"), "#overview");
  assert.equal(hashForPage("planner"), "#planner");
});
