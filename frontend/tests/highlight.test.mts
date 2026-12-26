import { test } from "node:test";
import assert from "node:assert/strict";
import { isHighlighted } from "../src/highlight.ts";

// Regression: a grouped timeline row [start, end] must highlight every
// checkpoint in the range on the map, not only its first checkpoint.
test("grouped highlight covers entire range", () => {
  const hl: [number, number] = [2, 5];
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5, 6].map((i) => isHighlighted(hl, i)),
    [false, false, true, true, true, true, false],
  );
  assert.equal(isHighlighted(null, 3), false);
  assert.equal(isHighlighted([3, 3], 3), true);
});
