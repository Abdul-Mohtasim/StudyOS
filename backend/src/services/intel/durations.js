"use strict";

/* Task duration learning. Measured time = focus sessions that were started for that task (FocusSession.task). Only finished tasks with
   at least 5 measured minutes and an estimate count. ratio = measured / estimated. Outliers are removed with Tukey's rule (1.5 x IQR) and the
   MEDIAN ratio is used. A subject needs 3 tasks, else the overall ratio (3 tasks) is used. A change under 15% is ignored. Estimated and
   measured time are always shown separately. */
const { median, clamp } = require("./features");
const round5 = (m) => Math.round(m / 5) * 5;
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y), i = (s.length - 1) * p, lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
function trimmed(ratios) {
  if (ratios.length < 5) return ratios;
  const a = q(ratios, 0.25), b = q(ratios, 0.75), k = 1.5 * (b - a);
  return ratios.filter((r) => r >= a - k && r <= b + k);
}
function learnDurations(sessions, tasks) {
  const measured = new Map();
  for (const s of sessions) if (s.task) measured.set(s.task, (measured.get(s.task) || 0) + s.m);
  const rows = [];
  for (const t of tasks) if (t.done && measured.get(t.id) >= 5 && t.duration >= 5) rows.push({ subject: t.subject.toLowerCase(), est: t.duration, act: measured.get(t.id), ratio: clamp(measured.get(t.id) / t.duration, 0.2, 5) });
  const summary = (list) => { const r = trimmed(list.map((x) => x.ratio)); return list.length >= 3 && r.length ? { ratio: Math.round(clamp(median(r), 0.4, 3) * 100) / 100, n: r.length, used: list.length } : null; };
  const overall = summary(rows), by = new Map();
  for (const k of new Set(rows.map((r) => r.subject))) { const s = summary(rows.filter((r) => r.subject === k)); if (s) by.set(k, s); }
  function adjust(t) {
    const m = (t.subject && by.get(t.subject.toLowerCase())) || overall;
    if (!m || Math.abs(m.ratio - 1) < 0.15) return null;
    const minutes = clamp(round5(t.duration * m.ratio), 5, 480);
    return minutes === t.duration ? null : { minutes, ratio: m.ratio, n: m.n, basis: `Measured: your finished ${by.get((t.subject || "").toLowerCase()) ? t.subject : "tasks"} took about ${m.ratio}x the estimate (${m.n} tasks).` };
  }
  return { overall, bySubject: Object.fromEntries(by), samples: rows.length, adjust, note: rows.length < 3 ? "Link focus sessions to tasks (start a session from a task) and finish 3 tasks to see realistic durations." : "" };
}
module.exports = { learnDurations };
