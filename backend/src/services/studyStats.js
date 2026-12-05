"use strict";

const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");

// The study numbers that friends' profiles, the league and the reward chests all read the same way.
const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

async function studyNumbers(id) {
  const [sessions, tasks] = await Promise.all([
    FocusSession.find({ student: id }).select("durationMinutes completedAt").sort({ completedAt: -1 }).limit(3000).lean(),
    Task.find({ student: id, completed: true, deletedAt: null }).select("completedAt").sort({ completedAt: -1 }).limit(3000).lean(),
  ]);
  const days = new Set();
  const minutesByDay = new Map();
  let totalMinutes = 0;
  for (const s of sessions) {
    if (!s.completedAt) continue;
    const key = dayKey(s.completedAt);
    days.add(key);
    minutesByDay.set(key, (minutesByDay.get(key) || 0) + (s.durationMinutes || 0));
    totalMinutes += s.durationMinutes || 0;
  }
  for (const t of tasks) if (t.completedAt) days.add(dayKey(t.completedAt));
  return { days, minutesByDay, totalMinutes, sessions: sessions.length, tasksDone: tasks.length };
}

function streakOf(days, protectedDays) {
  const all = new Set([...days, ...(protectedDays || [])]);
  const today = dayKey(Date.now());
  let cursor = all.has(today) ? Date.parse(today) : Date.parse(today) - DAY_MS;
  let streak = 0;
  while (all.has(dayKey(cursor))) {
    streak += 1;
    cursor -= DAY_MS;
  }
  return streak;
}

// The longest run of days in a row, ever (the app's badges use the better of the current and the best streak).
function bestStreakOf(days, protectedDays) {
  const all = [...new Set([...days, ...(protectedDays || [])])].filter((d) => typeof d === "string" && DAY_RE.test(d)).sort();
  let best = 0, run = 0, prev = null;
  for (const d of all) {
    const t = Date.parse(d);
    run = prev !== null && t - prev === DAY_MS ? run + 1 : 1;
    if (run > best) best = run;
    prev = t;
  }
  return best;
}

module.exports = { DAY_MS, dayKey, studyNumbers, streakOf, bestStreakOf };
