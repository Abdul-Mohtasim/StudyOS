
const express = require("express");
const mongoose = require("mongoose");
const gemsService = require("../services/gems");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const requireAuth = require("../middleware/auth");
const { parseOptionalSubject } = require("../utils/studyFields");

const router = express.Router();
const FOCUS_SESSION_PAGE_SIZE = 500;

// Every focus-session request requires authentication.
router.use(requireAuth);

// GET /api/focus-sessions
// Return the authenticated student's sessions.
router.get("/", async (req, res) => {
  try {
    const filter = {
      student: req.student._id,
    };
    const { before } = req.query;

    if (before !== undefined) {
      if (typeof before !== "string" || !mongoose.isValidObjectId(before)) {
        return res.status(400).json({
          message: "Invalid focus session cursor.",
        });
      }

      const cursor = await FocusSession.findOne({
        _id: before,
        student: req.student._id,
      })
        .select("completedAt")
        .lean();

      if (!cursor) {
        return res.status(400).json({
          message: "Focus session cursor was not found.",
        });
      }

      filter.$or = [
        { completedAt: { $lt: cursor.completedAt } },
        {
          completedAt: cursor.completedAt,
          _id: { $lt: cursor._id },
        },
      ];
    }

    const [results, totals] = await Promise.all([
      FocusSession.find(filter)
        .sort({ completedAt: -1, _id: -1 })
        .limit(FOCUS_SESSION_PAGE_SIZE + 1)
        .lean(),
      before === undefined
        ? FocusSession.aggregate([
            { $match: { student: req.student._id } },
            {
              $group: {
                _id: null,
                totalMinutes: { $sum: "$durationMinutes" },
                totalSessions: { $sum: 1 },
              },
            },
          ])
        : Promise.resolve(null),
    ]);

    const hasMore = results.length > FOCUS_SESSION_PAGE_SIZE;
    const sessions = results.slice(0, FOCUS_SESSION_PAGE_SIZE);

    return res.status(200).json({
      sessions,
      hasMore,
      ...(totals && {
        totalFocusMinutes: totals[0]?.totalMinutes || 0,
        totalFocusSessionCount: totals[0]?.totalSessions || 0,
      }),
    });
  } catch (error) {
    console.error("Could not retrieve focus sessions:", error);

    return res.status(500).json({
      message: "Could not retrieve focus session history.",
    });
  }
});

// GET /api/focus-sessions/by-subject?days=30
// Minutes studied per subject. days=0 (or omitted) means all time.
router.get("/by-subject", async (req, res) => {
  try {
    const days = Math.min(3650, Math.max(0, Math.floor(Number(req.query.days) || 0)));
    const match = { student: req.student._id };

    if (days > 0) {
      match.completedAt = { $gte: new Date(Date.now() - days * 24 * 60 * 60 * 1000) };
    }

    const rows = await FocusSession.aggregate([
      { $match: match },
      {
        $group: {
          _id: { $ifNull: ["$subject", ""] },
          minutes: { $sum: "$durationMinutes" },
          sessions: { $sum: 1 },
        },
      },
      { $sort: { minutes: -1 } },
    ]);

    return res.status(200).json({
      days,
      subjects: rows.map((row) => ({
        subject: row._id,
        minutes: row.minutes,
        sessions: row.sessions,
      })),
    });
  } catch (error) {
    console.error("Could not total focus time by subject:", error);
    return res.status(500).json({ message: "Could not total your study time." });
  }
});

// POST /api/focus-sessions
// Save a naturally completed focus session.
router.post("/", async (req, res) => {
  try {
    const { durationMinutes, completedAt, subject } = req.body;

    if (
      !Number.isInteger(durationMinutes) ||
      durationMinutes < 1 ||
      durationMinutes > 180
    ) {
      return res.status(400).json({
        message:
          "Session duration must be a whole number from 1 to 180 minutes.",
      });
    }

    if (
      typeof completedAt !== "string" ||
      completedAt.length > 40 ||
      !Number.isFinite(Date.parse(completedAt))
    ) {
      return res.status(400).json({
        message: "A valid session completion date is required.",
      });
    }

    const parsedSubject = parseOptionalSubject(subject);

    if (!parsedSubject.ok) {
      return res.status(400).json({ message: parsedSubject.message });
    }

    const completedDate = new Date(completedAt);
    const now = Date.now();
    const sevenDaysInMs = 7 * 24 * 60 * 60 * 1000;

    if (
      completedDate.getTime() > now + 60_000 ||
      completedDate.getTime() < now - sevenDaysInMs
    ) {
      return res.status(400).json({
        message:
          "The session completion date is outside the allowed range.",
      });
    }

    // Optional: the task this session was for. It must belong to this student and be open, otherwise it is ignored (the session is still saved).
    let taskRef = null;
    const wantedTask = req.body.taskId;
    if (typeof wantedTask === "string" && /^[a-f0-9]{24}$/i.test(wantedTask)) {
      try { const own = await Task.exists({ _id: wantedTask, student: req.student._id, deletedAt: null }); if (own) taskRef = wantedTask; } catch { /* optional */ }
    }

    const session = await FocusSession.create({
      student: req.student._id,
      durationMinutes,
      completedAt: completedDate,
      subject: parsedSubject.value,
      ...(taskRef ? { task: taskRef } : {}),
    });
    try { await require("../services/events").safe(req.student._id, { type: "FOCUS_COMPLETED", entityKind: "session", entityId: String(session._id), idem: String(session._id), subject: parsedSubject.value || "", at: completedDate, meta: { minutes: durationMinutes, ...(taskRef ? { taskId: taskRef } : {}) } }); } catch { /* best effort */ }

    // 1 gem per 5 focused minutes (max 10 per session); the daily cap lives in the gems service.
    let gems = null;
    try {
      gems = await gemsService.awardDaily(req.student._id, Math.min(10, Math.floor(durationMinutes / 5)));
    } catch (gemError) {
      console.error("Could not award gems:", gemError);
    }

    // tell friends about big moments (a streak goal, an hour of study today)
    try { await require("../services/feedAlerts").friendActivity(req.student._id, req.student); } catch { /* never blocks saving */ }

    try { require("../services/intelligence").invalidate(req.student._id); } catch { /* the insight cache is only an optimisation */ }
    // A focus session (15+ minutes) and the daily goal each pay a Common chest (see services/chests.js).
    let chests = [];
    try {
      chests = await require("../services/chests").grantFocusChests(req.student._id, session);
    } catch (chestError) {
      console.error("Could not grant a chest:", chestError);
    }

    return res.status(201).json({ session, gems: gems ? gems.balance : null, gemsAdded: gems ? gems.added : 0, ...(chests.length ? { chests } : {}) });
  } catch (error) {
    console.error("Could not save focus session:", error);

    return res.status(500).json({
      message: "Could not save the completed focus session.",
    });
  }
});

module.exports = router;
