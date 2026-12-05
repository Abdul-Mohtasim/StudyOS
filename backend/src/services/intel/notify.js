"use strict";

/* Notification intelligence. It decides WHETHER a reminder may be sent now. It never sends by itself.
   Rules: only if the student turned reminders on; each category can be switched off; quiet hours (in the student's own time) are respected;
   at most 2 a day and 3 hours apart; the same reminder is never repeated (a key is remembered for 2 days, weekly summaries for 6);
   silence is never read as laziness or lack of motivation, and the wording is always gentle. */
const { dayOf, minuteOfDay, dayDiff, dowOf, hourOf } = require("./features");

const DEFAULTS = { enabled: false, deadline: true, exam: true, study: false, weekly: true, cards: false, comeback: false, quietStart: 22 * 60, quietEnd: 7 * 60 };
const DAILY_MAX = 2, GAP_MS = 3 * 3600 * 1000;
const ORDER = { deadline: 0, exam: 1, cards: 2, study: 3, comeback: 4, weekly: 5 };

function inQuiet(minute, start, end) { return start === end ? false : start < end ? minute >= start && minute < end : minute >= start || minute < end; }

function candidates(f, exams, plan, now, tz, extra = {}) {
  const out = [];
  for (const t of f.openTasks) if (t.due) { const d = dayDiff(f.today, t.due); if (d === 0 || d === 1) out.push({ cat: "deadline", key: `deadline:${t.id}:${t.due}`, title: d === 0 ? "A task is due today" : "A task is due tomorrow", body: `"${t.title}" is due ${d === 0 ? "today" : "tomorrow"}. A short session could help.` }); }
  for (const e of exams) if ([7, 3, 1].includes(e.daysLeft)) out.push({ cat: "exam", key: `exam:${e.subject.toLowerCase()}:${e.date}:${e.daysLeft}`, title: `${e.subject} exam in ${e.daysLeft} day${e.daysLeft === 1 ? "" : "s"}`, body: `A revision target of about ${e.dailyTarget} minutes today fits your plan.` });
  const hour = hourOf(now, tz);
  if (plan && plan.basis === "learned" && f.sessions60 >= 8 && f.last7.days >= 3) {
    const startH = Math.floor(parseInt(plan.blocks && plan.blocks[0] ? plan.blocks[0].start.slice(0, 2) : "0", 10));
    const todayMin = f.dailyMinutes.get(f.today) || 0;
    if (plan.blocks && plan.blocks.length && hour === startH - 1 && todayMin === 0) out.push({ cat: "study", key: `study:${f.today}`, title: "Your usual study time is coming up", body: "Whenever you are ready, your plan for today is waiting." });
  }
  if (dowOf(now, tz) === 0 && hour >= 18 && hour < 21 && (f.last7.minutes > 0 || f.last7.tasksDone > 0)) out.push({ cat: "weekly", key: `weekly:${f.today}`, title: "Your week in StudyOS", body: `${f.last7.minutes} min of focus and ${f.last7.tasksDone} task${f.last7.tasksDone === 1 ? "" : "s"} finished in the last 7 days.` });
  if (extra.cardsDue >= 10 && hour >= 9 && hour < 20) out.push({ cat: "cards", key: `cards:${f.today}`, title: "Flashcards are ready to review", body: `${extra.cardsDue} cards are due. About ${Math.ceil(extra.cardsDue / 4)} minutes clears them.` });
  if (f.hadHistory && f.idleDays !== null && f.idleDays >= 5 && hour >= 10 && hour < 19) out.push({ cat: "comeback", key: `comeback:${f.idleDays >= 14 ? "w" + Math.floor(f.idleDays / 7) : "d"}:${f.today.slice(0, 7)}`, title: "Ready when you are", body: "A short, calm session is a good way back in. No pressure." });
  return out;
}

// sent: [{ key, at }] (the reminders already sent). Returns { send: [one reminder] | [], skipped: reason }.
function planNudges({ now, tz, prefs, cands, sent }) {
  const p = { ...DEFAULTS, ...(prefs || {}) };
  if (!p.enabled) return { send: [], skipped: "reminders are off" };
  const minute = minuteOfDay(now, tz);
  if (inQuiet(minute, p.quietStart, p.quietEnd)) return { send: [], skipped: "quiet hours" };
  const recent = (sent || []).filter((s) => now - new Date(s.at).getTime() < 24 * 3600 * 1000);
  if (recent.length >= DAILY_MAX) return { send: [], skipped: "daily limit reached" };
  if (recent.some((s) => now - new Date(s.at).getTime() < GAP_MS)) return { send: [], skipped: "too soon after the last reminder" };
  const seen = new Set((sent || []).filter((s) => now - new Date(s.at).getTime() < (String(s.key).startsWith("weekly:") ? 6 : 2) * 864e5).map((s) => s.key));
  const ok = cands.filter((c) => p[c.cat] !== false && !seen.has(c.key)).sort((a, b) => ORDER[a.cat] - ORDER[b.cat]);
  return ok.length ? { send: [ok[0]], skipped: "" } : { send: [], skipped: "nothing new to say" };
}
module.exports = { candidates, planNudges, inQuiet, DEFAULTS, DAILY_MAX, GAP_MS };
