"use strict";

// Feed: what you and your friends studied lately, with hearts.
//   GET  /api/feed        -> { items: [{ key, owner, kind, n, at, likes, liked, likers }] }
//   POST /api/feed/like   { key, on, kind }  react to a card (heart, fire, star, bolt, smile) or take it back
//   GET  /api/feed/comments?key=   POST /api/feed/comment { key, text }   DELETE /api/feed/comment/:id
//   GET  /api/feed/activity   POST /api/feed/seen    reactions and comments on your cards (for the Feed dot and phone notifications)
const express = require("express");
const mongoose = require("mongoose");
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const Block = require("../models/Block");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const StudentSettings = require("../models/StudentSettings");
const FeedLike = require("../models/FeedLike");
const FeedComment = require("../models/FeedComment");
const Notification = require("../models/Notification");
const { REACTIONS } = FeedLike;
const StudentSettingsModel = StudentSettings;
const { wants } = require("../services/feedAlerts");
const requireAuth = require("../middleware/auth");

const router = express.Router();
router.use(requireAuth);

const DAY_MS = 24 * 60 * 60 * 1000;
const KINDS = ["focus", "tasks", "streak", "goal"];
const GOALS = [3, 7, 14, 30, 60, 100, 180, 365];
const displayOf = (s) => (s && (s.displayName || s.name)) || "Someone";
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const oid = (x) => new mongoose.Types.ObjectId(String(x));

async function friendIds(me) {
  const rows = await Friendship.find({ status: "accepted", $or: [{ requester: me }, { recipient: me }] }).select("requester recipient").lean();
  const ids = rows.map((f) => String(String(f.requester) === String(me) ? f.recipient : f.requester));
  const bl = await Block.find({ $or: [{ blocker: me }, { blocked: me }] }).select("blocker blocked").lean();
  const hidden = new Set(bl.map((r) => String(String(r.blocker) === String(me) ? r.blocked : r.blocker)));
  return [...new Set(ids)].filter((i) => !hidden.has(i));
}

// Current streak: days in a row (ending today or yesterday) with a focus session or a finished task.
function streakOf(days) {
  let n = 0;
  let t = Date.now();
  if (!days.has(dayKey(t))) t -= DAY_MS;
  while (days.has(dayKey(t))) { n++; t -= DAY_MS; }
  return n;
}

