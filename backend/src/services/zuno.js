"use strict";

/* Flame study assistant (the language-model part). Flow for every request:
   sign-in (route) -> student id from the token -> opt-in check -> provider configured? -> per-minute and per-day limits -> read ONLY this
   student's own notes/task -> data minimisation (a few short excerpts, no name, no email, no ids) -> prompt with injection defence ->
   provider (timeout, one retry) -> output validation -> answer. The model has no tools: it cannot read the database, change a task,
   grade, note, plan or reward. Anything that would save data (new flashcards) is a separate call that needs confirm:true and is re-validated. */
const mongoose = require("mongoose");
const Note = require("../models/Note");
const Task = require("../models/Task");
const Flashcard = require("../models/Flashcard");
const IntelProfile = require("../models/IntelProfile");
const AiUsage = require("../models/AiUsage");
const provider = require("./ai/provider");
const ctx = require("./ai/context");
const outputs = require("./ai/outputs");
const monitor = require("./monitor");

const num = (v, d) => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : d);
const limits = () => ({ perMin: num(process.env.AI_PER_MINUTE, 5), perDay: num(process.env.AI_DAILY_REQUESTS, 40), tokensPerDay: num(process.env.AI_DAILY_TOKENS, 40000) });
const recent = new Map();                                             // student -> request times (last minute)
const day = (now) => new Date(now).toISOString().slice(0, 10);
const NEEDS_NOTE = new Set(["summarize_note"]);
const MSG = { ok: "", unavailable: "Flame could not answer right now. The rest of StudyOS works as usual." };

async function status(studentId) {
  const cfg = provider.config(), p = await IntelProfile.findOne({ student: studentId }).select("ai").lean();
  return { configured: cfg.configured, reason: cfg.configured ? "" : cfg.reason, enabled: !!(p && p.ai), modes: Object.keys(ctx.MODES), limits: limits() };
}

function validate(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send an object." };
  const allowed = new Set(["mode", "question", "noteId", "subject", "taskId"]);
  for (const k of Object.keys(body)) if (!allowed.has(k)) return { error: `Unknown field: ${String(k).slice(0, 20)}.` };
  if (!ctx.MODES[body.mode]) return { error: "Unknown mode." };
  const question = body.question === undefined ? "" : body.question;
  if (typeof question !== "string" || question.length > ctx.MAX_Q) return { error: `The question can have up to ${ctx.MAX_Q} characters.` };
  if (body.subject !== undefined && (typeof body.subject !== "string" || body.subject.length > 100)) return { error: "Subject is too long." };
  for (const k of ["noteId", "taskId"]) if (body[k] !== undefined && body[k] !== "" && !mongoose.isValidObjectId(body[k])) return { error: `Invalid ${k}.` };
  if (NEEDS_NOTE.has(body.mode) && !body.noteId) return { error: "Choose a note to summarise." };
  if (["ask", "explain_insight"].includes(body.mode) && !question.trim()) return { error: "Type a question first." };
  if (body.mode === "breakdown" && !body.taskId) return { error: "Choose a task to break down." };
  return { value: { mode: body.mode, question, noteId: body.noteId || "", subject: String(body.subject || "").trim(), taskId: body.taskId || "" } };
}

