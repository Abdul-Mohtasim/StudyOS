"use strict";
// Run with:  node scripts/test-score.js   (from the backend folder). Exits with code 1 if a check fails.
const assert = require("assert");
const { scoreFrom, levelFor } = require("../src/services/studyScore");

const cases = [
  ["nothing yet", { focusMinutes: 0, tasksDone: 0, activeDays: 0, dated: 0, onTime: 0 }, 0, "Getting started", null],
  ["full marks, all on time", { focusMinutes: 1200, tasksDone: 20, activeDays: 30, dated: 10, onTime: 10 }, 100, "Excellent", 100],
  ["full marks, no deadlines (scaled from 90)", { focusMinutes: 1200, tasksDone: 20, activeDays: 30, dated: 0, onTime: 0 }, 100, "Excellent", null],
  ["only 2 dated tasks are not counted", { focusMinutes: 600, tasksDone: 10, activeDays: 15, dated: 2, onTime: 0 }, 50, "Steady", null],
  ["half on time", { focusMinutes: 600, tasksDone: 10, activeDays: 15, dated: 4, onTime: 2 }, 50, "Steady", 50],
  ["caps at 100", { focusMinutes: 99999, tasksDone: 999, activeDays: 90, dated: 5, onTime: 5 }, 100, "Excellent", 100],
];
for (const [name, input, score, level, pct] of cases) {
  const r = scoreFrom(input);
  assert.strictEqual(r.score, score, `${name}: score ${r.score}, wanted ${score}`);
  assert.strictEqual(r.level, level, `${name}: level ${r.level}`);
  assert.strictEqual(r.onTimePct, pct, `${name}: onTimePct`);
}
assert.strictEqual(levelFor(19), "Getting started");
assert.strictEqual(levelFor(20), "Building");
assert.strictEqual(levelFor(60), "Strong");
console.log(`score: ${cases.length + 3} checks passed`);
