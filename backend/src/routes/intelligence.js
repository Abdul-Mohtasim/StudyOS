"use strict";

const express = require("express");
const rateLimit = require("express-rate-limit");
const Student = require("../models/Student");
const requireAuth = require("../middleware/auth");
const { forgetStudent } = requireAuth;
const intel = require("../services/intelligence");
const events = require("../services/events");
const actions = require("../services/actions");
const flame = require("../services/flame");
const monitor = require("../services/monitor");
const F = require("../services/intel/features");
const RET = require("../services/intel/retention");
const Flashcard = require("../models/Flashcard");

const router = express.Router();
router.use(requireAuth);

// Every route works ONLY on req.student (the signed-in student). There is no id in any URL or body, so no one can ask for another student's data.
const TOO_MANY = { message: "Too many requests. Please wait a moment." };
const mk = (limit) => rateLimit({ windowMs: 60 * 1000, limit, standardHeaders: "draft-8", legacyHeaders: false, message: TOO_MANY, handler: (req, res) => { monitor.log("security.rate_limited", { route: String(req.path || "").slice(0, 40) }); res.status(429).json(TOO_MANY); } });
const heavy = mk(30), light = mk(60), ai = mk(10);
// The time zone the student's day is measured in: the phone's (query ?tz=) or the one saved earlier.
const zoneOf = (req) => (req.query.tz !== undefined && Number.isFinite(Number(req.query.tz)) ? Number(req.query.tz) : undefined);
const todayOf = (req, tz) => F.dayOf(Date.now(), Number.isFinite(tz) ? tz : req.student.scoreTz || 0);
const send = (res, r) => { const { status, ...rest } = r; res.status(status || (r.ok === false ? 400 : 200)).json(rest); };
const fail = (req, res, error, msg) => { req.log?.error?.(error); monitor.count("api.errors"); res.status(500).json({ message: msg }); };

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

// GET /api/intelligence/best?tz=  -> only the single best next action (small, for the Home screen)
router.get("/best", light, async (req, res) => {
  try {
    const tz = zoneOf(req), data = await intel.overview(req.student._id, tz);
    res.json({ v: intel.CONTRACT_VERSION, best: data ? data.best : null, quality: data ? data.quality : null });
  } catch (error) { fail(req, res, error, "Could not load that."); }
});

// POST /api/intelligence/events { type, idem, subject?, meta? }  -> the app reports things only it can see (a session stopped early ...)
router.post("/events", light, async (req, res) => {
  try {
    const b = req.body || {};
    send(res, await events.record(req.student._id, { type: b.type, at: b.at, idem: b.idem, subject: b.subject, entityKind: b.entityKind, entityId: b.entityId, meta: b.meta }, { fromClient: true }));
  } catch (error) { fail(req, res, error, "Could not save that."); }
});

// POST /api/intelligence/actions/prepare { id }  and  /actions/execute { id, confirm } | { type: "propose_task", params, idem, confirm }
const idOk = (b) => b && typeof b === "object" && (b.type === "propose_task" || typeof b.id === "string");
router.post("/actions/prepare", light, async (req, res) => {
  try {
    if (!idOk(req.body) || typeof req.body.id !== "string") return res.status(400).json({ message: "Send a suggestion id." });
    const tz = zoneOf(req);
    send(res, await actions.prepare(req.student._id, req.body.id, () => intel.overview(req.student._id, tz), todayOf(req, tz)));
  } catch (error) { fail(req, res, error, "Could not prepare that."); }
});
router.post("/actions/execute", light, async (req, res) => {
  try {
    if (!idOk(req.body)) return res.status(400).json({ message: "Send a suggestion id." });
    const tz = zoneOf(req);
    const r = await actions.execute(req.student._id, req.body, () => intel.overview(req.student._id, tz), todayOf(req, tz));
    if (r && r.ok && !r.replay) intel.invalidate(req.student._id);          // a task was moved or added: the next overview must not come from the 90-second cache
    if (r.status === 404 || r.status === 409) monitor.log("security.action_refused", { status: r.status });
    send(res, r);
  } catch (error) { fail(req, res, error, "Could not do that."); }
});

// GET /api/intelligence/queue?subject=&filter=due|difficult  -> ids of the flashcards to review first (the card text stays in the Flashcards screen)
router.get("/queue", light, async (req, res) => {
  try {
    const subject = typeof req.query.subject === "string" ? req.query.subject.slice(0, 100) : "", filter = req.query.filter === "difficult" ? "difficult" : "due";
    const cards = await Flashcard.find({ student: req.student._id }).select("subject ease interval reps lapses dueAt lastReviewedAt").limit(3000).lean();
    res.json({ filter, subject, basis: "estimate", queue: RET.revisionQueue(cards, Date.now(), { subject, filter, limit: 50 }) });
  } catch (error) { fail(req, res, error, "Could not build the queue."); }
});

// GET /api/intelligence/path?subject=...&tz=  -> a fresh learning path for a subject (steps the student skipped recently are left out)
router.get("/path", heavy, async (req, res) => {
  try {
    const subject = typeof req.query.subject === "string" ? req.query.subject.trim().slice(0, 100) : "";
    if (!subject) return res.status(400).json({ message: "Choose a subject." });
    res.json(await intel.pathFor(req.student._id, subject, zoneOf(req)));
  } catch (error) { fail(req, res, error, "Could not build the path."); }
});

// Flame assistant. Off until the student turns it on; every answer is checked; nothing is saved without confirm:true.
// "/zuno/*" paths are the old names, kept only so apps installed before the rename keep working.
router.get(["/flame/status", "/zuno/status"], light, async (req, res) => { try { res.json(await flame.status(req.student._id)); } catch (error) { fail(req, res, error, "Could not load that."); } });
router.post(["/flame/ask", "/zuno/ask"], ai, async (req, res) => { try { send(res, await flame.ask(req.student._id, req.body)); } catch (error) { fail(req, res, error, "Flame could not answer right now."); } });
router.post(["/flame/flashcards", "/zuno/flashcards"], ai, async (req, res) => { try { send(res, await flame.saveFlashcards(req.student._id, req.body)); } catch (error) { fail(req, res, error, "Could not save the cards."); } });

module.exports = router;
