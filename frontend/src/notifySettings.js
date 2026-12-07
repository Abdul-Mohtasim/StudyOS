// Notification settings: the choices behind Notifications > Reminders / Friends / Leaderboards / Friend Nudges / Announcements,
// the "smart scheduling" algorithm (when to remind this student to practise) and the events that go into the student's Google Calendar.
// Everything here is a plain function of data, so it can be tested without a phone.

// Same keys and defaults as the server (backend/src/services/notifPrefs.js).  <name>_p = push to the phone, <name>_m = e-mail.
export const NDEF = {
  practice_p: 1, practice_m: 0, smart: 1, rt: 17 * 60,
  freeze_p: 1, freeze_m: 0, saver_p: 1, weekly_m: 1,
  cal: 0, st: 18 * 60,
  follower_p: 1, follower_m: 0, activity_p: 1, activity_m: 0, invite_p: 1,
  league_p: 1,
  nStreak_p: 1, nQuest_p: 1, nGroup_p: 1,
  news_p: 0, news_m: 0, product_p: 1, product_m: 0, research_m: 0,
};
export const NTIMES = ["rt", "st"];

// A patch (from the server or the page) -> only known keys with valid values.
export function cleanNf(p) {
  const out = {};
  if (!p || typeof p !== "object") return out;
  for (const k of Object.keys(NDEF)) {
    if (!(k in p)) continue;
    if (NTIMES.includes(k)) { const n = Number(p[k]); if (Number.isInteger(n) && n >= 0 && n < 1440) out[k] = n; }
    else if (p[k] === 1 || p[k] === true || p[k] === "1") out[k] = 1;
    else if (p[k] === 0 || p[k] === false || p[k] === "0") out[k] = 0;
  }
  return out;
}

