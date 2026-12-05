"use strict";

/* StudyOS Intelligence: the orchestrator. It loads ONE student's own records (never anyone else's), cleans them, turns them into features and
   runs the modules in services/intel/. All maths is plain, testable code (see CHEST_REWARDS.md and INTELLIGENCE.md). There is no machine learning:
   the data per student is far too small to train anything reliable, so the "learning" is statistics over the student's own history plus feedback
   with time decay. The result is cached for 90 seconds per student and dropped as soon as a task or a focus session changes. */
const crypto = require("crypto");
const Student = require("../models/Student");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const Exam = require("../models/Exam");
const PlannerTask = require("../models/PlannerTask");
const StudentSettings = require("../models/StudentSettings");
const IntelProfile = require("../models/IntelProfile");
const IntelFeedback = require("../models/IntelFeedback");
const Notification = require("../models/Notification");
const Flashcard = require("../models/Flashcard");
const Grade = require("../models/Grade");
const Note = require("../models/Note");
const LearningEvent = require("../models/LearningEvent");
const events = require("./events");
const provider = require("./ai/provider");
const monitor = require("./monitor");
const F = require("./intel/features");
const { explainScore } = require("./intel/score");
const SUB = require("./intel/subjects");
const PRI = require("./intel/priority");
const PLN = require("./intel/planner");
const EXM = require("./intel/exam");
const FOC = require("./intel/focus");
const INS = require("./intel/insights");
const FB = require("./intel/feedback");
const NOT = require("./intel/notify");
const RET = require("./intel/retention");
const GR = require("./intel/gradesIntel");
const GAPS = require("./intel/gaps");
const RDY = require("./intel/readiness");
const PATH = require("./intel/paths");
const DUR = require("./intel/durations");
const PRD = require("./intel/predict");
const REC = require("./intel/recommend");
const PROF = require("./intel/profile");
const EVAL = require("./intel/evaluation");
const CONTRACT_VERSION = 2;

const TTL_MS = 90 * 1000, CACHE_MAX = 1500, FEEDBACK_PER_DAY = 200;
const cache = new Map();
const invalidate = (id) => { for (const k of [...cache.keys()]) if (k.startsWith(`${String(id)}|`)) cache.delete(k); };

async function loadAll(studentId, now) {
  const since = (d) => new Date(now - d * 864e5);
  const [stu, sessions, tasks, exams, planner, settings, prof, fb, cards, grades, notes, evs] = await Promise.all([
    Student.findById(studentId).select("scoreTz protectedDays").lean(),
    FocusSession.find({ student: studentId, completedAt: { $gte: since(120) } }).select("durationMinutes completedAt subject task").sort({ completedAt: -1 }).limit(4000).lean(),
    Task.find({ student: studentId, deletedAt: null, $or: [{ completed: false }, { completedAt: { $gte: since(70) } }] }).select("title subject duration dueDate priority completed completedAt createdAt archivedAt").limit(1500).lean(),
    Exam.find({ student: studentId }).select("subject date").limit(60).lean(),
    PlannerTask.find({ student: studentId }).select("completed").limit(300).lean(),
    StudentSettings.findOne({ student: studentId }).select("dailyGoalMinutes").lean(),
    IntelProfile.findOne({ student: studentId }).lean(),
    IntelFeedback.find({ student: studentId, at: { $gte: since(60) } }).select("key action at").sort({ at: -1 }).limit(400).lean(),
    Flashcard.find({ student: studentId }).select("subject ease interval reps lapses dueAt lastReviewedAt").limit(3000).lean(),
    Grade.find({ student: studentId }).select("subject type score maxScore date").sort({ date: -1 }).limit(600).lean(),
    Note.find({ student: studentId }).select("title subject updatedAt").sort({ updatedAt: -1 }).limit(500).lean(),
    events.recent(studentId, now, 90),
  ]);
  return { stu, sessions, tasks, exams, planner, settings, prof, fb, cards, grades, notes, evs };
}

