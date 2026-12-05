"use strict";

/* Subject intelligence. Only what was recorded: focus minutes with a subject, finished tasks, open tasks, exam dates.
   It never says anything about difficulty or ability. A subject is "getting little attention" only when the numbers show it. */
const { clamp } = require("./features");

function subjectStats(f, exams = []) {
  const total7 = f.subjects.reduce((a, s) => a + s.min7, 0);
  const examDays = new Map(exams.map((e) => [e.key, e.days]));
  const list = f.subjects.map((s) => {
    const share7 = total7 > 0 ? s.min7 / total7 : null;
    let trend = null;                                   // only when both weeks have enough minutes to compare
    if (s.prev7 >= 30 && s.min7 >= 30) { const pct = Math.round(((s.min7 - s.prev7) / s.prev7) * 100); if (Math.abs(pct) >= 20) trend = { pct, period: "this week vs last week" }; }
    return { name: s.name, minutes7: s.min7, minutes30: s.min30, share7: share7 === null ? null : Math.round(share7 * 100), sessions30: s.sessions30, tasksDone30: s.tasksDone30, openTasks: s.open, nextDue: s.nextDue, lastStudiedDaysAgo: s.last, examInDays: examDays.has(s.name.toLowerCase()) ? examDays.get(s.name.toLowerCase()) : null, trend };
  }).sort((a, b) => b.minutes30 - a.minutes30);
  return list;
}

// Subjects that need attention: a subject that has open tasks or an exam soon, and got clearly less time than the others this week.
function attentionGaps(list) {
  const studied = list.filter((s) => s.minutes30 >= 30);
  if (studied.length < 2) return [];                                     // need at least two subjects to compare
  const avg = studied.reduce((a, s) => a + s.minutes7, 0) / studied.length;
  const out = [];
  for (const s of list) {
    const needs = s.openTasks > 0 || (s.examInDays !== null && s.examInDays >= 0 && s.examInDays <= 21);
    if (!needs) continue;
    const quiet = s.lastStudiedDaysAgo !== null && s.lastStudiedDaysAgo >= 7;
    const low = avg >= 40 && s.minutes7 <= avg * 0.25;
    if (!quiet && !low) continue;
    out.push({ name: s.name, minutes7: s.minutes7, avg7: Math.round(avg), lastStudiedDaysAgo: s.lastStudiedDaysAgo, openTasks: s.openTasks, examInDays: s.examInDays, reason: quiet ? `Last studied ${s.lastStudiedDaysAgo} days ago` : `${s.minutes7} min this week, others averaged ${Math.round(avg)} min`, urgency: clamp((s.examInDays !== null && s.examInDays <= 14 ? 2 : 0) + (quiet ? 1 : 0) + Math.min(2, s.openTasks / 3), 0, 5) });
  }
  return out.sort((a, b) => b.urgency - a.urgency).slice(0, 3);
}

module.exports = { subjectStats, attentionGaps };
