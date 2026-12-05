"use strict";

/* Study plan for one day. A plan is a PROPOSAL: it is never saved to the planner or the tasks by the server. The student accepts, rejects
   or changes it. It places the top-ranked tasks, in order, inside the student's own usual study hours, with breaks, and never overlaps.
   Usual hours: the best 3-hour window of the hours they STARTED sessions in the last 60 days (needs 8 sessions), else a default evening window. */
const { clamp, minuteOfDay } = require("./features");
const { focusSuggestion } = require("./focus");

const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const END_LIMIT = 22 * 60 + 30;                       // never plan past 22:30

function preferredWindow(f) {
  const total = f.hourMin.reduce((a, b) => a + b, 0);
  if (f.sessions60 < 8 || total <= 0) return { start: 17 * 60, basis: "default", label: "an evening window (not enough sessions to learn your hours yet)" };
  let best = 0, at = 17;
  let bestKey = -1;
  for (let h = 5; h <= 20; h += 1) { const v = f.hourMin[h] + f.hourMin[h + 1] + f.hourMin[h + 2], key = v + f.hourMin[h + 1] / 1000; if (key > bestKey) { bestKey = key; best = v; at = h; } }
  return { start: at * 60, basis: "learned", label: `${hhmm(at * 60)} to ${hhmm((at + 3) * 60)}, where ${Math.round((best / total) * 100)}% of your study starts` };
}

function buildPlan({ f, sessions, ranked, exams, capacity, now, tz, goalMin, day, strategy = "deadline", quietStart = null, cardsDue = 0 }) {
  const win = preferredWindow(f);
  const typ = focusSuggestion(sessions, now, "");
  const chunk = clamp(Math.round((typ.minutes ? typ.minutes * 1.5 : 40) * (strategy === "balanced" ? 0.75 : 1)), 15, 60);   // longest block of one task
  const endLimit = quietStart !== null && quietStart > win.start + 60 ? Math.min(END_LIMIT, quietStart - 15) : END_LIMIT;
  const budget = Math.min(capacity.minutes, 360);
  let cursor = win.start;
  const isToday = day === f.today;
  if (isToday) { const nowMin = minuteOfDay(now, tz); if (nowMin + 5 > cursor) cursor = Math.ceil((nowMin + 5) / 5) * 5; }
  const blocks = [], left = [];
  let planned = 0, n = 0;
  const examDays = new Map(exams.map((e) => [e.subject.toLowerCase(), e.daysLeft]));
  const work = [];
  for (const t of ranked.slice(0, 12)) if (t.dueIn === null || t.dueIn <= 14) work.push({ title: t.title, subject: t.subject, taskId: t.id, minutes: t.minutes, why: t.why });
  for (const e of exams.filter((x) => x.daysLeft <= 14 && x.studiedLast7 < x.dailyTarget * 2 && !ranked.some((t) => t.subject.toLowerCase() === x.subject.toLowerCase() && t.dueIn !== null && t.dueIn <= 1))) work.push({ title: `Revise ${e.subject}`, subject: e.subject, taskId: null, minutes: e.dailyTarget, why: [`${e.subject} exam in ${e.daysLeft} day${e.daysLeft === 1 ? "" : "s"}`] });
  if (strategy === "balanced") {                      // alternative: take turns between subjects so no subject is left for the end
    const g = new Map(); for (const w of work) { const k = (w.subject || "").toLowerCase(); (g.get(k) || (g.set(k, []), g.get(k))).push(w); }
    const q = [...g.values()], mix = []; while (q.some((x) => x.length)) for (const x of q) if (x.length) mix.push(x.shift());
    work.length = 0; work.push(...mix);
  }
  if (cardsDue >= 10) work.unshift({ title: "Review due flashcards", subject: "", taskId: null, minutes: Math.min(15, Math.ceil(cardsDue / 4)), why: [`${cardsDue} flashcards are due`], kind: "cards" });
  for (const w of work) {
    let rem = w.minutes;
    while (rem > 0) {
      const len = Math.min(rem, chunk);
      const brk = blocks.length ? (n % 3 === 0 ? 15 : (blocks[blocks.length - 1].minutes < 45 ? 5 : 10)) : 0;
      const start = cursor + brk;
      if (planned + len > budget || start + len > endLimit) { left.push(w.title); rem = 0; break; }
      blocks.push({ start: hhmm(start), end: hhmm(start + len), minutes: len, title: w.title, subject: w.subject, taskId: w.taskId, kind: w.kind || (w.taskId ? "task" : "revision"), reason: w.why.join("; ") + (rem > chunk ? " (split so no block is longer than usual)" : "") });
      cursor = start + len; planned += len; rem -= len; n += 1;
    }
  }
  const warnings = [];
  if (left.length) warnings.push(`Not everything fits: ${[...new Set(left)].slice(0, 3).join(", ")} ${left.length > 1 ? "were" : "was"} left out so the day stays realistic.`);
  return { day, strategy, basis: win.basis, window: win.label, capacityMinutes: capacity.minutes, plannedMinutes: planned, blocks, warnings, examDays: Object.fromEntries(examDays) };
}
module.exports = { buildPlan, preferredWindow, hhmm };
