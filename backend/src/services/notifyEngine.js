"use strict";

// The notification algorithm. Run it every 15 to 30 minutes (GET or POST /api/cron/notify with the CRON_SECRET).
// For every student with a phone it looks at that student's OWN data (league standing, study days, usual study hour, friends, flashcards)
// and sends at most one notification per run, at most 3 a day, 3 hours apart, never at night (22:00 to 07:00 in the student's time zone),
// and only the kinds the student left switched on in Notifications settings. The decisions live in notifyPure.js.
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const Flashcard = require("../models/Flashcard");
const PushToken = require("../models/PushToken");
const Notification = require("../models/Notification");
const StudentSettings = require("../models/StudentSettings");
const EmailLog = require("../models/EmailLog");
const NP = require("./notifPrefs");
const P = require("./notifyPure");
const league = require("./league");
const { sendMail } = require("./mailer");
const templates = require("./emailTemplates");
const { isValidTimeZone, partsInZone, addDays } = require("../utils/emailTime");

const hourFmt = new Map();
function zoneFmt(zone) {
  let f = hourFmt.get(zone);
  if (!f) {
    f = new Intl.DateTimeFormat("en-US", { timeZone: zone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
    hourFmt.set(zone, f);
  }
  return f;
}
// { dateKey, hour, minute } of an instant in a zone.
function localOf(ms, zone) {
  const parts = zoneFmt(zone).formatToParts(new Date(ms));
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || "";
  return { dateKey: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) % 24, minute: Number(g("minute")) || 0 };
}
const hourLabel = (h) => `${((h + 11) % 12) + 1} ${h < 12 ? "AM" : "PM"}`;

// The study days (YYYY-MM-DD, local) and study times of the last 28 days.
async function history(id, now, zone) {
  const since = new Date(now - 28 * P.DAY);
  const [sess, tasks] = await Promise.all([
    FocusSession.find({ student: id, completedAt: { $gte: since } }).select("completedAt durationMinutes subject").limit(600).lean(),
    Task.find({ student: id, completed: true, completedAt: { $gte: since } }).select("completedAt subject duration").limit(600).lean(),
  ]);
  const stamps = [], days = new Set(), bySubject = new Map();
  for (const s of sess) {
    const t = new Date(s.completedAt).getTime();
    stamps.push(t); days.add(localOf(t, zone).dateKey);
    if (s.subject) bySubject.set(s.subject, (bySubject.get(s.subject) || 0) + (s.durationMinutes || 0));
  }
  for (const t of tasks) {
    const ms = new Date(t.completedAt).getTime();
    stamps.push(ms); days.add(localOf(ms, zone).dateKey);
    if (t.subject) bySubject.set(t.subject, (bySubject.get(t.subject) || 0) + (t.duration || 0));
  }
  return { stamps, days: [...days].sort(), subjects: [...bySubject].map(([subject, minutes]) => ({ subject, minutes })) };
}

async function friendIdsOf(me) {
  const rows = await Friendship.find({ status: "accepted", $or: [{ requester: me }, { recipient: me }] }).select("requester recipient").limit(120).lean();
  return rows.map((f) => (String(f.requester) === String(me) ? f.recipient : f.requester));
}

// One student: returns what was sent ("lr:...", "q:...") or a short reason it did not send.
async function processStudent(id, now) {
  const { v, state, tz } = await NP.read(id);
  if (!isValidTimeZone(tz)) return "no-zone";
  const loc = localOf(now, tz);
  if (P.isQuiet(loc.hour)) return "quiet";
  if (!P.mayPush(state, loc.dateKey, now)) return "budget";
  const stu = await Student.findById(id).select("league name displayName").lean();
  if (!stu) return "gone";

  let pick = null;

  // 1. The league round has ended: say how it went (closes the round on the server even if the app was never opened).
  if (v.league_p) {
    const L = stu.league || {};
    const start = L.start ? new Date(L.start).getTime() : 0;
    if (start && now >= start + league.ROUND_MS) { try { await league.sync(id); } catch { /* next run */ } }
    const fresh = start && now >= start + league.ROUND_MS ? (await Student.findById(id).select("league").lean()) || stu : stu;
    const last = fresh.league && fresh.league.last;
    if (last && now - last.at < 14 * P.HOUR) {
      const m = P.leagueResultMsg(last, league.TIERS, league.MIN_XP);
      if (m && !P.already(state, m.key)) pick = m;
    }
    // 2. Passed by a friend, or the last day of the round (the standing is only looked at every 5 hours: it is the heaviest step)
    if (!pick && start && (now - (Number(state.lcAt) || 0) >= 5 * P.HOUR)) {
      const msLeft = start + league.ROUND_MS - now;
      if (msLeft > 0) {
        let view = null;
        try { view = await league.view(id); } catch { view = null; }
        if (view && view.rows && view.rows.length > 1) {
          const rank = view.rows.findIndex((r) => r.me) + 1;
          const lastRank = state.rank && state.rank.start === view.start ? state.rank.rank : 0;
          const m = P.leagueChaseMsg({ rows: view.rows, top: view.top, minXp: view.minXp, msLeft: view.msLeft, start: view.start, lastRank });
          state.rank = { start: view.start, rank };
          state.lcAt = now;
          if (m && !P.already(state, m.key)) pick = m;
        }
      }
    }
  }

  // 3. The weekly quest, 4. friends studying together, 5. a learning tip: all from this student's own history
  if (!pick && (v.nQuest_p || v.nGroup_p || v.product_p)) {
    const h = await history(id, now, tz);
    const today = loc.dateKey;
    const studiedToday = h.days.includes(today);
    const weekday = new Date(`${today}T00:00:00Z`).getUTCDay();
    const weekStartKey = addDays(today, -((weekday + 6) % 7));
    if (v.nQuest_p) {
      const target = P.questTarget(h.days, weekStartKey);
      const done = h.days.filter((d) => d >= weekStartKey && d <= today).length;
      const m = P.questMsg({ target, done, weekday, weekStartKey });
      if (m && loc.hour >= 9 && loc.hour <= 20 && !P.already(state, m.key)) pick = m;
    }
    if (!pick && v.nGroup_p) {
      const friends = await friendIdsOf(id);
      if (friends.length >= 2) {
        const since = new Date(now - (loc.hour * 60 + loc.minute) * 60000);
        const active = await FocusSession.distinct("student", { student: { $in: friends }, completedAt: { $gte: since } });
        const m = P.groupMsg({ friendsToday: active.length, studiedToday, hour: loc.hour, dayKey: today });
        if (m && !P.already(state, m.key)) pick = m;
      }
    }
    if (!pick && v.product_p && now - (Number(state.tipAt) || 0) >= 4 * P.DAY) {
      const usual = P.usualHour(h.stamps, now, (t) => localOf(t, tz).hour);
      const at = usual && usual.share >= 0.2 ? usual.hour : 18;            // at the hour this student usually studies, else early evening
      if (Math.abs(loc.hour - at) <= 1) {
        const cardsDue = await Flashcard.countDocuments({ student: id, dueAt: { $lte: new Date(now) } }).catch(() => 0);
        const weekKey = addDays(today, -((weekday + 6) % 7));
        const m = P.tipMsg({ weekKey, usual, weakSubject: P.weakestSubject(h.subjects), cardsDue, hourLabel: usual ? hourLabel(usual.hour) : "", seed: Math.floor(now / (7 * P.DAY)) });
        if (!P.already(state, m.key)) { pick = m; state.tipAt = now; }
      }
    }
  }

  // save what was learned about this student (standing, last check) even when nothing is sent
  let next = state;
  if (pick && NP.allowsPush(v, pick.type)) {
    await Notification.create({ student: id, type: pick.type, title: pick.title.slice(0, 120), body: pick.body.slice(0, 300), ref: pick.key });
    next = P.afterPush(state, loc.dateKey, now, pick.key);
  }
  await StudentSettings.updateOne({ student: id }, { $set: { "prefs.notifState": next } }, { upsert: true });
  NP.forget(id);
  return pick ? pick.key : "nothing";
}

async function runNotify(now = Date.now(), limit = 400) {
  const summary = { students: 0, sent: {}, skipped: {}, errors: 0 };
  let ids = [];
  try { ids = (await PushToken.distinct("user")).slice(0, limit); } catch { return summary; }
  const queue = ids.slice();
  const worker = async () => {
    while (queue.length) {
      const id = queue.shift();
      try {
        const r = await processStudent(id, now);
        summary.students += 1;
        const bucket = /^[a-z]+:/.test(r) ? summary.sent : summary.skipped;
        const k = /^[a-z]+:/.test(r) ? r.split(":")[0] : r;
        bucket[k] = (bucket[k] || 0) + 1;
      } catch (error) {
        summary.errors += 1;
        console.error("notify failed:", error.message);
      }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return summary;
}

// ---- Streak Freeze used (called right after a freeze covers a missed day) --------------------------------------
async function sendOnceMail(student, key, message) {
  const r = await EmailLog.updateOne({ student: student._id, key }, { $setOnInsert: { student: student._id, key } }, { upsert: true });
  if (r.upsertedCount !== 1) return;
  try {
    const res = await sendMail({ ...message, to: student.email });
    if (res && res.skipped) await EmailLog.deleteOne({ student: student._id, key });
  } catch {
    await EmailLog.deleteOne({ student: student._id, key }).catch(() => {});
  }
}
async function freezeUsed(student, date, shopState) {
  if (!student || !student._id || typeof date !== "string") return;
  const v = await NP.get(student._id);
  const left = shopState && shopState.freezes > 0 ? ` You have ${shopState.freezes} left.` : "";
  const title = "Streak Freeze used", body = `A Streak Freeze covered ${date}, so your streak is safe.${left} Study today to keep it going.`;
  if (NP.allowsPush(v, "freeze")) await Notification.create({ student: student._id, type: "freeze", title, body, ref: `fz:${date}` });
  if (NP.allowsMail(v, "freeze") && student.email) {
    await sendOnceMail(student, `freeze:${date}`, templates.notice({ student, subject: "Your Streak Freeze saved your streak", title, lines: [body], cta: "Open StudyOS" }));
  }
}

// ---- announcements: news + promotions, product updates + learning tips, research invitations -------------------
// kind: "news" | "product" | "research". id makes it idempotent (a second run with the same id sends nothing new).
async function announce({ kind, id, title, body, limit = 5000 }) {
  const type = kind === "product" ? "product" : kind === "news" ? "announce" : "research";
  const out = { push: 0, mail: 0, skipped: 0 };
  if (!id || !title) return out;
  const ids = await Student.find({}).select("_id email name displayName").limit(limit).lean();
  const queue = ids.slice();
  const worker = async () => {
    while (queue.length) {
      const s = queue.shift();
      try {
        const v = await NP.get(s._id);
        if (type !== "research" && NP.allowsPush(v, type) && v[type === "product" ? "product_p" : "news_p"] === 1) {
          const key = `an:${id}`;
          if (await Notification.exists({ student: s._id, ref: key })) { out.skipped += 1; }
          else { await Notification.create({ student: s._id, type, title: String(title).slice(0, 120), body: String(body || "").slice(0, 300), ref: key }); out.push += 1; }
        }
        if (NP.allowsMail(v, type) && s.email) {
          await sendOnceMail(s, `an:${id}`, templates.notice({ student: s, subject: String(title).slice(0, 150), title: String(title).slice(0, 150), lines: [String(body || "")] }));
          out.mail += 1;
        }
      } catch { out.skipped += 1; }
    }
  };
  await Promise.all([worker(), worker(), worker(), worker(), worker()]);
  return out;
}

module.exports = { runNotify, processStudent, freezeUsed, announce, localOf };
