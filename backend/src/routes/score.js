"use strict";

// Score on LinkedIn.
//   GET  /api/score?tz=-300      the student's own Study Score and the state of the public link
//   PUT  /api/score/share        { on: true|false, rotate?: true }  turn the public page on or off, or make a new link
const crypto = require("crypto");
const express = require("express");
const Student = require("../models/Student");
const requireAuth = require("../middleware/auth");
const { computeStudyScore } = require("../services/studyScore");

const router = express.Router();
router.use(requireAuth);

const newId = () => crypto.randomBytes(15).toString("base64url"); // 20 characters, not guessable

const shareView = (s) => ({ on: Boolean(s && s.scoreShareOn && s.scoreShareId), id: s && s.scoreShareOn ? s.scoreShareId || null : null });

router.get("/", async (req, res) => {
  try {
    const tz = Number(req.query.tz);
    const me = await Student.findById(req.student._id).select("scoreShareOn scoreShareId scoreTz name displayName").lean();
    const zone = Number.isFinite(tz) ? Math.max(-840, Math.min(840, Math.round(tz))) : (me && me.scoreTz) || 0;
    if (me && Number.isFinite(tz) && me.scoreTz !== zone) await Student.updateOne({ _id: me._id }, { $set: { scoreTz: zone } });
    const score = await computeStudyScore(req.student._id, zone);
    res.json({ ...score, name: (me && (me.displayName || me.name)) || "", share: shareView(me) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not work out your score." });
  }
});

router.put("/share", async (req, res) => {
  try {
    const on = req.body && req.body.on === true;
    const rotate = req.body && req.body.rotate === true;
    const me = await Student.findById(req.student._id).select("scoreShareOn scoreShareId");
    if (!me) return res.status(404).json({ message: "Account not found." });
    if (on && (!me.scoreShareId || rotate)) {
      for (let i = 0; i < 4; i += 1) {
        try { me.scoreShareId = newId(); await me.save(); break; }
        catch (e) { if (e && e.code === 11000 && i < 3) continue; throw e; }
      }
    }
    me.scoreShareOn = on;
    await me.save();
    res.json({ ok: true, share: shareView(me) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not change the public link." });
  }
});

module.exports = router;
