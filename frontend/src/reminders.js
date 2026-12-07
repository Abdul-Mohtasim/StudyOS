// Study reminders: a daily "time to study" nudge and a "streak about to break" warning.
//  * Android app: scheduled natively with AlarmManager (android/.../StudyNotifyPlugin.java), so they fire
//    on the minute you pick, even when the app is closed, with the StudyOS chime.
//  * Browser: Notification API while the app/tab is open (a browser cannot wake itself up).
//    A 1-second clock checks the real time, so background-tab timer throttling cannot delay it.
import { Capacitor, registerPlugin } from "@capacitor/core";
import { translate as trI } from "./i18n";
import {
  makePicker, DAILY_POOL, STREAK_POOL, NAG_TIERS, NAG_STREAK_POOL, NAG_FINAL_POOL,
  NAG_FINAL_NO_STREAK_POOL, TEST_POOL, customBody,
} from "./reminderMessages";

const KEY = "studyos-reminders";
const FIRED_KEY = "studyos-reminders-fired";
const DAILY_ID = 1001; // 1001..1014 (one per upcoming day)
const STREAK_ID = 2001;
const CUSTOM_ID = 3000; // 3000 + slot * 20 + day
const NAG_ID = 4000; // 4000 + day * 20 + slot
const STREAK_RISK_ID = 2500; // 2500 = today, 2501..2506 = the next days (the live countdown)
const STREAK_ALERT_ID = 2510; // 2510..2516 = the "1 hour left" alert (today + 6 days), 2520..2526 = the "15 minutes left" alert
const LEAD_ID = 5000; // 5000 + step * 20 + day (heads-up reminders before the study time)
const NAG_DAYS = 3;
const DAYS_AHEAD = 14;

const WEB_SOUND = "/sounds/studyos-notify.mp3"; // public/sounds/studyos-notify.mp3

export const MAX_CUSTOM = 8;
export const DEFAULT_REMINDERS = {
  daily: false, time: "18:00", streak: false, streakTime: "20:00",
  // "Save your streak" countdown (the red live countdown with the angry flame): on/off, how many hours before midnight it starts (4, 3 or 2),
  // and the two last-hour alerts (1 hour and 15 minutes left).
  streakLive: true, streakLead: 4, lastHour: true,
  // "Nag mode": playful, escalating nudges through the day until you study (Duolingo style).
  nag: false, nagStart: "15:00", nagEnd: "21:00", nagEvery: 2,
  // Your own reminders: [{ id, time: "07:30", text: "Revise chemistry", on: true }]
  custom: [],
  // Heads-up reminders before the study time: { on, time: "18:00", mins: [30, 25, 20, 15, 10, 5], goalMin }
  lead: { on: false, time: "18:00", mins: [30, 25, 20, 15, 10, 5], goalMin: 0 },
};

