"use strict";

/* Assessment history. Scores become percentages of the maximum. A trend needs 3 scores over at least 14 days; one low score is never
   called a weakness. Nothing here predicts a future mark. */
const { isDay, dayDiff, clamp } = require("./features");

function cleanGrades(rows) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    const score = Number(r && r.score), max = Number(r && r.maxScore), subject = String((r && r.subject) || "").trim().slice(0, 100);
    if (!subject || !Number.isFinite(score) || !Number.isFinite(max) || max <= 0 || score < 0 || !isDay(r.date)) continue;
    out.push({ subject, type: r.type || "other", pct: clamp((score / max) * 100, 0, 100), date: r.date });
  }
  return out;
}
function gradeStats(rows) {
  const g = cleanGrades(rows), by = new Map();
  for (const x of g) { const k = x.subject.toLowerCase(); (by.get(k) || (by.set(k, { name: x.subject, rows: [] }), by.get(k))).rows.push(x); }
  const subjects = [];
  for (const [key, o] of by) {
    const r = o.rows.sort((a, b) => a.date.localeCompare(b.date)), n = r.length, last = r.slice(-5);
    const span = n > 1 ? dayDiff(r[0].date, r[n - 1].date) : 0;
    let change = null, direction = "unknown";
    if (n >= 3 && span >= 14) {
      const xs = r.map((q) => dayDiff(r[0].date, q.date)), mx = xs.reduce((a, b) => a + b, 0) / n, my = r.reduce((a, q) => a + q.pct, 0) / n;
      const den = xs.reduce((a, x) => a + (x - mx) * (x - mx), 0);
      const slope = den > 0 ? xs.reduce((a, x, i) => a + (x - mx) * (r[i].pct - my), 0) / den : 0;
      change = Math.round(slope * span);
      direction = change >= 5 ? "improving" : change <= -5 ? "declining" : "steady";
    }
    subjects.push({ key, name: o.name, n, latest: Math.round(r[n - 1].pct), avgLast: Math.round(last.reduce((a, q) => a + q.pct, 0) / last.length), change, direction, spanDays: span, confidence: n >= 6 ? "medium" : "low", lastDate: r[n - 1].date });
  }
  subjects.sort((a, b) => a.name.localeCompare(b.name));
  return { subjects, by: new Map(subjects.map((s) => [s.key, s])), count: g.length, basis: "measured", note: n3(g.length) };
}
const n3 = (n) => (n === 0 ? "No scores recorded yet." : n < 3 ? "Only a few scores are recorded, so no trend is shown." : "");
module.exports = { cleanGrades, gradeStats };
