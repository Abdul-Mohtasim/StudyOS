"use strict";

/* One-click actions. A recommendation carries a prepared action; this file validates it on the SERVER and either returns the prepared
   context (prepare) or performs it (execute). Rules:
   - the app sends only a recommendation id; the action and its parameters are rebuilt from the server's own analysis, never trusted from the app;
   - every id in the parameters is checked against the signed-in student (a task that is not theirs is "not found");
   - actions that change data (reschedule a task, create a proposed task) need confirm:true, are checked again at that moment, and run once
     (an idempotency id), so a double tap or a replayed request cannot do it twice;
   - nothing is ever deleted or overwritten, and a task is only moved when its due date is still what the recommendation saw. */
const mongoose = require("mongoose");
const Task = require("../models/Task");
const Note = require("../models/Note");
const Flashcard = require("../models/Flashcard");
const LearningEvent = require("../models/LearningEvent");
const F = require("./intel/features");
const RET = require("./intel/retention");
const events = require("./events");
const monitor = require("./monitor");

const SCREENS = ["Tasks", "Focus", "Study", "Intelligence", "Exam mode", "Notes", "Flashcards", "Planner", "Study plan", "Weekly target"];
const EFFECT = new Set(["reschedule_task", "propose_task"]);
const TYPES = ["open_screen", "start_focus", "open_flashcards", "preview_plan", "propose_task", "reschedule_task"];
const sstr = (v, max) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const REC_ID = /^r_[a-f0-9]{12}$/;

async function openTask(studentId, id) {
  if (!mongoose.isValidObjectId(id)) return null;
  return Task.findOne({ _id: id, student: studentId, deletedAt: null, completed: false, archivedAt: null }).select("title subject duration dueDate priority").lean();
}
// Returns { ok, params } with every field checked, or { ok:false, message }.
async function validateAction(studentId, action, today) {
  if (!action || !TYPES.includes(action.type)) return { ok: false, message: "That action is not available." };
  const p = action.params || {};
  switch (action.type) {
    case "open_screen": return SCREENS.includes(p.screen) ? { ok: true, params: { screen: p.screen, subject: sstr(p.subject, 100) } } : { ok: false, message: "Unknown screen." };
    case "start_focus": {
      let minutes = Math.round(Number(p.minutes)), subject = sstr(p.subject, 100), taskId = "";
      if (!Number.isFinite(minutes)) minutes = 25;
      if (p.taskId) { const t = await openTask(studentId, p.taskId); if (!t) return { ok: false, message: "That task is no longer open." }; taskId = String(p.taskId); subject = t.subject || subject; }
      return { ok: true, params: { subject, minutes: Math.max(5, Math.min(180, minutes)), taskId } };
    }
    case "open_flashcards": return ["due", "difficult"].includes(p.filter) ? { ok: true, params: { subject: sstr(p.subject, 100), filter: p.filter } } : { ok: false, message: "Unknown filter." };
    case "preview_plan": return F.isDay(p.day) && F.dayDiff(today, p.day) >= -1 && F.dayDiff(today, p.day) <= 7 ? { ok: true, params: { day: p.day } } : { ok: false, message: "That day cannot be previewed." };
    case "reschedule_task": {
      const t = await openTask(studentId, p.taskId);
      if (!t) return { ok: false, message: "That task is no longer open." };
      if (!F.isDay(p.to) || F.dayDiff(today, p.to) < 0 || F.dayDiff(today, p.to) > 60 || p.to === t.dueDate) return { ok: false, message: "That date does not work." };
      if (t.dueDate !== p.from) return { ok: false, message: "The task's due date changed, so this suggestion is out of date." };
      return { ok: true, params: { taskId: String(p.taskId), from: t.dueDate, to: p.to, title: t.title } };
    }
    case "propose_task": {
      const title = sstr(p.title, 120), minutes = Math.round(Number(p.minutes));
      if (!title) return { ok: false, message: "Give the task a title." };
      if (!Number.isFinite(minutes) || minutes < 5 || minutes > 240) return { ok: false, message: "Minutes must be 5 to 240." };
      if (p.dueDate && (!F.isDay(p.dueDate) || F.dayDiff(today, p.dueDate) < 0 || F.dayDiff(today, p.dueDate) > 90)) return { ok: false, message: "The due date must be within 90 days." };
      return { ok: true, params: { title, subject: sstr(p.subject, 100) || "Personal", minutes, dueDate: p.dueDate || null } };
    }
    default: return { ok: false, message: "That action is not available." };
  }
}

// What is ready before the student taps: the subject, the notes, the due cards and the related open tasks.
async function context(studentId, type, params, now) {
  const subject = params.subject || "";
  const out = { subject, notes: [], dueCards: 0, difficultCards: 0, relatedTasks: [] };
  if (type === "reschedule_task" || type === "propose_task" || type === "preview_plan" || type === "open_screen" && !subject) return out;
  const [notes, cards, tasks] = await Promise.all([
    subject ? Note.find({ student: studentId, subject }).select("title").sort({ updatedAt: -1 }).limit(3).lean() : [],
    Flashcard.find({ student: studentId, ...(subject ? { subject } : {}) }).select("subject ease interval reps lapses dueAt lastReviewedAt").limit(2000).lean(),
    Task.find({ student: studentId, deletedAt: null, completed: false, archivedAt: null, ...(subject ? { subject } : {}) }).select("title duration dueDate").sort({ dueDate: 1 }).limit(3).lean(),
  ]);
  out.notes = notes.map((n) => ({ id: String(n._id), title: n.title }));
  const cs = RET.cleanCards(cards);
  out.dueCards = cs.filter((c) => RET.isDue(c, now)).length; out.difficultCards = cs.filter(RET.isDifficult).length;
  out.relatedTasks = tasks.map((t) => ({ id: String(t._id), title: t.title, minutes: t.duration, due: t.dueDate }));
  return out;
}

