"use strict";

const mongoose = require("mongoose");
const Student = require("../models/Student");
const ChestClaim = require("../models/ChestClaim");
const Task = require("../models/Task");
const FocusSession = require("../models/FocusSession");
const Note = require("../models/Note");
const StudentSettings = require("../models/StudentSettings");
const { forgetStudent } = require("../middleware/auth");
const shop = require("./shop");
const R = require("./chestRewards");
const { DAY_MS, dayKey, studyNumbers, bestStreakOf } = require("./studyStats");

/* Reward chests: the database side.
   Earning:   a finished task (once per task), a focus session or the daily goal pay a COMMON chest right away (status pending).
              A badge pays the chest its level says, when the student taps it while it is NEW (see badge state below).
   Opening:   the app asks to open a chest. The server takes it with one atomic update, draws the prizes with crypto randomness, saves the
              draw, pays it with one atomic update marked with the claim id (so it can never be paid twice) and writes the history.
   Nothing the app sends can change what a chest holds or whether a claim is paid. */

const SEED_KEY = "__seed__";
const UNLOCK_NAMES = {
  sound: "Focus Soundscapes", focusplus: "Focus Plus", report: "Weekly Report Plus", exam: "Exam Mode Pro", widgets: "Widget Pack", badges: "Badge Showcase",
  theme_ocean: "Ocean theme", theme_forest: "Forest theme", theme_sunset: "Sunset theme", theme_mono: "Mono theme",
};
const ctx = {
  live: (k) => !!(shop.ITEMS[k] && shop.ITEMS[k].kind === "unlock" && shop.ITEMS[k].live),
  nameOf: (k) => UNLOCK_NAMES[k] || k,
};
const CHEST_FIELDS = `${shop.FIELDS} chestItems`;

const fail = (status, message, code) => ({ ok: false, status, message, code: code || "" });
const summary = (c) => ({ id: String(c._id), chest: c.chest, source: c.source, key: c.sourceKey });
const isDup = (e) => !!e && (e.code === 11000 || String(e.message || "").includes("E11000") ||
  (Array.isArray(e.writeErrors) && e.writeErrors.length > 0 && e.writeErrors.every((w) => (w.code || (w.err && w.err.code)) === 11000)));

// In production the database builds no indexes by itself (see config/database.js). The unique claim index is what makes a claim
// exactly-once, so it is created here, once, the first time chests are used (npm run sync-indexes does the same).
let indexesReady = null;
function ensureIndexes() {
  if (!indexesReady) indexesReady = Promise.resolve().then(() => ChestClaim.createIndexes()).catch((e) => { indexesReady = null; console.error("Could not create chest indexes:", e && e.message); });
  return indexesReady;
}

// ---------------------------------------------------------------- earning
// Makes (or finds) the claim for one earned chest. Same source + key always gives the same claim, never a second one.
async function grant(studentId, source, sourceKey, chest, dayCap) {
  await ensureIndexes();
  const found = await ChestClaim.findOne({ student: studentId, source, sourceKey }).select("chest status source sourceKey").lean();
  if (found) return found.status === "pending" ? { ...summary(found), fresh: false } : null;
  if (dayCap) {
    const since = new Date(`${dayKey(Date.now())}T00:00:00.000Z`);
    const n = await ChestClaim.countDocuments({ student: studentId, source, createdAt: { $gte: since } });
    if (n >= dayCap) return null;
  }
  const doc = await ChestClaim.findOneAndUpdate(
    { student: studentId, source, sourceKey },
    { $setOnInsert: { chest, status: "pending", drawn: false } },
    { new: true, upsert: true }
  ).lean();
  return doc && doc.status === "pending" ? { ...summary(doc), fresh: true } : null;
}

// A finished task pays ONE Common chest, once per task id. A reopened, edited or re-ticked task finds its old claim and pays nothing new.
async function grantTaskChest(studentId, task) {
  if (!task || task.completed !== true || task.deletedAt || task.archivedAt) return null;
  const made = task.createdAt ? new Date(task.createdAt).getTime() : 0;
  if (!made || Date.now() - made < R.LIMITS.taskMinAgeMs) return null;
  return grant(studentId, "task", String(task._id), "common", R.LIMITS.taskPerDay);
}

