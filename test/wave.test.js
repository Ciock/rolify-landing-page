import test from "node:test";
import assert from "node:assert/strict";
import { levelToEdge, mixEdges, waveLeft, waveLine, REACH_LEFT, REACH_RIGHT } from "../js/wave.js";

test("the curve is the one of the app's logo", () => {
  assert.equal(
    waveLine(100, 41),
    "M20.2 -8L41 0C67 10 67 38 45 50C31 58 31 66 41 76C49 84 54 92 56 100L58 108",
  );
});

test("the fill closes far to the left of the box", () => {
  assert.match(waveLeft(100, 41), /L-200 108L-200 -8Z$/);
});

test("level 0 is truly empty and 1 truly full", () => {
  assert.ok(levelToEdge(0, 300, 100) + REACH_RIGHT <= 0);
  assert.ok(levelToEdge(1, 300, 100) - REACH_LEFT >= 300);
});

test("a silent sound takes no room in the mix cover", () => {
  assert.deepEqual(mixEdges([false, false, false, false]), [-60, -60, -60, -60]);
  assert.deepEqual(mixEdges([false, true, false, false]), [-60, 160, 160, 160]);
  assert.deepEqual(mixEdges([false, true, false, true]), [-60, 52, 52, 160]);
  assert.deepEqual(mixEdges([true, true, true, true]), [26, 48, 70, 160]);
});
