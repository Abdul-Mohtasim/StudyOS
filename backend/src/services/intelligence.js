"use strict";

/* StudyOS Intelligence: the orchestrator. It loads ONE student's own records (never anyone else's), cleans them, turns them into features and
   runs the modules in services/intel/. All maths is plain, testable code (see CHEST_REWARDS.md and INTELLIGENCE.md). There is no machine learning:
   the data per student is far too small to train anything reliable, so the "learning" is statistics over the student's own history plus feedback
   with time decay. The result is cached for 90 seconds per student and dropped as soon as a task or a focus session changes. */
const Student = require("../models/Student");
const FocusSession = require("../models/FocusSession");
const Task = require("../models/Task");
const Exam = require("../models/Exam");
const PlannerTask = require("../models/PlannerTask");
const StudentSettings = require("../models/StudentSettings");
const IntelProfile = require("../models/IntelProfile");
const IntelFeedback = require("../models/IntelFeedback");
const Notification = require("../models/Notification");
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

const TTL_MS = 90 * 1000, CACHE_MAX = 1500, FEEDBACK_PER_DAY = 200;
const cache = new Map();
const invalidate = (id) => { for (const k of [...cache.keys()]) if (k.startsWith(`${String(id)}|`)) cache.delete(k); };

async function loadAll(studentId, now) {
  const since = (d) => new Date(now - d * 864e5);
  const [stu, sessions, tasks, exams, planner, settings, prof, fb] = await Promise.all([
    Student.findById(studentId).select("scoreTz protectedDays").lean(),
    FocusSession.find({ student: studentId, completedAt: { $gte: since(120) } }).select("durationMinutes completedAt subject").sort({ completedAt: -1 }).limit(4000).lean(),
    Task.find({ student: studentId, deletedAt: null, $or: [{ completed: false }, { completedAt: { $gte: since(70) } }] }).select("title subject duration dueDate priority completed completedAt createdAt archivedAt").limit(1500).lean(),
    Exam.find({ student: studentId }).select("subject date").limit(60).lean(),
    PlannerTask.find({ student: studentId }).select("completed").limit(300).lean(),
    StudentSettings.findOne({ student: studentId }).select("dailyGoalMinutes").lean(),
    IntelProfile.findOne({ student: studentId }).lean(),
    IntelFeedback.find({ student: studentId, at: { $gte: since(60) } }).select("key action at").sort({ at: -1 }).limit(400).lean(),
  ]);
  return { stu, sessions, tasks, exams, planner, settings, prof, fb };
}