export function loadReminderPrefs() {
  try {
    const saved = { ...DEFAULT_REMINDERS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
    if (!Array.isArray(saved.custom)) saved.custom = [];
    return saved;
  } catch {
    return { ...DEFAULT_REMINDERS };
  }
}
export function saveReminderPrefs(prefs) {
  try {
    localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    /* ignore */
  }
}

const isNative = () => Capacitor.isNativePlatform();

export function notificationsSupported() {
  return isNative() || typeof Notification !== "undefined";
}

// ---------------------------------------------------------------- native bridge
const StudyNotify = isNative() ? registerPlugin("StudyNotify") : null;

// Never wait forever on the native side.
function native(call, ms = 10000) {
  return Promise.race([
    call,
    new Promise((_, reject) => setTimeout(() => reject(new Error("The phone did not answer in time.")), ms)),
  ]);
}

export async function openNotificationSettings() {
  try { await native(StudyNotify.openNotificationSettings()); } catch { /* rebuild the app */ }
}
export async function openChannelSettings() {
  try { await native(StudyNotify.openChannelSettings()); } catch { /* rebuild the app */ }
}
// { enabled, sdk, canExact, scheduled, channelExists, importance, hasSound, versionName, ... } or null.
export async function getNotifyStatus() {
  if (!StudyNotify) return null;
  try {
    return await native(StudyNotify.getStatus());
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------- permissions
// Resolves to { state: "granted" | "denied" | "blocked" | "error", message? }
//   blocked = Android will not show the Allow/Deny pop-up (refused before, or turned off in settings),
//             so the person has to switch notifications on in the phone's settings.
export async function requestReminderPermission() {
  try {
    if (isNative()) {
      const started = Date.now();
      // Waits for the person to answer the system pop-up (Android 13+); older Android answers at once.
      const res = await native(StudyNotify.requestPermission(), 120000);
      if (res.granted) return { state: "granted" };
      if (Date.now() - started < 600) {
        return { state: "blocked", message: "Notifications are turned off for StudyOS in your phone settings." };
      }
      return { state: "denied", message: "Notifications were not allowed." };
    }
    if (typeof Notification === "undefined") return { state: "error", message: "This browser does not support notifications." };
    if (Notification.permission === "granted") return { state: "granted" };
    const result = await Notification.requestPermission();
    return result === "granted" ? { state: "granted" } : { state: "denied", message: "Notifications are blocked in your browser." };
  } catch (err) {
    return {
      state: "error",
      message: `Could not ask for notification permission (${(err && err.message) || "unknown error"}). Uninstall the app, rebuild and reinstall it.`,
    };
  }
}

export async function reminderPermission() {
  if (isNative()) {
    const st = await getNotifyStatus();
    return st && st.enabled ? "granted" : "default";
  }
  return typeof Notification === "undefined" ? "denied" : Notification.permission;
}

// Android 12+ only fires a notification on the exact minute when "Alarms & reminders" is allowed
// for the app. Without it Android may batch the alarm and it can arrive a few minutes late.
export async function exactAlarmsGranted() {
  if (!isNative()) return true;
  const st = await getNotifyStatus();
  return st ? st.canExact !== false : true;
}

export async function requestExactAlarms() {
  if (!isNative()) return true;
  try {
    if (await exactAlarmsGranted()) return true;
    await native(StudyNotify.openExactAlarmSettings()); // opens the system "Alarms & reminders" screen
  } catch {
    /* ignore */
  }
  return exactAlarmsGranted();
}

// ---------------------------------------------------------------- helpers
function parseTime(text, fallback) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(text || "");
  const [h, min] = m ? [Number(m[1]), Number(m[2])] : fallback;
  return { hour: Math.min(23, Math.max(0, h)), minute: Math.min(59, Math.max(0, min)) };
}

function endOfDay(d) { return new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1, 0, 0, 0, 0).getTime(); }
function localDayKey(d) { return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; }
function streakRiskLine(streak, dayOffset, seed, midnight = true) {
  const h = (() => { let x = 0; for (const c of String(seed)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; })();
  const n = Math.max(1, Math.round(Number(streak) || 0));
  // The red line under the countdown (Duolingo style). Only today's lines name the streak: for a later day the number is not known yet.
  // Lines that say "midnight" are only used when the streak really ends at midnight (the day rule). In the 24-hour window the countdown itself shows the time.
  const pool = dayOffset === 0
    ? (midnight
      ? [`Save your ${n}-day streak! \u23F0`, `Your ${n}-day streak ends at midnight \u23F0`, `Study now or lose your ${n}-day streak! \uD83D\uDD25`, `Don't let your ${n}-day streak burn out \uD83D\uDD25`]
      : [`Save your ${n}-day streak! \u23F0`, `Study now or lose your ${n}-day streak! \uD83D\uDD25`, `Don't let your ${n}-day streak burn out \uD83D\uDD25`, `Your ${n}-day streak is running out of time \u23F0`])
    : [`Save your streak before midnight! \u23F0`, `1 focus session keeps your streak alive \uD83D\uDD25`, `Study now or lose your streak! \u23F0`];
  return pool[h % pool.length];
}

const HOUR_MS = 60 * 60 * 1000;
export const STREAK_LEADS = [4, 3, 2]; // the choices for "the countdown starts when this many hours are left"

// 4, 3 or 2: anything else (a broken saved value) means 4.
export function streakLeadOf(prefs) {
  const n = Number(prefs && prefs.streakLead);
  return STREAK_LEADS.includes(n) ? n : 4;
}

// The day rule (used when the last study moment is not known): the countdown for the day `dayOffset` from today starts the chosen number of hours before
// the day ends at the next local midnight (with 4 hours: 20:00, with 3 hours 21:00, with 2 hours 22:00), counted in real hours.
export function streakLiveStart(dayOffset, prefs) {
  const noon = atTime(dayOffset, { hour: 12, minute: 0 });
  return endOfDay(noon) - streakLeadOf(prefs) * HOUR_MS;
}

// The line of a last-hour alert. Only today's lines name the streak: for a later day the number is not known yet.
function streakAlertLine(streak, dayOffset, mins, seed) {
  const h = (() => { let x = 0; for (const c of String(seed)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; })();
  const n = Math.max(1, Math.round(Number(streak) || 0));
  const today = dayOffset === 0;
  const pool = mins >= 60
    ? (today
      ? [`1 hour left! Save your ${n}-day streak \u23F0`, `Only 1 hour to save your ${n}-day streak \uD83D\uDD25`, `Your ${n}-day streak ends in 1 hour \u23F0`]
      : [`1 hour left to save your streak! \u23F0`, `Only 1 hour left! Study now \uD83D\uDD25`])
    : (today
      ? [`15 minutes left! Save your ${n}-day streak \uD83D\uDEA8`, `Last chance! Your ${n}-day streak ends in 15 minutes \uD83D\uDD25`, `15 minutes! Don't lose your ${n}-day streak \uD83D\uDEA8`]
      : [`15 minutes left to save your streak! \uD83D\uDEA8`, `Last chance! Only 15 minutes left \uD83D\uDD25`]);
  return pool[h % pool.length];
}

// ---------------------------------------------------------------- the 24-hour streak window
// The streak saver counts 24 hours from the LAST moment the student did something that counts for the streak (a finished focus session or task).
// That moment is kept (here and, as the source of truth, in the student's own sessions and tasks), so the warning comes exactly when the 24 hours
// are nearly up, at any time of the day or night: "4 hours left" (or 3 or 2, as chosen in the settings) before the 24 hours end.
// Safety net: the app's streak itself only breaks at the end of the next calendar day, so a second countdown for that real end follows if the student
// has still not studied when the 24 hours are over.
const DAY_MS = 24 * HOUR_MS;
const LAST_DONE_KEY = "studyos.streak.lastDone";
function readLastDone() {
  try { const t = Number(JSON.parse(localStorage.getItem(LAST_DONE_KEY) || "{}").t); return Number.isFinite(t) && t > 0 ? t : 0; } catch { return 0; }
}
function saveLastDone(t) {
  try { localStorage.setItem(LAST_DONE_KEY, JSON.stringify({ t })); } catch { /* ignore */ }
}
// state = { lastDoneAt (ms, 0 = unknown), dataLoaded }. The saved copy is only used while the student's data is still loading.
export function lastDoneFrom(state, now = Date.now()) {
  let t = Number(state && state.lastDoneAt) || 0;
  if (t > now) t = now;                                  // a clock that is ahead
  if (t > 0) { saveLastDone(t); return t; }
  if (state && state.dataLoaded === false) { const c = readLastDone(); return c > 0 && c <= now ? c : 0; }
  return 0;
}
// The countdowns that are still ahead (or running): [{ end, start, midnight }], or null when the 24-hour window cannot be used (no known
// moment, or it is older than the app's own streak rule allows). The first one ends 24 hours after the last study; the second, if any, at the
// end of the next calendar day.
export function streakStages(lastDone, prefs, now = Date.now()) {
  if (!(lastDone > 0)) return null;
  const d = new Date(lastDone);
  const cal = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 2, 0, 0, 0, 0).getTime();   // the end of the next calendar day
  if (now >= cal) return null;
  const end1 = lastDone + DAY_MS, lead = streakLeadOf(prefs) * HOUR_MS, stages = [];
  if (end1 > now) stages.push({ end: end1, start: end1 - lead, midnight: false });
  if (cal - end1 >= 30 * 60 * 1000) stages.push({ end: cal, start: Math.max(end1, cal - lead), midnight: true });
  return stages;
}

function atTime(dayOffset, { hour, minute }) {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d;
}

// ---------------------------------------------------------------- sound (browser + in-app)
let audio = null;
let unlocked = false;
function getAudio() {
  if (!audio && typeof Audio !== "undefined") {
    audio = new Audio(WEB_SOUND);
    audio.preload = "auto";
  }
  return audio;
}
// Browsers only allow sound after a tap/click, so the first interaction "unlocks" it.
function armAudioUnlock() {
  if (unlocked || typeof document === "undefined") return;
  const unlock = () => {
    unlocked = true;
    const a = getAudio();
    if (a) {
      a.muted = true;
      a.play().then(() => { a.pause(); a.currentTime = 0; a.muted = false; }).catch(() => { a.muted = false; });
    }
    ["pointerdown", "keydown", "touchstart"].forEach((e) => document.removeEventListener(e, unlock, true));
  };
  ["pointerdown", "keydown", "touchstart"].forEach((e) => document.addEventListener(e, unlock, true));
}
armAudioUnlock();

export function playReminderSound() {
  const a = getAudio();
  if (!a) return;
  try {
    a.currentTime = 0;
    a.play().catch(() => {});
  } catch {
    /* ignore */
  }
}

// ---------------------------------------------------------------- plan
// Nudges start friendly and get cheekier as the day runs out. Every notification gets its own message
// (see reminderMessages.js); nothing repeats within the plan.
function nagMessage(index, count, streak, pick, seed) {
  if (index === count - 1 && count > 1) {
    return streak > 0 ? pick(NAG_FINAL_POOL, seed, { n: streak }) : pick(NAG_FINAL_NO_STREAK_POOL, seed);
  }
  if (streak > 0 && index === Math.max(1, count - 2)) return pick(NAG_STREAK_POOL, seed, { n: streak });
  const tier = Math.min(NAG_TIERS.length - 1, Math.floor((index / Math.max(1, count - 1)) * (NAG_TIERS.length - 1)));
  return pick(NAG_TIERS[tier], seed);
}

function nagTimes(prefs) {
  const start = parseTime(prefs.nagStart, [15, 0]);
  const end = parseTime(prefs.nagEnd, [21, 0]);
  const every = Math.max(1, Math.min(6, Number(prefs.nagEvery) || 2));
  const from = start.hour * 60 + start.minute;
  const to = end.hour * 60 + end.minute;
  const out = [];
  for (let m = from; m <= to && out.length < 12; m += every * 60) out.push({ hour: Math.floor(m / 60), minute: m % 60 });
  return out;
}


// ---------------------------------------------------------------- smart study notifications
// Built on the device from the student's own numbers (weekly target, learning path, tasks, cards, exams, marks).
// IDs: 6000+ weekly target, 6100+ learning path, 6200+ other study nudges. Rest days from Weekly target stay quiet.
const SM_WEEK_ID = 6000, SM_PATH_ID = 6100, SM_MIX_ID = 6200, SM_SOCIAL_ID = 6300;
function hashOf(s) { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; }
const fmtMinText = (m) => { m = Math.max(0, Math.round(m)); if (m < 60) return `${m} min`; const h = Math.floor(m / 60), r = m % 60; return r ? `${h} h ${r} min` : `${h} h`; };
const clockText = (h) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? " am" : " pm"}`;
const GENERAL_TIPS = [
  ["Study tip", "Test yourself instead of re-reading. Recalling an answer makes it stick far better."],
  ["Study tip", "Work in 25 minute blocks with a 5 minute rest. It keeps your focus fresh."],
  ["Study tip", "Start with the hardest subject while your mind is fresh."],
  ["Study tip", "Sleep is part of studying. Memory locks in overnight."],
  ["Study tip", "Write what you learned in your own words. If you can explain it, you know it."],
  ["Small step", "Even 10 focused minutes today keeps the habit alive."],
  ["You've got this", "Open your learning path and pick the next stop. Future you says thanks!"],
  ["Quick win", "One tiny task done is better than a perfect plan. Tick one off now."],
  ["Friendly nudge", "Your flame misses you. A short session brings it back to life."],
  ["Brain break", "Stuck? Stand up, stretch, drink water, then try again for 10 minutes."],
  ["Study tip", "Put your phone in another room for one session. Notice how much more you finish."],
  ["Did you know?", "Spacing your revision over several days beats cramming the night before."],
  ["Proud of you", "Every focused minute counts. Keep stacking them up."],
  ["Plan it", "Add tomorrow's first task tonight. Starting is half the work."],
];

function smartItems(prefs, state, push) {
  const sm = state && state.smart;
  if (!sm || prefs.daily === false || prefs.smart === false) return;
  const now = new Date();
  const dow = (now.getDay() + 6) % 7;
  const fallback = parseTime(prefs.time, [18, 0]);
  const bestH = Number.isInteger(sm.bestHour) ? sm.bestHour : fallback.hour;
  const bestM = Number.isInteger(sm.bestHour) ? 0 : fallback.minute;
  const hi = sm.name ? `${sm.name}, ` : "";
  const weekStartKey = (d) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x.getTime(); };
  const thisWeek = weekStartKey(now);
  for (let i = 0; i < 7; i += 1) {
    const at = atTime(i, { hour: bestH, minute: bestM });
    if (isRestDay(at)) continue;
    const dk = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
    const studiedToday = i === 0 && state.studiedToday;
    const sameWeek = weekStartKey(at) === thisWeek;
    const wantWeek = prefs.weekly !== false && sm.weekTarget > 0;
    const wantPath = prefs.path !== false && sm.nextStop;
    const preferWeek = i % 2 === 0;
    const kind = preferWeek ? (wantWeek ? "week" : wantPath ? "path" : "") : (wantPath ? "path" : wantWeek ? "week" : "");
    if (!kind || studiedToday) continue;
    if (kind === "week") {
      let title, body;
      if (sameWeek && sm.weekLeft <= 0) { title = "Weekly target reached"; body = `${hi}you hit this week's target. Anything extra is a bonus.`; }
      else if (sameWeek) {
        title = ["Weekly target", "Your week so far", "Weekly check-in"][hashOf(dk) % 3];
        body = i === 0 && sm.weekNeed > 0
          ? `${hi}${fmtMinText(sm.weekLeft)} to go this week. About ${fmtMinText(sm.weekNeed)} today keeps you on track.`
          : `${hi}your weekly target is ${sm.weekPct}% done with ${fmtMinText(sm.weekLeft)} still to go. One focused session helps.`;
      } else { title = "New week, fresh target"; body = `${hi}this week's target is ${fmtMinText(sm.weekTarget)}. Start with ${fmtMinText(sm.goalMin)} today.`; }
      push(SM_WEEK_ID + i, at, title, body);
    } else {
      const s = sm.nextStop;
      const title = ["Next stop on your path", "Learning path", "Keep going"][hashOf(dk) % 3];
      push(SM_PATH_ID + i, at, title, `${hi}up next in ${s.subject}: "${s.title.length > 40 ? s.title.slice(0, 38) + "…" : s.title}" (${fmtMinText(s.min)}). ${s.why || ""}`.trim());
    }
  }
  // Friends' race (Duolingo style): "Aina is beating you in the Bronze League. Can you catch up?" Built from the League list the app last saw.
  const so = sm.social;
  if (so && prefs.social !== false) {
    const tier = so.tier || "Bronze";
    for (let i = 0; i < 3; i += 1) {
      const at = atTime(i, { hour: i === 0 ? 17 : 18, minute: 20 + i * 9 });
      if (isRestDay(at) && i > 0) continue;
      const dk = `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;
      const h = hashOf("soc" + dk);
      const opts = [];
      if (so.ahead) {
        opts.push([so.ahead.name, `${so.ahead.name} is beating you in the ${tier} League! Can you catch up? 🏃💨`]);
        if (so.ahead.gap <= 60) opts.push([so.ahead.name, `Only ${so.ahead.gap} XP to pass ${so.ahead.name} in the ${tier} League. One focus session does it! 🚀`]);
      }
      if (so.behind) opts.push([so.behind.name, `${so.behind.name} is only ${so.behind.gap} XP behind you in the ${tier} League. Keep your spot! 🛡️`]);
      if (so.demo) opts.push([`${tier} League`, `You are in the demotion zone. ${so.need} XP gets you out ⚠️`]);
      if (so.lead) opts.push([`${tier} League`, `You are #1 in the ${tier} League! Stay ahead 👑`]);
      if (!opts.length) break;
      const [title, body] = opts[h % opts.length];
      push(SM_SOCIAL_ID + i, at, title, body);
    }
  }

  // Other study nudges, a different time each day, only on some days, chosen from what is true for this student right now.
  const SLOTS = [[10, 30], [12, 40], [16, 20], [19, 40], [20, 50]];
  for (let i = 0; i < 7; i += 1) {
    const base = atTime(i, { hour: 12, minute: 0 });
    if (isRestDay(base)) continue;
    const dk = `${base.getFullYear()}-${base.getMonth()}-${base.getDate()}`;
    const h = hashOf("mix" + dk);
    if (h % 10 >= 7) continue; // roughly 7 days out of 10
    const free = SLOTS.filter(([sh, smin]) => Math.abs((sh * 60 + smin) - (bestH * 60 + bestM)) >= 75);
    const [sh, smin] = free[h % free.length] || SLOTS[0];
    const at = atTime(i, { hour: sh, minute: smin });
    const opts = [];
    const studied = i === 0 && state.studiedToday;
    if (sm.cardsDue > 0) opts.push(["Flashcards are waiting", `${sm.cardsDue} card${sm.cardsDue === 1 ? " is" : "s are"} due. A quick review now beats forgetting later.`]);
    if (sm.overdue > 0 && !studied) opts.push(["Overdue work", `${sm.overdue} task${sm.overdue === 1 ? " is" : "s are"} overdue. Clear the smallest one first.`]);
    if (sm.exam) opts.push([`${sm.exam.subject} exam`, sm.exam.days === 0 ? `${sm.exam.subject} exam is today. You have got this.` : `${sm.exam.subject} exam in ${sm.exam.days} day${sm.exam.days === 1 ? "" : "s"}. 20 focused minutes today moves you closer.`]);
    if (sm.weak) opts.push(["Raise your marks", `Your ${sm.weak.subject} average is ${sm.weak.avg}%. A short practice session can lift it.`]);
    if (sm.streak >= 3 && !studied) opts.push(["Protect your streak", `${sm.streak} day streak. Do not let it end today.`]);
    if (i === 0 && !studied && sm.goalMin > sm.todayMin) opts.push(["Daily goal", `${fmtMinText(sm.goalMin - sm.todayMin)} left to reach today's goal.`]);
    if (Number.isInteger(sm.bestHour)) opts.push(["Your best time", `You study best around ${clockText(sm.bestHour)}. Plan your next session then.`]);
    GENERAL_TIPS.forEach((t) => opts.push(t));
    const [title, body] = opts[(h >>> 3) % opts.length];
    push(SM_MIX_ID + i, at, title, hi && h % 3 === 0 && /^(You|Your|Even|A )/.test(body) ? `${hi}${body.charAt(0).toLowerCase()}${body.slice(1)}` : body);
  }
}