async function ask(studentId, body, now = Date.now(), deps = {}) {
  const v = validate(body);
  if (v.error) return { status: 400, ok: false, message: v.error };
  const cfg = deps.config || provider.config();
  if (!cfg.configured) return { status: 200, available: false, reason: "not_configured", message: "Flame's AI is not set up on this server yet. Everything else in StudyOS works." };
  const prof = await IntelProfile.findOne({ student: studentId }).select("ai").lean();
  if (!prof || prof.ai !== true) return { status: 200, available: false, reason: "ai_off", message: "Flame AI is off. You can turn it on under Privacy and controls." };
  const L = limits(), times = (recent.get(String(studentId)) || []).filter((t) => now - t < 60000);
  if (times.length >= L.perMin) { monitor.count("ai.rate_limited"); return { status: 429, ok: false, message: "Please wait a moment before asking again." }; }
  const used = await AiUsage.findOne({ student: studentId, day: day(now) }).lean();
  if (used && (used.requests >= L.perDay || used.tokens >= L.tokensPerDay)) { monitor.count("ai.budget_reached"); return { status: 200, available: true, ok: false, reason: "limit", message: "You have reached today's Flame limit. It resets tomorrow." }; }
  times.push(now); recent.set(String(studentId), times);
  if (recent.size > 5000) recent.delete(recent.keys().next().value);

  const q = v.value, find = { student: studentId };
  let task = null, notes = [];
  if (q.noteId) { find._id = q.noteId; }
  else if (q.subject) find.subject = q.subject;
  if (q.mode !== "breakdown") {
    notes = await Note.find(find).select("title subject content").sort({ updatedAt: -1 }).limit(q.noteId ? 1 : 60).lean();
    if (q.noteId && !notes.length) return { status: 404, ok: false, message: "Note not found." };
  } else {
    task = await Task.findOne({ _id: q.taskId, student: studentId, deletedAt: null }).select("title subject duration").lean();
    if (!task) return { status: 404, ok: false, message: "Task not found." };
  }
  const r = q.noteId ? ctx.retrieve(notes, "", 1) : ctx.retrieve(notes, `${q.question} ${q.subject}`, 3);
  if (["flashcards", "questions", "summarize_note"].includes(q.mode) && !r.snippets.length) return { status: 200, available: true, ok: false, reason: "no_notes", message: "Flame needs one of your notes to work from. Add a note for this subject first." };
  const prompt = ctx.buildPrompt(q.mode, { question: q.question, snippets: r.snippets, subject: q.subject || (task && task.subject) || "", task: task ? `${task.title} (about ${task.duration} min)` : "" });
  const flagged = r.flagged + prompt.flagged;
  if (flagged) monitor.log("ai.injection_text_removed", { count: flagged });
  monitor.count("ai.requests");
  try {
    const out = await (deps.complete || provider.complete)({ system: prompt.system, user: prompt.user, maxTokens: 600 }, cfg);
    const parsed = outputs.parseOutput(q.mode, out.text);
    await AiUsage.findOneAndUpdate({ student: studentId, day: day(now) }, { $inc: { requests: 1, tokens: out.tokens || 0, failures: parsed.ok ? 0 : 1 } }, { upsert: true, new: true });
    if (!parsed.ok) { monitor.log("ai.invalid_output", { reason: parsed.reason }); return { status: 200, available: true, ok: false, reason: "invalid", message: MSG.unavailable }; }
    return { status: 200, available: true, ok: true, kind: "llm", basis: "llm", mode: q.mode, data: parsed.data, sources: r.snippets.map((s) => ({ id: s.id, title: s.title })), flagged, disclaimer: "Written by an AI from your own notes. Check important facts yourself." };
  } catch (e) {
    const code = (e && e.code) || "error";
    monitor.log("ai.failed", { code });
    try { await AiUsage.findOneAndUpdate({ student: studentId, day: day(now) }, { $inc: { requests: 1, failures: 1 } }, { upsert: true, new: true }); } catch (_) { /* best effort */ }
    return { status: 200, available: true, ok: false, reason: code, message: MSG.unavailable };
  }
}

// Saves flashcards the student looked at and approved. Re-validated here; the model never saves anything itself.
async function saveFlashcards(studentId, body) {
  if (!body || typeof body !== "object" || body.confirm !== true) return { status: 400, ok: false, message: "Please confirm that you want to save these cards." };
  const subject = String(body.subject || "").trim().slice(0, 100);
  if (!Array.isArray(body.cards) || !body.cards.length || body.cards.length > 8) return { status: 400, ok: false, message: "Send 1 to 8 cards." };
  const cards = [];
  for (const c of body.cards) {
    if (!c || typeof c.front !== "string" || typeof c.back !== "string") return { status: 400, ok: false, message: "Each card needs a front and a back." };
    const front = outputs.plain(c.front, 200), back = outputs.plain(c.back, 500);
    if (!front || !back || outputs.LEAK.test(front + back)) return { status: 400, ok: false, message: "One card could not be saved." };
    cards.push({ student: studentId, front, back, subject });
  }
  if ((await Flashcard.countDocuments({ student: studentId })) + cards.length > 5000) return { status: 400, ok: false, message: "You have reached the flashcard limit." };
  await Flashcard.insertMany(cards);
  monitor.count("ai.flashcards_saved", cards.length);
  return { status: 201, ok: true, saved: cards.length };
}
module.exports = { status, ask, saveFlashcards, validate, limits };
