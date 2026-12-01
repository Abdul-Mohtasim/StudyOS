"use strict";

const express = require("express");
const mongoose = require("mongoose");
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const Notification = require("../models/Notification");
const Block = require("../models/Block");
const Report = require("../models/Report");
const crypto = require("crypto");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const StudentSettings = require("../models/StudentSettings");
const Note = require("../models/Note");
const requireAuth = require("../middleware/auth");
const { award } = require("../services/gems");

const router = express.Router();
router.use(requireAuth);

const MAX_EMAILS = 500;
const MAX_FRIENDS = 500;
const FRIEND_BONUS = 10;

const publicUser = (s) => ({
  id: String(s._id),
  name: s.displayName || s.name,
  picture: s.picture || "",
  gems: s.gems || 0,
});
const USER_FIELDS = "name displayName picture gems";
const displayOf = (s) => s.displayName || s.name || "Someone";


// True when either person has blocked the other.
async function isBlocked(a, b) {
  const hit = await Block.exists({
    $or: [{ blocker: a, blocked: b }, { blocker: b, blocked: a }],
  });
  return !!hit;
}
// Everyone who has a block with this person, in either direction.
async function blockedIds(me) {
  const rows = await Block.find({ $or: [{ blocker: me }, { blocked: me }] }).select("blocker blocked").lean();
  return rows.map((r) => (String(r.blocker) === String(me) ? r.blocked : r.blocker));
}
// A short @name made from the display name plus two digits taken from the id.
function handleOf(student) {
  const base = String(student.displayName || student.name || "student")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, 16) || "student";
  const digits = String(student._id).replace(/[^0-9]/g, "").slice(-2).padStart(2, "0");
  return base + digits;
}

// Which of the phone's contacts already use StudyOS?
// The emails are only compared, never stored.
router.post("/match", async (req, res) => {
  try {
    const raw = Array.isArray(req.body?.emails) ? req.body.emails : [];
    const emails = [...new Set(
      raw
        .filter((e) => typeof e === "string")
        .map((e) => e.trim().toLowerCase())
        .filter((e) => e.length > 3 && e.length <= 254 && e.includes("@"))
    )].slice(0, MAX_EMAILS);
    if (!emails.length) return res.json({ matches: [] });

    const hidden = await blockedIds(req.student._id);
    const found = await Student.find({ email: { $in: emails }, _id: { $nin: [req.student._id, ...hidden] } })
      .select("name displayName picture email")
      .limit(50)
      .lean();

    // Tell the app who is already a friend or already has a pending request.
    const me = req.student._id;
    const ids = found.map((s) => s._id);
    const links = ids.length
      ? await Friendship.find({
          $or: [
            { requester: me, recipient: { $in: ids } },
            { recipient: me, requester: { $in: ids } },
          ],
        }).lean()
      : [];
    const relationOf = new Map();
    for (const row of links) {
      const mine = String(row.requester) === String(me);
      const other = String(mine ? row.recipient : row.requester);
      relationOf.set(other, row.status === "accepted" ? "friends" : mine ? "sent" : "incoming");
    }

    res.json({
      matches: found.map((s) => ({
        id: String(s._id),
        name: s.displayName || s.name,
        picture: s.picture || "",
        email: s.email,
        relation: relationOf.get(String(s._id)) || "none",
      })),
    });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not look up friends right now." });
  }
});