// Every reminder that should exist from now on: [{ id, at: Date, title, body }]
// Days the student marked as rest days in Weekly target (Mon..Sun mask like "1111100"). No study nudges on those days.
export function isRestDay(at) {
  try {
    const m = localStorage.getItem("studyos_wk_mask");
    if (!m || !/^[01]{7}$/.test(m)) return false;
    return m[(at.getDay() + 6) % 7] === "0";
  } catch { return false; }
}

function buildPlan(prefs, { streak, studiedToday, lastDoneAt, dataLoaded }) {
  const now = Date.now();
  const items = [];
  const push = (id, at, title, body) => { if (at.getTime() > now) items.push({ id, at, title, body, tag: `studyos-${id}` }); };
  const pick = makePicker();
  const dayKey = (at) => `${at.getFullYear()}-${at.getMonth()}-${at.getDate()}`;

  if (prefs.daily) {
    // Smart scheduling can give weekends their own time (prefs.timeWeekend), learned from when the student really studies.
    const tWeek = parseTime(prefs.time, [18, 0]), tEnd = prefs.timeWeekend ? parseTime(prefs.timeWeekend, [18, 0]) : tWeek;
    for (let i = 0; i < DAYS_AHEAD; i += 1) {
      if (i === 0 && studiedToday) continue;
      const wd = atTime(i, { hour: 12, minute: 0 }).getDay();
      const at = atTime(i, wd === 0 || wd === 6 ? tEnd : tWeek);
      if (isRestDay(at)) continue;
      const [title, body] = pick(DAILY_POOL, `daily|${dayKey(at)}`);
      push(DAILY_ID + i, at, title, body);
    }
  }

  if (prefs.streak && streak > 0) {
    // The streak is at risk today if you haven't studied yet, otherwise tomorrow.
    const at = atTime(studiedToday ? 1 : 0, parseTime(prefs.streakTime, [20, 0]));
    const [title, body] = pick(STREAK_POOL, `streak|${dayKey(at)}`, { n: streak });
    push(STREAK_ID, at, title, body);
  }

  // "Save your streak": from the chosen number of hours (4, 3 or 2) before the 24 hours since the last study are up, a red live countdown with the angry flame,
  // until the student studies. The phone ticks the countdown by itself once it is shown (see ReminderScheduler.showStreakRisk).
  // The last-hour alerts (1 hour and 15 minutes left) come back as the same notification with a sound, with a new line.
  const stages = prefs.streakLive !== false && streak > 0 ? streakStages(lastDoneFrom({ lastDoneAt, dataLoaded }, now), prefs, now) : null;
  if (stages) {
    stages.forEach((s, k) => {
      if (s.start > now) {
        const at = new Date(s.start);
        items.push({ id: STREAK_RISK_ID + k, at, title: "Save your streak", body: streakRiskLine(streak, 0, `${s.end}`, s.midnight), tag: `studyos-${STREAK_RISK_ID + k}`, kind: "streakrisk", endAt: s.end });
      }
      if (prefs.lastHour !== false) {
        [[0, 60], [10, 15]].forEach(([slot, mins]) => {
          const alertMs = s.end - mins * 60 * 1000;
          if (alertMs <= now || alertMs <= s.start) return;          // already past, or before the countdown even starts
          const at = new Date(alertMs);
          items.push({ id: STREAK_ALERT_ID + slot + k, at, title: "Save your streak", body: streakAlertLine(streak, 0, mins, `${s.end}`), tag: `studyos-${STREAK_ALERT_ID + slot + k}`, kind: "streakalert", endAt: s.end });
        });
      }
    });
  } else if (prefs.streakLive !== false && streak > 0) {
    // No known last study (or an old one, for example a day a Streak Freeze covered): the day rule, as before. The countdown runs to midnight.
    for (let i = 0; i < 7; i += 1) {
      if (i === 0 && studiedToday) continue;
      const startMs = streakLiveStart(i, prefs);
      const endAt = endOfDay(atTime(i, { hour: 12, minute: 0 }));
      if (startMs > now) {
        const at = new Date(startMs);
        items.push({ id: STREAK_RISK_ID + i, at, title: "Save your streak", body: streakRiskLine(streak, i, dayKey(at)), tag: `studyos-${STREAK_RISK_ID + i}`, kind: "streakrisk", endAt });
      }
      if (prefs.lastHour !== false) {
        [[0, 60], [10, 15]].forEach(([slot, mins]) => {
          const alertMs = endAt - mins * 60 * 1000;
          if (alertMs <= now) return;          // already past
          const at = new Date(alertMs);
          items.push({ id: STREAK_ALERT_ID + slot + i, at, title: "Save your streak", body: streakAlertLine(streak, i, mins, dayKey(at)), tag: `studyos-${STREAK_ALERT_ID + slot + i}`, kind: "streakalert", endAt });
        });
      }
    }
  }

  // Heads-up reminders: 30, 25, 20, 15, 10 and 5 minutes before the study time, every day, so the student is ready when it starts.
  if (prefs.lead && prefs.lead.on) {
    const t = parseTime(prefs.lead.time, [18, 0]);
    const mins = (Array.isArray(prefs.lead.mins) ? prefs.lead.mins : [30, 25, 20, 15, 10, 5]).map(Number).filter((m) => m > 0 && m <= 180).slice(0, 8);
    const goal = Number(prefs.lead.goalMin) || 0;
    const fm = (n) => (n >= 60 && n % 60 === 0 ? trI("{0} h").replace("{0}", n / 60) : trI("{0} min").replace("{0}", n));
    const goalText = goal ? " " + trI("Today's goal: {0}.").replace("{0}", fm(goal)) : "";
    const line = (m) => trI(m >= 30 ? "Your study time starts in {0} minutes. Wrap up what you are doing and get your books ready."
      : m >= 20 ? "{0} minutes to go. Find a quiet spot and keep your phone away."
      : m >= 15 ? "{0} minutes to go. Open your notes and pick what to start with."
      : m >= 10 ? "Only {0} minutes left. Water, notes, phone on silent."
      : "{0} minutes! Your study session is about to begin.").replace("{0}", m);
    mins.forEach((m, k) => {
      for (let i = 0; i < DAYS_AHEAD; i += 1) {
        if (i === 0 && studiedToday) continue;
        const base = atTime(i, t);
        const at = new Date(base.getTime() - m * 60000);
        push(LEAD_ID + k * 20 + i, at, trI("Study time in {0} minutes").replace("{0}", m), line(m) + (m === mins[mins.length - 1] || m <= 10 ? goalText : ""));
      }
    });
  }

  (prefs.custom || []).slice(0, MAX_CUSTOM).forEach((c, slot) => {
    if (!c || c.on === false) return;
    const t = parseTime(c.time, [8, 0]);
    const text = (c.text || "").trim();
    for (let i = 0; i < DAYS_AHEAD; i += 1) {
      const at = atTime(i, t);
      if (text) {
        // your own words stay as the title; the line under it is different every day
        push(CUSTOM_ID + slot * 20 + i, at, text, customBody(slot * 14 + i));
      } else {
        const [title, body] = pick(DAILY_POOL, `custom|${slot}|${dayKey(at)}`);
        push(CUSTOM_ID + slot * 20 + i, at, title, body);
      }
    }
  });

  if (prefs.nag) {
    const times = nagTimes(prefs);
    for (let i = 0; i < NAG_DAYS; i += 1) {
      if (i === 0 && studiedToday) continue; // already studied: no nagging today
      times.forEach((t, j) => {
        const at = atTime(i, t);
        if (isRestDay(at)) return;
        const [title, body] = nagMessage(j, times.length, streak, pick, `nag|${dayKey(at)}|${j}`);
        push(NAG_ID + i * 20 + j, at, title, body);
      });
    }
  }
  smartItems(prefs, state, push);
  return items;
}

