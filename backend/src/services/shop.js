"use strict";

const Student = require("../models/Student");
const Friendship = require("../models/Friendship");
const FocusSession = require("../models/FocusSession");
const { forgetStudent } = require("../middleware/auth");
const { mergeXpBoost } = require("./chestRewards");

// Everything the Gem Shop sells. Prices and limits live here only, never in the app.
//
// kind "stock"  : can be bought again and again, up to `max` in stock (Streak Freeze)
// kind "repair" : spends gems on one action for one day (Streak Repair)
// kind "timed"  : a boost that runs for `hours` (Double Gems)
// kind "unlock" : bought once and kept forever (every premium feature and theme)
//
// live: false  = the feature is not finished yet. The shop shows "Soon" and the server
// refuses the purchase, so nobody can spend gems on something that does nothing.
// When a later update finishes a feature, only its `live` flag changes to true.
const ITEMS = {
  // Streak boosts
  freeze: { kind: "stock", price: 100, max: 2, live: true },
  repair: { kind: "repair", price: 150, live: true },
  double: { kind: "timed", price: 120, hours: 24, live: true },
  // Word Match: one Timer Boost is used up when a round starts and adds one minute to the clock. You can hold up to 99.
  timerboost: { kind: "boost", price: 450, max: 99, live: true },
  // Word Match: one Row Blaster is used up when a round starts and takes the first row of tiles off the grid for the whole round. You can hold up to 99.
  rowblaster: { kind: "blaster", price: 250, max: 99, live: true },
  // Focus and study
  sound: { kind: "unlock", price: 180, live: true }, // Focus Soundscapes
  focusplus: { kind: "unlock", price: 220, live: true }, // Focus Plus
  report: { kind: "unlock", price: 200, live: true }, // Weekly Report Plus
  exam: { kind: "unlock", price: 300, live: true }, // Exam Mode Pro
  widgets: { kind: "unlock", price: 160, live: true }, // Widget Pack
  // Profile and friends
  frames: { kind: "unlock", price: 140, live: false }, // Avatar Frames
  badges: { kind: "unlock", price: 120, live: true }, // Badge Showcase
  // Themes (Calm Mauve and Midnight are free and are not sold)
  theme_ocean: { kind: "unlock", price: 250, live: true },
  theme_forest: { kind: "unlock", price: 250, live: true },
  theme_sunset: { kind: "unlock", price: 250, live: true },
  theme_mono: { kind: "unlock", price: 250, live: true },
};
const GIFT_AMOUNT = 25;

// Pack sizes the shop offers. A bigger pack costs a little less per item.
// Streak Freeze is limited by how many you can hold (max 2), Streak Repair is one day at a time,
// and a one-time feature is bought one at a time.
const PACK_FACTOR = { 1: 1, 2: 0.95, 3: 0.9, 5: 0.8, 15: 2 / 3 };
const PACKS = { freeze: [1, 2], repair: [1], double: [1, 3, 5], timerboost: [1, 5, 15], rowblaster: [1] };
const packSizes = (item) => PACKS[item] || [1];
const packCost = (item, n) => Math.round(ITEMS[item].price * n * (PACK_FACTOR[n] || 1));
// What the app needs to draw the pack choices: { freeze: [{ n: 1, price: 100 }, ...], ... }
function packs() {
  const out = {};
  for (const key of Object.keys(ITEMS)) out[key] = packSizes(key).map((n) => ({ n, price: packCost(key, n) }));
  return out;
}
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/;

// Own-property check, so a name like "constructor" or "__proto__" is never treated as an item.
const isItem = (key) => typeof key === "string" && Object.prototype.hasOwnProperty.call(ITEMS, key);

// What the app needs to draw prices and the Soon labels.
function prices() {
  const out = { gift: GIFT_AMOUNT };
  for (const key of Object.keys(ITEMS)) out[key] = ITEMS[key].price;
  return out;
}
function live() {
  const out = {};
  for (const key of Object.keys(ITEMS)) out[key] = Boolean(ITEMS[key].live);
  return out;
}