// Friends work like following: you follow someone and they see you as a follower.
// GET /api/friends -> { following, followers, leaderboard }
// GET /api/friends -> accepted friends, requests sent to me, requests I sent, weekly leaderboard.
router.get("/", async (req, res) => {
  try {
    const me = req.student._id;
    const rows = await Friendship.find({ $or: [{ requester: me }, { recipient: me }] })
      .limit(MAX_FRIENDS * 2)
      .populate("requester", USER_FIELDS)
      .populate("recipient", USER_FIELDS)
      .lean();
    const friends = [];
    const incoming = [];
    const outgoing = [];
    for (const row of rows) {
      if (!row.requester || !row.recipient) continue; // an account was deleted
      const mine = String(row.requester._id) === String(me);
      const other = publicUser(mine ? row.recipient : row.requester);
      if (row.status === "pending") (mine ? outgoing : incoming).push(other);
      else friends.push(other);
    }

    // Minutes studied in the last 7 days: me plus my friends.
    const ids = [me, ...friends.map((u) => new mongoose.Types.ObjectId(u.id))];
    const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    const totals = await FocusSession.aggregate([
      { $match: { student: { $in: ids }, completedAt: { $gte: since } } },
      { $group: { _id: "$student", minutes: { $sum: "$durationMinutes" } } },
    ]);
    const minutesOf = new Map(totals.map((t) => [String(t._id), t.minutes]));
    const leaderboard = [
      { id: String(me), name: displayOf(req.student), minutes: minutesOf.get(String(me)) || 0, me: true },
      ...friends.map((u) => ({ id: u.id, name: u.name, minutes: minutesOf.get(u.id) || 0, me: false })),
    ].sort((x, y) => y.minutes - x.minutes);

    // Day streak of every friend (shown under their picture on the Profile page).
    try {
      const friendIds = friends.map((u) => new mongoose.Types.ObjectId(u.id));
      if (friendIds.length) {
        const since90 = new Date(Date.now() - 90 * DAY_MS);
        const [sessionDays, taskDays, covered] = await Promise.all([
          FocusSession.aggregate([
            { $match: { student: { $in: friendIds }, completedAt: { $gte: since90 } } },
            { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } } },
          ]),
          Task.aggregate([
            { $match: { student: { $in: friendIds }, completed: true, deletedAt: null, completedAt: { $gte: since90 } } },
            { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } } },
          ]),
          Student.find({ _id: { $in: friendIds } }).select("protectedDays").lean(),
        ]);
        const dayMap = new Map();
        const add = (id, day) => {
          if (!dayMap.has(id)) dayMap.set(id, new Set());
          dayMap.get(id).add(day);
        };
        for (const r of sessionDays) add(String(r._id.s), r._id.d);
        for (const r of taskDays) add(String(r._id.s), r._id.d);
        for (const c of covered) for (const day of c.protectedDays || []) add(String(c._id), day);
        const todayK = new Date().toISOString().slice(0, 10);
        for (const u of friends) { const ds = dayMap.get(u.id) || new Set(); u.streak = streakOf(ds, []); u.today = ds.has(todayK); }
      }
    } catch (error) {
      req.log?.error?.(error); // the list still works without streaks
    }

    // Avatar characters (made in Edit avatar) for friends and requests.
    try {
      const people = [...friends, ...incoming, ...outgoing];
      if (people.length) {
        const rowsS = await StudentSettings.find({ student: { $in: people.map((u) => u.id) } }).select("student prefs.avatar prefs.status").lean();
        const av = new Map(rowsS.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
        const stt = new Map(rowsS.map((s) => [String(s.student), s.prefs && typeof s.prefs.status === "string" && /^[a-z]{1,12}$/.test(s.prefs.status) ? s.prefs.status : ""]));
        for (const u of people) { u.avatar = av.get(u.id) || ""; u.status = stt.get(u.id) || ""; }
      }
    } catch (error) {
      req.log?.error?.(error);
    }

    // `following` is kept so older app versions still show their friends.
    res.json({ friends, incoming, outgoing, following: friends, followers: [], leaderboard });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not load your friends right now." });
  }
});

// GET /api/friends/:userId/profile -> a friend's real study numbers (only for accepted friends).
//   { id, name, picture, joinedYear, gems, streak, hours, tasksDone, sessions, friendsCount,
//     week: [{ date, label, minutes }] (last 7 days, oldest first), meWeek: same for the signed-in student }
const DAY_MS = 24 * 60 * 60 * 1000;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const LETTERS = ["S", "M", "T", "W", "T", "F", "S"];

async function studyNumbers(id) {
  const [sessions, tasks] = await Promise.all([
    FocusSession.find({ student: id }).select("durationMinutes completedAt").sort({ completedAt: -1 }).limit(3000).lean(),
    Task.find({ student: id, completed: true, deletedAt: null }).select("completedAt").sort({ completedAt: -1 }).limit(3000).lean(),
  ]);
  const days = new Set();
  const minutesByDay = new Map();
  let totalMinutes = 0;
  for (const s of sessions) {
    if (!s.completedAt) continue;
    const key = dayKey(s.completedAt);
    days.add(key);
    minutesByDay.set(key, (minutesByDay.get(key) || 0) + (s.durationMinutes || 0));
    totalMinutes += s.durationMinutes || 0;
  }
  for (const t of tasks) if (t.completedAt) days.add(dayKey(t.completedAt));
  return { days, minutesByDay, totalMinutes, sessions: sessions.length, tasksDone: tasks.length };
}

function streakOf(days, protectedDays) {
  const all = new Set([...days, ...(protectedDays || [])]);
  const today = dayKey(Date.now());
  let cursor = all.has(today) ? Date.parse(today) : Date.parse(today) - DAY_MS;
  let streak = 0;
  while (all.has(dayKey(cursor))) {
    streak += 1;
    cursor -= DAY_MS;
  }
  return streak;
}

