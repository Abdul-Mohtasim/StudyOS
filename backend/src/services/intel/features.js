"use strict";

/* StudyOS Intelligence: data validation and feature engineering (pure functions, no database).
   Raw rows -> cleaned rows -> measurable features. Everything else in services/intel/ reads these features only.
   tz is the phone's Date#getTimezoneOffset() in minutes (UTC minus local), the same convention as services/studyScore.js. */

const DAY = 864e5;
const SESSION_MAX = 180;          // minutes, same limit as the focus-session API
const DAILY_CAP_MIN = 240;        // for the Study Score: a day counts at most 4 hours, so one huge day cannot dominate

const pad = (n) => String(n).padStart(2, "0");
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const zone = (tz) => (Number.isFinite(Number(tz)) ? clamp(Math.round(Number(tz)), -840, 840) : 0);
const shifted = (ms, tz) => new Date(ms - zone(tz) * 60000);
const dayOf = (ms, tz) => { const d = shifted(ms, tz); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`; };
const hourOf = (ms, tz) => shifted(ms, tz).getUTCHours();
const dowOf = (ms, tz) => shifted(ms, tz).getUTCDay();             // 0 = Sunday
const minuteOfDay = (ms, tz) => { const d = shifted(ms, tz); return d.getUTCHours() * 60 + d.getUTCMinutes(); };
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDay = (s) => {
  if (typeof s !== "string" || !DAY_RE.test(s)) return false;
  const ms = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === s;      // rejects 2026-13-45 and 2026-02-30 without throwing
};
const dayDiff = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);   // b - a, in days
const addDays = (day, n) => new Date(Date.parse(`${day}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const median = (list) => { if (!list.length) return null; const a = list.slice().sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
const sum = (list) => list.reduce((a, b) => a + b, 0);

// ---------------------------------------------------------------- validation
// A focus session is kept only when its length and time are believable. The same session sent twice (same minute, length, subject) counts once.
function cleanSessions(rows, now) {
  const out = [], seen = new Set();
  let dropped = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    const t = r && r.completedAt ? new Date(r.completedAt).getTime() : NaN, m = Number(r && r.durationMinutes);
    if (!Number.isFinite(t) || !Number.isFinite(m) || m < 1 || m > SESSION_MAX || t > now + 60000 || t < now - 400 * DAY) { dropped += 1; continue; }
    const subject = String((r && r.subject) || "").trim().slice(0, 100);
    const key = `${Math.floor(t / 60000)}|${Math.round(m)}|${subject.toLowerCase()}`;
    if (seen.has(key)) { dropped += 1; continue; }
    seen.add(key);
    out.push({ t, m: Math.round(m), subject, task: r && r.task ? String(r.task) : "" });
  }
  return { rows: out, dropped };
}

function cleanTasks(rows, now) {
  const out = [];
  let dropped = 0;
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || r.deletedAt) { dropped += 1; continue; }
    const done = r.completed === true;
    const doneAt = done && r.completedAt ? new Date(r.completedAt).getTime() : null;
    const made = r.createdAt ? new Date(r.createdAt).getTime() : null;
    if (done && doneAt !== null && (!Number.isFinite(doneAt) || doneAt > now + 60000)) { dropped += 1; continue; }
    const dur = Number(r.duration);
    out.push({
      id: r._id ? String(r._id) : String(out.length), title: String(r.title || "").slice(0, 200), subject: String(r.subject || "").trim().slice(0, 100),
      duration: Number.isFinite(dur) && dur >= 1 && dur <= 1440 ? Math.round(dur) : 25, due: isDay(r.dueDate) ? r.dueDate : null,
      priority: r.priority === "high" || r.priority === "low" ? r.priority : "medium",
      done, doneAt: done && Number.isFinite(doneAt) ? doneAt : null, madeAt: Number.isFinite(made) ? made : null, archived: !!r.archivedAt,
    });
  }
  return { rows: out, dropped };
}