function view(doc) {
  const until = doc.doubleGemsUntil ? new Date(doc.doubleGemsUntil).getTime() : 0;
  const owned = Array.isArray(doc.shopOwned) ? doc.shopOwned.filter((key) => isItem(key) && ITEMS[key].kind === "unlock") : [];
  return {
    gems: doc.gems || 0,
    leagueChests: doc.leagueChests || 0,
    freezes: doc.shopFreezes || 0,
    timerBoosts: doc.timerBoosts || 0,
    rowBlasters: doc.rowBlasters || 0,
    doubleUntil: until > Date.now() ? until : 0,
    protectedDays: Array.isArray(doc.protectedDays) ? doc.protectedDays : [],
    owned,
    xpBoost: (() => {
      const now = Date.now();
      const live = (Array.isArray(doc.xpBoosts) ? doc.xpBoosts : []).filter((b) => b && b.until && new Date(b.until).getTime() > now);
      live.sort((a, b) => (b.mult || 1) - (a.mult || 1));
      return live.length ? { mult: live[0].mult || 2, until: new Date(live[0].until).getTime() } : null;
    })(),
    chestAt: {
      early: doc.chestAt && doc.chestAt.early ? new Date(doc.chestAt.early).getTime() : 0,
      night: doc.chestAt && doc.chestAt.night ? new Date(doc.chestAt.night).getTime() : 0,
    },
  };
}

const FIELDS = "gems shopFreezes timerBoosts rowBlasters doubleGemsUntil protectedDays shopOwned chestAt xpBoosts streakChestAt createdAt leagueChests";

async function state(studentId) {
  const doc = await Student.findById(studentId).select(FIELDS).lean();
  return view(doc || {});
}

// A "YYYY-MM-DD" day that is a real calendar day.
function isRealDay(date) {
  if (typeof date !== "string" || !DAY_KEY.test(date)) return false;
  const t = Date.parse(`${date}T00:00:00Z`);
  return Number.isFinite(t) && new Date(t).toISOString().slice(0, 10) === date;
}

// Streak Repair can only bring back the day that was just missed. People live in every time
// zone, so "just missed" is any day from two days ago up to today in UTC.
function repairWindow() {
  const t = Date.now();
  return {
    lo: new Date(t - 2 * 86400000).toISOString().slice(0, 10),
    hi: new Date(t).toISOString().slice(0, 10),
  };
}