function weekOf(minutesByDay) {
  const out = [];
  for (let i = 6; i >= 0; i -= 1) {
    const at = Date.now() - i * DAY_MS;
    const key = dayKey(at);
    out.push({ date: key, label: LETTERS[new Date(at).getUTCDay()], minutes: minutesByDay.get(key) || 0 });
  }
  return out;
}

router.get("/:userId/profile", async (req, res) => {
  try {
    const other = req.params.userId;
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const me = req.student._id;

    const link = await Friendship.findOne({
      status: "accepted",
      $or: [{ requester: me, recipient: other }, { requester: other, recipient: me }],
    }).lean();
    if (!link) return res.status(403).json({ message: "You can only open the profile of a friend." });

    const friend = await Student.findById(other).select("name displayName picture gems createdAt protectedDays").lean();
    if (await isBlocked(me, other)) return res.status(403).json({ message: "This profile is not available." });
    if (!friend) return res.status(404).json({ message: "That friend could not be found." });

    const [theirs, mine, friendsCount] = await Promise.all([
      studyNumbers(other),
      studyNumbers(me),
      Friendship.countDocuments({ status: "accepted", $or: [{ requester: other }, { recipient: other }] }),
    ]);
    let notesCount = 0;
    try { notesCount = await Note.countDocuments({ student: other }); } catch { /* optional */ }

    // Their avatar character and the friends you both have ("Followed by ...").
    let avatar = "";
    let mutual = [];
    let mutualCount = 0;
    try {
      const idsOf = async (who) => (await Friendship.find({ status: "accepted", $or: [{ requester: who }, { recipient: who }] }).select("requester recipient").lean())
        .map((f) => String(String(f.requester) === String(who) ? f.recipient : f.requester));
      const [mineIds, theirIds] = await Promise.all([idsOf(me), idsOf(other)]);
      const mineSet = new Set(mineIds);
      const both = theirIds.filter((id) => mineSet.has(id) && id !== String(me) && id !== String(other));
      mutualCount = both.length;
      const pick = both.slice(0, 3);
      const [people, settings] = await Promise.all([
        pick.length ? Student.find({ _id: { $in: pick } }).select("name displayName picture").lean() : [],
        StudentSettings.find({ student: { $in: [other, ...pick] } }).select("student prefs.avatar").lean(),
      ]);
      const av = new Map(settings.map((s) => [String(s.student), (s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar : "").slice(0, 200)]));
      avatar = av.get(String(other)) || "";
      mutual = people.map((p) => ({ id: String(p._id), name: p.displayName || p.name || "Friend", picture: p.picture || "", avatar: av.get(String(p._id)) || "" }));
    } catch {
      /* extras only: the profile still loads without them */
    }

    res.json({
      id: String(friend._id),
      name: friend.displayName || friend.name,
      picture: friend.picture || "",
      username: handleOf(friend),
      joinedYear: friend.createdAt ? new Date(friend.createdAt).getUTCFullYear() : null,
      gems: friend.gems || 0,
      streak: streakOf(theirs.days, friend.protectedDays),
      hours: Math.round((theirs.totalMinutes / 60) * 10) / 10,
      tasksDone: theirs.tasksDone,
      sessions: theirs.sessions,
      friendsCount,
      week: weekOf(theirs.minutesByDay),
      meWeek: weekOf(mine.minutesByDay),
      avatar,
      notesCount,
      mutual,
      mutualCount,
    });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load that profile right now." });
  }
});



