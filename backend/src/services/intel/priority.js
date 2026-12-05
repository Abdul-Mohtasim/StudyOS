"use strict";

/* Task prioritisation: a fixed, explainable formula (no randomness, no learning). It only ADVISES: nothing here edits a task.
     priority = 100 * (0.42 urgency + 0.22 importance + 0.20 exam + 0.10 subject balance + 0.06 quick win)
   urgency   overdue 1.00..1.20 (+0.04 per day), due today .95, tomorrow .80, then .65 .55 .45 .35 .30 .25 (7 days), later .15, no date .15
   importance  the student's own priority: high .9, medium .5, low .2
   exam      same subject has an exam within 14 days: (15 - days) / 15 * 0.8
   balance   the subject is getting little attention (see subjects.js): 0.5
   quick win a task of 25 minutes or less that is due today or tomorrow: 0.3 */
const { dayDiff, addDays, median, clamp } = require("./features");

const URG = [0.95, 0.8, 0.65, 0.55, 0.45, 0.35, 0.3, 0.25];
const IMP = { high: 0.9, medium: 0.5, low: 0.2 };

// How many minutes a day can reasonably hold: what the student really does on an active day (median of the last 30 days, needs 5 days),
// plus a quarter, or their daily goal when there is not enough history. Never below 30 or above 360.
function dailyCapacity(f, goalMin) {
  const base = f.typicalDayMinutes !== null && f.typicalDayMinutes !== undefined ? f.typicalDayMinutes : Math.max(1, Number(goalMin) || 60);
  return { minutes: clamp(Math.round((base * 1.25) / 5) * 5, 30, 360), basis: f.typicalDayMinutes !== null && f.typicalDayMinutes !== undefined ? "your usual study day" : "your daily goal" };
}

function rankTasks(f, { exams = [], gaps = [] } = {}) {
  const examBy = new Map(exams.map((e) => [e.key, e.days]));
  const gapSet = new Set(gaps.map((g) => g.name.toLowerCase()));
  const out = f.openTasks.map((t) => {
    const dueIn = t.due ? dayDiff(f.today, t.due) : null;
    const urgency = dueIn === null ? 0.15 : dueIn < 0 ? Math.min(1.2, 1 + -dueIn * 0.04) : dueIn <= 7 ? URG[dueIn] : 0.15;
    const imp = IMP[t.priority] || 0.5;
    const ex = t.subject && examBy.has(t.subject.toLowerCase()) ? examBy.get(t.subject.toLowerCase()) : null;
    const exam = ex !== null && ex >= 0 && ex <= 14 ? ((15 - ex) / 15) * 0.8 : 0;
    const bal = t.subject && gapSet.has(t.subject.toLowerCase()) ? 0.5 : 0;
    const quick = t.duration <= 25 && dueIn !== null && dueIn >= 0 && dueIn <= 1 ? 0.3 : 0;
    const score = Math.round(clamp(100 * (0.42 * urgency + 0.22 * imp + 0.2 * exam + 0.1 * bal + 0.06 * quick), 0, 100));
    const why = [];
    if (dueIn !== null && dueIn < 0) why.push(`${-dueIn} day${-dueIn === 1 ? "" : "s"} overdue`); else if (dueIn === 0) why.push("due today"); else if (dueIn === 1) why.push("due tomorrow"); else if (dueIn !== null && dueIn <= 7) why.push(`due in ${dueIn} days`);
    if (t.priority === "high") why.push("you marked it high priority");
    if (exam > 0) why.push(`${t.subject} exam in ${ex} day${ex === 1 ? "" : "s"}`);
    if (bal) why.push(`${t.subject} has had little attention this week`);
    if (quick) why.push("a quick one");
    return { id: t.id, title: t.title, subject: t.subject, due: t.due, dueIn, minutes: t.duration, estMinutes: t.est || t.duration, adjusted: !!t.adjusted, adjustNote: t.adjustNote || "", priority: t.priority, score, why: why.length ? why : ["no deadline set"], madeAt: t.madeAt || 0 };
  });
  return out.sort((a, b) => b.score - a.score || (a.due || "9999").localeCompare(b.due || "9999") || a.madeAt - b.madeAt);
}

// Suggestions the student can accept or reject. Moving a task is only a PROPOSAL: the app asks first and the server never moves it by itself.
function taskSuggestions(f, ranked, cap) {
  const out = [];
  if (ranked.length) { const t = ranked[0]; out.push({ key: `first:${t.id}`, kind: "first_task", title: `Start with "${t.title}"`, body: `It ranks first because it is ${t.why.join(", ")}.`, task: { id: t.id, title: t.title, minutes: t.minutes, subject: t.subject }, why: "Ranked by deadline, your priority, exams and subject balance." }); }
  const soon = ranked.filter((t) => t.dueIn !== null && t.dueIn >= 0 && t.dueIn <= 1);
  if (soon.length >= 2) out.push({ key: `due_soon:${f.today}`, kind: "due_soon", title: `${soon.length} tasks are due today or tomorrow`, body: soon.slice(0, 3).map((t) => t.title).join(", "), why: "Counted from your tasks' due dates." });
  const late = ranked.filter((t) => t.dueIn !== null && t.dueIn < 0);
  if (late.length) out.push({ key: `overdue:${f.today}`, kind: "overdue", title: `${late.length} overdue task${late.length === 1 ? "" : "s"}`, body: `Oldest: "${late[late.length - 1].title}". Finish it, or move its due date if it no longer fits.`, why: "Tasks whose due date has passed." });
  const todays = ranked.filter((t) => t.dueIn !== null && t.dueIn <= 0);
  const load = todays.reduce((a, t) => a + t.minutes, 0);
  if (load > cap.minutes && todays.length >= 2) {
    const movable = todays.filter((t) => t.dueIn === 0 && t.priority !== "high").sort((a, b) => a.score - b.score);
    const loadOn = (day) => ranked.filter((t) => t.due === day).reduce((a, t) => a + t.minutes, 0);
    const m = movable[0];
    let to = null;
    if (m) for (let i = 1; i <= 5; i += 1) { const d = addDays(f.today, i); if (loadOn(d) + m.minutes <= cap.minutes * 0.8) { to = d; break; } }
    out.push({ key: `overload:${f.today}`, kind: "overload", title: `About ${load} min of tasks are due today`, body: `You usually manage about ${cap.minutes} min a day (${cap.basis}).${m && to ? ` Would you like to move "${m.title}" to ${to}?` : " Consider moving a lower-priority task."}`, move: m && to ? { taskId: m.id, title: m.title, from: m.due, to } : null, why: "Today's estimated task minutes compared with your usual study day." });
  }
  return out;
}

module.exports = { dailyCapacity, rankTasks, taskSuggestions };