// Spends gems. Every rule is inside one database update so two taps can never spend twice.
// `extra` carries the day for Streak Repair: { date: "YYYY-MM-DD" }.
async function buy(studentId, item, extra = {}) {
  if (!isItem(item)) return { ok: false, status: 400, message: "That item is not in the shop." };
  const def = ITEMS[item];
  if (!def.live) return { ok: false, status: 409, message: "This is coming soon. Gems are not spent yet.", state: await state(studentId) };

  // How many in one purchase: 1, or one of the pack sizes this item offers.
  const qty = extra && extra.qty !== undefined ? extra.qty : 1;
  if (!Number.isInteger(qty) || !packSizes(item).includes(qty)) {
    return { ok: false, status: 400, message: "That pack size is not available.", state: await state(studentId) };
  }
  const cost = packCost(item, qty);

  const filter = { _id: studentId, gems: { $gte: cost } };
  let update;
  if (def.kind === "stock") {
    // Older accounts do not have the field yet, so a missing value counts as zero.
    filter.$or = [{ shopFreezes: { $exists: false } }, { shopFreezes: { $lte: def.max - qty } }];
    update = { $inc: { gems: -cost, shopFreezes: qty } };
  } else if (def.kind === "boost") {
    filter.$or = [{ timerBoosts: { $exists: false } }, { timerBoosts: { $lte: def.max - qty } }];
    update = { $inc: { gems: -cost, timerBoosts: qty } };
  } else if (def.kind === "blaster") {
    filter.$or = [{ rowBlasters: { $exists: false } }, { rowBlasters: { $lte: def.max - qty } }];
    update = { $inc: { gems: -cost, rowBlasters: qty } };
  } else if (def.kind === "timed") {
    filter.$or = [{ doubleGemsUntil: null }, { doubleGemsUntil: { $lte: new Date() } }];
    update = {
      $inc: { gems: -cost },
      $set: { doubleGemsUntil: new Date(Date.now() + def.hours * qty * 3600 * 1000) },
    };
  } else if (def.kind === "repair") {
    const date = extra && extra.date;
    if (!isRealDay(date)) return { ok: false, status: 400, message: "There is no missed day to repair." };
    const { lo, hi } = repairWindow();
    if (date < lo || date > hi) return { ok: false, status: 409, message: "That day is too old to repair. Repair works for 24 hours." };
    filter.protectedDays = { $ne: date };
    update = {
      $inc: { gems: -cost },
      $push: { protectedDays: { $each: [date], $slice: -90 } },
    };
  } else {
    // unlock: the feature stays unlocked. Buying it again is allowed while you have the gems.
    update = { $inc: { gems: -cost }, $addToSet: { shopOwned: item } };
  }

  const done = await Student.findOneAndUpdate(filter, update, { new: true }).select(FIELDS).lean();
  forgetStudent(studentId);
  if (done) return { ok: true, state: view(done) };

  // Work out why, so the person gets a clear message.
  const doc = await Student.findById(studentId).select(FIELDS).lean();
  const now = view(doc || {});
  let message = "Not enough gems.";
  if (now.gems >= cost) {
    if (def.kind === "stock") message = "You can not hold that many Streak Freezes (the most is 2).";
    else if (def.kind === "boost") message = `You can hold up to ${def.max} Timer Boosts.`;
    else if (def.kind === "blaster") message = `You can hold up to ${def.max} Row Blasters.`;
    else if (def.kind === "timed") message = "Double Gems is already running.";
    else if (def.kind === "repair") message = "That day is already covered. Your streak is safe.";
    else message = "Could not complete that purchase. Try again.";
  }
  return { ok: false, status: 409, message, state: now };
}

// Uses one Streak Freeze to cover one missed day (the app asks for yesterday).
async function protect(studentId, date) {
  if (typeof date !== "string" || !DAY_KEY.test(date)) return { ok: false, status: 400, message: "Invalid day." };
  const t = Date.now();
  const lo = new Date(t - 3 * 86400000).toISOString().slice(0, 10);
  const hi = new Date(t + 86400000).toISOString().slice(0, 10);
  if (date < lo || date > hi) return { ok: false, status: 400, message: "That day is out of range." };

  const done = await Student.findOneAndUpdate(
    { _id: studentId, shopFreezes: { $gt: 0 }, protectedDays: { $ne: date } },
    { $inc: { shopFreezes: -1 }, $push: { protectedDays: { $each: [date], $slice: -90 } } },
    { new: true }
  ).select(FIELDS).lean();
  forgetStudent(studentId);
  if (done) return { ok: true, state: view(done) };
  return { ok: false, status: 409, message: "No Streak Freeze to use.", state: await state(studentId) };
}

// Sends gems to someone you are friends with.
async function gift(studentId, toId) {
  if (!toId || String(toId) === String(studentId) || !/^[a-f0-9]{24}$/i.test(String(toId))) {
    return { ok: false, status: 400, message: "Pick a friend to gift." };
  }
  const link = await Friendship.findOne({
    status: "accepted",
    $or: [{ requester: studentId, recipient: toId }, { requester: toId, recipient: studentId }],
  }).lean();
  if (!link) return { ok: false, status: 403, message: "You can only gift friends." };

  const taken = await Student.findOneAndUpdate(
    { _id: studentId, gems: { $gte: GIFT_AMOUNT } },
    { $inc: { gems: -GIFT_AMOUNT } },
    { new: true }
  ).select(FIELDS).lean();
  if (!taken) return { ok: false, status: 409, message: "Not enough gems.", state: await state(studentId) };

  const got = await Student.findOneAndUpdate({ _id: toId }, { $inc: { gems: GIFT_AMOUNT } }, { new: true }).select("_id").lean();
  if (!got) {
    // The friend's account is gone: give the gems back.
    await Student.updateOne({ _id: studentId }, { $inc: { gems: GIFT_AMOUNT } });
    forgetStudent(studentId);
    return { ok: false, status: 404, message: "That friend could not be found.", state: await state(studentId) };
  }
  forgetStudent(studentId);
  forgetStudent(toId);
  return { ok: true, state: view(taken) };
}