async function grantGoalChest(studentId, session) {
  const day = dayKey(session.completedAt);
  const age = Math.round((Date.parse(dayKey(Date.now())) - Date.parse(day)) / DAY_MS);
  if (age < 0 || age > R.LIMITS.goalMaxAgeDays) return null;
  const settings = await StudentSettings.findOne({ student: studentId }).select("dailyGoalMinutes").lean();
  const goal = Math.max(1, Number(settings && settings.dailyGoalMinutes) || 120);
  const from = new Date(`${day}T00:00:00.000Z`);
  const rows = await FocusSession.find({ student: studentId, completedAt: { $gte: from, $lt: new Date(from.getTime() + DAY_MS) } }).select("durationMinutes").lean();
  const total = rows.reduce((a, r) => a + (Number(r.durationMinutes) || 0), 0);
  if (total < goal) return null;
  // Only a NEWLY earned goal chest is announced; one that is still waiting from earlier today stays in the waiting list.
  const g = await grant(studentId, "goal", day, "common", 0);
  return g && g.fresh ? g : null;
}

// A Word Match round with all 20 pairs matched pays ONE Common chest, once per round (3 a day at most).
async function grantWordChest(studentId, roundId) {
  if (!roundId) return null;
  return grant(studentId, "words", String(roundId), "common", R.LIMITS.wordsPerDay);
}

// A focus session of at least 15 minutes pays a Common chest (4 a day at most); reaching the daily goal pays one more, once a day.
async function grantFocusChests(studentId, session) {
  const out = [];
  if (!session) return out;
  if ((session.durationMinutes || 0) >= R.LIMITS.focusMinMinutes) {
    const c = await grant(studentId, "focus", String(session._id), "common", R.LIMITS.focusPerDay);
    if (c) out.push(c);
  }
  try {
    const g = await grantGoalChest(studentId, session);
    if (g) out.push(g);
  } catch (e) { console.error("Daily goal chest check failed:", e && e.message); }
  return out;
}

// ---------------------------------------------------------------- badges
// The numbers behind the app's badges, counted by the server (the phone's numbers are never trusted).
async function badgeNumbers(studentId, protectedDays) {
  const [nums, tasks, sessions, notes] = await Promise.all([
    studyNumbers(studentId),
    Task.countDocuments({ student: studentId, completed: true, deletedAt: null }),
    FocusSession.countDocuments({ student: studentId }),
    Note.countDocuments({ student: studentId }),
  ]);
  return { tasks, sessions, notes, hours: Math.round(nums.totalMinutes / 60), streak: bestStreakOf(nums.days, protectedDays) };
}

// The first time an account asks, every badge it already has is marked as seen (no chest), so only badges earned from now on are NEW.
async function ensureSeeded(studentId, unlocked) {
  await ensureIndexes();
  const marker = await ChestClaim.findOne({ student: studentId, source: "badge", sourceKey: SEED_KEY }).select("_id").lean();
  if (marker) return;
  const rows = unlocked.map((k) => ({ student: studentId, source: "badge", sourceKey: k, chest: R.BADGE_BY_KEY.get(k).chest, status: "seeded" }));
  rows.push({ student: studentId, source: "badge", sourceKey: SEED_KEY, chest: "common", status: "seeded" });
  try { await ChestClaim.insertMany(rows, { ordered: false }); } catch (e) { if (!isDup(e)) throw e; }
}

// What the app needs to draw NEW tags and the "chest waiting" list.
async function state(studentId) {
  const doc = await Student.findById(studentId).select("protectedDays").lean();
  const unlocked = R.unlockedKeys(await badgeNumbers(studentId, doc && doc.protectedDays));
  await ensureSeeded(studentId, unlocked);
  const claims = await ChestClaim.find({ student: studentId, source: "badge" }).select("sourceKey status").lean();
  const settled = new Set(claims.filter((c) => c.status === "opened" || c.status === "seeded").map((c) => c.sourceKey));
  const newBadges = unlocked.filter((k) => !settled.has(k)).map((k) => ({ key: k, chest: R.BADGE_BY_KEY.get(k).chest }));
  const waiting = await ChestClaim.find({ student: studentId, status: "pending", source: { $ne: "badge" } }).select("chest source sourceKey").sort({ createdAt: 1 }).limit(50).lean();
  return { newBadges, pending: waiting.map(summary) };
}

async function ensureBadgeClaim(studentId, key) {
  const badge = R.BADGE_BY_KEY.get(key);
  if (!badge) return { error: fail(400, "Unknown badge.") };
  const doc = await Student.findById(studentId).select("protectedDays").lean();
  const unlocked = R.unlockedKeys(await badgeNumbers(studentId, doc && doc.protectedDays));
  await ensureSeeded(studentId, unlocked);
  const existing = await ChestClaim.findOne({ student: studentId, source: "badge", sourceKey: key }).lean();
  if (existing) {
    if (existing.status === "opened" && existing.openedAt && Date.now() - new Date(existing.openedAt).getTime() < R.LIMITS.retryWindowMs) return { claim: existing };
    if (existing.status === "opened" || existing.status === "seeded") return { error: fail(409, "You already opened this badge's chest.", "claimed") };
    return { claim: existing };
  }
  if (!unlocked.includes(key)) return { error: fail(409, "This badge is not unlocked yet.", "locked") };
  const made = await ChestClaim.findOneAndUpdate(
    { student: studentId, source: "badge", sourceKey: key },
    { $setOnInsert: { chest: badge.chest, status: "pending", drawn: false } },
    { new: true, upsert: true }
  ).lean();
  return { claim: made };
}