async function findRec(overview, id) {
  if (typeof id !== "string" || !REC_ID.test(id)) return null;
  const o = await overview();
  return o && Array.isArray(o.recommendations) ? o.recommendations.find((r) => r.id === id) || null : null;
}

async function prepare(studentId, id, overview, today, now = Date.now()) {
  const rec = await findRec(overview, id);
  if (!rec || !rec.action) return { status: 404, ok: false, message: "This suggestion has expired. Pull to refresh." };
  const v = await validateAction(studentId, rec.action, today);
  if (!v.ok) { monitor.count("actions.rejected"); return { status: 409, ok: false, message: v.message }; }
  return { status: 200, ok: true, id: rec.id, type: rec.action.type, params: v.params, needsConfirm: EFFECT.has(rec.action.type), context: await context(studentId, rec.action.type, v.params, now), title: rec.title, expiresAt: rec.expiresAt };
}

async function execute(studentId, body, overview, today, now = Date.now()) {
  if (!body || typeof body !== "object") return { status: 400, ok: false, message: "Bad request." };
  let type, params, idem, recKind = "";
  if (body.type === "propose_task") {                                  // the only action whose content is written by the student
    const v = await validateAction(studentId, { type: "propose_task", params: body.params }, today);
    if (!v.ok) return { status: 400, ok: false, message: v.message };
    if (body.confirm !== true) return { status: 400, ok: false, message: "Please confirm first." };
    if (typeof body.idem !== "string" || !/^[A-Za-z0-9_\-]{8,60}$/.test(body.idem)) return { status: 400, ok: false, message: "Missing request id." };
    type = "propose_task"; params = v.params; idem = `act:${body.idem}`;
  } else {
    const rec = await findRec(overview, body.id);
    if (!rec || !rec.action) return { status: 404, ok: false, message: "This suggestion has expired. Pull to refresh." };
    if (EFFECT.has(rec.action.type)) {                                  // a retry of something already done (for example a lost response) is answered, not refused as "out of date"
      const done = await LearningEvent.findOne({ student: studentId, idem: `RECOMMENDATION_COMPLETED:act:${rec.id}`.slice(0, 80) }).select("_id").lean();
      if (done) return { status: 200, ok: true, replay: true, type: rec.action.type, message: "That was already done." };
    }
    const v = await validateAction(studentId, rec.action, today);
    if (!v.ok) { monitor.count("actions.rejected"); return { status: 409, ok: false, message: v.message }; }
    if (EFFECT.has(rec.action.type) && body.confirm !== true) return { status: 400, ok: false, message: "Please confirm first.", needsConfirm: true };
    type = rec.action.type; params = v.params; idem = `act:${rec.id}`; recKind = rec.kind;
  }
  if (!EFFECT.has(type)) { await events.safe(studentId, { type: "RECOMMENDATION_ACCEPTED", idem: `${idem}:${Math.floor(now / 6e5)}`, meta: { kind: recKind.slice(0, 30).replace(/[^a-z_]/g, "") } }, { now }); return { status: 200, ok: true, type, params, context: await context(studentId, type, params, now) }; }
  // Effectful: claim the idempotency id first, so a second request with the same id can never run the change again.
  const claim = await events.record(studentId, { type: "RECOMMENDATION_COMPLETED", idem, meta: { kind: recKind.slice(0, 30).replace(/[^a-z_]/g, "") } }, { now });
  if (!claim.ok) return { status: claim.status || 500, ok: false, message: claim.message };
  if (claim.duplicate) return { status: 200, ok: true, replay: true, type, message: "That was already done." };
  try {
    if (type === "reschedule_task") {
      const t = await Task.findOneAndUpdate({ _id: params.taskId, student: studentId, deletedAt: null, completed: false, dueDate: params.from }, { $set: { dueDate: params.to } }, { new: true });
      if (!t) { await LearningEvent.deleteMany({ student: studentId, idem: `RECOMMENDATION_COMPLETED:${idem}`.slice(0, 80) }); return { status: 409, ok: false, message: "The task changed in the meantime. Nothing was moved." }; }
      const days = F.dayDiff(params.from, params.to);
      await events.safe(studentId, { type: days > 0 ? "TASK_POSTPONED" : "TASK_RESCHEDULED", entityKind: "task", entityId: String(t._id), idem: `${t._id}:${params.to}`, subject: t.subject, meta: { days } }, { now });
      return { status: 200, ok: true, type, task: t };
    }
    const t = await Task.create({ student: studentId, title: params.title, subject: params.subject, duration: params.minutes, dueDate: params.dueDate });
    await events.safe(studentId, { type: "TASK_CREATED", entityKind: "task", entityId: String(t._id), idem: String(t._id), subject: t.subject }, { now });
    return { status: 201, ok: true, type, task: t };
  } catch (e) {
    try { await LearningEvent.deleteMany({ student: studentId, idem: `RECOMMENDATION_COMPLETED:${idem}`.slice(0, 80) }); } catch (_) { /* best effort */ }
    throw e;
  }
}
module.exports = { prepare, execute, validateAction, SCREENS, TYPES, EFFECT };
