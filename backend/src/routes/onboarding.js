"use strict";

const crypto = require("crypto");
const express = require("express");
const OnboardingResponse = require("../models/OnboardingResponse");
const requireAuth = require("../middleware/auth");

const router = express.Router();

const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v, n, max) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, n) : []);

// POST /api/onboarding  (signed-in student): save the intro answers. Safe to call twice (it replaces the old row).
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const b = req.body || {};
    const goal = Number(b.goalMin);
    await OnboardingResponse.findOneAndUpdate(
      { student: req.student._id },
      {
        student: req.student._id,
        heard: str(b.heard, 60),
        studyFor: str(b.studyFor, 40),
        subjects: list(b.subjects, 14, 40),
        wants: list(b.wants, 6, 40),
        goalMin: [30, 60, 90, 120].includes(goal) ? goal : 0,
        bestTime: str(b.bestTime, 20),
        hasExamDate: Boolean(b.hasExamDate),
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    return res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

// Developer only: the key is ADMIN_KEY from the server's .env, sent as the "x-admin-key" header.
function requireAdmin(req, res, next) {
  const expected = process.env.ADMIN_KEY || "";
  const given = String(req.get("x-admin-key") || "");
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  if (!expected || a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return res.status(401).json({ message: "Admin key missing or wrong." });
  }
  next();
}

const tally = (rows, pick) => {
  const m = new Map();
  rows.forEach((r) => {
    const v = pick(r);
    (Array.isArray(v) ? v : [v]).forEach((x) => {
      const k = x || "Not answered";
      m.set(k, (m.get(k) || 0) + 1);
    });
  });
  return [...m.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
};

// GET /api/onboarding/admin/summary: how users heard about StudyOS and what they chose.
router.get("/admin/summary", requireAdmin, async (req, res, next) => {
  try {
    const rows = await OnboardingResponse.find({}).sort({ createdAt: -1 }).limit(20000).lean();
    const since = Date.now() - 7 * 86400000;
    return res.status(200).json({
      total: rows.length,
      last7Days: rows.filter((r) => new Date(r.createdAt).getTime() >= since).length,
      heard: tally(rows, (r) => r.heard),
      studyFor: tally(rows, (r) => r.studyFor),
      subjects: tally(rows, (r) => r.subjects).slice(0, 25),
      wants: tally(rows, (r) => r.wants),
      goalMin: tally(rows, (r) => (r.goalMin ? r.goalMin + " min" : "")),
      bestTime: tally(rows, (r) => r.bestTime),
      withExamDate: rows.filter((r) => r.hasExamDate).length,
      recent: rows.slice(0, 30).map((r) => ({ at: r.createdAt, heard: r.heard, studyFor: r.studyFor, goalMin: r.goalMin, bestTime: r.bestTime })),
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
