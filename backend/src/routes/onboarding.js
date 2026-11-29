const express = require("express");
const Student = require("../models/Student");
const StudentSettings = require("../models/StudentSettings");
const requireAuth = require("../middleware/auth");

const router = express.Router();

// The admin account that may read the "how did you hear about StudyOS" summary.
// Set ADMIN_EMAILS (comma separated) in the environment; defaults to the app owner.
const ADMIN_EMAILS = (process.env.ADMIN_EMAILS || "abdulmohtasim034@gmail.com")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

const WHY_VALUES = ["School", "Exams", "College", "Entrance exams", "Self learning"];
const TIME_VALUES = ["Morning", "Afternoon", "Evening", "Night"];

function cleanString(v, max) {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}

// Validate and normalise the onboarding payload the app sends. Returns { value } or { error }.
function cleanOnboarding(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { error: "onboarding must be an object." };
  }
  const why = cleanString(input.why, 60);
  if (why && !WHY_VALUES.includes(why)) return { error: "Unknown 'why' value." };
  const studyTime = cleanString(input.studyTime, 20);
  if (studyTime && !TIME_VALUES.includes(studyTime)) return { error: "Unknown 'studyTime' value." };

  const subjects = Array.isArray(input.subjects)
    ? input.subjects
        .map((s) => cleanString(s, 60))
        .filter(Boolean)
        .slice(0, 40)
    : [];
  const wants = Array.isArray(input.wants)
    ? input.wants.map((s) => cleanString(s, 60)).filter(Boolean).slice(0, 12)
    : [];

  const goalMinutes = Number.isFinite(Number(input.goalMinutes))
    ? Math.max(0, Math.min(720, Math.round(Number(input.goalMinutes))))
    : 60;
  const weeklyHours = Number.isFinite(Number(input.weeklyHours))
    ? Math.max(0, Math.min(168, Number(input.weeklyHours)))
    : Math.round((goalMinutes * 7) / 60 * 10) / 10;

  // examTrack is derived from 'why' on the client; recompute here so it can never be spoofed.
  const examTrack = ["School", "Exams", "Entrance exams"].includes(why);

  return {
    value: {
      name: cleanString(input.name, 60),
      why,
      examTrack,
      heard: cleanString(input.heard, 60),
      subjects,
      wants,
      goalMinutes,
      weeklyHours,
      studyTime,
      examDate: cleanString(input.examDate, 20),
      completedAt: new Date(),
    },
  };
}

// POST /api/onboarding  — save the answers to the signed-in account.
// The app also keeps a local copy before sign-in; this attaches it to the account.
router.post("/", requireAuth, async (req, res, next) => {
  try {
    const { value, error } = cleanOnboarding(req.body);
    if (error) return res.status(400).json({ message: error });

    await Student.updateOne({ _id: req.student._id }, { $set: { onboarding: value } });
    requireAuth.forgetStudent(req.student._id);

    // Keep the daily goal in settings in sync so the rest of the app uses the real number.
    if (value.goalMinutes > 0) {
      await StudentSettings.updateOne(
        { student: req.student._id },
        { $set: { dailyGoalMinutes: value.goalMinutes } },
        { upsert: true }
      );
    }

    return res.status(200).json({ ok: true, onboarding: value });
  } catch (err) {
    return next(err);
  }
});

// GET /api/onboarding  — the signed-in student's own answers (used to personalise the app).
router.get("/", requireAuth, async (req, res, next) => {
  try {
    const s = await Student.findById(req.student._id).select("onboarding").lean();
    return res.status(200).json({ onboarding: s?.onboarding || null });
  } catch (err) {
    return next(err);
  }
});

// GET /api/onboarding/admin/heard  — admin only: how users found StudyOS, aggregated.
router.get("/admin/heard", requireAuth, async (req, res, next) => {
  try {
    const email = String(req.student.email || "").toLowerCase();
    if (!ADMIN_EMAILS.includes(email)) {
      return res.status(403).json({ message: "Admins only." });
    }

    const rows = await Student.find({ "onboarding.heard": { $nin: ["", null] } })
      .select("onboarding.heard onboarding.why onboarding.studyTime createdAt")
      .lean();

    const bySource = {};
    const byWhy = {};
    const byTime = {};
    const recent = [];
    for (const r of rows) {
      const o = r.onboarding || {};
      if (o.heard) bySource[o.heard] = (bySource[o.heard] || 0) + 1;
      if (o.why) byWhy[o.why] = (byWhy[o.why] || 0) + 1;
      if (o.studyTime) byTime[o.studyTime] = (byTime[o.studyTime] || 0) + 1;
      recent.push({ heard: o.heard, why: o.why, studyTime: o.studyTime, at: r.createdAt });
    }
    recent.sort((a, b) => new Date(b.at) - new Date(a.at));

    const toSorted = (obj) =>
      Object.entries(obj)
        .map(([label, count]) => ({ label, count }))
        .sort((a, b) => b.count - a.count);

    return res.status(200).json({
      total: rows.length,
      bySource: toSorted(bySource),
      byWhy: toSorted(byWhy),
      byTime: toSorted(byTime),
      recent: recent.slice(0, 100),
    });
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