const likersOf = async (keys, meId) => {
  const rows = await FeedLike.find({ key: { $in: keys } }).sort({ createdAt: -1 }).limit(keys.length * 40).lean();
  const byKey = new Map();
  for (const r of rows) {
    if (!byKey.has(r.key)) byKey.set(r.key, []);
    byKey.get(r.key).push(r);
  }
  const ids = [...new Set(rows.map((r) => String(r.user)))].slice(0, 400);
  const [people, sets, cmts] = await Promise.all([
    ids.length ? Student.find({ _id: { $in: ids.map(oid) } }).select("name displayName picture").lean() : [],
    ids.length ? StudentSettings.find({ student: { $in: ids.map(oid) } }).select("student prefs.avatar").lean() : [],
    FeedComment.aggregate([{ $match: { key: { $in: keys } } }, { $group: { _id: "$key", n: { $sum: 1 } } }]),
  ]);
  const av = new Map(sets.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
  const who = new Map(people.map((p) => [String(p._id), { id: String(p._id), name: displayOf(p), picture: p.picture || "", avatar: av.get(String(p._id)) || "" }]));
  const cm = new Map(cmts.map((c) => [c._id, c.n]));
  const out = new Map();
  for (const k of keys) {
    const list = byKey.get(k) || [];
    const mineRow = list.find((r) => String(r.user) === String(meId));
    const rx = {};
    for (const r of list) rx[r.kind || "heart"] = (rx[r.kind || "heart"] || 0) + 1;
    // "you" first, then the newest reactions
    const order = [...(mineRow ? [mineRow] : []), ...list.filter((r) => String(r.user) !== String(meId))];
    out.set(k, {
      likes: list.length,
      liked: !!mineRow,
      mine: mineRow ? mineRow.kind || "heart" : "",
      rx,
      cm: cm.get(k) || 0,
      likers: order.slice(0, 3).map((r) => (who.get(String(r.user)) ? { ...who.get(String(r.user)), me: String(r.user) === String(meId), kind: r.kind || "heart" } : null)).filter(Boolean),
    });
  }
  return out;
};

const EMOJI = { heart: "\u2764\uFE0F", fire: "\uD83D\uDD25", star: "\u2B50", bolt: "\u26A1", smile: "\uD83D\uDE04" };
const WHAT = { focus: "study session", tasks: "finished tasks", streak: "streak", goal: "streak goal" };
const parseKey = (key) => {
  const m = /^([a-f0-9]{24}):(\w+):(\d{4}-\d{2}-\d{2})$/.exec(String(key || ""));
  if (!m || !KINDS.includes(m[2])) return null;
  const age = Date.now() - new Date(m[3] + "T00:00:00.000Z").getTime();
  return { owner: m[1], kind: m[2], day: m[3], age };
};
// You can react to or comment on your own cards and your friends' cards.
async function canSee(me, owner) {
  return String(owner) === String(me) || (await friendIds(me)).includes(String(owner));
}
async function notify(student, from, type, title, body, ref) {
  try { await Notification.create({ student, from, type, title: String(title).slice(0, 120), body: String(body || "").slice(0, 300), ref: String(ref || "").slice(0, 80) }); } catch { /* the reaction itself still counts */ }
}

router.get("/", async (req, res) => {
  try {
    const me = req.student._id;
    const fr = (await friendIds(me)).slice(0, 60);
    const ids = [String(me), ...fr];
    const oids = ids.map(oid);
    const since = new Date(Date.now() - 120 * DAY_MS);
    const recent = new Date(Date.now() - 3 * DAY_MS);
    const [people, sets, sess, tasks] = await Promise.all([
      Student.find({ _id: { $in: oids } }).select("name displayName picture").lean(),
      StudentSettings.find({ student: { $in: oids } }).select("student prefs.avatar").lean(),
      FocusSession.aggregate([
        { $match: { student: { $in: oids }, completedAt: { $gte: since } } },
        { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } }, min: { $sum: "$durationMinutes" }, last: { $max: "$completedAt" } } },
      ]),
      Task.aggregate([
        { $match: { student: { $in: oids }, completed: true, deletedAt: null, completedAt: { $gte: since } } },
        { $group: { _id: { s: "$student", d: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } }, n: { $sum: 1 }, last: { $max: "$completedAt" } } },
      ]),
    ]);
    const av = new Map(sets.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
    const person = new Map(people.map((p) => [String(p._id), { id: String(p._id), name: displayOf(p), picture: p.picture || "", avatar: av.get(String(p._id)) || "", me: String(p._id) === String(me) }]));
    const days = new Map(), cards = [];
    const addDay = (id, d) => { if (!days.has(id)) days.set(id, new Set()); days.get(id).add(d); };
    const lastAt = new Map();
    const bump = (id, t) => { const x = new Date(t).getTime(); if (!lastAt.has(id) || lastAt.get(id) < x) lastAt.set(id, x); };
    for (const r of sess) {
      const id = String(r._id.s); addDay(id, r._id.d);
      if (new Date(r.last) >= recent && r.min >= 10 && person.has(id)) cards.push({ owner: id, kind: "focus", n: r.min, day: r._id.d, at: new Date(r.last).getTime() });
      bump(id, r.last);
    }
    for (const r of tasks) {
      const id = String(r._id.s); addDay(id, r._id.d);
      if (new Date(r.last) >= recent && person.has(id)) cards.push({ owner: id, kind: "tasks", n: r.n, day: r._id.d, at: new Date(r.last).getTime() });
      bump(id, r.last);
    }
    const today = dayKey(Date.now());
    for (const id of ids) {
      const s = streakOf(days.get(id) || new Set());
      if (s >= 3 && person.has(id)) cards.push({ owner: id, kind: GOALS.includes(s) ? "goal" : "streak", n: s, day: today, at: lastAt.get(id) || Date.now() });
    }
    cards.sort((a, b) => b.at - a.at);
    const top = cards.slice(0, 40).map((c) => ({ ...c, key: `${c.owner}:${c.kind}:${c.day}` }));
    const lk = top.length ? await likersOf(top.map((c) => c.key), me) : new Map();
    res.json({
      items: top.map((c) => ({ key: c.key, owner: person.get(c.owner), kind: c.kind, n: c.n, at: c.at, ...(lk.get(c.key) || { likes: 0, liked: false, mine: "", rx: {}, cm: 0, likers: [] }) })),
    });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your feed." });
  }
});

