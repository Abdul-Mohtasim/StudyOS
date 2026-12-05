"use strict";

/* Exam preparation. Uses the exam dates the student saved, their open tasks for that subject, and what they really study.
   It estimates whether the plan looks sufficient; it never predicts a grade and says so when there is too little data. */
const { dayDiff, clamp } = require("./features");

function examPlans(f, exams, goalMin) {
  const upcoming = exams.map((e) => ({ ...e, days: dayDiff(f.today, e.date) })).filter((e) => e.days >= 0 && e.days <= 120).sort((a, b) => a.days - b.days);
  const near = upcoming.filter((e) => e.days <= 21).length || 1;
  const typical = f.typicalDayMinutes !== null && f.typicalDayMinutes !== undefined ? f.typicalDayMinutes : Math.max(1, Number(goalMin) || 60);
  const enough = f.last30.days >= 5;
  return upcoming.map((e) => {
    const key = e.subject.toLowerCase();
    const s = f.subjects.find((x) => x.name.toLowerCase() === key);
    const remaining = s ? s.openMin : 0;
    const share = typical / near;                                            // an equal share of a normal day among the exams that are close
    const needPerDay = e.days === 0 ? remaining : Math.ceil(remaining / Math.max(1, e.days));
    const target = clamp(Math.round(Math.max(remaining > 0 ? needPerDay : share, 20) / 5) * 5, 20, 120);
    let status = "unknown", note = "Not enough study history to judge your plan yet. The target below is based on the days left.";
    if (enough) {
      if (remaining > 0) { status = needPerDay <= share * 1.15 ? "on_track" : "tight"; note = status === "on_track" ? `Your open ${e.subject} tasks (${remaining} min) fit into about ${Math.round(share)} min a day.` : `Your open ${e.subject} tasks need about ${needPerDay} min a day, more than the ~${Math.round(share)} min you can usually give it.`; }
      else { status = "no_tasks"; note = `No open ${e.subject} tasks are recorded, so the target is an even share of your usual study day.`; }
    }
    return { subject: e.subject, date: e.date, daysLeft: e.days, openTaskMinutes: remaining, openTasks: s ? s.open : 0, studiedLast7: s ? s.min7 : 0, dailyTarget: target, status, note, estimate: true };
  });
}
module.exports = { examPlans };