function analyse(raw, tzIn, now) {
  const tz = Number.isFinite(Number(tzIn)) ? F.zone(tzIn) : F.zone(raw.stu && raw.stu.scoreTz);
  const s = F.cleanSessions(raw.sessions, now), t = F.cleanTasks(raw.tasks, now);
  const f = F.buildFeatures({ sessions: s.rows, tasks: t.rows, protectedDays: raw.stu && raw.stu.protectedDays, now, tz });
  const goal = Math.max(1, Number(raw.settings && raw.settings.dailyGoalMinutes) || 60);
  const exams = (raw.exams || []).filter((e) => F.isDay(e.date)).map((e) => ({ subject: e.subject, key: String(e.subject).toLowerCase(), date: e.date, days: F.dayDiff(f.today, e.date) }));
  const cap = PRI.dailyCapacity(f, goal);
  const subs = SUB.subjectStats(f, exams), gaps = SUB.attentionGaps(subs);
  const ranked = PRI.rankTasks(f, { exams, gaps });
  const examPlans = EXM.examPlans(f, raw.exams || [], goal);
  const hour = F.hourOf(now, tz);
  const plan = PLN.buildPlan({ f, sessions: s.rows, ranked, exams: examPlans, capacity: cap, now, tz, goalMin: goal, day: hour >= 20 ? F.addDays(f.today, 1) : f.today });
  const focus = FOC.focusPlan(s.rows, now, subs);
  return { tz, f, goal, exams, cap, subs, gaps, ranked, examPlans, plan, focus, sessions: s.rows, dropped: { sessions: s.dropped, tasks: t.dropped } };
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
  const recs = FB.filterByFeedback(recommendations(a), scores);
  const prefs = mergePrefs(raw.prof);
  const gapsForInsights = a.gaps;
  const insights = prefs.personalize ? INS.buildInsights(a.f, a.sessions, gapsForInsights).filter((i) => !FB.isPaused(scores, i.id)) : [];
  const planner = { planned: (raw.planner || []).length, done: (raw.planner || []).filter((p) => p.completed).length };
  return {
    asOf: new Date(now).toISOString(), tz: a.tz, quality: a.f.quality, personalize: prefs.personalize,
    score: explainScore(a.f),
    streak: a.f.streak, week: { minutes: a.f.last7.minutes, tasksDone: a.f.last7.tasksDone, sessions: a.f.last7.sessions, days: a.f.last7.days },
    insights, recommendations: prefs.personalize ? recs.shown : [], pausedSuggestions: recs.paused,
    nextTask: a.ranked[0] || null, ranked: a.ranked.slice(0, 5), capacity: a.cap,
    plan: prefs.personalize ? a.plan : null, subjects: a.subs.slice(0, 8), attention: a.gaps, exams: a.examPlans.slice(0, 4), focus: a.focus, planner,
    data: { sessionsUsed: a.sessions.length, tasksOpen: a.f.openTasks.length, skippedBadRecords: a.dropped.sessions + a.dropped.tasks },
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

// ---------------------------------------------------------------- settings
function mergePrefs(p) {
  const n = (p && p.notify) || {};
  return { personalize: !(p && p.personalize === false), notify: { ...NOT.DEFAULTS, ...JSON.parse(JSON.stringify(n)) } };
}
const getPrefs = async (studentId) => mergePrefs(await IntelProfile.findOne({ student: studentId }).lean());

// Only booleans and minutes of the day are accepted. Anything else is refused, never guessed.
function cleanPrefs(body) {
  if (!body || typeof body !== "object" || Array.isArray(body)) return { error: "Send an object." };
  const out = {};
  if ("personalize" in body) { if (typeof body.personalize !== "boolean") return { error: "personalize must be true or false." }; out.personalize = body.personalize; }
  if ("notify" in body) {
    const n = body.notify;
    if (!n || typeof n !== "object" || Array.isArray(n)) return { error: "notify must be an object." };
    for (const k of Object.keys(n)) {
      if (["enabled", "deadline", "exam", "study", "weekly"].includes(k)) { if (typeof n[k] !== "boolean") return { error: `${k} must be true or false.` }; out[`notify.${k}`] = n[k]; }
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
  invalidate(studentId);
  return { ok: true };
}
// Deletes what the intelligence layer learned about reactions (feedback and the reminder history). Tasks, sessions and notes are the
// student's own data and are not touched; settings (personalisation, reminders) are kept.
async function deleteAnalytics(studentId) {
  const r = await IntelFeedback.deleteMany({ student: studentId });
  await IntelProfile.updateOne({ student: studentId }, { $set: { sent: [] } });
  invalidate(studentId);
  return { ok: true, deleted: (r && r.deletedCount) || 0 };
}

const PRIVACY = {
  analyses: ["Your focus sessions: length, time and subject", "Your tasks: title, subject, due date, priority, estimated time and when you finished them", "Your exam dates and weekly planner entries", "Your daily goal and your chests, boosts and Streak Freezes", "What you tap on suggestions (accept, not now, useful)"],
  never: ["Passwords, sign-in tokens or private messages", "Anything about other students: every number comes only from your own account", "Health, religion, politics or other sensitive traits", "Grades as a reason to give a smaller or a better reward"],
  where: "Everything is calculated on the StudyOS server from your own records. Nothing is sent to an outside AI service.",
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
      const cands = NOT.candidates(a.f, a.examPlans, a.plan, now, a.tz);
      const d = NOT.planNudges({ now, tz: a.tz, prefs: p.notify, cands, sent: p.sent });
      if (d.send.length) {
        const m = d.send[0];
        await Notification.create({ student: p.student, type: "system", title: m.title, body: m.body });
        await IntelProfile.updateOne({ student: p.student }, { $push: { sent: { $each: [{ key: m.key, at: new Date(now) }], $slice: -60 } }, $set: { lastRunAt: new Date(now) } });
        sent += 1;
      } else await IntelProfile.updateOne({ student: p.student }, { $set: { lastRunAt: new Date(now) } });
    } catch (e) { console.error("Reminder check failed for one student:", e && e.message); }
  }
  return { looked, sent };
}

module.exports = { overview, compute, analyse, recommendations, invalidate, getPrefs, setPrefs, cleanPrefs, recordFeedback, deleteAnalytics, runNudges, PRIVACY, mergePrefs };
