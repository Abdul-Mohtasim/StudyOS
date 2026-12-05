"use strict";

const express = require("express");
const rateLimit = require("express-rate-limit");
const Student = require("../models/Student");
const requireAuth = require("../middleware/auth");
const { forgetStudent } = requireAuth;
const intel = require("../services/intelligence");

const router = express.Router();
router.use(requireAuth);

// Every route works ONLY on req.student (the signed-in student). There is no id in any URL or body, so no one can ask for another student's data.
const mk = (limit) => rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: "draft-8", legacyHeaders: false, message: { message: "Too many requests. Please wait a moment." } });
const heavy = mk(30), light = mk(60);

// GET /api/intelligence/overview?tz=-300  -> score and why, insights, recommendations, plan, subjects, exams, focus, reward personalisation, settings
router.get("/overview", heavy, async (req, res) => {
  try {
    const tz = req.query.tz === undefined ? undefined : Number(req.query.tz);
    // Remember the phone's time zone (the same field the Study Score page uses), so reminders and quiet hours use the student's own clock.
    if (Number.isFinite(tz)) {
      const zone = Math.max(-840, Math.min(840, Math.round(tz)));
      if (req.student.scoreTz !== zone) { await Student.updateOne({ _id: req.student._id }, { $set: { scoreTz: zone } }); forgetStudent(req.student._id); }
    }
    const data = await intel.overview(req.student._id, Number.isFinite(tz) ? tz : undefined);
    if (!data) return res.status(404).json({ message: "Account not found." });
    const [prefs, personal] = await Promise.all([intel.getPrefs(req.student._id), require("../services/intel/rewardsSignals").preview(req.student._id).catch(() => ({ personalize: false, tiers: [] }))]);
    res.json({ ...data, prefs, rewards: personal, privacy: intel.PRIVACY });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your insights. Your data is safe, please try again." });
  }
});

// POST /api/intelligence/feedback { key, action: accept | reject | dismiss | useful | modify }
router.post("/feedback", light, async (req, res) => {
  try {
    const r = await intel.recordFeedback(req.student._id, req.body && req.body.key, req.body && req.body.action);
    res.status(r.ok ? 200 : r.status).json(r.ok ? { ok: true } : { message: r.message });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save that." });
  }
});

// GET / PUT /api/intelligence/prefs  { personalize, notify: { enabled, deadline, exam, study, weekly, quietStart, quietEnd } }
router.get("/prefs", light, async (req, res) => {
  try { res.json(await intel.getPrefs(req.student._id)); } catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not load your settings." }); }
});
router.put("/prefs", light, async (req, res) => {
  try {
    const r = await intel.setPrefs(req.student._id, req.body);
    res.status(r.ok ? 200 : r.status).json(r.ok ? r.prefs : { message: r.message });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save your settings." });
  }
});

// DELETE /api/intelligence/data  deletes the suggestion feedback and the reminder history (not your tasks, sessions or notes)
router.delete("/data", light, async (req, res) => {
  try { res.json(await intel.deleteAnalytics(req.student._id)); } catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not delete that." }); }
});

module.exports = router;
