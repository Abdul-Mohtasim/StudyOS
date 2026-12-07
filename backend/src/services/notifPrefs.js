"use strict";

// The student's notification choices (Notifications > Reminders, Friends, Leaderboards, Friend Nudges, Announcements).
// Every switch on those pages is one key here. They are kept in StudentSettings.prefs.notif, and the two e-mail switches
// that already existed in the e-mail settings (weekly progress, practice reminder) stay in step with EmailPreferences.
//   <name>_p  = push notification to the phone     <name>_m = e-mail
const StudentSettings = require("../models/StudentSettings");
const EmailPreferences = require("../models/EmailPreferences");

// Defaults: pushes are on, e-mails are off (except the weekly progress e-mail, which was already on), promotions are off.
const DEFAULTS = {
  practice_p: 1, practice_m: 0,
  smart: 1, rt: 17 * 60,                 // smart scheduling on, manual reminder time 5:00 PM (minutes after midnight)
  freeze_p: 1, freeze_m: 0,
  saver_p: 1,
  weekly_m: 1,
  cal: 0, st: 18 * 60,                   // calendar integration off, start time 6:00 PM
  follower_p: 1, follower_m: 0,
  activity_p: 1, activity_m: 0,
  invite_p: 1,
  league_p: 1,
  nStreak_p: 1, nQuest_p: 1, nGroup_p: 1,
  news_p: 0, news_m: 0,
  product_p: 1, product_m: 0,
  research_m: 0,
};
const FLAGS = Object.keys(DEFAULTS).filter((k) => k !== "rt" && k !== "st");
const TIMES = ["rt", "st"];

// Which notification type is gated by which push switch. A type that is not listed here is always allowed
// (likes and comments have their own switches on the Feed page, gems and system messages have none).
const PUSH_KEY = {
  new_follower: "follower_p", friend_request: "follower_p", friend_accepted: "follower_p",
  streak: "activity_p", congrats: "activity_p", gift: "activity_p",
  invite: "invite_p",
  nudge: "nStreak_p", quest: "nQuest_p", group: "nGroup_p",
  league: "league_p",
  freeze: "freeze_p",
  announce: "news_p", product: "product_p", tip: "product_p",
};
const MAIL_KEY = { freeze: "freeze_m", new_follower: "follower_m", friend_request: "follower_m", friend_accepted: "follower_m", streak: "activity_m", congrats: "activity_m", announce: "news_m", product: "product_m", tip: "product_m", research: "research_m" };

// A patch from the phone -> only known keys with valid values.
function clean(patch) {
  const out = {};
  if (!patch || typeof patch !== "object") return out;
  for (const k of FLAGS) if (k in patch) {
    const v = patch[k];
    if (v === true || v === 1 || v === "1") out[k] = 1;
    else if (v === false || v === 0 || v === "0") out[k] = 0;
  }
  for (const k of TIMES) if (k in patch) {
    const n = Number(patch[k]);
    if (Number.isInteger(n) && n >= 0 && n < 1440) out[k] = n;
  }
  return out;
}

const cache = new Map();   // studentId -> { at, v }
const TTL = 20000;
const forget = (id) => cache.delete(String(id));

async function read(studentId) {
  const [s, e] = await Promise.all([
    StudentSettings.findOne({ student: studentId }).select("prefs.notif prefs.notifState").lean(),
    EmailPreferences.findOne({ student: studentId }).select("weeklyReport dailyDigest timeZone").lean(),
  ]);
  const saved = (s && s.prefs && s.prefs.notif) || {};
  const v = { ...DEFAULTS };
  if (e) { if (typeof e.weeklyReport === "boolean") v.weekly_m = e.weeklyReport ? 1 : 0; if (typeof e.dailyDigest === "boolean") v.practice_m = e.dailyDigest ? 1 : 0; }
  Object.assign(v, clean(saved));
  return { v, state: (s && s.prefs && s.prefs.notifState) || {}, tz: (e && e.timeZone) || "" };
}

// The choices of one student (cached for 20 seconds, so a burst of notifications costs one read).
async function get(studentId) {
  const key = String(studentId);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.v;
  const r = await read(studentId);
  cache.set(key, { at: Date.now(), v: r.v });
  if (cache.size > 5000) cache.clear();
  return r.v;
}

async function set(studentId, patch, timeZone) {
  const c = clean(patch);
  const $set = {};
  for (const k of Object.keys(c)) $set[`prefs.notif.${k}`] = c[k];
  if (Object.keys($set).length) await StudentSettings.updateOne({ student: studentId }, { $set }, { upsert: true });
  const mail = {};
  if ("weekly_m" in c) mail.weeklyReport = !!c.weekly_m;
  if ("practice_m" in c) mail.dailyDigest = !!c.practice_m;
  if (typeof timeZone === "string" && timeZone) mail.timeZone = timeZone.slice(0, 64);
  if (Object.keys(mail).length) await EmailPreferences.updateOne({ student: studentId }, { $set: mail }, { upsert: true });
  forget(studentId);
  return get(studentId);
}

const allowsPush = (v, type) => { const k = PUSH_KEY[type]; return !k || v[k] !== 0; };
const allowsMail = (v, type) => { const k = MAIL_KEY[type]; return !!k && v[k] === 1; };

module.exports = { DEFAULTS, FLAGS, PUSH_KEY, MAIL_KEY, clean, get, set, read, forget, allowsPush, allowsMail };
