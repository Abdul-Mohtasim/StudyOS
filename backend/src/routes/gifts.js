"use strict";

// Gift circle: invite friends to exchange gem gifts. Once a friend accepts, your gifts reach them.
//   GET  /api/gifts           -> { members, nextAt, amount, max, gems }
//   POST /api/gifts/invite    { userId }            ask a friend to join your gift circle
//   POST /api/gifts/respond   { userId, accept }    answer an invite someone sent you
//   POST /api/gifts/send      {}                    send the gems to everyone who accepted (one batch every 24 hours)
const express = require("express");
const mongoose = require("mongoose");
const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const GiftLink = require("../models/GiftLink");
const GiftInbox = require("../models/GiftInbox");
const Block = require("../models/Block");
const StudentSettings = require("../models/StudentSettings");
const Notification = require("../models/Notification");
const requireAuth = require("../middleware/auth");
const { forgetStudent } = require("../middleware/auth");
const { GIFT_AMOUNT } = require("../services/shop");

const router = express.Router();
router.use(requireAuth);

const COOLDOWN_MS = 24 * 60 * 60 * 1000;
const MAX_RECIPIENTS = 5;
const displayOf = (s) => (s && (s.displayName || s.name)) || "Someone";
const oid = (x) => new mongoose.Types.ObjectId(String(x));

async function friendIds(me) {
  const rows = await Friendship.find({ status: "accepted", $or: [{ requester: me }, { recipient: me }] }).select("requester recipient").lean();
  const ids = rows.map((f) => String(String(f.requester) === String(me) ? f.recipient : f.requester));
  const bl = await Block.find({ $or: [{ blocker: me }, { blocked: me }] }).select("blocker blocked").lean();
  const hidden = new Set(bl.map((r) => String(String(r.blocker) === String(me) ? r.blocked : r.blocker)));
  return [...new Set(ids)].filter((i) => !hidden.has(i));
}