function analyse(raw, tzIn, now) {
  const tz = Number.isFinite(Number(tzIn)) ? F.zone(tzIn) : F.zone(raw.stu && raw.stu.scoreTz);
  const s = F.cleanSessions(raw.sessions, now), t = F.cleanTasks(raw.tasks, now);
  const dur = DUR.learnDurations(s.rows, t.rows);                          // realistic task minutes from measured sessions (needs 3 finished tasks)
  t.rows = t.rows.map((tk) => { if (tk.done || tk.archived) return tk; const x = dur.adjust(tk); return x ? { ...tk, est: tk.duration, duration: x.minutes, adjusted: true, adjustNote: x.basis } : tk; });
  const f = F.buildFeatures({ sessions: s.rows, tasks: t.rows, protectedDays: raw.stu && raw.stu.protectedDays, now, tz });
  const goal = Math.max(1, Number(raw.settings && raw.settings.dailyGoalMinutes) || 60);
  const exams = (raw.exams || []).filter((e) => F.isDay(e.date)).map((e) => ({ subject: e.subject, key: String(e.subject).toLowerCase(), date: e.date, days: F.dayDiff(f.today, e.date) }));
  const cap = PRI.dailyCapacity(f, goal);
  const subs = SUB.subjectStats(f, exams), gaps = SUB.attentionGaps(subs);
  const ranked = PRI.rankTasks(f, { exams, gaps });
  const examPlans = EXM.examPlans(f, raw.exams || [], goal);
  const hour = F.hourOf(now, tz);
  const cards = RET.analyseCards(raw.cards, now), grades = GR.gradeStats(raw.grades);
  const notesBy = new Map(); for (const n of raw.notes || []) { const k = String(n.subject || "").toLowerCase(); notesBy.set(k, (notesBy.get(k) || 0) + 1); }
  const prefs = mergePrefs(raw.prof), day = hour >= 20 ? F.addDays(f.today, 1) : f.today;
  const planArgs = { f, sessions: s.rows, ranked, exams: examPlans, capacity: cap, now, tz, goalMin: goal, day, quietStart: prefs.notify.quietStart, cardsDue: cards.overall.due };
  const plan = PLN.buildPlan(planArgs), planAlt = PLN.buildPlan({ ...planArgs, strategy: "balanced" });
  const focus = FOC.focusPlan(s.rows, now, subs);
  const knowledge = GAPS.detectGaps({ f, gradeBy: grades.by, cardBy: cards.by, exams });
  const readiness = RDY.examReadiness({ f, exams, cardBy: cards.by, gradeBy: grades.by, capacity: cap, notesBy });
  const forecast = PRD.forecastWeek(f, goal), workload = PRD.workloadAhead(f, ranked, cap);
  const pathSub = (knowledge.needs[0] && knowledge.needs[0].subject) || (readiness[0] && readiness[0].subject) || (gaps[0] && gaps[0].name) || "";
  const pk = pathSub.toLowerCase();
  const path = PATH.buildPath({ subject: pathSub, notes: (raw.notes || []).filter((n) => String(n.subject || "").toLowerCase() === pk).slice(0, 2), card: cards.by.get(pk) || null, tasks: ranked.filter((x) => x.subject.toLowerCase() === pk), exam: readiness.find((r) => r.subject.toLowerCase() === pk) || null });
  const outcomes = events.outcomesFrom(raw.evs, now, 30), modifier = RET.intervalModifier(raw.evs);
  return { tz, f, goal, exams, cap, subs, gaps, ranked, examPlans, plan, planAlt, focus, cards, grades, knowledge, readiness, forecast, workload, path, dur, outcomes, modifier, notes: (raw.notes || []).length, sessions: s.rows, dropped: { sessions: s.dropped, tasks: t.dropped } };
}

