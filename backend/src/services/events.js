"use strict";

/* Learning events: a small, validated, append-only record of things that happen while studying. They give StudyOS facts it could not
   know from the other tables (a session that was abandoned, a card reviewed, a task moved). Rules:
   - the student id always comes from the verified sign-in, never from the request body;
   - only whitelisted event types, and only whitelisted numeric/id fields in "meta" (no text from notes, cards or tasks is stored);
   - every event has an idempotency id, so a retry or double tap is stored once;
   - at most 1500 events per student per day; events expire after 400 days; the student can delete them (see intelligence.deleteAnalytics);
   - recording is best-effort: a failure here must never break the request that caused it (use safe()). */
const mongoose = require("mongoose");
const LearningEvent = require("../models/LearningEvent");
const monitor = require("./monitor");

const CLIENT_TYPES = new Set(["FOCUS_STARTED", "FOCUS_INTERRUPTED", "FOCUS_ABANDONED", "BREAK_STARTED", "BREAK_COMPLETED", "PLAN_ACCEPTED", "PLAN_REJECTED"]);
const META = {
  FOCUS_STARTED: ["planned", "taskId"], FOCUS_COMPLETED: ["minutes", "planned", "taskId"], FOCUS_INTERRUPTED: ["minutes", "planned", "taskId"], FOCUS_ABANDONED: ["minutes", "planned", "taskId"],
  BREAK_STARTED: ["planned"], BREAK_COMPLETED: ["minutes"], FLASHCARD_REVIEWED: ["grade", "interval", "overdue"], TASK_RESCHEDULED: ["days"], TASK_POSTPONED: ["days"],
  GRADE_RECORDED: ["pct"], TASK_COMPLETED: [], TASK_CREATED: [], TASK_STARTED: [], TASK_ARCHIVED: [], NOTE_CREATED: [], NOTE_UPDATED: [], EXAM_CREATED: [],
  PLAN_ACCEPTED: ["blocks"], PLAN_REJECTED: ["blocks"], RECOMMENDATION_ACCEPTED: ["kind"], RECOMMENDATION_DISMISSED: ["kind"], RECOMMENDATION_COMPLETED: ["kind"], ACHIEVEMENT_UNLOCKED: [], CHEST_OPENED: ["tier"],
};
const NUM = { planned: [1, 600], minutes: [0, 600], grade: [0, 3], interval: [0, 3650], overdue: [-3650, 3650], days: [-3650, 3650], pct: [0, 100], blocks: [0, 50] };
const IDEM_RE = /^[A-Za-z0-9:_.\-]{1,70}$/, ID_RE = /^[a-f0-9]{24}$/i, DAILY_MAX = 1500;

function cleanMeta(type, meta) {
  const out = {};
  for (const k of META[type] || []) {
    const v = meta && meta[k];
    if (v === undefined || v === null) continue;
    if (k === "taskId") { if (typeof v === "string" && ID_RE.test(v)) out.taskId = v; }
    else if (k === "kind" || k === "tier") { if (typeof v === "string" && /^[a-z_]{1,30}$/.test(v)) out[k] = v; }
    else if (NUM[k] && typeof v === "number" && Number.isFinite(v) && v >= NUM[k][0] && v <= NUM[k][1]) out[k] = Math.round(v * 100) / 100;
  }
  return out;
}
// ev: { type, at?, idem?, entityKind?, entityId?, subject?, meta? }
async function record(studentId, ev, { fromClient = false, now = Date.now() } = {}) {
  if (!ev || typeof ev !== "object" || !mongoose.isValidObjectId(studentId)) return { ok: false, status: 400, message: "Bad event." };
  const type = ev.type;
  if (!META[type] || (fromClient && !CLIENT_TYPES.has(type))) return { ok: false, status: 400, message: "Unknown event type." };
  let at = ev.at ? new Date(ev.at).getTime() : now;
  if (!Number.isFinite(at) || at > now + 60000 || at < now - 7 * 864e5) at = now;
  const entityId = typeof ev.entityId === "string" && /^[A-Za-z0-9_\-]{1,40}$/.test(ev.entityId) ? ev.entityId : "";
  const idem = typeof ev.idem === "string" && IDEM_RE.test(ev.idem) ? `${type}:${ev.idem}`.slice(0, 80) : `${type}:${entityId || "x"}:${Math.floor(at / 60000)}`;
  const today = await LearningEvent.countDocuments({ student: studentId, at: { $gte: new Date(now - 864e5) } });
  if (today >= DAILY_MAX) { monitor.count("events.rate_limited"); return { ok: false, status: 429, message: "Too many events today." }; }
  const doc = { student: studentId, type, at: new Date(at), idem, entity: { kind: String(ev.entityKind || "").replace(/[^a-z]/gi, "").slice(0, 20), id: entityId }, subject: String(ev.subject || "").trim().slice(0, 100), meta: cleanMeta(type, ev.meta), v: 1 };
  try {
    const before = await LearningEvent.findOneAndUpdate({ student: studentId, idem }, { $setOnInsert: doc }, { upsert: true, new: false });
    return { ok: true, duplicate: !!before };
  } catch (err) {
    if (err && err.code === 11000) return { ok: true, duplicate: true };          // two requests raced: the other one stored it
    throw err;
  }
}
// Never throws. Use from routes: the main action must not fail because an event could not be written.
async function safe(studentId, ev, opts) { try { return await record(studentId, ev, opts); } catch (e) { monitor.count("events.error"); return { ok: false, status: 500, message: "not recorded" }; } }

// What the events say about focus sessions in the last N days. Events only exist from the day recording began, so the rate is shown
// only when at least 5 sessions were started since then.
async function focusOutcomes(studentId, now, days = 30) {
  const rows = await LearningEvent.find({ student: studentId, at: { $gte: new Date(now - days * 864e5) }, type: { $in: ["FOCUS_STARTED", "FOCUS_COMPLETED", "FOCUS_INTERRUPTED", "FOCUS_ABANDONED"] } }).select("type at").limit(3000).lean();
  return outcomesFrom(rows, now, days);
}
function outcomesFrom(allRows, now, days = 30) {
  const rows = (allRows || []).filter((r) => /^FOCUS_(STARTED|COMPLETED|INTERRUPTED|ABANDONED)$/.test(r.type) && new Date(r.at).getTime() >= now - days * 864e5);
  const c = { started: 0, completed: 0, interrupted: 0, abandoned: 0 }; let since = null;
  for (const r of rows) { const k = r.type.slice(6).toLowerCase(); c[k] += 1; const t = new Date(r.at).getTime(); if (since === null || t < since) since = t; }
  const ended = c.completed + c.interrupted + c.abandoned;
  return { ...c, since: since ? new Date(since).toISOString() : null, completionRate: c.started >= 5 && ended >= 5 ? Math.round((c.completed / ended) * 100) : null, note: c.started < 5 ? "StudyOS only started recording interrupted and abandoned sessions recently. A completion rate appears after 5 recorded sessions." : "Counted from sessions recorded since tracking began." };
}
async function recent(studentId, now, days = 90, limit = 3000) {
  return LearningEvent.find({ student: studentId, at: { $gte: new Date(now - days * 864e5) } }).select("type at subject meta").sort({ at: -1 }).limit(limit).lean();
}
module.exports = { record, safe, focusOutcomes, outcomesFrom, recent, cleanMeta, CLIENT_TYPES, META, DAILY_MAX };