// Every notification gets a friendly mascot face and an emoji, chosen from what kind of nudge it is.
function moodFor(id) {
  if (id >= 6300 && id < 6400) return "excited";
  if (id >= 6200) return "motivated";
  if (id >= 6100) return "happy";
  if (id >= 6000) return "excited";
  if (id >= 5000) return "motivated";
  if (id >= 4000) return "excited";
  if (id >= 3000) return "happy";
  if (id >= 2001) return "worried";
  return "motivated";
}
const EMO = ["🔥", "📚", "✨", "🎯", "💪", "⏰", "🌟", "🚀"];
function withEmoji(title, id) {
  const t = String(title || "StudyOS");
  if (id >= 6300 && id < 6400) return t; // a friend's name stays clean
  if (/\p{Extended_Pictographic}/u.test(t)) return t;
  const e = id >= 2001 && id < 3000 ? "🔥" : id >= 6000 && id < 6100 ? "🎯" : id >= 6100 && id < 6200 ? "🚀" : EMO[Math.abs(id) % EMO.length];
  return `${e} ${t}`;
}

// ---------------------------------------------------------------- Android
// Re-plan every reminder from the current state. Call whenever prefs, the streak
// or "studied today" change. Safe to call often.
//   state = { streak: number, studiedToday: boolean }
export async function syncReminders(prefs, state) {
  if (isNative()) return syncNative(prefs, state);
  syncWeb(prefs, state);
}