function recommendations(a) {
  const out = [];
  if (a.f.quality.level === "none") return out;
  out.push(...PRI.taskSuggestions(a.f, a.ranked, a.cap));
  for (const g of a.gaps) out.push({ key: `subject_gap:${g.name}`, kind: "subject_gap", title: `Give ${g.name} a short session`, body: `${g.reason}${g.openTasks ? `, and ${g.openTasks} task${g.openTasks === 1 ? " is" : "s are"} still open` : ""}. A 25 minute session would help balance your week.`, why: "Your last 7 days of study time by subject." });
  for (const e of a.examPlans.filter((x) => x.daysLeft <= 14).slice(0, 2)) out.push({ key: `exam_prep:${e.subject.toLowerCase()}`, kind: "exam_prep", title: `${e.subject} exam in ${e.daysLeft} day${e.daysLeft === 1 ? "" : "s"}`, body: `${e.note} A target of about ${e.dailyTarget} minutes a day is suggested.`, why: "Your exam date, open tasks for that subject and your usual study day. This is an estimate, not a prediction of your result." });
  const fs = a.focus.subject && a.focus.subject.minutes ? a.focus.subject : a.focus.overall;
  if (fs.minutes) out.push({ key: `focus:${fs.subject || "all"}`, kind: "focus", title: `Try a ${fs.minutes}-minute focus session${fs.subject ? ` for ${fs.subject}` : ""}`, body: fs.basis, minutes: fs.minutes, why: "Taken from the focus sessions you completed. It is only a starting point, and you can pick any length." });
  return out;
}

async function compute(studentId, tzIn, now = Date.now()) {
  const raw = await loadAll(studentId, now);
  if (!raw.stu) return null;
  const a = analyse(raw, tzIn, now);
  const scores = FB.feedbackScores(raw.fb, now);
  const prefs = mergePrefs(raw.prof), P = prefs.personalize;
  a.readiness = a.readiness || [];
  const ranked = REC.recommend(a, recommendations(a), raw.fb, now);
  const recs = { shown: ranked.list, paused: ranked.suppressed.feedback + ranked.suppressed.cooldown };
  const cfg = provider.config();
  const gapsForInsights = a.gaps;
  const insights = prefs.personalize ? INS.buildInsights(a.f, a.sessions, gapsForInsights).filter((i) => !FB.isPaused(scores, i.id)) : [];
  const planner = { planned: (raw.planner || []).length, done: (raw.planner || []).filter((p) => p.completed).length };
  return {
    v: CONTRACT_VERSION, asOf: new Date(now).toISOString(), tz: a.tz, quality: a.f.quality, personalize: prefs.personalize,
    score: explainScore(a.f),
    streak: a.f.streak, week: { minutes: a.f.last7.minutes, tasksDone: a.f.last7.tasksDone, sessions: a.f.last7.sessions, days: a.f.last7.days },
    insights, recommendations: prefs.personalize ? recs.shown : [], pausedSuggestions: recs.paused,
    nextTask: a.ranked[0] || null, ranked: a.ranked.slice(0, 5), capacity: a.cap,
    // Measured minutes for open tasks whose estimate usually turns out different (needs 3 finished tasks with linked focus time). Shown next to the task as "about N min for you"; never changes the task.
    taskHints: prefs.personalize ? Object.fromEntries(a.ranked.filter((t) => t.adjusted).slice(0, 80).map((t) => [t.id, { minutes: t.minutes, est: t.estMinutes, note: t.adjustNote }])) : {},
    plan: P ? a.plan : null, planAlternative: P ? a.planAlt : null, subjects: a.subs.slice(0, 8), attention: a.gaps, exams: a.examPlans.slice(0, 4), focus: { ...a.focus, outcomes: a.outcomes }, planner,
    best: P ? recs.shown[0] || null : null, suppressed: ranked.suppressed,
    profile: PROF.buildProfile(a, { notes: a.notes, personalize: P, ai: prefs.ai, reminders: prefs.notify.enabled }),
    memory: a.cards, intervalAdvice: a.modifier, assessments: { subjects: a.grades.subjects, note: a.grades.note }, knowledge: P ? a.knowledge : null, readiness: a.readiness,
    predictions: P ? { weekly: a.forecast, workload: a.workload } : null, path: P ? a.path : null, durations: { overall: a.dur.overall, bySubject: a.dur.bySubject, samples: a.dur.samples, note: a.dur.note },
    ai: { configured: cfg.configured, enabled: prefs.ai, reason: cfg.configured ? "" : cfg.reason }, ml: EVAL.mlStatus(cfg.configured),
    data: { sessionsUsed: a.sessions.length, cards: a.cards.overall.cards, scores: a.grades.count, notes: a.notes, tasksOpen: a.f.openTasks.length, skippedBadRecords: a.dropped.sessions + a.dropped.tasks },
  };
}

