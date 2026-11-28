"use strict";

// POST /api/onboarding/answers   public: the phone reports the first-time answers (no sign-in needed yet)
// POST /api/onboarding/claim     signed in: links this phone's answers to the new account
// GET  /api/onboarding/stats     developer only: Authorization: Bearer <ADMIN_KEY> (set ADMIN_KEY in the server settings)

const express = require("express");
const OnboardingAnswer = require("../models/OnboardingAnswer");
const requireAuth = require("../middleware/auth");
const { safeEqual } = require("../utils/emailTokens");

const router = express.Router();

const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const list = (v, count, max) => (Array.isArray(v) ? v.map((x) => str(x, max)).filter(Boolean).slice(0, count) : []);

router.post("/answers", async (req, res, next) => {
  try {
    const b = req.body || {};
    const deviceId = str(b.deviceId, 80);
    if (!deviceId) return res.status(400).json({ message: "deviceId is required." });
    const mode = b.mode === "exam" || b.mode === "general" ? b.mode : "";
    const goalMin = Number.isFinite(Number(b.goalMin)) ? Math.max(0, Math.min(720, Math.round(Number(b.goalMin)))) : 0;
    await OnboardingAnswer.findOneAndUpdate(
      { deviceId },
      {
        $set: {
          heard: str(b.heard, 80), why: str(b.why, 80), mode, subjects: list(b.subjects, 30, 40), wants: list(b.wants, 10, 60),
          goalMin, bestTime: str(b.bestTime, 20), examIso: /^\d{4}-\d{2}-\d{2}$/.test(b.examIso || "") ? b.examIso : "", focus: str(b.focus, 80),
        },
        $setOnInsert: { deviceId },
      },
      { upsert: true, new: true, runValidators: true, setDefaultsOnInsert: true }
    );
    return res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

router.post("/claim", requireAuth, async (req, res, next) => {
  try {
    const deviceId = str((req.body || {}).deviceId, 80);
    if (!deviceId) return res.status(400).json({ message: "deviceId is required." });
    await OnboardingAnswer.updateOne({ deviceId, student: null }, { $set: { student: req.student._id } });
    return res.status(200).json({ ok: true });
  } catch (error) {
    next(error);
  }
});

function isAdmin(req) {
  const secret = process.env.ADMIN_KEY;
  if (!secret) return { ok: false, status: 503, message: "ADMIN_KEY is not configured on the server." };
  const header = req.headers.authorization || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!provided || !safeEqual(provided, secret)) return { ok: false, status: 401, message: "Unauthorized." };
  return { ok: true };
}

const top = (field, n = 20) => [
  { $match: { [field]: { $nin: ["", null] } } },
  { $group: { _id: `$${field}`, count: { $sum: 1 } } },
  { $sort: { count: -1 } },
  { $limit: n },
];

router.get("/stats", async (req, res, next) => {
  const auth = isAdmin(req);
  if (!auth.ok) return res.status(auth.status).json({ error: auth.message });
  try {
    const [facets] = await OnboardingAnswer.aggregate([
      {
        $facet: {
          total: [{ $count: "n" }],
          heard: top("heard"),
          why: top("why"),
          mode: top("mode"),
          goalMin: top("goalMin"),
          bestTime: top("bestTime"),
          wants: [{ $unwind: "$wants" }, ...top("wants")],
          subjects: [{ $unwind: "$subjects" }, ...top("subjects", 30)],
          signedUp: [{ $match: { student: { $ne: null } } }, { $count: "n" }],
        },
      },
    ]);
    const recent = await OnboardingAnswer.find({}).sort({ updatedAt: -1 }).limit(100).populate("student", "name email").lean();
    const rows = (k) => (facets[k] || []).map((x) => ({ value: x._id, count: x.count }));
    return res.status(200).json({
      total: facets.total[0]?.n || 0,
      signedUp: facets.signedUp[0]?.n || 0,
      heard: rows("heard"), why: rows("why"), mode: rows("mode"), goalMin: rows("goalMin"), bestTime: rows("bestTime"),
      wants: rows("wants"), subjects: rows("subjects"),
      recent: recent.map((r) => ({
        at: r.updatedAt, student: r.student ? { name: r.student.name, email: r.student.email } : null,
        heard: r.heard, why: r.why, mode: r.mode, subjects: r.subjects, wants: r.wants, goalMin: r.goalMin, bestTime: r.bestTime, examIso: r.examIso, focus: r.focus,
      })),
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