// ---- Special Offers: Early Bird Chest and Night Owl Chest ----
// A chest is earned by a focus session (the app checks the time of day, the server checks that the session
// really exists). Night Owl opens 3 hours after its session. Each chest can be opened once per earned session
// and never twice within 10 hours, so tapping twice or replaying a request cannot pay twice.
// Every opening gives ONE prize, picked by the server: an XP boost (x2 or x3 for 10 to 45 minutes), gems,
// a Streak Freeze or a Double Gems boost. A prize that would be useless right now (a freeze when you hold two,
// Double Gems while it is running) is swapped for gems.
const CHEST = {
  early: { waitMs: 0, gems: [25, 60], w: { xp: 36, gems: 34, freeze: 12, double: 18 }, x3: 0.3, boostHours: [1, 2] },
  night: { waitMs: 3 * 3600 * 1000, gems: [30, 70], w: { xp: 40, gems: 28, freeze: 14, double: 18 }, x3: 0.45, boostHours: [1, 2, 3] },
};
const XP_MINUTES = [10, 15, 20, 25, 30, 45];
const CHEST_COOLDOWN_MS = 10 * 3600 * 1000;
const rand = (lo, hi) => lo + Math.floor(Math.random() * (hi - lo + 1));
const pickOf = (list) => list[Math.floor(Math.random() * list.length)];

// ---- Rare and Mega chests ----
// A Rare chest (blue) or a Mega chest (orange) holds ONE prize that the server draws at random, so two chests are never alike.
//   Rare: gems, an XP boost (x1.5), a Streak Freeze or Double Gems.
//   Mega: a lot of gems, a bigger XP boost (x2 or x3), a premium unlock (a theme, the Widget Pack, Focus Plus ...), a Streak Freeze or Double Gems.
// A prize that would be useless right now (a freeze when you hold two, a premium item you already own) is swapped for gems.
const POOLS = {
  rare: { w: { gems: 40, xp: 30, freeze: 12, double: 18 }, gems: [30, 80], xp: [[1.5, 10, 20]], dbl: [1, 2] },
  mega: { w: { gems: 24, xp: 22, unlock: 30, freeze: 8, double: 16 }, gems: [150, 400], xp: [[2, 20, 40], [3, 20, 45]], dbl: [3, 6] },
};
// Streak goal chests: a bigger goal gives a better chest and a bigger prize.
const STREAK_TIER = { 3: ["rare", 1], 7: ["rare", 1.6], 14: ["mega", 1], 30: ["mega", 1.6], 60: ["mega", 2.2], 100: ["mega", 3], 180: ["mega", 4], 365: ["mega", 6] };
const ucount = (doc) => (Array.isArray(doc.shopOwned) ? doc.shopOwned : []);