async function syncNative(prefs, state) {
  try {
    const status = await getNotifyStatus();
    if (!status || !status.enabled) return; // not allowed (yet): nothing to schedule
    const items = buildPlan(prefs, state).map((p) => ({ id: p.id, at: p.at.getTime(), title: p.kind === "streakrisk" || p.kind === "streakalert" ? p.title : withEmoji(p.title, p.id), body: p.body, mood: p.kind === "streakrisk" || p.kind === "streakalert" ? "angry" : (p.mood || moodFor(p.id)), kind: p.kind || "", endAt: p.endAt || 0 }));
    // Always replace the whole list (an empty list cancels everything).
    await native(StudyNotify.scheduleReminders({ items }));
    await streakLiveNow(prefs, state);
  } catch (err) {
    console.warn("Could not schedule reminders:", err && err.message);
  }
}

// Shows the red countdown at once when the app is opened late in the evening with the streak still unsaved (once a day),
// and takes it away the moment the student has studied today.
let srHiddenDay = ""; // the day for which the countdown was already taken away because the switch is off (so the phone is asked once)
async function streakLiveNow(prefs, state) {
  try {
    if (!StudyNotify) return;
    const now = Date.now();
    const stages = prefs.streakLive !== false && state.streak > 0 ? streakStages(lastDoneFrom(state, now), prefs, now) : null;
    if (!stages && state.studiedToday) {
      await native(StudyNotify.cancelOne({ id: STREAK_RISK_ID }), 4000);
      return;
    }
    const key = localDayKey(new Date(now));
    if (prefs.streakLive === false) {
      // Switched off: take a countdown that is on screen away, but do not count the day as saved, so switching it back on brings it back.
      if (srHiddenDay !== key) {
        srHiddenDay = key;
        try { localStorage.removeItem("studyos.sr.shown"); } catch { /* ignore */ }
        await native(StudyNotify.cancelOne({ id: STREAK_RISK_ID, keep: true }), 4000);
      }
      return;
    }
    srHiddenDay = "";
    if (!(state.streak > 0)) return;
    if (stages) {
      // The 24-hour window. The phone is told which deadline is the current one: a countdown on screen for an older deadline (the student has studied
      // since) is removed, and the alarms for it are not shown any more.
      const cur = stages.find((s) => s.end > now);
      try { await native(StudyNotify.streakDeadline({ endAt: cur ? cur.end : 0 }), 4000); } catch { /* an older app build has no such call */ }
      if (!cur || now < cur.start || now > cur.end - 60000) return;
      let seen = "";
      try { seen = localStorage.getItem("studyos.sr.shown") || ""; } catch { /* ignore */ }
      if (seen === String(cur.end)) return;
      try { localStorage.setItem("studyos.sr.shown", String(cur.end)); } catch { /* ignore */ }
      await native(StudyNotify.showStreakRisk({ endAt: cur.end, body: streakRiskLine(state.streak, 0, `${cur.end}`, cur.midnight), mood: "angry", quiet: true }), 5000);
      return;
    }
    const start = streakLiveStart(0, prefs);
    const end = endOfDay(new Date(now));
    if (now < start || now > end - 60000) return;
    let seen = "";
    try { seen = localStorage.getItem("studyos.sr.shown") || ""; } catch { /* ignore */ }
    if (seen === key) return;
    try { localStorage.setItem("studyos.sr.shown", key); } catch { /* ignore */ }
    // quiet: the student is looking at the app right now, so no chime; the phone's own alarm already makes the noise at the start
    await native(StudyNotify.showStreakRisk({ endAt: end, body: streakRiskLine(state.streak, 0, key), mood: "angry", quiet: true }), 5000);
  } catch { /* the reminder alarms still work */ }
}

