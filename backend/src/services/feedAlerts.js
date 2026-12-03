"use strict";

// Feed notifications that go to FRIENDS when someone does something worth cheering for, plus the per-person on/off switches.
//   friendActivity(student)  call after a focus session or a finished task is saved
//   wants(userId, kind)      kind: "likes" | "comments" | "friends"  (default on)
const mongoose = require("mongoose");
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const Block = require("../models/Block");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const StudentSettings = require("../models/StudentSettings");
const Notification = require("../models/Notification");

const DAY_MS = 24 * 60 * 60 * 1000;
const GOALS = [3, 7, 14, 30, 60, 100, 180, 365];
const MAX_FRIENDS = 30;
const dayKey = (d) => new Date(d).toISOString().slice(0, 10);
const nameOf = (s) => (s && (s.displayName || s.name)) || "A friend";
const oid = (x) => new mongoose.Types.ObjectId(String(x));

async function friendIds(me) {
  const rows = await Friendship.find({ status: "accepted", $or: [{ requester: me }, { recipient: me }] }).select("requester recipient").lean();
  const ids = rows.map((f) => String(String(f.requester) === String(me) ? f.recipient : f.requester));
  const bl = await Block.find({ $or: [{ blocker: me }, { blocked: me }] }).select("blocker blocked").lean();
  const hidden = new Set(bl.map((r) => String(String(r.blocker) === String(me) ? r.blocked : r.blocker)));
  return [...new Set(ids)].filter((i) => !hidden.has(i));
}

// Who has switched this kind off?  -> Set of student ids (as text) among `ids`
async function offAmong(ids, kind) {
  if (!ids.length) return new Set();
  const rows = await StudentSettings.find({ student: { $in: ids.map(oid) } }).select("student prefs.feedNotif").lean();
  const off = new Set();
  for (const r of rows) {
    const p = r.prefs && r.prefs.feedNotif;
    if (p && p[kind] === false) off.add(String(r.student));
  }
  return off;
}
async function wants(userId, kind) {
  try { return !(await offAmong([String(userId)], kind)).has(String(userId)); } catch { return true; }
}

function streakOf(days) {
  let n = 0, t = Date.now();
  if (!days.has(dayKey(t))) t -= DAY_MS;
  while (days.has(dayKey(t))) { n++; t -= DAY_MS; }
  return n;
}

async function friendActivity(me, meDoc) {
  try {
    const since = new Date(Date.now() - 400 * DAY_MS), today = dayKey(Date.now());
    const dayStart = new Date(today + "T00:00:00.000Z");
    const [sess, tasks, minAgg, taskAgg] = await Promise.all([
      FocusSession.aggregate([{ $match: { student: oid(me), completedAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } }]),
      Task.aggregate([{ $match: { student: oid(me), completed: true, deletedAt: null, completedAt: { $gte: since } } }, { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$completedAt" } } } }]),
      FocusSession.aggregate([{ $match: { student: oid(me), completedAt: { $gte: dayStart } } }, { $group: { _id: null, m: { $sum: "$durationMinutes" } } }]),
      Task.countDocuments({ student: oid(me), completed: true, deletedAt: null, completedAt: { $gte: dayStart } }),
    ]);
    const days = new Set([...sess.map((x) => x._id), ...tasks.map((x) => x._id)]);
    const streak = streakOf(days), minutes = (minAgg[0] && minAgg[0].m) || 0;
    // the most exciting thing first; only one message per day for each kind of news
    let kind = "", n = 0, text = "";
    const name = nameOf(meDoc || (await Student.findById(me).select("name displayName").lean()));
    if (GOALS.includes(streak)) { kind = "goal"; n = streak; text = `Reached a ${streak} day streak! Cheer them on.`; }
    else if (minutes >= 60) { kind = "focus"; n = minutes; text = `Studied for ${minutes >= 120 ? Math.floor(minutes / 60) + " hours" : "an hour"} today. Cheer them on.`; }
    else if (taskAgg >= 3) { kind = "tasks"; n = taskAgg; text = `Finished ${taskAgg} tasks today. Cheer them on.`; }
    if (!kind) return 0;
    const ref = `${me}:${kind}:${today}`;
    if (await Notification.exists({ from: oid(me), type: "streak", ref })) return 0;
    const ids = (await friendIds(me)).slice(0, MAX_FRIENDS);
    if (!ids.length) return 0;
    const off = await offAmong(ids, "friends");
    let sent = 0;
    for (const id of ids) {
      if (off.has(id)) continue;
      try { await Notification.create({ student: oid(id), from: oid(me), type: "streak", title: name, body: text, ref }); sent++; } catch { /* next friend */ }
    }
    return sent;
  } catch {
    return 0;
  }
}

module.exports = { friendActivity, wants, offAmong, friendIds };