router.post("/like", async (req, res) => {
  try {
    const me = req.student._id;
    const key = String((req.body && req.body.key) || "");
    const on = !(req.body && req.body.on === false);
    const kind = REACTIONS.includes(req.body && req.body.kind) ? req.body.kind : "heart";
    const p = parseKey(key);
    if (!p) return res.status(400).json({ message: "That card is not available." });
    if (!(p.age > -2 * DAY_MS && p.age < 8 * DAY_MS)) return res.status(400).json({ message: "That card is too old to react to." });
    if (!(await canSee(me, p.owner))) return res.status(403).json({ message: "You can only react to your friends' cards." });
    let fresh = false;
    if (on) {
      try {
        const r = await FeedLike.updateOne({ key, user: me }, { $set: { kind }, $setOnInsert: { key, user: me } }, { upsert: true });
        fresh = !!(r && (r.upsertedCount || r.upserted));
      } catch (err) { if (!err || err.code !== 11000) throw err; }
    } else {
      await FeedLike.deleteOne({ key, user: me });
    }
    // tell the card's owner once per person and card (not for your own cards)
    if (on && fresh && p.owner !== String(me)) {
      const already = await Notification.exists({ student: oid(p.owner), from: me, type: "like", ref: key });
      if (!already && (await wants(p.owner, "likes"))) {
        // "Aina liked your streak" or "Aina and 2 others liked your streak" (one line per card on the phone)
        const total = await FeedLike.countDocuments({ key, user: { $ne: oid(p.owner) } });
        const others = Math.max(0, total - 1);
        // title = who (like the name beside the picture on other apps), body = what they did
        const what = WHAT[p.kind] || "card";
        const body = kind === "heart" ? `Liked your ${what}` : `Reacted ${EMOJI[kind]} to your ${what}`;
        const who = others ? `${displayOf(req.student)} and ${others} other${others > 1 ? "s" : ""}` : displayOf(req.student);
        await notify(oid(p.owner), me, "like", who, body, key);
      }
    }
    // a round number of reactions on your card is worth a message of its own
    if (on && fresh && p.owner !== String(me)) {
      try {
        const total = await FeedLike.countDocuments({ key });
        if ([5, 10, 25, 50, 100].includes(total) && (await wants(p.owner, "likes"))) {
          const mref = `${key}#m${total}`;
          if (!(await Notification.exists({ student: oid(p.owner), type: "like", ref: mref }))) {
            await notify(oid(p.owner), null, "like", `Your ${WHAT[p.kind] || "card"}`, `Got ${total} reactions! Your friends are cheering you on.`, mref);
          }
        }
      } catch { /* the reaction itself is saved */ }
    }
    const info = (await likersOf([key], me)).get(key);
    res.json({ key, ...info });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save your reaction." });
  }
});

