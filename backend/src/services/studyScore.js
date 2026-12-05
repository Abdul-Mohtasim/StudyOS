"use strict";

// Study Score: one number from 0 to 100 that sums up the last 30 days, worked out only from stored data.
//   Focus time        up to 40 points   (20 hours or more = full marks; a single day counts at most 4 hours)
//   Finished tasks    up to 30 points   (20 tasks or more = full marks)
//   Study days        up to 20 points   (days with a focus session or a finished task; 30 days = full marks)
//   On-time tasks     up to 10 points   (share of finished tasks with a due date that were done by that date;
//                                        counted only once there are 3 such tasks, otherwise those 10 points are left out
//                                        and the score is worked out from the other 90)
const Task = require("../models/Task");
const FocusSession = require("../models/FocusSession");

const WINDOW_DAYS = 30;
const DAILY_CAP_MIN = 240;
const LEVELS = [
  [80, "Excellent"],
  [60, "Strong"],
  [40, "Steady"],
  [20, "Building"],
  [0, "Getting started"],
];

const pad = (n) => String(n).padStart(2, "0");
// A moment's calendar day in the student's own time. tz = Date#getTimezoneOffset() of their phone (minutes, UTC minus local).
const dayKey = (date, tz) => {
  const d = new Date(new Date(date).getTime() - tz * 60000);
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
};

function levelFor(score) {
  return (LEVELS.find(([min]) => score >= min) || LEVELS[LEVELS.length - 1])[1];
}

// Pure maths, kept apart from the database so it can be tested on its own.
function scoreFrom({ focusMinutes, tasksDone, activeDays, dated, onTime }) {
  const focusPts = Math.min(40, (focusMinutes / 60) * 2);
  const taskPts = Math.min(30, tasksDone * 1.5);
  const dayPts = Math.min(20, activeDays * (20 / WINDOW_DAYS));
  const useOnTime = dated >= 3;
  const onTimePts = useOnTime ? 10 * (onTime / dated) : 0;
  const available = useOnTime ? 100 : 90;
  const earned = focusPts + taskPts + dayPts + onTimePts;
  const score = Math.max(0, Math.min(100, Math.round((earned / available) * 100)));
  return { score, level: levelFor(score), onTimePct: useOnTime ? Math.round((onTime / dated) * 100) : null };
}

async function computeStudyScore(studentId, tz = 0, now = Date.now()) {
  const zone = Number.isFinite(Number(tz)) ? Math.max(-840, Math.min(840, Math.round(Number(tz)))) : 0;
  const since = new Date(now - WINDOW_DAYS * 864e5);
  const [tasks, sessions] = await Promise.all([
    Task.find({ student: studentId, deletedAt: null, completed: true, completedAt: { $gte: since } })
      .select("dueDate completedAt").limit(3000).lean(),
    FocusSession.find({ student: studentId, completedAt: { $gte: since } })
      .select("durationMinutes completedAt").limit(5000).lean(),
  ]);
  const days = new Set();
  // A day counts at most 4 hours of focus (DAILY_CAP_MIN), so one unusually huge day cannot dominate the score.
  const perDay = new Map();
  for (const f of sessions) {
    const k = dayKey(f.completedAt, zone);
    perDay.set(k, (perDay.get(k) || 0) + (Number(f.durationMinutes) || 0));
    days.add(k);
  }
  let focusMinutes = 0;
  for (const m of perDay.values()) focusMinutes += Math.min(m, DAILY_CAP_MIN);
  let dated = 0, onTime = 0;
  for (const t of tasks) {
    const k = dayKey(t.completedAt, zone);
    days.add(k);
    if (typeof t.dueDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.dueDate)) {
      dated += 1;
      if (k <= t.dueDate) onTime += 1;
    }
  }
  const parts = { focusMinutes: Math.round(focusMinutes), tasksDone: tasks.length, activeDays: days.size, dated, onTime };
  const r = scoreFrom(parts);
  return {
    score: r.score,
    level: r.level,
    windowDays: WINDOW_DAYS,
    focusMinutes: parts.focusMinutes,
    tasksDone: parts.tasksDone,
    activeDays: parts.activeDays,
    onTimePct: r.onTimePct,
    datedTasks: dated,
    asOf: new Date(now).toISOString(),
  };
}

module.exports = { computeStudyScore, scoreFrom, levelFor, WINDOW_DAYS, DAILY_CAP_MIN };