// ---------------------------------------------------------------- opening
async function snapshot(studentId) {
  const d = (await Student.findById(studentId).select("gems shopFreezes doubleGemsUntil xpBoosts shopOwned chestItems").lean()) || {};
  return { freezes: d.shopFreezes || 0, owned: d.shopOwned || [], items: d.chestItems || [], doubleGemsUntil: d.doubleGemsUntil || null, xpBoosts: d.xpBoosts || [] };
}

async function finish(studentId, claim) {
  const id = String(claim._id);
  const snap = await snapshot(studentId);
  const built = R.buildUpdate(claim.reward, claim.bonus, snap, Date.now(), claim.chest);
  const update = { ...built.update, $push: { chestApplied: { $each: [id], $slice: -400 } } };
  // The id marker in the filter is the lock: a claim already paid matches nothing, so a repeated request pays nothing again.
  let done = await Student.findOneAndUpdate({ _id: studentId, chestApplied: { $ne: id } }, update, { new: true }).select(CHEST_FIELDS).lean();
  if (!done) done = await Student.findById(studentId).select(CHEST_FIELDS).lean();
  forgetStudent(studentId);
  await ChestClaim.updateOne({ _id: claim._id }, { $set: { status: "opened", openedAt: new Date(), reward: built.reward, bonus: built.bonus } });
  try { await require("./events").safe(studentId, { type: "CHEST_OPENED", entityKind: "chest", entityId: id, idem: id, meta: { tier: String(claim.chest || "").toLowerCase().replace(/[^a-z_]/g, "").slice(0, 20) } }); } catch (_) { /* best effort */ }
  return { ok: true, chest: claim.chest, source: claim.source, reward: built.reward, bonus: built.bonus, state: shop.view(done || {}) };
}

// The adaptive weights for this student (null = plain base odds). Never throws: a failure here only means no personalisation.
async function adaptFor(studentId, chestKey) {
  try { return await require("./intel/rewardsSignals").load(studentId, chestKey); } catch (e) { return null; }
}

async function draw(studentId, claim) {
  const snap = await snapshot(studentId);
  const adapt = await adaptFor(studentId, claim.chest);
  const plan = R.planReward(claim.chest, snap, ctx, undefined, adapt);
  const used = plan.applied && plan.applied.length ? { applied: plan.applied, pity: adapt && adapt.pity ? adapt.pity.streak : 0 } : null;
  await ChestClaim.updateOne({ _id: claim._id, status: "opening" }, { $set: { reward: plan.reward, bonus: plan.bonus, adapt: used, drawn: true } });
  return finish(studentId, { ...claim, reward: plan.reward, bonus: plan.bonus, drawn: true });
}

async function replay(studentId, claim) {
  const done = await Student.findById(studentId).select(CHEST_FIELDS).lean();
  return { ok: true, replay: true, chest: claim.chest, source: claim.source, reward: claim.reward, bonus: claim.bonus, state: shop.view(done || {}) };
}

async function openClaim(studentId, claim, depth) {
  const id = String(claim._id);
  if (claim.status === "opened") {
    // The answer may have been lost on the way: for 10 minutes the SAME saved prize is shown again (never paid twice).
    if (claim.openedAt && Date.now() - new Date(claim.openedAt).getTime() < R.LIMITS.retryWindowMs) return replay(studentId, claim);
    return fail(409, "This chest was already opened.", "claimed");
  }
  if (claim.status === "seeded") return fail(409, "This chest was already opened.", "claimed");
  if (claim.status === "opening") {
    const age = Date.now() - new Date(claim.openingAt || 0).getTime();
    if (age < R.LIMITS.openingStaleMs || depth > 0) return fail(409, "This chest is being opened. One moment.", "busy");
    if (claim.drawn) return finish(studentId, claim);          // an earlier try stopped half way: finish it safely
    const back = await ChestClaim.findOneAndUpdate({ _id: id, student: studentId, status: "opening", drawn: { $ne: true } }, { $set: { status: "pending", openingAt: null } }, { new: true }).lean();
    if (!back) {
      const fresh = await ChestClaim.findOne({ _id: id, student: studentId }).lean();
      return fresh ? openClaim(studentId, fresh, depth + 1) : fail(404, "That chest was not found.");
    }
    claim = back;
  }
  const taken = await ChestClaim.findOneAndUpdate({ _id: id, student: studentId, status: "pending" }, { $set: { status: "opening", openingAt: new Date() } }, { new: true }).lean();
  if (!taken) {
    const fresh = depth > 0 ? null : await ChestClaim.findOne({ _id: id, student: studentId }).lean();
    return fresh ? openClaim(studentId, fresh, depth + 1) : fail(409, "This chest is being opened. One moment.", "busy");
  }
  try {
    return await draw(studentId, taken);
  } catch (error) {
    // Something broke half way. Mark the opening as old so the very next try takes it over (finishing a saved draw or drawing again): nothing is lost.
    await ChestClaim.updateOne({ _id: id, status: "opening" }, { $set: { openingAt: new Date(0) } }).catch(() => {});
    throw error;
  }
}