function drawPrize(tier, doc, scale, now) {
  const P = POOLS[tier] || POOLS.rare;
  const w = { ...P.w };
  const canFreeze = (doc.shopFreezes || 0) < 2;
  const boosting = doc.doubleGemsUntil && new Date(doc.doubleGemsUntil).getTime() > now;
  const own = new Set(ucount(doc));
  const pool = Object.keys(ITEMS).filter((k) => ITEMS[k].kind === "unlock" && ITEMS[k].live && !own.has(k));
  if (!canFreeze) { w.gems += w.freeze; w.freeze = 0; }
  if (boosting) { w.gems += w.double; w.double = 0; }
  if (w.unlock !== undefined && !pool.length) { w.gems += w.unlock; w.unlock = 0; }
  const keys = Object.keys(w);
  let roll = Math.random() * keys.reduce((a, k) => a + w[k], 0), prize = "gems";
  for (const k of keys) { if (roll < w[k]) { prize = k; break; } roll -= w[k]; }
  const r = { kind: prize, tier, gems: 0, freeze: 0, doubleMin: 0, mult: 0, minutes: 0, item: "" };
  const upd = {};
  if (prize === "gems") { r.gems = Math.round(rand(P.gems[0], P.gems[1]) * scale / 5) * 5; upd.$inc = { gems: r.gems }; }
  else if (prize === "freeze") { r.freeze = 1; upd.$inc = { shopFreezes: 1 }; }
  else if (prize === "double") { const h = rand(P.dbl[0], P.dbl[1]); r.doubleMin = h * 60; const cur = doc.doubleGemsUntil ? new Date(doc.doubleGemsUntil).getTime() : 0; upd.$set = { doubleGemsUntil: new Date(Math.max(now, cur) + h * 3600000) }; }
  else if (prize === "unlock") { r.item = pickOf(pool); upd.$addToSet = { shopOwned: r.item }; }
  else {
    const [mult, lo, hi] = pickOf(P.xp);
    r.mult = mult; r.minutes = Math.round(rand(lo, hi) / 5) * 5 || lo;
    const keep = (Array.isArray(doc.xpBoosts) ? doc.xpBoosts : []).filter((b) => b && b.until && new Date(b.until).getTime() > now - 8 * 86400000);
    keep.push({ from: new Date(now), until: new Date(now + r.minutes * 60000), mult });
    upd.$set = { xpBoosts: keep.slice(-12) };
  }
  return { reward: r, update: upd };
}

async function payChest(studentId, doc, tier, scale) {
  const { reward, update } = drawPrize(tier, doc, scale, Date.now());
  const done = await Student.findOneAndUpdate({ _id: studentId }, update, { new: true }).select(FIELDS).lean();
  forgetStudent(studentId);
  return { ok: true, reward, state: view(done) };
}

async function openStreakChest(studentId, days) {
  const def = STREAK_TIER[days];
  if (!def) return { ok: false, status: 400, message: "Unknown chest." };
  const now = Date.now(), DAY = 24 * 3600 * 1000;
  const doc = await Student.findById(studentId).select(FIELDS).lean();
  if (!doc) return { ok: false, status: 404, message: "Account not found." };
  const created = doc.createdAt ? new Date(doc.createdAt).getTime() : 0;
  if (created && now - created < (days - 1) * DAY) return { ok: false, status: 409, message: "This streak chest is not ready yet.", state: view(doc) };
  const key = `streakChestAt.d${days}`;
  const cool = Math.max(3, days) * DAY - 6 * 3600 * 1000;
  const claimed = await Student.findOneAndUpdate(
    { _id: studentId, $or: [{ [key]: null }, { [key]: { $exists: false } }, { [key]: { $lte: new Date(now - cool) } }] },
    { $set: { [key]: new Date(now) } },
    { new: true }
  ).select("_id").lean();
  if (!claimed) return { ok: false, status: 409, message: "You already opened this streak chest.", state: await state(studentId) };
  return payChest(studentId, doc, def[0], def[1]);
}

// A Mega chest for finishing a weekly league round in the top 3. The league service adds one to `leagueChests`; opening takes one away.
async function openLeagueChest(studentId) {
  const doc = await Student.findById(studentId).select(FIELDS).lean();
  if (!doc) return { ok: false, status: 404, message: "Account not found." };
  if (!(doc.leagueChests > 0)) return { ok: false, status: 409, message: "You have no league chest to open.", state: view(doc) };
  const took = await Student.findOneAndUpdate({ _id: studentId, leagueChests: { $gt: 0 } }, { $inc: { leagueChests: -1 } }, { new: true }).select("_id").lean();
  if (!took) return { ok: false, status: 409, message: "This chest was just opened.", state: await state(studentId) };
  return payChest(studentId, doc, "mega", 1);
}

