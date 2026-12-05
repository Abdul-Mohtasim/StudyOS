"use strict";

/* Explainable Study Score. The headline number is exactly services/studyScore.js scoreFrom() (the same one the public LinkedIn page shows),
   so there is one score in the product. This module adds the WHY: every component with its points, the change since the 30 days before,
   and notes about caps and missing data. It measures study habits only. Nothing here judges ability, and a low score never lowers a reward. */
const { scoreFrom } = require("../studyScore");

function parts(w) {
  return { focusMinutes: Math.round(w.cappedMinutes), tasksDone: w.tasksDone, activeDays: w.days, dated: w.dated, onTime: w.onTime };
}
function components(p) {
  const useOnTime = p.dated >= 3;
  const list = [
    { key: "focus", label: "Focus time", points: Math.min(40, (p.focusMinutes / 60) * 2), max: 40, detail: `${Math.round(p.focusMinutes / 6) / 10} h counted (20 h gives full marks)` },
    { key: "tasks", label: "Finished tasks", points: Math.min(30, p.tasksDone * 1.5), max: 30, detail: `${p.tasksDone} finished (20 gives full marks)` },
    { key: "days", label: "Study days", points: Math.min(20, p.activeDays * (20 / 30)), max: 20, detail: `${p.activeDays} of 30 days with a session or a finished task` },
  ];
  list.push(useOnTime
    ? { key: "ontime", label: "Tasks done on time", points: 10 * (p.onTime / p.dated), max: 10, detail: `${p.onTime} of ${p.dated} tasks with a due date were done by it` }
    : { key: "ontime", label: "Tasks done on time", points: 0, max: 0, detail: "Not counted yet: needs 3 finished tasks that have a due date" });
  return list.map((c) => ({ ...c, points: Math.round(c.points * 10) / 10 }));
}

function explainScore(f) {
  const p = parts(f.last30), cur = scoreFrom(p), cmp = components(p);
  const hasPrev = f.prev30.sessions + f.prev30.tasksDone > 0;
  const prevP = parts(f.prev30), prev = hasPrev ? scoreFrom(prevP) : null;
  let trend = null, changes = [];
  if (prev) {
    const delta = cur.score - prev.score;
    trend = { delta, direction: delta >= 3 ? "up" : delta <= -3 ? "down" : "flat", previous: prev.score };
    const before = components(prevP);
    changes = cmp.map((c, i) => ({ key: c.key, label: c.label, delta: Math.round((c.points - before[i].points) * 10) / 10 })).filter((c) => Math.abs(c.delta) >= 1).sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta)).slice(0, 2);
  }
  const notes = [];
  if (f.last30.minutes > f.last30.cappedMinutes + 1) notes.push("Days over 4 hours of focus count as 4 hours, so one very long day cannot lift the score by itself.");
  if (f.last30.sessions + f.last30.tasksDone === 0) notes.push("No activity in the last 30 days yet. The score starts moving as soon as you study or finish a task.");
  notes.push("Breaks and rest days are not penalised: the score never goes below what you earned, and only counts what you recorded.");
  const headline = changes.length && trend ? `${trend.delta === 0 ? "Unchanged" : trend.delta > 0 ? "Up " + trend.delta : "Down " + Math.abs(trend.delta)} points, mostly because of ${changes.map((c) => `${c.label.toLowerCase()} (${c.delta > 0 ? "+" : ""}${c.delta})`).join(" and ")}.` : null;
  return { score: cur.score, level: cur.level, windowDays: 30, components: cmp, trend, headline, notes, onTimePct: cur.onTimePct };
}

module.exports = { explainScore };