// 1020 -> "5:00 PM"
export function fmtMin(m) {
  const n = ((Math.round(Number(m) || 0) % 1440) + 1440) % 1440, h = Math.floor(n / 60), mm = n % 60;
  return `${((h + 11) % 12) + 1}:${String(mm).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
// 1020 -> "17:00" (the format the reminder planner uses)
export function hhmm(m) {
  const n = ((Math.round(Number(m) || 0) % 1440) + 1440) % 1440;
  return `${String(Math.floor(n / 60)).padStart(2, "0")}:${String(n % 60).padStart(2, "0")}`;
}
// The 48 half-hour choices of the time picker.
export const PICKER_STEPS = Array.from({ length: 48 }, (_, i) => i * 30);
// A time (minutes) -> the nearest half-hour step.
export const snap30 = (m) => Math.min(1410, Math.max(0, Math.round((Number(m) || 0) / 30) * 30));
// Scroll position of the picker (item height h) -> the step that sits in the middle.
export const stepAt = (scrollTop, h) => PICKER_STEPS[Math.min(PICKER_STEPS.length - 1, Math.max(0, Math.round(scrollTop / h)))];

// ---------------------------------------------------------------- smart scheduling
// "Smart scheduling": the practice reminder comes 30 minutes before the time this student usually STARTS studying.
// events = [{ t: ms, dur: minutes }] (finished focus sessions: t is the end; finished tasks: dur 0). For each day only the first start counts,
// newer days count more (half-life 3 weeks), weekdays and weekends are learned apart. Too little history -> 5:00 PM.
// -> { weekday, weekend, n, conf (0..1) }  (times in minutes after midnight)
const DAY = 86400000, FALLBACK = 17 * 60;
export function smartMinutes(events, now = Date.now()) {
  const byDay = new Map();
  for (const e of events || []) {
    const t = Number(e && e.t);
    if (!Number.isFinite(t) || t > now || now - t > 42 * DAY) continue;
    const start = t - Math.max(0, Number(e.dur) || 0) * 60000, d = new Date(start);
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    const min = d.getHours() * 60 + d.getMinutes();
    const cur = byDay.get(key);
    if (!cur || min < cur.min) byDay.set(key, { min, t, wk: d.getDay() === 0 || d.getDay() === 6 });
  }
  const all = [...byDay.values()].map((x) => ({ min: x.min, w: Math.pow(0.5, (now - x.t) / (21 * DAY)), wk: x.wk }));
  const med = (list) => {
    if (list.length < 3) return null;
    const s = list.slice().sort((a, b) => a.min - b.min), total = s.reduce((a, x) => a + x.w, 0);
    let acc = 0;
    for (const x of s) { acc += x.w; if (acc >= total / 2) return x.min; }
    return s[s.length - 1].min;
  };
  const lead = (m) => Math.max(7 * 60, Math.min(21 * 60 + 30, Math.round((m - 30) / 5) * 5));
  const all_ = med(all), wd = med(all.filter((x) => !x.wk)), we = med(all.filter((x) => x.wk));
  if (all.length < 4 || all_ == null) return { weekday: FALLBACK, weekend: FALLBACK, n: all.length, conf: 0 };
  return { weekday: lead(wd == null ? all_ : wd), weekend: lead(we == null ? all_ : we), n: all.length, conf: Math.min(1, all.length / 12) };
}

// ---------------------------------------------------------------- Google Calendar events
// The student's study time (next 14 days), exams and due tasks, as events for the phone's calendar (which is the Google Calendar).
// Google Calendar then notifies the student on every device. { key, title, desc, start, end (ms), allDay, day, remind: [minutes before] }
const pad = (n) => String(n).padStart(2, "0");
const dayKeyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseDay = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || "")); return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null; };
const REM = { at: 0, "10": 10, "60": 60, "1440": 1440 };
export const MAX_CAL_EVENTS = 60;

export function calendarEvents({ now = Date.now(), st = 18 * 60, streak = 0, studiedToday = false, goalMin = 30, tasks = [], exams = [], cardsDue = 0, isRest = () => false }) {
  const out = [], today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const open = (tasks || []).filter((t) => t && !t.completed && !t.archived);
  const dueOn = (key) => open.filter((t) => t.dueDate === key);
  const dur = Math.max(20, Math.min(90, Math.round(Number(goalMin) || 30)));
  for (let i = 0; i < 14; i += 1) {
    const day = new Date(today.getFullYear(), today.getMonth(), today.getDate() + i);
    const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(st / 60), st % 60);
    if (isRest(day)) continue;
    if (start.getTime() <= now || (i === 0 && studiedToday)) continue;
    const lines = [];
    if (streak > 0) lines.push(i === 0 ? `Keep your ${streak}-day streak alive.` : `Your streak is ${streak} days. Keep it going.`);
    const due = dueOn(dayKeyOf(day)).slice(0, 3).map((t) => `\u2022 ${t.title}`);
    if (due.length) lines.push("Due today:", ...due);
    else if (i === 0 && open.length) lines.push("Next up:", ...open.slice(0, 3).map((t) => `\u2022 ${t.title}`));
    if (cardsDue > 0 && i === 0) lines.push(`${cardsDue} flashcard${cardsDue === 1 ? "" : "s"} due.`);
    lines.push(`Goal: ${dur} minutes. Open StudyOS to start.`);
    out.push({ key: `s:${dayKeyOf(day)}`, title: "\uD83D\uDCDA StudyOS study time", desc: lines.join("\n"), start: start.getTime(), end: start.getTime() + dur * 60000, allDay: false, day: dayKeyOf(day), remind: [10, 0] });
  }
  for (const ex of exams || []) {
    const d = parseDay(ex && ex.date);
    if (!d || d.getTime() < today.getTime() || d.getTime() > today.getTime() + 90 * DAY) continue;
    out.push({ key: `e:${ex.id || ex.subject}:${ex.date}`, title: `\uD83D\uDCDD Exam: ${String(ex.subject || "Exam").slice(0, 60)}`, desc: "Your exam day. Open StudyOS to revise.", start: d.getTime(), end: d.getTime() + DAY, allDay: true, day: ex.date, remind: [900, 2340, 9540] });
  }
  for (const t of open) {
    const d = parseDay(t.dueDate);
    if (!d || d.getTime() < today.getTime() || d.getTime() > today.getTime() + 14 * DAY) continue;
    const base = { key: `t:${t.id || t.title}:${t.dueDate}`, desc: `${t.subject && t.subject !== "Personal" ? t.subject + ". " : ""}Open StudyOS to finish it.`, day: t.dueDate };
    const tm = /^(\d{2}):(\d{2})$/.exec(String(t.dueTime || ""));
    if (tm) {
      const s = new Date(d.getFullYear(), d.getMonth(), d.getDate(), Number(tm[1]), Number(tm[2]));
      if (s.getTime() <= now) continue;
      const rm = REM[String(t.reminder)];
      out.push({ ...base, title: `\u2705 Due: ${String(t.title).slice(0, 80)}`, start: s.getTime(), end: s.getTime() + 30 * 60000, allDay: false, remind: rm === undefined ? [30, 0] : rm === 0 ? [0] : [rm, 0] });
    } else {
      out.push({ ...base, title: `\u2705 Due: ${String(t.title).slice(0, 80)}`, start: d.getTime(), end: d.getTime() + DAY, allDay: true, remind: [900] });
    }
    if (out.length > 200) break;
  }
  out.sort((a, b) => a.start - b.start);
  return out.slice(0, MAX_CAL_EVENTS);
}

// A short fingerprint, so the calendar is only rewritten when something really changed.
export function eventsSig(events) {
  let h = 5381;
  const s = JSON.stringify((events || []).map((e) => [e.key, e.title, e.desc, e.start, e.end, e.remind]));
  for (let i = 0; i < s.length; i += 1) h = ((h * 33) ^ s.charCodeAt(i)) >>> 0;
  return `${(events || []).length}:${h.toString(36)}`;
}