async function openChest(studentId, kind) {
  const sm = /^streak(\d{1,3})$/.exec(String(kind || ""));
  if (sm) return openStreakChest(studentId, Number(sm[1]));
  if (kind === "league") return openLeagueChest(studentId);
  if (kind !== "early" && kind !== "night") return { ok: false, status: 400, message: "Unknown chest." };
  const def = CHEST[kind];
  const now = Date.now();
  const doc = await Student.findById(studentId).select(FIELDS).lean();
  if (!doc) return { ok: false, status: 404, message: "Account not found." };
  const last = doc.chestAt && doc.chestAt[kind] ? new Date(doc.chestAt[kind]).getTime() : 0;
  if (now - last < CHEST_COOLDOWN_MS) return { ok: false, status: 409, message: "You already opened this chest. A new one comes after your next session.", state: view(doc) };

  // A focus session finished after the last opening, in the last 36 hours (and 3+ hours ago for Night Owl).
  const from = new Date(Math.max(last, now - 36 * 3600 * 1000));
  const to = new Date(now - def.waitMs + 5 * 60 * 1000);
  const session = await FocusSession.findOne({ student: studentId, completedAt: { $gt: from, $lte: to } }).select("_id").lean();
  if (!session) return { ok: false, status: 409, message: kind === "night" ? "This chest is not ready yet." : "Do a focus session first to unlock this chest.", state: view(doc) };

  // Claim first (one atomic update), pay after. If two taps arrive together only one wins.
  const claimed = await Student.findOneAndUpdate(
    { _id: studentId, $or: [{ [`chestAt.${kind}`]: null }, { [`chestAt.${kind}`]: { $exists: false } }, { [`chestAt.${kind}`]: { $lte: new Date(now - CHEST_COOLDOWN_MS) } }] },
    { $set: { [`chestAt.${kind}`]: new Date(now) } },
    { new: true }
  ).select("_id").lean();
  if (!claimed) return { ok: false, status: 409, message: "This chest was just opened.", state: await state(studentId) };

  const canFreeze = (doc.shopFreezes || 0) < 2;
  const boosting = doc.doubleGemsUntil && new Date(doc.doubleGemsUntil).getTime() > now;
  const w = { ...def.w };
  if (!canFreeze) { w.gems += w.freeze; w.freeze = 0; }
  if (boosting) { w.gems += w.double; w.double = 0; }
  let roll = Math.random() * (w.xp + w.gems + w.freeze + w.double), prize = "gems";
  for (const k of ["xp", "gems", "freeze", "double"]) { if (roll < w[k]) { prize = k; break; } roll -= w[k]; }

  const reward = { kind: prize, gems: 0, freeze: 0, doubleMin: 0, mult: 0, minutes: 0 };
  const update = {};
  if (prize === "xp") {
    reward.mult = Math.random() < def.x3 ? 3 : 2;
    reward.minutes = pickOf(XP_MINUTES);
    // keep one running boost at a time: a better one replaces it, an equal or weaker one only runs longer (one shared rule, see services/chestRewards.js)
    const merged = mergeXpBoost(doc.xpBoosts, reward.mult, reward.minutes, now);
    reward.mult = merged.mult;
    update.$set = { xpBoosts: merged.boosts };
  } else if (prize === "freeze") {
    reward.freeze = 1;
    update.$inc = { shopFreezes: 1 };
  } else if (prize === "double") {
    const hours = pickOf(def.boostHours);
    reward.doubleMin = hours * 60;
    update.$set = { doubleGemsUntil: new Date(now + hours * 3600 * 1000) };
  } else {
    reward.gems = rand(def.gems[0], def.gems[1]);
    update.$inc = { gems: reward.gems };
  }
  const done = await Student.findOneAndUpdate({ _id: studentId }, update, { new: true }).select(FIELDS).lean();
  forgetStudent(studentId);
  return { ok: true, reward, state: view(done) };
}

module.exports = { ITEMS, GIFT_AMOUNT, FIELDS, isItem, prices, packs, live, state, view, buy, protect, gift, openChest };