// Gifts waiting for me, grouped by sender: { total, count, gifts: [{ id, name, picture, avatar, amount }] }
async function inboxOf(me) {
  const rows = await GiftInbox.find({ to: me, claimedAt: null }).select("from amount").lean();
  if (!rows.length) return { total: 0, count: 0, gifts: [] };
  const by = new Map();
  for (const r of rows) by.set(String(r.from), (by.get(String(r.from)) || 0) + r.amount);
  const ids = [...by.keys()].map(oid);
  const [people, settings] = await Promise.all([
    Student.find({ _id: { $in: ids } }).select("name displayName picture").lean(),
    StudentSettings.find({ student: { $in: ids } }).select("student prefs.avatar").lean(),
  ]);
  const av = new Map(settings.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
  const who = new Map(people.map((p) => [String(p._id), p]));
  const gifts = [...by.entries()].map(([id, amount]) => {
    const p = who.get(id);
    return { id, name: displayOf(p), picture: (p && p.picture) || "", avatar: av.get(id) || "", amount };
  });
  return { total: rows.reduce((a, r) => a + r.amount, 0), count: gifts.length, gifts };
}

async function view(me) {
  const v = await viewBase(me);
  try { v.inbox = await inboxOf(me); } catch (e) { v.inbox = { total: 0, count: 0, gifts: [] }; }
  return v;
}

async function viewBase(me) {
  const [ids, meDoc] = await Promise.all([friendIds(me), Student.findById(me).select("gems giftSentAt").lean()]);
  if (!ids.length) return { members: [], nextAt: 0, amount: GIFT_AMOUNT, max: MAX_RECIPIENTS, gems: (meDoc && meDoc.gems) || 0 };
  const oids = ids.map(oid);
  const [links, people, settings] = await Promise.all([
    GiftLink.find({ $or: [{ from: me, to: { $in: oids } }, { to: me, from: { $in: oids } }] }).lean(),
    Student.find({ _id: { $in: oids } }).select("name displayName picture").lean(),
    StudentSettings.find({ student: { $in: oids } }).select("student prefs.avatar").lean(),
  ]);
  const av = new Map(settings.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
  const linkOf = new Map();
  for (const l of links) linkOf.set(String(String(l.from) === String(me) ? l.to : l.from), l);
  const members = people.map((p) => {
    const id = String(p._id), l = linkOf.get(id);
    let state = "none";
    if (l) state = l.status === "accepted" ? "accepted" : String(l.from) === String(me) ? "pending" : "incoming";
    return { id, name: displayOf(p), picture: p.picture || "", avatar: av.get(id) || "", state };
  });
  const order = { accepted: 0, incoming: 1, pending: 2, none: 3 };
  members.sort((a, b) => order[a.state] - order[b.state] || a.name.localeCompare(b.name));
  const last = meDoc && meDoc.giftSentAt ? new Date(meDoc.giftSentAt).getTime() : 0;
  const nextAt = last && last + COOLDOWN_MS > Date.now() ? last + COOLDOWN_MS : 0;
  return { members, nextAt, amount: GIFT_AMOUNT, max: MAX_RECIPIENTS, gems: (meDoc && meDoc.gems) || 0 };
}

router.get("/", async (req, res) => {
  try {
    res.json(await view(req.student._id));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your gift circle." });
  }
});

async function mustBeFriends(me, other) {
  if (!mongoose.isValidObjectId(other) || String(other) === String(me)) return "Pick a friend.";
  const ids = await friendIds(me);
  if (!ids.includes(String(other))) return "You can only do this with your friends.";
  return "";
}

router.post("/invite", async (req, res) => {
  try {
    const me = req.student._id, other = String(req.body && req.body.userId || "");
    const bad = await mustBeFriends(me, other);
    if (bad) return res.status(403).json({ message: bad });
    const exist = await GiftLink.findOne({ $or: [{ from: me, to: other }, { from: other, to: me }] });
    if (exist) {
      // they already invited me: asking back is the same as accepting
      if (String(exist.from) === String(other) && exist.status === "pending") {
        exist.status = "accepted";
        await exist.save();
        return res.json({ ok: true, status: "accepted" });
      }
      return res.json({ ok: true, status: exist.status === "accepted" ? "accepted" : "pending", already: true });
    }
    await GiftLink.create({ from: me, to: other, status: "pending" });
    await Notification.create({ student: other, type: "gift", from: me, title: `${displayOf(req.student)} invited you to send gifts together`.slice(0, 120), body: "Accept in Friends, then you can send each other gem gifts." });
    res.json({ ok: true, status: "pending" });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send the invite." });
  }
});

router.post("/respond", async (req, res) => {
  try {
    const me = req.student._id, other = String(req.body && req.body.userId || "");
    if (!mongoose.isValidObjectId(other)) return res.status(400).json({ message: "Invalid person." });
    const row = await GiftLink.findOne({ from: other, to: me, status: "pending" });
    if (!row) return res.status(404).json({ message: "That invite is no longer there." });
    if (req.body && req.body.accept === true) {
      row.status = "accepted";
      await row.save();
      await Notification.create({ student: other, type: "gift", from: me, title: `${displayOf(req.student)} joined your gift circle`.slice(0, 120), body: "Your gifts will reach them now." });
      return res.json({ ok: true, status: "accepted" });
    }
    await GiftLink.deleteOne({ _id: row._id });
    res.json({ ok: true, status: "declined" });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not answer that invite." });
  }
});

router.post("/send", async (req, res) => {
  const me = req.student._id;
  let claimed = false, prev = null, targets = [], sent = 0;
  try {
    const ids = await friendIds(me);
    const links = ids.length ? await GiftLink.find({ status: "accepted", $or: [{ from: me, to: { $in: ids.map(oid) } }, { to: me, from: { $in: ids.map(oid) } }] }).lean() : [];
    targets = [...new Set(links.map((l) => String(String(l.from) === String(me) ? l.to : l.from)))].slice(0, MAX_RECIPIENTS);
    if (!targets.length) return res.status(409).json({ message: "Nobody has accepted yet. Invite a friend first.", ...(await view(me)) });
    const total = targets.length * GIFT_AMOUNT;

    // 1. claim the 24 hour window with ONE atomic update, so two taps (or two phones) can never both send
    const now = new Date(), before = new Date(now.getTime() - COOLDOWN_MS);
    const taken = await Student.findOneAndUpdate(
      { _id: me, gems: { $gte: total }, $or: [{ giftSentAt: null }, { giftSentAt: { $lte: before } }] },
      { $set: { giftSentAt: now }, $inc: { gems: -total } },
      { new: false }
    ).select("gems giftSentAt").lean();
    if (!taken) {
      const v = await view(me);
      if (v.nextAt) return res.status(429).json({ message: "You already sent your gifts. Try again when the timer ends.", ...v });
      return res.status(409).json({ message: "Not enough gems.", ...v });
    }
    claimed = true;
    prev = taken.giftSentAt || null;

    // 2. pay everyone; a friend whose account is gone gets their share back to you
    // The gems wait in the friend's inbox until they tap "Receive gifts" (see POST /claim).
    for (const id of targets) {
      const exists = await Student.exists({ _id: id });
      if (exists) {
        await GiftInbox.create({ from: me, to: id, amount: GIFT_AMOUNT });
        sent += 1;
        try { await Notification.create({ student: id, type: "gems", from: me, title: `${displayOf(req.student)} sent you ${GIFT_AMOUNT} gems`.slice(0, 120), body: "Open the Feed and tap Receive gifts." }); } catch (e3) { /* the gift is saved; the notice is only a bonus */ }
      }
    }
    if (sent < targets.length) await Student.updateOne({ _id: me }, { $inc: { gems: (targets.length - sent) * GIFT_AMOUNT } });
    if (!sent) await Student.updateOne({ _id: me }, { $set: { giftSentAt: prev } });
    forgetStudent(me);
    res.json({ ok: true, sent, ...(await view(me)) });
  } catch (error) {
    req.log?.error?.(error);
    // whatever was not paid goes back to the sender, and the 24 hour window is only kept if at least one gift arrived
    if (claimed) {
      try {
        const back = (targets.length - sent) * GIFT_AMOUNT;
        const upd = { $inc: { gems: back } };
        if (!sent) upd.$set = { giftSentAt: prev };
        if (back > 0 || !sent) await Student.updateOne({ _id: me }, upd);
        forgetStudent(me);
      } catch (e2) { req.log?.error?.(e2); }
    }
    res.status(500).json({ message: "Could not send the gifts. Anything that did not go through was given back." });
  }
});

// Receive every waiting gift at once. Each row is claimed with one atomic update, so a double tap can never pay twice.
router.post("/claim", async (req, res) => {
  const me = req.student._id;
  const won = [];
  try {
    const rows = await GiftInbox.find({ to: me, claimedAt: null }).lean();
    const when = new Date();
    for (const r of rows) {
      const u = await GiftInbox.findOneAndUpdate({ _id: r._id, claimedAt: null }, { $set: { claimedAt: when } }, { new: false }).select("_id").lean();
      if (u) won.push(r);
    }
    const total = won.reduce((a, r) => a + r.amount, 0);
    if (total > 0) {
      try {
        await Student.updateOne({ _id: me }, { $inc: { gems: total } });
      } catch (e) {
        await GiftInbox.updateMany({ _id: { $in: won.map((r) => r._id) } }, { $set: { claimedAt: null } });
        throw e;
      }
      forgetStudent(me);
    }
    const by = new Map();
    for (const r of won) by.set(String(r.from), (by.get(String(r.from)) || 0) + r.amount);
    const ids = [...by.keys()].map(oid);
    const [people, settings] = ids.length ? await Promise.all([
      Student.find({ _id: { $in: ids } }).select("name displayName picture").lean(),
      StudentSettings.find({ student: { $in: ids } }).select("student prefs.avatar").lean(),
    ]) : [[], []];
    const av = new Map(settings.map((s) => [String(s.student), s.prefs && typeof s.prefs.avatar === "string" ? s.prefs.avatar.slice(0, 200) : ""]));
    const who = new Map(people.map((p) => [String(p._id), p]));
    const gifts = [...by.entries()].map(([id, amount]) => {
      const p = who.get(id);
      return { id, name: displayOf(p), picture: (p && p.picture) || "", avatar: av.get(id) || "", amount };
    });
    res.json({ ok: true, claimed: total, gifts, ...(await view(me)) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not receive your gifts. Try again." });
  }
});

module.exports = router;
