"use strict";

/* Study insights. Every insight carries its period and the numbers behind it, and is marked a fact (counted from records) or an estimate.
   Nothing is shown unless the sample is big enough: percentages need at least an hour in the earlier week, "usual hours" need 8 sessions. */
const { dowOf } = require("./features");

const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 || h === 24 ? "AM" : "PM"}`;
const DOW = ["Sundays", "Mondays", "Tuesdays", "Wednesdays", "Thursdays", "Fridays", "Saturdays"];
const hm = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + " min" : ""}`.trim() : `${m} min`);

function buildInsights(f, sessions, gaps) {
  const out = [];
  const a = f.last7, b = f.prev7;
  if (b.minutes >= 60 && a.sessions >= 2) {
    const pct = Math.round(((a.minutes - b.minutes) / b.minutes) * 100);
    if (Math.abs(pct) >= 10) out.push({ id: "week_change", kind: "fact", text: `You studied ${Math.abs(pct)}% ${pct > 0 ? "more" : "less"} this week than last week.`, period: "last 7 days vs the 7 days before", data: { pct, thisWeekMin: a.minutes, lastWeekMin: b.minutes }, how: `${hm(a.minutes)} compared with ${hm(b.minutes)} of recorded focus time (a ${Math.abs(pct)}% difference).` });
    else out.push({ id: "week_steady", kind: "fact", text: "Your study time is steady compared with last week.", period: "last 7 days vs the 7 days before", data: { thisWeekMin: a.minutes, lastWeekMin: b.minutes }, how: `${hm(a.minutes)} vs ${hm(b.minutes)}.` });
  }
  if (a.tasksDone >= 1) out.push({ id: "tasks_week", kind: "fact", text: `You finished ${a.tasksDone} task${a.tasksDone === 1 ? "" : "s"} this week.`, period: "last 7 days", data: { tasksDone: a.tasksDone }, how: "Counted from tasks you ticked off." });
  if (f.sessions60 >= 8) {
    const total = f.hourMin.reduce((x, y) => x + y, 0);
    let best = 0, at = 0;
    let bestKey = -1;
    for (let h = 0; h <= 21; h += 1) { const v = f.hourMin[h] + f.hourMin[h + 1] + f.hourMin[h + 2], key = v + f.hourMin[h + 1] / 1000; if (key > bestKey) { bestKey = key; best = v; at = h; } }
    if (total > 0 && best / total >= 0.35) out.push({ id: "active_hours", kind: "fact", text: `Most of your study starts between ${hourLabel(at)} and ${hourLabel(at + 3)}.`, period: "last 60 days", data: { sharePct: Math.round((best / total) * 100), sessions: f.sessions60 }, how: `${Math.round((best / total) * 100)}% of your focus minutes began in that 3-hour window.` });
  }
  if (f.last30.days >= 14) {
    const best = f.dowMin.reduce((m, v, i) => (v > f.dowMin[m] ? i : m), 0), total = f.dowMin.reduce((x, y) => x + y, 0);
    if (total > 0 && f.dowMin[best] / total >= 0.22) out.push({ id: "best_day", kind: "fact", text: `${DOW[best]} are your most productive study days.`, period: "last 60 days", data: { sharePct: Math.round((f.dowMin[best] / total) * 100) }, how: `${Math.round((f.dowMin[best] / total) * 100)}% of your focus minutes were on ${DOW[best]}.` });
  }
  const r14 = sessions.filter((s) => s.t >= f.now - 14 * 864e5), p14 = sessions.filter((s) => s.t < f.now - 14 * 864e5 && s.t >= f.now - 28 * 864e5);
  if (r14.length >= 3 && p14.length >= 3) {
    const avg = (l) => l.reduce((x, y) => x + y.m, 0) / l.length, d = Math.round(avg(r14) - avg(p14));
    if (Math.abs(d) >= 5) out.push({ id: "session_len", kind: "fact", text: `Your average focus session ${d > 0 ? "grew" : "got shorter"} by ${Math.abs(d)} minutes.`, period: "last 14 days vs the 14 before", data: { now: Math.round(avg(r14)), before: Math.round(avg(p14)) }, how: `${Math.round(avg(r14))} min on average, from ${r14.length} sessions, vs ${Math.round(avg(p14))} min from ${p14.length} sessions.` });
  }
  if (f.streak >= 3) out.push({ id: "streak", kind: "fact", text: `You have studied ${f.streak} days in a row.`, period: "consecutive days up to today", data: { streak: f.streak }, how: "A day counts when it has a focus session or a finished task (Streak Freeze days count too)." });
  if (gaps.length) { const g = gaps[0]; out.push({ id: `subject_gap:${g.name}`, kind: "fact", text: `${g.name} got less time than your other subjects.`, period: "last 7 days", data: { minutes7: g.minutes7, avg7: g.avg7 }, how: g.reason + "." }); }
  return out;
}
module.exports = { buildInsights, hourLabel };