// ---------------------------------------------------------------- Browser
let webPlan = [];
let webTicker = null;

function readFired() {
  try { return JSON.parse(localStorage.getItem(FIRED_KEY) || "{}"); } catch { return {}; }
}
function writeFired(map) {
  try { localStorage.setItem(FIRED_KEY, JSON.stringify(map)); } catch { /* ignore */ }
}

function showWeb(title, body, tag) {
  playReminderSound();
  if (typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const opts = { body, tag, icon: "/icons/icon-192.png", badge: "/icons/icon-192.png", silent: false, renotify: true };
  const plain = () => { try { new Notification(title, opts); } catch { /* Chrome on Android needs a service worker */ } };
  if (navigator.serviceWorker && navigator.serviceWorker.getRegistration) {
    // getRegistration() resolves right away (unlike .ready, which can wait forever with no worker).
    navigator.serviceWorker
      .getRegistration()
      .then((reg) => (reg ? reg.showNotification(title, opts) : plain()))
      .catch(plain);
  } else {
    plain();
  }
}

// Fires anything whose time has arrived. A reminder that is up to 10 minutes "late" (for example the
// laptop woke from sleep) still shows once; older ones are dropped.
function checkWebPlan() {
  const now = Date.now();
  const fired = readFired();
  let changed = false;
  for (const item of webPlan) {
    const id = `${item.tag}@${item.at.toDateString()}@${item.at.getHours()}:${item.at.getMinutes()}`;
    const late = now - item.at.getTime();
    if (late >= 0 && late < 10 * 60 * 1000 && !fired[id]) {
      fired[id] = now;
      changed = true;
      showWeb(item.title, item.body, item.tag);
    }
  }
  if (changed) {
    // keep the log small
    const cutoff = now - 3 * 24 * 60 * 60 * 1000;
    Object.keys(fired).forEach((k) => { if (fired[k] < cutoff) delete fired[k]; });
    writeFired(fired);
  }
}

function syncWeb(prefs, state) {
  webPlan = [];
  if (typeof Notification !== "undefined" && Notification.permission === "granted") {
    const today = new Date().toDateString();
    webPlan = buildPlan(prefs, state).filter((p) => p.at.toDateString() === today); // a browser only knows about today
  }
  if (webPlan.length && !webTicker && typeof window !== "undefined") {
    webTicker = setInterval(checkWebPlan, 1000);
    document.addEventListener("visibilitychange", checkWebPlan);
    window.addEventListener("focus", checkWebPlan);
  } else if (!webPlan.length && webTicker) {
    clearInterval(webTicker);
    webTicker = null;
    document.removeEventListener("visibilitychange", checkWebPlan);
    window.removeEventListener("focus", checkWebPlan);
  }
  checkWebPlan();
}

// ---------------------------------------------------------------- test button
// Shows a reminder right now (with sound) so you can check permission, sound and timing.
// Resolves to { ok, message?, soundIssue? }
export async function sendTestReminder() {
  if (isNative()) {
    try {
      const before = await getNotifyStatus();
      if (!before || !before.enabled) return { ok: false, message: "Allow notifications first, then try again." };
      const [title, body] = makePicker()(TEST_POOL, Date.now());
      await native(StudyNotify.showNow({ title: withEmoji(title, 2900), body, mood: "celebrating" }));
      const status = await getNotifyStatus();
      const soundIssue = Boolean(status && status.channelExists && (!status.hasSound || status.importance < 3));
      return { ok: true, soundIssue };
    } catch (err) {
      return { ok: false, message: `Could not show the notification (${(err && err.message) || "unknown error"}).` };
    }
  }
  if (typeof Notification === "undefined" || Notification.permission !== "granted") {
    return { ok: false, message: "Allow notifications first, then try again." };
  }
  const [title, body] = makePicker()(TEST_POOL, Date.now());
  showWeb(title, body, "studyos-test");
  return { ok: true };
}

// ---------------------------------------------------------------- diagnostics
// A plain-language checklist of everything that has to be true for reminders to work.
export async function getDiagnostics() {
  const lines = [];
  const add = (ok, label, detail = "") => lines.push({ ok, label, detail });

  if (!isNative()) {
    add(typeof Notification !== "undefined", "Browser notifications supported");
    if (typeof Notification !== "undefined") add(Notification.permission === "granted", `Browser permission: ${Notification.permission}`);
    return lines;
  }

  add(true, "Running inside the Android app");
  const st = await getNotifyStatus();
  if (!st) {
    add(false, "Reminder helper missing: this is an old app build", "Uninstall the app, then rebuild and reinstall it. Android > App info should say Version 1.3.");
    return lines;
  }
  add(true, `App version ${st.versionName || "?"}, Android API ${st.sdk}`);
  if (st.sdk >= 33) {
    add(Boolean(st.declaresPostNotifications), "App asks Android for notification permission",
      st.declaresPostNotifications ? "" : "Missing from this build: rebuild and reinstall.");
  } else {
    add(true, "Android 12 or older: no permission pop-up exists, notifications are allowed by default");
  }
  add(Boolean(st.enabled), "Notifications are switched on for StudyOS in Android settings");
  if (st.channelExists) {
    add(st.importance >= 3, `Reminder channel importance: ${st.importance} (needs 3+ to make a sound)`);
    add(Boolean(st.hasSound), "Reminder channel has a sound");
  }
  add(st.canExact !== false, `Exact timing ("Alarms & reminders"): ${st.canExact === false ? "not allowed, reminders may be a few minutes late" : "allowed"}`);
  add(true, `Reminders currently scheduled: ${st.scheduled ?? 0}`);
  return lines;
}


// ---------------------------------------------------------------- live focus timer in the notification shade
// state: { show, running, endAt (ms), leftSec, title, body }. show=false removes it.
export async function focusLive(state) {
  if (!isNative() || !StudyNotify) return;
  try {
    if (!state || !state.show) { await native(StudyNotify.focusClear(), 4000); return; }
    await native(StudyNotify.focusLive({
      running: !!state.running,
      endAt: Number(state.endAt) || 0,
      leftSec: Math.max(0, Math.round(Number(state.leftSec) || 0)),
      title: String(state.title || "Focus session").slice(0, 80),
      body: String(state.body || "").slice(0, 120),
      mood: state.running ? "motivated" : "sleeping",
    }), 4000);
  } catch { /* the in-app timer still works */ }
}

// ---------------------------------------------------------------- Google Calendar (the phone's calendar, which syncs with the student's Google account)
// Needs the calendar permission. Everything the app adds is remembered by the phone, so it can be replaced or removed cleanly.
// calendarStatus  -> { granted, calendar: "name (account)" | "" }
export async function calendarStatus() {
  if (!StudyNotify) return { granted: false, calendar: "", unsupported: true };
  try { return await native(StudyNotify.calendarStatus(), 8000); } catch { return { granted: false, calendar: "", unsupported: true }; }
}
// Shows Android's "Allow StudyOS to access your calendar?" pop-up. -> { granted, blocked }
export async function calendarRequest() {
  if (!StudyNotify) return { granted: false, unsupported: true };
  const started = Date.now();
  try {
    const res = await native(StudyNotify.calendarRequest(), 120000);
    return { granted: !!res.granted, blocked: !res.granted && Date.now() - started < 600 };
  } catch { return { granted: false, unsupported: true }; }
}
// Replaces everything StudyOS added before with these events. -> { ok, added, removed, calendar } or { ok: false, denied?, message }
export async function calendarSync(events) {
  if (!StudyNotify) return { ok: false, message: "Calendar needs the phone app." };
  try { return await native(StudyNotify.calendarSync({ events }), 30000); } catch (err) { return { ok: false, message: (err && err.message) || "The calendar did not answer." }; }
}
// Removes every event StudyOS added.
export async function calendarClear() {
  if (!StudyNotify) return { ok: true, removed: 0 };
  try { return await native(StudyNotify.calendarClear(), 30000); } catch { return { ok: false, removed: 0 }; }
}
// Opens the app's own permission screen (used when the calendar permission was refused for good).
export async function openAppSettings() {
  try { await native(StudyNotify.openAppSettings(), 5000); } catch { /* older build */ }
}
