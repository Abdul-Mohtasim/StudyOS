"use strict";

/* Loads the learning signals for the adaptive chest draw. Everything comes from the server's own records of THIS student.
   If the student switched personalisation off, or anything fails, it returns null and the chest uses the plain base odds. */
const Student = require("../../models/Student");
const ChestClaim = require("../../models/ChestClaim");
const IntelProfile = require("../../models/IntelProfile");
const Exam = require("../../models/Exam");
const FocusSession = require("../../models/FocusSession");
const Task = require("../../models/Task");
const F = require("./features");
const A = require("./rewardsAdapt");

async function gather(studentId, now) {
  const [stu, prof, exams, opened, sessions, tasks] = await Promise.all([
    Student.findById(studentId).select("shopFreezes shopOwned chestItems xpBoosts doubleGemsUntil scoreTz protectedDays").lean(),
    IntelProfile.findOne({ student: studentId }).select("personalize").lean(),
    Exam.find({ student: studentId }).select("subject date").lean(),
    ChestClaim.find({ student: studentId, status: "opened" }).select("chest reward").sort({ openedAt: -1 }).limit(40).lean(),
    FocusSession.find({ student: studentId, completedAt: { $gte: new Date(now - 60 * 864e5) } }).select("durationMinutes completedAt").limit(2000).lean(),
    Task.find({ student: studentId, completed: true, deletedAt: null, completedAt: { $gte: new Date(now - 60 * 864e5) } }).select("completedAt dueDate").limit(1500).lean(),
  ]);
  if (!stu) return null;
  const on = !(prof && prof.personalize === false);
  const f = F.buildFeatures({ sessions: F.cleanSessions(sessions, now).rows, tasks: F.cleanTasks(tasks, now).rows, protectedDays: stu.protectedDays, now, tz: stu.scoreTz || 0 });
  const owned = new Set(stu.shopOwned || []);
  const base = {
    streak: f.streak, idleDays: f.idleDays, hadHistory: f.hadHistory, freezes: stu.shopFreezes || 0, freezeMax: 2,
    examDays: (exams || []).map((e) => (F.isDay(e.date) ? F.dayDiff(f.today, e.date) : -1)).filter((d) => d >= 0),
    toolsOwned: A.TOOLS.filter((k) => owned.has(k)).length, cosmeticsOwned: (stu.chestItems || []).length,
    recentCats: opened.slice(0, 12).map((c) => (c.reward && (c.reward.cat || c.reward.kind)) || "").filter(Boolean),
    xpActive: (stu.xpBoosts || []).some((b) => b && b.until && new Date(b.until).getTime() > now),
    doubleActive: !!(stu.doubleGemsUntil && new Date(stu.doubleGemsUntil).getTime() > now),
  };
  return { on, base, opened };
}

async function signals(studentId, chestKey, now = Date.now()) {
  const g = await gather(studentId, now);
  if (!g || !g.on) return null;
  return { ...g.base, lowStreak: A.pityStreak(chestKey, g.opened) };
}

// For the Rewards page: what would change the odds of each chest right now, in words.
async function preview(studentId, now = Date.now()) {
  const g = await gather(studentId, now);
  if (!g) return { personalize: false, tiers: [] };
  const tiers = ["common", "rare", "epic"].map((k) => {
    if (!g.on) return { chest: k, notes: [], pity: null, streak: 0 };
    const a = A.adaptFrom(k, { ...g.base, lowStreak: A.pityStreak(k, g.opened) });
    const notes = [...new Set(Object.values(a.mult).flat().map((n) => n.why))];
    return { chest: k, notes, pity: a.pity ? a.pity.why : null, streak: A.pityStreak(k, g.opened) };
  });
  return { personalize: g.on, tiers };
}

// The adapt object chests.js hands to planReward. null = plain base odds.
async function load(studentId, chestKey) {
  const sig = await signals(studentId, chestKey);
  return sig ? A.adaptFrom(chestKey, sig) : null;
}
module.exports = { load, signals, preview };