// GET /api/friends/achievements -> what friends did lately, for the celebration sheet on Home.
//   [{ key, friendId, name, picture, avatar, kind, n, text }]  (newest first, at most 6, nothing you already congratulated)
// kinds: streak (a milestone day streak), league (moved up a trophy), focus (1+ hour today), tasks (2+ tasks today),
//        path (finished every task of a subject), week (studied on 5+ of the last 7 days)
const STREAK_MARKS = [3, 7, 14, 30, 50, 100, 150, 200, 250, 365];
const TIER_NAMES = ["Bronze", "Silver", "Gold", "Sapphire", "Ruby", "Emerald", "Amethyst", "Pearl", "Obsidian", "Diamond"];
router.get("/achievements", async (req, res) => {
  try {
    const me = req.student._id;
    const hidden = new Set((await blockedIds(me)).map(String));
    const ids = (await friendIdsOf(me)).filter((x) => !hidden.has(x)).slice(0, 60);
    if (!ids.length) return res.json({ items: [] });
    const oids = ids.map((x) => new mongoose.Types.ObjectId(x));
    const todayK = new Date().toISOString().slice(0, 10);
    const dayStart = new Date(todayK + "T00:00:00.000Z");
    const since90 = new Date(Date.now() - 120 * DAY_MS);
    const [people, sessionDays, taskDays, todayMin, todayTasks, settings, done, subjAgg] = await Promise.all([
      Student.find({ _id: { $in: oids } }).select("name displayName picture league protectedDays").lean(),
      FocusSession.aggregate([
        { $match: { student: { $in: oids }, completedAt: { $gte: since90 } } },
        { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } } },
      ]),
      Task.aggregate([
        { $match: { student: { $in: oids }, completed: true, deletedAt: null, completedAt: { $gte: since90 } } },
        { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } } },
      ]),
      FocusSession.aggregate([
        { $match: { student: { $in: oids }, completedAt: { $gte: dayStart } } },
        { $group: { _id: "$student", minutes: { $sum: "$durationMinutes" } } },
      ]),
      Task.aggregate([
        { $match: { student: { $in: oids }, completed: true, deletedAt: null, completedAt: { $gte: dayStart } } },
        { $group: { _id: "$student", n: { $sum: 1 } } },
      ]),
      StudentSettings.find({ student: { $in: oids } }).select("student prefs.avatar").lean(),
      Notification.find({ from: me, type: "congrats", createdAt: { $gte: new Date(Date.now() - 4 * DAY_MS) } }).select("body").lean(),
      Task.aggregate([
        { $match: { student: { $in: oids }, deletedAt: null, subject: { $type: "string", $ne: "" } } },
        { $group: { _id: { s: "$student", sub: "$subject" }, total: { $sum: 1 }, done: { $sum: { $cond: ["$completed", 1, 0] } }, last: { $max: "$completedAt" } } },
      ]),
    ]);
    const dayMap = new Map();
    const add = (id, day) => { if (!dayMap.has(id)) dayMap.set(id, new Set()); dayMap.get(id).add(day); };
    for (const r of sessionDays) add(String(r._id.s), r._id.d);
    for (const r of taskDays) add(String(r._id.s), r._id.d);
    const minOf = new Map(todayMin.map((x) => [String(x._id), x.minutes || 0]));
    const taskOf = new Map(todayTasks.map((x) => [String(x._id), x.n || 0]));
    const av = new Map(settings.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
    const sentKeys = new Set(done.map((n) => String(n.body || "").split("|")[0]));
    const out = [];
    for (const p of people) {
      const id = String(p._id), name = p.displayName || p.name || "Your friend";
      const base = { friendId: id, name, picture: p.picture || "", avatar: av.get(id) || "" };
      const ds = new Set([...(dayMap.get(id) || []), ...(p.protectedDays || [])]);
      const streak = streakOf(ds, []);
      if (STREAK_MARKS.includes(streak) && (ds.has(todayK) || streak > 0)) out.push({ ...base, key: `${id}:streak:${streak}`, kind: "streak", n: streak, at: 4 });
      const last = p.league && p.league.last;
      if (last && last.up && Date.now() - Number(last.at) < 3 * DAY_MS) out.push({ ...base, key: `${id}:league:${last.to}`, kind: "league", n: last.to, tier: TIER_NAMES[Math.min(9, Math.max(0, last.to))], at: 3 });
      const m = minOf.get(id) || 0;
      if (m >= 60) out.push({ ...base, key: `${id}:focus:${todayK}`, kind: "focus", n: Math.round(m / 6) / 10, at: 2 });
      const tk = taskOf.get(id) || 0;
      if (tk >= 2) out.push({ ...base, key: `${id}:tasks:${todayK}`, kind: "tasks", n: tk, at: 1 });
      // finished a whole subject (2+ tasks, all done, the last one in the past 2 days)
      for (const r of subjAgg) {
        if (String(r._id.s) !== id || r.total < 2 || r.done !== r.total || !r.last) continue;
        if (Date.now() - new Date(r.last).getTime() > 2 * DAY_MS) continue;
        const h = crypto.createHash("md5").update(`${r._id.sub}|${new Date(r.last).toISOString().slice(0, 10)}`).digest("hex").slice(0, 10);
        out.push({ ...base, key: `${id}:path:${h}`, kind: "path", n: r.total, subject: String(r._id.sub).slice(0, 40), at: 3 });
        break;
      }
      // studied on 5 or more of the last 7 days
      let wk = 0;
      for (let k = 0; k < 7; k += 1) if (ds.has(new Date(Date.now() - k * DAY_MS).toISOString().slice(0, 10))) wk += 1;
      if (wk >= 5 && ds.has(todayK)) out.push({ ...base, key: `${id}:week:${todayK}`, kind: "week", n: wk, at: 1 });
    }
    const items = out.filter((x) => !sentKeys.has(x.key)).sort((a, b) => b.at - a.at).slice(0, 6).map(({ at, ...rest }) => rest);
    res.json({ items });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your friends' news." });
  }
});

