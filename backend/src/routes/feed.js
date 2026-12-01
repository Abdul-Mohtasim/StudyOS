"use strict";

// Feed: what you and your friends studied lately, with hearts.
//   GET  /api/feed        -> { items: [{ key, owner, kind, n, at, likes, liked, likers }] }
//   POST /api/feed/like   { key, on }  heart or un-heart one card (only for cards of you and your friends)
const express = require("express");
const mongoose = require("mongoose");
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const Block = require("../models/Block");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const StudentSettings = require("../models/StudentSettings");
const FeedLike = require("../models/FeedLike");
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
    byKey.get(r.key).push(String(r.user));
  }
  const ids = [...new Set(rows.map((r) => String(r.user)))].slice(0, 400);
  const [people, sets] = await Promise.all([
    ids.length ? Student.find({ _id: { $in: ids.map(oid) } }).select("name displayName picture").lean() : [],
    ids.length ? StudentSettings.find({ student: { $in: ids.map(oid) } }).select("student prefs.avatar").lean() : [],
  ]);
  const av = new Map(sets.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
  const who = new Map(people.map((p) => [String(p._id), { id: String(p._id), name: displayOf(p), picture: p.picture || "", avatar: av.get(String(p._id)) || "" }]));
  const out = new Map();
  for (const k of keys) {
    const list = byKey.get(k) || [];
    const mine = list.includes(String(meId));
    // "you" first, then the newest hearts
    const order = [...(mine ? [String(meId)] : []), ...list.filter((u) => u !== String(meId))];
    out.set(k, { likes: list.length, liked: mine, likers: order.slice(0, 3).map((u) => (who.get(u) ? { ...who.get(u), me: u === String(meId) } : null)).filter(Boolean) });
  }
  return out;
};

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
      items: top.map((c) => ({ key: c.key, owner: person.get(c.owner), kind: c.kind, n: c.n, at: c.at, ...(lk.get(c.key) || { likes: 0, liked: false, likers: [] }) })),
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
    const m = /^([a-f0-9]{24}):(\w+):(\d{4}-\d{2}-\d{2})$/.exec(key);
    if (!m || !KINDS.includes(m[2])) return res.status(400).json({ message: "That card is not available." });
    const age = Date.now() - new Date(m[3] + "T00:00:00.000Z").getTime();
    if (!(age > -2 * DAY_MS && age < 8 * DAY_MS)) return res.status(400).json({ message: "That card is too old to like." });
    if (m[1] !== String(me) && !(await friendIds(me)).includes(m[1])) return res.status(403).json({ message: "You can only like your friends' cards." });
    if (on) {
      try { await FeedLike.updateOne({ key, user: me }, { $setOnInsert: { key, user: me } }, { upsert: true }); }
      catch (err) { if (!err || err.code !== 11000) throw err; }
    } else {
      await FeedLike.deleteOne({ key, user: me });
    }
    const info = (await likersOf([key], me)).get(key);
    res.json({ key, ...info });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save your like." });
  }
});

module.exports = router;