// ---------------------------------------------------------------- features
function buildFeatures({ sessions = [], tasks = [], protectedDays = [], now = Date.now(), tz = 0 }) {
  const today = dayOf(now, tz);
  const ago = (day) => dayDiff(day, today);                                    // 0 = today
  const dayMin = new Map(), active = new Set();
  const hourMin = new Array(24).fill(0), dowMin = new Array(7).fill(0);
  const lens = [], subj = new Map();
  const S = (name) => { const k = name.toLowerCase(); if (!subj.has(k)) subj.set(k, { name, min7: 0, prev7: 0, min30: 0, sessions30: 0, sessions60: 0, tasksDone30: 0, open: 0, openMin: 0, nextDue: null, last: null }); return subj.get(k); };
  const win = () => ({ minutes: 0, cappedMinutes: 0, sessions: 0, tasksDone: 0, dated: 0, onTime: 0, days: new Set() });
  const W = { last7: win(), prev7: win(), last30: win(), prev30: win() };
  const inW = (a) => [a <= 6 ? "last7" : a <= 13 ? "prev7" : null, a <= 29 ? "last30" : a <= 59 ? "prev30" : null].filter(Boolean);
  const daily = new Map();                                                      // day -> minutes (raw)
  for (const s of sessions) {
    const d = dayOf(s.t, tz), a = ago(d);
    if (a < 0) continue;
    daily.set(d, (daily.get(d) || 0) + s.m);
    active.add(d);
    if (a <= 59) {
      hourMin[hourOf(s.t - s.m * 60000, tz)] += s.m;                           // by the hour the session STARTED
      dowMin[dowOf(s.t, tz)] += s.m;
      lens.push(s.m);
      for (const w of inW(a)) { W[w].minutes += s.m; W[w].sessions += 1; W[w].days.add(d); }
    }
    if (s.subject) { const o = S(s.subject); if (a <= 6) o.min7 += s.m; else if (a <= 13) o.prev7 += s.m; if (a <= 29) { o.min30 += s.m; o.sessions30 += 1; } if (a <= 59) o.sessions60 += 1; if (o.last === null || a < o.last) o.last = a; }
  }
  for (const [d, m] of daily) { const a = ago(d); for (const w of inW(a)) W[w].cappedMinutes += Math.min(m, DAILY_CAP_MIN); }
  const open = [];
  for (const t of tasks) {
    if (t.done) {
      if (t.doneAt === null) continue;
      const d = dayOf(t.doneAt, tz), a = ago(d);
      if (a < 0) continue;
      active.add(d);
      for (const w of inW(a)) { W[w].tasksDone += 1; W[w].days.add(d); if (t.due) { W[w].dated += 1; if (d <= t.due) W[w].onTime += 1; } }
      if (t.subject && a <= 29) S(t.subject).tasksDone30 += 1;
    } else if (!t.archived) {
      open.push(t);
      if (t.subject) { const o = S(t.subject); o.open += 1; o.openMin += t.duration; if (t.due && (o.nextDue === null || t.due < o.nextDue)) o.nextDue = t.due; }
    }
  }
  for (const d of daily.keys()) for (const w of inW(ago(d))) W[w].days.add(d);
  const all = new Set([...active, ...(Array.isArray(protectedDays) ? protectedDays.filter(isDay) : [])]);
  let streak = 0, cur = all.has(today) ? today : addDays(today, -1);
  while (all.has(cur)) { streak += 1; cur = addDays(cur, -1); }
  const actDays = [...active].filter((d) => ago(d) >= 0).sort();
  const idleDays = actDays.length ? ago(actDays[actDays.length - 1]) : null;
  const activeMinutes30 = [...daily].filter(([d]) => ago(d) >= 0 && ago(d) <= 29).map(([, m]) => m);
  const out = {
    now, tz: zone(tz), today, streak, idleDays, hadHistory: actDays.length > 0,
    last7: { ...W.last7, days: W.last7.days.size }, prev7: { ...W.prev7, days: W.prev7.days.size },
    last30: { ...W.last30, days: W.last30.days.size }, prev30: { ...W.prev30, days: W.prev30.days.size },
    hourMin, dowMin, lens, openTasks: open, subjects: [...subj.values()],
    typicalDayMinutes: activeMinutes30.length >= 5 ? Math.round(median(activeMinutes30)) : null,
    sessions60: W.last30.sessions + W.prev30.sessions,
    dailyMinutes: daily,
  };
  out.quality = qualityOf(out);
  return out;
}

// How much history there is. Low data is always said out loud, and small samples never produce percentages.
function qualityOf(f) {
  const d = f.last30.days, n = f.sessions60;
  const level = d === 0 && n === 0 ? "none" : d < 5 || n < 5 ? "low" : d < 12 ? "fair" : "good";
  const note = level === "none" ? "No study activity is recorded yet, so there is nothing to analyse." : level === "low" ? "There is not much history yet (under 5 study days or 5 sessions). Suggestions are cautious and improve as you study." : "";
  return { level, activeDays30: d, sessions60: n, note };
}

module.exports = { DAY, SESSION_MAX, DAILY_CAP_MIN, clamp, zone, dayOf, hourOf, dowOf, minuteOfDay, isDay, dayDiff, addDays, median, sum, cleanSessions, cleanTasks, buildFeatures, qualityOf };