// POST /api/friends/congrats { key, friendId } -> "X congratulated you" for the friend (one per achievement)
router.post("/congrats", async (req, res) => {
  try {
    const me = req.student._id;
    const friendId = String(req.body?.friendId || "");
    const key = String(req.body?.key || "").slice(0, 80);
    if (!mongoose.isValidObjectId(friendId) || !/^[a-f0-9]{24}:(streak|league|focus|tasks|path|week):[\w-]{1,12}$/.test(key) || !key.startsWith(friendId + ":")) {
      return res.status(400).json({ message: "Pick a friend to congratulate." });
    }
    const link = await Friendship.findOne({ status: "accepted", $or: [{ requester: me, recipient: friendId }, { requester: friendId, recipient: me }] }).select("_id").lean();
    if (!link || (await isBlocked(me, friendId))) return res.status(403).json({ message: "You can only congratulate your friends." });
    const again = await Notification.exists({ from: me, student: friendId, type: "congrats", body: new RegExp("^" + key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\|") });
    if (again) return res.json({ ok: true, already: true });
    const kind = key.split(":")[1];
    const line = { streak: "Congratulations on your streak!", league: "Congratulations on moving up in the league!", focus: "Congratulations on a great study day!", tasks: "Congratulations on finishing so many tasks!", path: "Congratulations on finishing a whole subject!", week: "Congratulations on studying almost every day this week!" }[kind];
    await Notification.create({ student: friendId, type: "congrats", title: `${displayOf(req.student)} congratulated you`, body: `${key}|${line}`.slice(0, 300), from: me });
    res.json({ ok: true });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send the congratulations right now." });
  }
});

// POST /api/friends/nudge { ids: [friend ids] } -> a notification "X nudged you" for each friend (once a day per friend)
router.post("/nudge", async (req, res) => {
  try {
    const me = req.student._id;
    const raw = Array.isArray(req.body?.ids) ? req.body.ids : [];
    const ids = [...new Set(raw.filter((x) => typeof x === "string" && mongoose.isValidObjectId(x)))].slice(0, 10);
    if (!ids.length) return res.status(400).json({ message: "Pick a friend to nudge." });
    const links = await Friendship.find({
      status: "accepted",
      $or: [{ requester: me, recipient: { $in: ids } }, { recipient: me, requester: { $in: ids } }],
    }).select("requester recipient").lean();
    const friendIds = new Set(links.map((l) => String(String(l.requester) === String(me) ? l.recipient : l.requester)));
    const hidden = new Set((await blockedIds(me)).map(String));
    const start = new Date(); start.setUTCHours(0, 0, 0, 0);
    const already = await Notification.find({ from: me, type: "streak", title: /nudged you/, createdAt: { $gte: start } }).select("student").lean();
    const done = new Set(already.map((n) => String(n.student)));
    const sent = [];
    for (const id of ids) {
      if (!friendIds.has(id) || hidden.has(id) || done.has(id)) continue;
      await Notification.create({
        student: id,
        type: "streak",
        title: `${displayOf(req.student)} nudged you`,
        body: "Study today to keep your streak alive.",
        from: me,
      });
      sent.push(id);
    }
    res.json({ sent, skipped: ids.length - sent.length });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send the nudge right now." });
  }
});

// POST /api/friends/:userId/block -> removes the friendship and stops requests both ways.
router.post("/:userId/block", async (req, res) => {
  try {
    const other = req.params.userId;
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const me = req.student._id;
    if (String(other) === String(me)) return res.status(400).json({ message: "You cannot block yourself." });
    const target = await Student.findById(other).select("_id").lean();
    if (!target) return res.status(404).json({ message: "That person could not be found." });

    await Block.updateOne({ blocker: me, blocked: other }, { $setOnInsert: { blocker: me, blocked: other } }, { upsert: true });
    await Friendship.deleteMany({
      $or: [{ requester: me, recipient: other }, { requester: other, recipient: me }],
    });
    await Notification.deleteMany({
      type: { $in: ["friend_request", "friend_accepted"] },
      $or: [{ student: me, from: other }, { student: other, from: me }],
    });
    res.json({ ok: true });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not block that person right now." });
  }
});

// POST /api/friends/:userId/report  { reason, details? } -> saves a report for review.
const REPORT_REASONS = ["spam", "harassment", "inappropriate", "fake", "other"];
router.post("/:userId/report", async (req, res) => {
  try {
    const other = req.params.userId;
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const me = req.student._id;
    if (String(other) === String(me)) return res.status(400).json({ message: "You cannot report yourself." });
    const reason = typeof req.body?.reason === "string" ? req.body.reason : "";
    if (!REPORT_REASONS.includes(reason)) return res.status(400).json({ message: "Choose a reason." });
    const details = typeof req.body?.details === "string" ? req.body.details.trim().slice(0, 500) : "";
    const target = await Student.findById(other).select("_id").lean();
    if (!target) return res.status(404).json({ message: "That person could not be found." });

    // One open report per person and reason in a day is enough.
    const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const dup = await Report.exists({ reporter: me, reported: other, reason, createdAt: { $gte: dayAgo } });
    if (!dup) await Report.create({ reporter: me, reported: other, reason, details });
    res.json({ ok: true });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send your report right now." });
  }
});

// Pays the one-time friend bonus to both people (never twice for the same pair).
async function payBonus(row) {
  const claimed = await Friendship.findOneAndUpdate(
    { _id: row._id, bonusPaid: { $ne: true } },
    { $set: { bonusPaid: true } },
    { new: true }
  ).lean();
  if (!claimed) return 0;
  await award(row.requester, FRIEND_BONUS);
  await award(row.recipient, FRIEND_BONUS);
  return FRIEND_BONUS;
}

// POST /api/friends/request  { userId } or { email }  -> asks that person to be friends
router.post("/request", async (req, res) => {
  try {
    const me = req.student._id;
    let target = null;
    const userId = req.body?.userId;
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";

    if (userId !== undefined) {
      if (typeof userId !== "string" || !mongoose.isValidObjectId(userId)) {
        return res.status(400).json({ message: "Invalid person." });
      }
      target = await Student.findById(userId).select(USER_FIELDS).lean();
    } else if (email) {
      if (email.length > 254 || !email.includes("@")) {
        return res.status(400).json({ message: "Enter a valid email address." });
      }
      target = await Student.findOne({ email }).select(USER_FIELDS).lean();
    } else {
      return res.status(400).json({ message: "Tell us who to add." });
    }

    // Same answer whether or not the account exists, so emails cannot be probed.
    if (!target) return res.json({ status: "sent", message: "Request sent, if that person has StudyOS." });
    if (String(target._id) === String(me)) {
      return res.status(400).json({ message: "You cannot add yourself." });
    }

    // A block in either direction: answer like an unknown person so nobody learns who blocked whom.
    if (await isBlocked(me, target._id)) {
      return res.json({ status: "sent", message: "Request sent, if that person has StudyOS." });
    }

    const existing = await Friendship.findOne({
      $or: [
        { requester: me, recipient: target._id },
        { requester: target._id, recipient: me },
      ],
    });

    if (existing) {
      if (existing.status === "accepted") {
        return res.json({ status: "friends", message: "You are already friends.", user: publicUser(target) });
      }
      if (String(existing.requester) === String(me)) {
        return res.json({ status: "sent", message: "Request already sent." });
      }
      // They already asked me: asking back means yes.
      existing.status = "accepted";
      await existing.save();
      const bonus = await payBonus(existing);
      await Notification.create({
        student: target._id,
        type: "friend_accepted",
        title: `${displayOf(req.student)} is now your friend`,
        body: bonus ? `You both earned ${bonus} gems.` : "",
        from: me,
      });
      return res.json({ status: "friends", message: "You are now friends!", bonus, user: publicUser(target) });
    }

    const count = await Friendship.countDocuments({ $or: [{ requester: me }, { recipient: me }] });
    if (count >= MAX_FRIENDS) return res.status(400).json({ message: "You have reached the friends limit." });

    try {
      await Friendship.create({ requester: me, recipient: target._id, status: "pending" });
    } catch (error) {
      if (error?.code !== 11000) throw error; // sent in a parallel request
      return res.json({ status: "sent", message: "Request already sent." });
    }
    await Notification.create({
      student: target._id,
      type: "friend_request",
      title: `${displayOf(req.student)} wants to follow you`,
      body: "Accept or decline this request. If you accept, you both become friends and earn gems.",
      from: me,
    });
    res.json({ status: "sent", message: "Request sent.", user: publicUser(target) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not send that request right now." });
  }
});


// ---------- Find friends: search by name, suggestions, streak invites ----------
const escRe = (s) => String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function relationsOf(me, ids) {
  const rel = new Map();
  if (!ids.length) return rel;
  const links = await Friendship.find({ $or: [{ requester: me, recipient: { $in: ids } }, { recipient: me, requester: { $in: ids } }] }).lean();
  for (const row of links) {
    const mine = String(row.requester) === String(me);
    rel.set(String(mine ? row.recipient : row.requester), row.status === "accepted" ? "friends" : mine ? "sent" : "incoming");
  }
  return rel;
}
async function avatarsOf(ids) {
  if (!ids.length) return new Map();
  const rows = await StudentSettings.find({ student: { $in: ids } }).select("student prefs.avatar").lean();
  return new Map(rows.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
}
async function friendIdsOf(who) {
  const rows = await Friendship.find({ status: "accepted", $or: [{ requester: who }, { recipient: who }] }).select("requester recipient").lean();
  return rows.map((f) => String(String(f.requester) === String(who) ? f.recipient : f.requester));
}

// GET /api/friends/search?q=  -> people on StudyOS by name or @username
router.get("/search", async (req, res) => {
  try {
    const me = req.student._id;
    const q = String(req.query.q || "").trim().replace(/^@/, "").slice(0, 40);
    if (q.length < 2) return res.json({ results: [] });
    const hidden = await blockedIds(me);
    const rx = new RegExp(escRe(q), "i");
    const word = new RegExp("(^|\\s)" + escRe(q), "i");
    const found = await Student.find({ _id: { $nin: [me, ...hidden] }, $or: [{ name: rx }, { displayName: rx }] })
      .select("name displayName picture gems createdAt").limit(60).lean();
    // usernames are made from the display name, so also match "abdulmohtasim38"-style searches
    const ql = q.toLowerCase().replace(/[^a-z0-9]/g, "");
    let list = found;
    if (ql.length >= 3 && found.length < 60) {
      const more = await Student.find({ _id: { $nin: [me, ...hidden, ...found.map((s) => s._id)] } })
        .select("name displayName picture gems createdAt").sort({ createdAt: -1 }).limit(400).lean();
      list = found.concat(more.filter((s) => handleOf(s).includes(ql)).slice(0, 20));
    }
    const score = (s) => { const n = String(s.displayName || s.name || ""); return (n.toLowerCase() === q.toLowerCase() ? 3 : 0) + (word.test(n) ? 2 : 0) + (n.toLowerCase().startsWith(q.toLowerCase()) ? 1 : 0); };
    list.sort((a, b) => score(b) - score(a));
    list = list.slice(0, 30);
    const ids = list.map((s) => s._id);
    const [rel, av, myFriends] = await Promise.all([relationsOf(me, ids), avatarsOf(ids), friendIdsOf(me)]);
    const mineSet = new Set(myFriends);
    const results = await Promise.all(list.map(async (s) => {
      const theirs = await friendIdsOf(s._id);
      const both = theirs.filter((id) => mineSet.has(id));
      let via = "";
      if (both.length) { const p = await Student.findById(both[0]).select("name displayName").lean(); via = p ? (p.displayName || p.name) : ""; }
      return { id: String(s._id), name: s.displayName || s.name, username: handleOf(s), picture: s.picture || "", avatar: av.get(String(s._id)) || "", relation: rel.get(String(s._id)) || "none", mutualCount: both.length, via };
    }));
    res.json({ results });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not search right now." });
  }
});

// GET /api/friends/suggestions -> friends of your friends first, then new people
router.get("/suggestions", async (req, res) => {
  try {
    const me = req.student._id;
    const hidden = (await blockedIds(me)).map(String);
    const links = await Friendship.find({ $or: [{ requester: me }, { recipient: me }] }).select("requester recipient").lean();
    const taken = new Set([String(me), ...hidden, ...links.map((l) => String(String(l.requester) === String(me) ? l.recipient : l.requester))]);
    const mine = await friendIdsOf(me);
    const count = new Map();
    const via = new Map();
    if (mine.length) {
      const rows = await Friendship.find({ status: "accepted", $or: [{ requester: { $in: mine } }, { recipient: { $in: mine } }] }).select("requester recipient").limit(3000).lean();
      const mineSet = new Set(mine);
      for (const r of rows) {
        const a = String(r.requester), b = String(r.recipient);
        const [friend, other] = mineSet.has(a) ? [a, b] : [b, a];
        if (taken.has(other)) continue;
        count.set(other, (count.get(other) || 0) + 1);
        if (!via.has(other)) via.set(other, friend);
      }
    }
    let ids = [...count.keys()].sort((x, y) => count.get(y) - count.get(x)).slice(0, 30);
    if (ids.length < 30) {
      const fresh = await Student.find({ _id: { $nin: [...taken, ...ids].filter((x) => mongoose.isValidObjectId(x)) } })
        .select("_id").sort({ createdAt: -1 }).limit(30 - ids.length).lean();
      ids = ids.concat(fresh.map((s) => String(s._id)));
    }
    const [people, av] = await Promise.all([
      Student.find({ _id: { $in: ids } }).select("name displayName picture createdAt").lean(),
      avatarsOf(ids),
    ]);
    const viaIds = [...new Set(ids.map((i) => via.get(i)).filter(Boolean))];
    const viaPeople = viaIds.length ? await Student.find({ _id: { $in: viaIds } }).select("name displayName").lean() : [];
    const viaName = new Map(viaPeople.map((p) => [String(p._id), p.displayName || p.name]));
    const byId = new Map(people.map((p) => [String(p._id), p]));
    res.json({
      suggestions: ids.map((i) => byId.get(i)).filter(Boolean).map((s) => {
        const id = String(s._id), n = count.get(id) || 0;
        return { id, name: s.displayName || s.name, username: handleOf(s), picture: s.picture || "", avatar: av.get(id) || "", mutualCount: n, via: n ? viaName.get(via.get(id)) || "" : "", relation: "none" };
      }),
    });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not load suggestions right now." });
  }
});

// Friend Streak invites: up to 3 a day. GET shows who you invited today; POST sends one.
const STREAK_INVITES_PER_DAY = 3;
const todayStart = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return d; };
async function invitedToday(me) {
  const rows = await Notification.find({ type: "streak", from: me, createdAt: { $gte: todayStart() }, title: /Friend Streak/ }).select("student").lean();
  return [...new Set(rows.map((r) => String(r.student)))];
}
router.get("/streak-invites", async (req, res) => {
  try {
    const sent = await invitedToday(req.student._id);
    res.json({ invited: sent, remaining: Math.max(0, STREAK_INVITES_PER_DAY - sent.length), perDay: STREAK_INVITES_PER_DAY });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not load your invites." });
  }
});
router.post("/:userId/streak-invite", async (req, res) => {
  try {
    const me = req.student._id;
    const other = req.params.userId;
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const link = await Friendship.findOne({ status: "accepted", $or: [{ requester: me, recipient: other }, { requester: other, recipient: me }] }).lean();
    if (!link) return res.status(403).json({ message: "You can only invite your friends." });
    if (await isBlocked(me, other)) return res.status(403).json({ message: "You cannot invite this person." });
    const sent = await invitedToday(me);
    if (sent.includes(String(other))) return res.json({ ok: true, already: true, remaining: Math.max(0, STREAK_INVITES_PER_DAY - sent.length) });
    if (sent.length >= STREAK_INVITES_PER_DAY) return res.status(429).json({ message: "No invites left today. Try again tomorrow." });
    await Notification.create({ student: other, type: "streak", from: me, title: `${displayOf(req.student)} invited you to a Friend Streak`.slice(0, 120), body: "Study on the same day to keep your Friend Streak going." });
    res.json({ ok: true, remaining: Math.max(0, STREAK_INVITES_PER_DAY - sent.length - 1) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send the invite." });
  }
});

// POST /api/friends/respond  { userId, accept }  -> answer a request someone sent me
router.post("/respond", async (req, res) => {
  try {
    const me = req.student._id;
    const userId = req.body?.userId;
    if (typeof userId !== "string" || !mongoose.isValidObjectId(userId)) {
      return res.status(400).json({ message: "Invalid person." });
    }
    const accept = req.body?.accept === true;
    const row = await Friendship.findOne({ requester: userId, recipient: me, status: "pending" });
    if (!row) return res.status(404).json({ message: "That request is no longer there." });

    if (!accept) {
      await Friendship.deleteOne({ _id: row._id });
      await Notification.deleteMany({ student: me, type: "friend_request", from: userId });
      return res.json({ status: "declined" });
    }

    row.status = "accepted";
    await row.save();
    const bonus = await payBonus(row);
    await Notification.deleteMany({ student: me, type: "friend_request", from: userId });
    await Notification.create({
      student: userId,
      type: "friend_accepted",
      title: `${displayOf(req.student)} accepted your request`,
      body: bonus ? `You both earned ${bonus} gems.` : "",
      from: me,
    });
    const doc = await Student.findById(me).select("gems").lean();
    res.json({ status: "friends", bonus, gems: doc?.gems || 0 });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not answer that request right now." });
  }
});

// DELETE /api/friends/:userId  (remove a friend, cancel my request or decline theirs)
router.delete("/:userId", async (req, res) => {
  try {
    const other = req.params.userId;
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const me = req.student._id;
    await Friendship.deleteMany({
      $or: [
        { requester: me, recipient: other },
        { requester: other, recipient: me },
      ],
    });
    res.json({ status: "removed" });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ error: "Could not remove that friend right now." });
  }
});

module.exports = router;
