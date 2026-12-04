"use strict";
// Run with:  node scripts/test-recurrence.js   (from the backend folder). Exits with code 1 if a check fails.
const assert = require("assert");
const { nextDueDate } = require("../src/utils/recurrence");

const cases = [
  ["2026-12-04", "daily", "2026-12-04", "2026-12-05"],
  ["2026-12-04", "weekly", "2026-12-04", "2026-12-11"],
  ["2026-12-04", "weekdays", "2026-12-04", "2026-12-07"],
  ["2026-12-05", "weekdays", "2026-12-05", "2026-12-07"],
  ["2026-01-31", "monthly", "2026-01-31", "2026-02-28"],
  ["2026-12-31", "monthly", "2026-12-31", "2027-01-31"],
  ["2026-11-27", "daily", "2026-12-04", "2026-12-04"],
  ["2026-11-27", "weekly", "2026-12-04", "2026-12-04"],
  ["2026-12-04", "none", "2026-12-04", null],
  ["bad", "daily", "2026-12-04", null],
];
for (const [due, rule, today, want] of cases) {
  assert.strictEqual(nextDueDate(due, rule, today), want, `${due} ${rule}`);
}
console.log(`recurrence: ${cases.length} checks passed`);