const commentView = (c, who, meId, ownerId) => ({
  id: String(c._id),
  text: c.text,
  at: new Date(c.createdAt).getTime(),
  user: who.get(String(c.user)) || { id: String(c.user), name: "Someone", picture: "", avatar: "" },
  mine: String(c.user) === String(meId),
  canDelete: String(c.user) === String(meId) || String(ownerId) === String(meId),
});
async function whoMap(ids, meId) {
  const list = [...new Set(ids.map(String))].slice(0, 200);
  const [people, sets] = await Promise.all([
    list.length ? Student.find({ _id: { $in: list.map(oid) } }).select("name displayName picture").lean() : [],
    list.length ? StudentSettings.find({ student: { $in: list.map(oid) } }).select("student prefs.avatar").lean() : [],
  ]);
  const av = new Map(sets.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
  return new Map(people.map((p) => [String(p._id), { id: String(p._id), name: displayOf(p), picture: p.picture || "", avatar: av.get(String(p._id)) || "", me: String(p._id) === String(meId) }]));
}

// GET /api/feed/comments?key=...  -> { comments: [...] } oldest first
router.get("/comments", async (req, res) => {
  try {
    const me = req.student._id, key = String(req.query.key || "");
    const p = parseKey(key);
    if (!p) return res.status(400).json({ message: "That card is not available." });
    if (!(await canSee(me, p.owner))) return res.status(403).json({ message: "You can only see comments on your friends' cards." });
    const rows = await FeedComment.find({ key }).sort({ createdAt: 1 }).limit(80).lean();
    const who = await whoMap(rows.map((r) => r.user), me);
    res.json({ key, comments: rows.map((r) => commentView(r, who, me, p.owner)) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load the comments." });
  }
});

// POST /api/feed/comment { key, text }
router.post("/comment", async (req, res) => {
  try {
    const me = req.student._id, key = String((req.body && req.body.key) || "");
    const text = String((req.body && req.body.text) || "").replace(/\s+/g, " ").trim().slice(0, 200);
    const p = parseKey(key);
    if (!p) return res.status(400).json({ message: "That card is not available." });
    if (!text) return res.status(400).json({ message: "Write something first." });
    if (!(p.age > -2 * DAY_MS && p.age < 8 * DAY_MS)) return res.status(400).json({ message: "That card is too old to comment on." });
    if (!(await canSee(me, p.owner))) return res.status(403).json({ message: "You can only comment on your friends' cards." });
    const recent = await FeedComment.countDocuments({ user: me, createdAt: { $gte: new Date(Date.now() - 60 * 1000) } });
    if (recent >= 6) return res.status(429).json({ message: "Slow down a little. Try again in a minute." });
    const row = await FeedComment.create({ key, user: me, text });
    // tell the card's owner, and the others who commented on it (never yourself)
    const others = await FeedComment.distinct("user", { key });
    const targets = new Set([p.owner, ...others.map(String)]);
    targets.delete(String(me));
    const name = displayOf(req.student), snippet = text.length > 80 ? text.slice(0, 77) + "..." : text;
    for (const t of [...targets].slice(0, 10)) {
      if (!(await wants(t, "comments"))) continue;
      const mineCard = t === p.owner;
      await notify(oid(t), me, "comment", name, mineCard ? `Commented: "${snippet}"` : `Also commented: "${snippet}"`, key);
    }
    const who = await whoMap([me], me);
    const total = await FeedComment.countDocuments({ key });
    res.json({ key, cm: total, comment: commentView(row, who, me, p.owner) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not post your comment." });
  }
});

// DELETE /api/feed/comment/:id  (your own comment, or any comment on your own card)
router.delete("/comment/:id", async (req, res) => {
  try {
    const me = req.student._id;
    if (!mongoose.isValidObjectId(req.params.id)) return res.status(400).json({ message: "Invalid comment." });
    const row = await FeedComment.findById(req.params.id).lean();
    if (!row) return res.json({ ok: true, cm: 0 });
    const p = parseKey(row.key);
    if (String(row.user) !== String(me) && !(p && p.owner === String(me))) return res.status(403).json({ message: "You cannot remove that comment." });
    await FeedComment.deleteOne({ _id: row._id });
    res.json({ ok: true, key: row.key, cm: await FeedComment.countDocuments({ key: row.key }) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not remove that comment." });
  }
});

// GET /api/feed/activity -> { unread, items: [{ id, type, title, body, from, key, read, at }] }  (newest first)
// Reactions and comments on your cards. The app shows a phone notification for each new one and a dot on the Feed tab.
router.get("/activity", async (req, res) => {
  try {
    const me = req.student._id, q = { student: me, type: { $in: ["like", "comment"] } };
    const [rows, unread] = await Promise.all([
      Notification.find(q).sort({ createdAt: -1 }).limit(30).lean(),
      Notification.countDocuments({ ...q, read: false }),
    ]);
    res.json({
      unread,
      items: rows.map((n) => ({ id: String(n._id), type: n.type, title: n.title, body: n.body, from: n.from ? String(n.from) : null, key: n.ref || "", read: !!n.read, pushed: !!n.pushed, at: new Date(n.createdAt).getTime() })),
    });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your activity." });
  }
});

// POST /api/feed/seen -> marks the reactions and comments as read (the dot on the Feed tab goes away)
router.post("/seen", async (req, res) => {
  try {
    await Notification.updateMany({ student: req.student._id, type: { $in: ["like", "comment"] }, read: false }, { $set: { read: true } });
    res.json({ unread: 0 });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not update your activity." });
  }
});

// GET /api/feed/prefs -> { likes, comments, friends }   PUT /api/feed/prefs { likes?, comments?, friends? }
const PREF_KEYS = ["likes", "comments", "friends"];
router.get("/prefs", async (req, res) => {
  try {
    const row = await StudentSettingsModel.findOne({ student: req.student._id }).select("prefs.feedNotif").lean();
    const p = (row && row.prefs && row.prefs.feedNotif) || {};
    res.json(Object.fromEntries(PREF_KEYS.map((k) => [k, p[k] !== false])));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your notification settings." });
  }
});
router.put("/prefs", async (req, res) => {
  try {
    const set = {};
    for (const k of PREF_KEYS) if (req.body && typeof req.body[k] === "boolean") set[`prefs.feedNotif.${k}`] = req.body[k];
    if (Object.keys(set).length) await StudentSettingsModel.updateOne({ student: req.student._id }, { $set: set }, { upsert: true, setDefaultsOnInsert: true });
    const row = await StudentSettingsModel.findOne({ student: req.student._id }).select("prefs.feedNotif").lean();
    const p = (row && row.prefs && row.prefs.feedNotif) || {};
    res.json(Object.fromEntries(PREF_KEYS.map((k) => [k, p[k] !== false])));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save your notification settings." });
  }
});

module.exports = router;