async function overview(studentId, tz, now = Date.now()) {
  const key = `${String(studentId)}|${Number.isFinite(Number(tz)) ? F.zone(tz) : "x"}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS && now >= hit.at) return hit.data;
  const data = await compute(studentId, tz, now);
  if (!data) return null;
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value);
  cache.set(key, { at: now, data });
  return data;
}

// A fresh learning path for one subject (skipped steps are remembered through the normal feedback decay and left out).
async function pathFor(studentId, subject, tzIn, now = Date.now()) {
  const raw = await loadAll(studentId, now);
  if (!raw.stu) return { path: null };
  const prefs = mergePrefs(raw.prof);
  if (!prefs.personalize) return { path: null, message: "Personalisation is off." };
  const a = analyse(raw, tzIn, now), k = String(subject).toLowerCase(), scores = FB.feedbackScores(raw.fb, now);
  const skipped = new Set([...scores.entries()].filter(([key, v]) => key.startsWith(`path:${k}:`) && v >= 1).map(([key]) => key));
  const path = PATH.buildPath({ subject, notes: (raw.notes || []).filter((n) => String(n.subject || "").toLowerCase() === k).slice(0, 2), card: a.cards.by.get(k) || null, tasks: a.ranked.filter((x) => x.subject.toLowerCase() === k), exam: a.readiness.find((r) => r.subject.toLowerCase() === k) || null, skipped });
  return { path, basis: "plan" };
}

// ---------------------------------------------------------------- settings
function mergePrefs(p) {
  const n = (p && p.notify) || {};
  return { personalize: !(p && p.personalize === false), ai: !!(p && p.ai === true), notify: { ...NOT.DEFAULTS, ...JSON.parse(JSON.stringify(n)) } };
}
const getPrefs = async (studentId) => mergePrefs(await IntelProfile.findOne({ student: studentId }).lean());

// Only booleans and minutes of the day are accepted. Anything else is refused, never guessed.
function cleanPrefs(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send an object." };
  const out = {};
  if ("personalize" in body) { if (typeof body.personalize !== "boolean") return { error: "personalize must be true or false." }; out.personalize = body.personalize; }
  if ("ai" in body) { if (typeof body.ai !== "boolean") return { error: "ai must be true or false." }; out.ai = body.ai; }
  if ("notify" in body) {
    const n = body.notify;
    if (!n || typeof n !== "object" || Array.isArray(n)) return { error: "notify must be an object." };
    for (const k of Object.keys(n)) {
      if (["enabled", "deadline", "exam", "study", "weekly", "cards", "comeback"].includes(k)) { if (typeof n[k] !== "boolean") return { error: `${k} must be true or false.` }; out[`notify.${k}`] = n[k]; }
      else if (k === "quietStart" || k === "quietEnd") { if (!Number.isInteger(n[k]) || n[k] < 0 || n[k] > 1439) return { error: `${k} must be a minute of the day (0 to 1439).` }; out[`notify.${k}`] = n[k]; }
      else return { error: `Unknown setting: ${String(k).slice(0, 30)}.` };
    }
  }
  return Object.keys(out).length ? { value: out } : { error: "Nothing to change." };
}
async function setPrefs(studentId, body) {
  const c = cleanPrefs(body);
  if (c.error) return { ok: false, status: 400, message: c.error };
  await IntelProfile.findOneAndUpdate({ student: studentId }, { $set: c.value }, { new: true, upsert: true });
  invalidate(studentId);
  return { ok: true, prefs: await getPrefs(studentId) };
}

// ---------------------------------------------------------------- feedback and privacy
const KEY_RE = /^[A-Za-z0-9:_ .\-]{1,80}$/;
async function recordFeedback(studentId, key, action) {
  if (typeof key !== "string" || !KEY_RE.test(key)) return { ok: false, status: 400, message: "Unknown suggestion." };
  if (!["accept", "reject", "dismiss", "useful", "modify"].includes(action)) return { ok: false, status: 400, message: "Unknown action." };
  const today = await IntelFeedback.countDocuments({ student: studentId, at: { $gte: new Date(Date.now() - 864e5) } });
  if (today >= FEEDBACK_PER_DAY) return { ok: false, status: 429, message: "That is plenty of feedback for today. Thank you." };
  await IntelFeedback.create({ student: studentId, key, action, at: new Date() });
  const evType = action === "accept" ? "RECOMMENDATION_ACCEPTED" : action === "reject" || action === "dismiss" ? "RECOMMENDATION_DISMISSED" : null;
  if (evType) await events.safe(studentId, { type: evType, idem: `${crypto.randomBytes(6).toString("hex")}`, meta: { kind: key.split(":")[0].toLowerCase().replace(/[^a-z_]/g, "").slice(0, 30) } });
  invalidate(studentId);
  return { ok: true };
}
// Deletes what the intelligence layer learned about reactions (feedback and the reminder history). Tasks, sessions and notes are the
// student's own data and are not touched; settings (personalisation, reminders) are kept.
async function deleteAnalytics(studentId) {
  const r = await IntelFeedback.deleteMany({ student: studentId });
  const e = await LearningEvent.deleteMany({ student: studentId });         // derived activity events only; tasks, sessions, notes, cards and scores stay
  await IntelProfile.updateOne({ student: studentId }, { $set: { sent: [] } });
  invalidate(studentId);
  return { ok: true, deleted: ((r && r.deletedCount) || 0) + ((e && e.deletedCount) || 0) };
}

const PRIVACY = {
  analyses: ["Your focus sessions: length, time and subject", "Your tasks: title, subject, due date, priority, estimated time and when you finished them", "Your exam dates and weekly planner entries", "Your daily goal and your chests, boosts and Streak Freezes", "What you tap on suggestions (accept, not now, useful)", "Your flashcard schedule (ease, interval, repetitions, lapses, dates), your scores and the subjects and dates of your notes", "A few activity events: sessions you stop early, cards you review, tasks you move (no text from notes or cards)"],
  never: ["Passwords, sign-in tokens or private messages", "Anything about other students: every number comes only from your own account", "Health, religion, politics or other sensitive traits", "Grades as a reason to give a smaller or a better reward"],
  where: "Everything is calculated on the StudyOS server from your own records. Nothing is sent to an outside AI service unless you turn on Flame AI; then only short excerpts of the notes needed for your question are sent, without your name or email.",
  control: "You can turn personalisation and smart reminders off, and delete the suggestion feedback and reminder history.",
};

// ---------------------------------------------------------------- reminders (called by the scheduler, see routes/cron.js)
async function runNudges(now = Date.now(), limit = 200) {
  const profs = await IntelProfile.find({ "notify.enabled": true }).select("student notify sent personalize").sort({ lastRunAt: 1 }).limit(limit).lean();
  let sent = 0, looked = 0;
  for (const p of profs) {
    looked += 1;
    try {
      invalidate(p.student);
      const raw = await loadAll(p.student, now);
      if (!raw.stu || p.personalize === false) { await IntelProfile.updateOne({ student: p.student }, { $set: { lastRunAt: new Date(now) } }); continue; }
      const a = analyse(raw, undefined, now);
      const cands = NOT.candidates(a.f, a.examPlans, a.plan, now, a.tz, { cardsDue: a.cards.overall.due });
      const d = NOT.planNudges({ now, tz: a.tz, prefs: p.notify, cands, sent: p.sent });
      if (d.send.length) {
        const m = d.send[0];
        await Notification.create({ student: p.student, type: "system", title: m.title, body: m.body });
        await IntelProfile.updateOne({ student: p.student }, { $push: { sent: { $each: [{ key: m.key, at: new Date(now) }], $slice: -60 } }, $set: { lastRunAt: new Date(now) } });
        sent += 1;
      } else await IntelProfile.updateOne({ student: p.student }, { $set: { lastRunAt: new Date(now) } });
    } catch (e) { console.error("Reminder check failed for one student:", e && e.message); }
  }
  monitor.count("cron.nudges.runs"); monitor.count("cron.nudges.sent", sent);
  return { looked, sent };
}

module.exports = { CONTRACT_VERSION, pathFor, overview, compute, analyse, recommendations, invalidate, getPrefs, setPrefs, cleanPrefs, recordFeedback, deleteAnalytics, runNudges, PRIVACY, mergePrefs };