// spec: { id } for a chest that is waiting (task, focus session, daily goal), or { source: "badge", key } for a NEW badge.
async function open(studentId, spec) {
  await ensureIndexes();
  let claim = null;
  if (spec && spec.id) {
    if (!mongoose.isValidObjectId(spec.id)) return fail(400, "Invalid chest.");
    claim = await ChestClaim.findOne({ _id: spec.id, student: studentId }).lean();
    if (!claim) return fail(404, "That chest was not found.");
  } else if (spec && spec.source === "badge") {
    const r = await ensureBadgeClaim(studentId, String(spec.key || "").slice(0, 40));
    if (r.error) return r.error;
    claim = r.claim;
  } else {
    return fail(400, "Tell me which chest to open.");
  }
  return openClaim(studentId, claim, 0);
}

// ---------------------------------------------------------------- the Reward collection screen
const sourceLabel = (c) => {
  if (c.source === "task") return "Finished a task";
  if (c.source === "focus") return "Finished a focus session";
  if (c.source === "goal") return "Reached your daily goal";
  if (c.source === "words") return "Finished a Word Match round";
  const b = R.BADGE_BY_KEY.get(c.sourceKey);
  return b ? `Badge: ${b.title}` : "Badge";
};
const chestGems = (c) => (c.reward && c.reward.kind === "gems" ? c.reward.gems || 0 : 0) + (c.bonus && c.bonus.kind === "gems" ? c.bonus.gems || 0 : 0);

async function personalFor(studentId) {
  try { return await require("./intel/rewardsSignals").preview(studentId); } catch (e) { return { personalize: false, tiers: [] }; }
}

async function collection(studentId) {
  const doc = await Student.findById(studentId).select(CHEST_FIELDS).lean();
  const v = shop.view(doc || {});
  const own = new Set((doc && doc.chestItems) || []);
  const items = R.CATALOG.map((i) => ({ id: i.id, name: i.name, cat: i.cat, catName: i.catName, rarity: i.rarity, ...(i.text ? { text: i.text } : {}), owned: own.has(i.id) }));
  const opened = await ChestClaim.find({ student: studentId, status: "opened" }).sort({ openedAt: -1 }).limit(2000).lean();
  const waiting = await ChestClaim.find({ student: studentId, status: "pending", source: { $ne: "badge" } }).sort({ createdAt: 1 }).limit(50).lean();
  const keys = [...R.THEMES, "sound", "report", "focusplus", "exam", "widgets", "badges"];
  return {
    gems: v.gems, freezes: v.freezes, freezeMax: R.FREEZE_MAX, doubleUntil: v.doubleUntil, xpBoost: v.xpBoost,
    unlocks: keys.map((k) => ({ key: k, name: UNLOCK_NAMES[k] || k, owned: v.owned.includes(k), live: ctx.live(k) })),
    items,
    chestGemsTotal: opened.reduce((a, c) => a + chestGems(c), 0),
    chestsOpened: opened.length,
    history: opened.slice(0, 40).map((c) => ({ id: String(c._id), chest: c.chest, source: c.source, label: sourceLabel(c), at: c.openedAt ? new Date(c.openedAt).getTime() : 0, reward: c.reward, bonus: c.bonus, why: c.adapt && Array.isArray(c.adapt.applied) ? [...new Set(c.adapt.applied.flatMap((a) => a.why || []))].slice(0, 3) : [] })),
    pending: waiting.map((c) => ({ ...summary(c), label: sourceLabel(c) })),
    odds: R.odds(),
    personal: await personalFor(studentId),
  };
}

module.exports = { state, open, collection, grantTaskChest, grantFocusChests, grantWordChest, badgeNumbers, ensureIndexes };
