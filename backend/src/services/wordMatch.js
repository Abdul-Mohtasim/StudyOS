"use strict";

const crypto = require("crypto");
const Student = require("../models/Student");
const WordRound = require("../models/WordRound");
const { BANK, KINDS, SUBJECT_KINDS, SUBJECT_LIST } = require("./wordBank");
const { forgetStudent } = require("../middleware/auth");

// Word Match: a timed matching game. Rules (all decided here, never by the phone):
//   - A round needs one Timer Boost, taken when the round starts. The clock is BASE_SECONDS plus BOOST_SECONDS.
//   - 4 pairs are on the screen; match 5 / 10 / 20 pairs for 5 / 10 / 20 XP. Matching all 20 finishes the round, pays one Common chest
//     and moves the student up one level (up to level 9).
//   - League XP from Word Match is limited to DAY_XP_CAP a day, and a round is only paid once.
const BASE_SECONDS = 45;
const BOOST_SECONDS = 60;
const DURATION_MS = (BASE_SECONDS + BOOST_SECONDS) * 1000;
const GRID_PAIRS = 24;            // pairs sent for one round (20 to match plus a few spare to slide in)
const TARGET = 20;
const MILESTONES = [5, 10, 20];
const MAX_LEVEL = 9;
const DAY_XP_CAP = 60;
const PACE_MS = 600;              // nobody reads two tiles and taps them in less than this, on average
const POPUP_ALLOWANCE_MS = 120 * 1000;  // the clock stops while a milestone card is open
const GRACE_MS = 30 * 1000;
const IDEM = /^[A-Za-z0-9_-]{8,60}$/;
const DAY_MS = 86400000;

const rndDefault = () => crypto.randomInt(0, 1 << 30) / (1 << 30);
const shuffle = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// the Word Match day (and its XP limit) starts at midnight in Pakistan (UTC+5)
const dayStart = (t) => new Date(new Date(`${new Date(t + 5 * 3600000).toISOString().slice(0, 10)}T00:00:00.000Z`).getTime() - 5 * 3600000);

const xpFor = (matches) => (matches >= 20 ? 20 : matches >= 10 ? 10 : matches >= 5 ? 5 : 0);

// ---------------------------------------------------------------- choosing the pairs
function kindsFor(mode, level) {
  if (mode === "ur") return [["ur", 1]];
  const out = [["mean", 3], ["syn", 3], ["ant", 3]];
  if (level >= 6) out.push(["idiom", 1]);
  return out;
}
function pickKind(mode, level, rnd) {
  const list = kindsFor(mode, level);
  const total = list.reduce((s, [, w]) => s + w, 0);
  let r = rnd() * total;
  for (const [k, w] of list) { if ((r -= w) < 0) return k; }
  return list[0][0];
}
// Levels level-1..level first; when that is not enough, one more level on the easy side, then one on the hard side, and so on.
function choosePairs(kind, level, count, rnd) {
  const lv = BANK[kind];
  let lo = Math.max(1, level - 1), hi = level, flip = true;
  for (;;) {
    const pool = [];
    for (let L = lo; L <= hi; L++) for (const p of lv[L - 1] || []) pool.push(p);
    const used = new Set(), tags = new Set(), out = [];
    for (const p of shuffle(pool, rnd)) {
      if (out.length >= count) break;
      if (used.has(p.a) || used.has(p.b)) continue;       // the same word never shows twice in one round
      if (p.t && tags.has(p.t)) continue;                  // pairs that could be mixed up never meet
      used.add(p.a); used.add(p.b); if (p.t) tags.add(p.t);
      out.push({ a: p.a, b: p.b });
    }
    if (out.length >= count) return out;
    if (lo === 1 && hi === MAX_LEVEL) return out;          // nothing more to add
    if ((flip && lo > 1) || hi >= MAX_LEVEL) lo--; else hi++;
    flip = !flip;
  }
}
// Smart mix: choose the subject a student needs most. A set they have not tried yet and a set with many wrong taps both get a bigger chance;
// a set they already know well still appears now and then, so nothing is ever dropped.
function smartSubject(stats, rnd = rndDefault) {
  const st = stats && typeof stats === "object" ? stats : {};
  const list = SUBJECT_LIST.map((s) => {
    const x = st[s.kind] || {};
    const tries = (x.m || 0) + (x.w || 0);
    const miss = tries >= 10 ? (x.w || 0) / tries : null;          // share of wrong taps, only trusted after 10 taps
    return { kind: s.kind, weight: miss === null ? 2.2 : 0.6 + miss * 5 };
  });
  const total = list.reduce((a, b) => a + b.weight, 0);
  let r = rnd() * total;
  for (const it of list) { if ((r -= it.weight) < 0) return it.kind; }
  return list[0].kind;
}
function makeRound(mode, level, rnd = rndDefault, forceKind) {
  const kind = forceKind || pickKind(mode, level, rnd);
  const pairs = shuffle(choosePairs(kind, level, GRID_PAIRS, rnd), rnd).map((p, i) => ({ i, a: p.a, b: p.b }));
  return { kind, pairs };
}

// ---------------------------------------------------------------- judging a finished round (pure, so it can be tested without a database)
// sub: { matched: [pair ids in the order they were matched], wrong, maxCombo, activeMs }
function judge(round, sub, now, prev) {
  const s = sub && typeof sub === "object" ? sub : {};
  const ids = Array.isArray(s.matched) ? s.matched : null;
  if (!ids) return { error: "Send the pairs you matched." };
  const n = round.pairs.length;
  const seen = new Set();
  for (const id of ids) {
    if (!Number.isInteger(id) || id < 0 || id >= n || seen.has(id)) return { error: "Those matches do not belong to this round." };
    seen.add(id);
  }
  const started = new Date(round.startedAt).getTime();
  const wall = now - started;
  if (wall < 0) return { error: "That round has not started." };
  if (wall > round.durationMs + POPUP_ALLOWANCE_MS + GRACE_MS) return { expired: true };
  const active = Math.max(0, Math.min(Number(s.activeMs) || 0, wall + 2000, round.durationMs + 2000));
  const allowed = Math.floor(active / PACE_MS) + 1 + (round.blaster ? 1 : 0);                 // a human pace limit: about 1.7 matches a second at the very most
  const matches = Math.max(0, Math.min(ids.length, TARGET, allowed));
  const wrong = Math.max(0, Math.min(Number.isInteger(s.wrong) ? s.wrong : 0, 500));
  const maxCombo = Math.max(0, Math.min(Number.isInteger(s.maxCombo) ? s.maxCombo : 0, matches));
  const xp = xpFor(matches);
  const paid = Math.max(0, Math.min(xp, DAY_XP_CAP - (prev.dayXp || 0)));
  const complete = matches >= TARGET;
  const levelUp = complete && round.level === prev.level && prev.level < MAX_LEVEL;
  const newRecord = maxCombo >= 2 && maxCombo > (prev.bestCombo || 0);
  return { matches, wrong, maxCombo, xp, xpPaid: paid, complete, levelUp, newRecord };
}

// ---------------------------------------------------------------- the stateful part
const fail = (status, message, extra) => ({ ok: false, status, message, ...(extra || {}) });

async function dayXpOf(studentId, now) {
  const rows = await WordRound.find({ student: studentId, status: "done", finishedAt: { $gte: dayStart(now) } }).select("xpPaid").lean();
  return rows.reduce((s, r) => s + (r.xpPaid || 0), 0);
}
const levelOf = (doc) => Math.min(MAX_LEVEL, Math.max(1, Number(doc && doc.wordLevel) || 1));

async function state(studentId) {
  const doc = await Student.findById(studentId).select("timerBoosts rowBlasters wordLevel wordBestCombo wordStats").lean();
  if (!doc) return null;
  return {
    timerBoosts: doc.timerBoosts || 0,
    rowBlasters: doc.rowBlasters || 0,
    level: levelOf(doc),
    bestCombo: doc.wordBestCombo || 0,
    dayXp: await dayXpOf(studentId, Date.now()),
    dayCap: DAY_XP_CAP,
    seconds: { base: BASE_SECONDS, boost: BOOST_SECONDS, total: BASE_SECONDS + BOOST_SECONDS },
    target: TARGET,
    milestones: MILESTONES,
    maxLevel: MAX_LEVEL,
    subjects: SUBJECT_LIST.map((s) => ({ key: s.key, title: s.title, icon: s.icon })),
    stats: doc.wordStats || {},
  };
}

const roundView = (r) => ({
  id: String(r._id), kind: r.kind, subject: r.subject || "", title: (KINDS[r.kind] && KINDS[r.kind].title) || "Match the words", mode: r.mode, level: r.level,
  seconds: Math.round(r.durationMs / 1000), startedAt: new Date(r.startedAt).getTime(),
  blaster: !!r.blaster, pairs: r.pairs.map((p) => ({ i: p.i, a: p.a, b: p.b })), target: TARGET, milestones: MILESTONES,
});

async function start(studentId, body) {
  const mode = body && body.mode === "ur" ? "ur" : body && body.mode === "en" ? "en" : body && body.mode === "sub" ? "sub" : null;
  const subjectKey = body && typeof body.subject === "string" ? body.subject : "";
  if (mode === "sub" && subjectKey !== "mix" && !SUBJECT_KINDS[subjectKey]) return fail(400, "Pick a subject.");
  const idem = body && typeof body.idem === "string" ? body.idem : "";
  if (!mode) return fail(400, "Pick English to English, English to Urdu or a subject.");
  if (!IDEM.test(idem)) return fail(400, "Could not start the round. Try again.");

  // The same START tap asked twice (a lost answer, a double tap) gives the same round and never costs a second Timer Boost.
  const again = await WordRound.findOne({ student: studentId, idem }).lean();
  if (again) {
    const now = await Student.findById(studentId).select("timerBoosts rowBlasters").lean();
    return { ok: true, round: roundView(again), timerBoosts: (now && now.timerBoosts) || 0, rowBlasters: (now && now.rowBlasters) || 0, replay: true };
  }
  const doc = await Student.findById(studentId).select("wordLevel wordStats").lean();
  if (!doc) return fail(404, "Account not found.");
  const level = levelOf(doc);
  const subKind = mode === "sub" ? (subjectKey === "mix" ? smartSubject(doc.wordStats) : SUBJECT_KINDS[subjectKey]) : null;

  // One Timer Boost, taken in one database step, so two taps can never use the same one twice.
  const taken = await Student.findOneAndUpdate({ _id: studentId, timerBoosts: { $gte: 1 } }, { $inc: { timerBoosts: -1 } }, { new: true }).select("timerBoosts").lean();
  forgetStudent(studentId);
  if (!taken) return fail(409, "You need a Timer Boost to play.", { timerBoosts: 0 });

  // A Row Blaster is optional: it is taken in the same careful way, and only when the phone asked for it and the student really has one.
  let useBlaster = false, blasters = 0;
  if (body && body.blaster === true) {
    const got = await Student.findOneAndUpdate({ _id: studentId, rowBlasters: { $gte: 1 } }, { $inc: { rowBlasters: -1 } }, { new: true }).select("rowBlasters").lean();
    if (got) { useBlaster = true; blasters = got.rowBlasters || 0; }
    forgetStudent(studentId);
  }
  if (!useBlaster) { const cur = await Student.findById(studentId).select("rowBlasters").lean(); blasters = (cur && cur.rowBlasters) || 0; }

  const refund = async () => { try { await Student.updateOne({ _id: studentId }, { $inc: useBlaster ? { timerBoosts: 1, rowBlasters: 1 } : { timerBoosts: 1 } }); forgetStudent(studentId); } catch (e) { console.error("Word Match refund failed:", e && e.message); } };
  try {
    const { kind, pairs } = makeRound(mode, level, rndDefault, subKind);
    if (pairs.length < TARGET + 3) { await refund(); return fail(500, "Could not make a round. Your Timer Boost was not used."); }
    const doc2 = await WordRound.create({ student: studentId, idem, mode, subject: mode === "sub" ? (subjectKey === "mix" ? "mix" : subjectKey) : "", kind, level, pairs, startedAt: new Date(), durationMs: DURATION_MS, blaster: useBlaster, status: "live" });
    return { ok: true, round: roundView(doc2), timerBoosts: taken.timerBoosts || 0, rowBlasters: blasters };
  } catch (e) {
    await refund();
    if (e && e.code === 11000) {                                        // a parallel request with the same id won: give back that round
      const won = await WordRound.findOne({ student: studentId, idem }).lean();
      if (won) { const now = await Student.findById(studentId).select("timerBoosts rowBlasters").lean(); return { ok: true, round: roundView(won), timerBoosts: (now && now.timerBoosts) || 0, rowBlasters: (now && now.rowBlasters) || 0, replay: true }; }
    }
    console.error("Word Match start failed:", e && e.message);
    return fail(500, "Could not start the round. Your Timer Boost was not used.");
  }
}

// Level, best combo and the chest are paid once per round. They can be repeated safely (an answer that never arrived is asked for again).
async function settle(studentId, round) {
  let chest = null;
  try {
    const st = await Student.findById(studentId).select("wordLevel wordBestCombo timerBoosts").lean();
    if (round.levelUp) {
      const to = Math.min(MAX_LEVEL, round.level + 1);
      await Student.updateOne({ _id: studentId, $or: [{ wordLevel: { $exists: false } }, { wordLevel: { $lt: to } }] }, { $set: { wordLevel: to } });
    }
    if (round.maxCombo > 0) await Student.updateOne({ _id: studentId, $or: [{ wordBestCombo: { $exists: false } }, { wordBestCombo: { $lt: round.maxCombo } }] }, { $set: { wordBestCombo: round.maxCombo } });
    if (round.complete) {
      const chests = require("./chests");
      chest = await chests.grantWordChest(studentId, round._id);
    }
    forgetStudent(studentId);
    return { chest, st };
  } catch (e) {
    console.error("Word Match settle failed:", e && e.message);
    return { chest, st: null };
  }
}

async function after(studentId, round) {
  const { chest } = await settle(studentId, round);
  const fresh = await Student.findById(studentId).select("wordLevel wordBestCombo timerBoosts rowBlasters").lean();
  return {
    ok: true,
    result: {
      matches: round.matches, wrong: round.wrong, maxCombo: round.maxCombo, xp: round.xp, xpPaid: round.xpPaid,
      complete: !!round.complete, levelUp: !!round.levelUp, newRecord: !!round.newRecord, expired: round.status === "expired",
    },
    level: levelOf(fresh), bestCombo: (fresh && fresh.wordBestCombo) || 0, timerBoosts: (fresh && fresh.timerBoosts) || 0, rowBlasters: (fresh && fresh.rowBlasters) || 0,
    chest: chest && chest.id ? { id: chest.id, chest: chest.chest, source: "words", key: String(round._id) } : null,
  };
}

async function finish(studentId, body) {
  const id = body && typeof body.id === "string" && /^[a-f0-9]{24}$/i.test(body.id) ? body.id : "";
  if (!id) return fail(400, "Unknown round.");
  const round = await WordRound.findOne({ _id: id, student: studentId }).lean();
  if (!round || ["game", "daily", "quiz", "practice"].includes(round.mode)) return fail(404, "Unknown round.");   // word games, quizzes and card practice are judged elsewhere
  if (round.status !== "live") return after(studentId, round);       // already finished: show the same result again

  const now = Date.now();
  const st = await Student.findById(studentId).select("wordLevel wordBestCombo").lean();
  const prev = { level: levelOf(st), bestCombo: (st && st.wordBestCombo) || 0, dayXp: await dayXpOf(studentId, now) };
  const j = judge(round, body, now, prev);
  if (j.error) return fail(400, j.error);

  const set = j.expired
    ? { status: "expired", finishedAt: new Date(now) }
    : { status: "done", finishedAt: new Date(now), matches: j.matches, wrong: j.wrong, maxCombo: j.maxCombo, xp: j.xp, xpPaid: j.xpPaid, complete: j.complete, levelUp: j.levelUp, newRecord: j.newRecord };
  // The round is closed in one step: if two answers arrive together only one of them wins, so nothing is paid twice.
  const won = await WordRound.findOneAndUpdate({ _id: id, student: studentId, status: "live" }, { $set: set }, { new: true }).lean();
  if (!won) {
    const cur = await WordRound.findOne({ _id: id, student: studentId }).lean();
    return cur ? after(studentId, cur) : fail(404, "Unknown round.");
  }
  // keep what this round taught us about the word set (once: only the answer that closed the round gets here)
  if (!j.expired && (j.matches > 0 || j.wrong > 0)) {
    try { await Student.updateOne({ _id: studentId }, { $inc: { [`wordStats.${won.kind}.m`]: j.matches, [`wordStats.${won.kind}.w`]: j.wrong, [`wordStats.${won.kind}.n`]: 1 } }); }
    catch (e) { console.error("Word Match stats failed:", e && e.message); }
  }
  return after(studentId, won);
}

// The clock ran out and the student chose "Use Timer Boost": one Timer Boost buys one more minute for the SAME round.
// Rules: the round must still be live and not too old; the Timer Boost is taken in one database step; the same idem asked twice adds one minute only.
async function extend(studentId, body) {
  const id = body && typeof body.id === "string" && /^[a-f0-9]{24}$/i.test(body.id) ? body.id : "";
  const idem = body && typeof body.idem === "string" ? body.idem : "";
  if (!id) return fail(400, "Unknown round.");
  if (!IDEM.test(idem)) return fail(400, "Could not add the extra minute. Try again.");
  const round = await WordRound.findOne({ _id: id, student: studentId }).lean();
  if (!round || ["game", "daily", "quiz", "practice"].includes(round.mode)) return fail(404, "Unknown round.");
  const fresh = async () => { const d = await Student.findById(studentId).select("timerBoosts").lean(); return (d && d.timerBoosts) || 0; };
  if (round.status !== "live") return fail(409, "This round is already over.", { timerBoosts: await fresh() });
  const view = (r, n) => ({ ok: true, seconds: BOOST_SECONDS, durationMs: r.durationMs, timerBoosts: n });
  if ((round.extendIdems || []).includes(idem)) return view(round, await fresh());       // a lost answer asked again: nothing more is taken
  const wall = Date.now() - new Date(round.startedAt).getTime();
  if (wall > round.durationMs + POPUP_ALLOWANCE_MS + GRACE_MS) return fail(409, "This round is too old to add time.", { timerBoosts: await fresh() });
  if ((round.extendIdems || []).length >= 3) return fail(409, "You can add up to 3 extra minutes in one round.", { timerBoosts: await fresh() });

  const taken = await Student.findOneAndUpdate({ _id: studentId, timerBoosts: { $gte: 1 } }, { $inc: { timerBoosts: -1 } }, { new: true }).select("timerBoosts").lean();
  forgetStudent(studentId);
  if (!taken) return fail(409, "You need a Timer Boost to add time.", { timerBoosts: 0 });
  const refund = async () => { try { await Student.updateOne({ _id: studentId }, { $inc: { timerBoosts: 1 } }); forgetStudent(studentId); } catch (e) { console.error("Word Match refund failed:", e && e.message); } };
  try {
    const won = await WordRound.findOneAndUpdate(
      { _id: id, student: studentId, status: "live", extendIdems: { $ne: idem } },
      { $inc: { durationMs: BOOST_SECONDS * 1000 }, $push: { extendIdems: idem } },
      { new: true }
    ).lean();
    if (!won) { await refund(); const cur = await WordRound.findOne({ _id: id, student: studentId }).lean(); if (cur && (cur.extendIdems || []).includes(idem)) return view(cur, await fresh()); return fail(409, "This round is already over.", { timerBoosts: await fresh() }); }
    return view(won, taken.timerBoosts || 0);
  } catch (e) {
    await refund();
    console.error("Word Match extend failed:", e && e.message);
    return fail(500, "Could not add the extra minute. Your Timer Boost was not used.");
  }
}

module.exports = {
  state, start, finish, extend,
  BASE_SECONDS, BOOST_SECONDS, DURATION_MS, GRID_PAIRS, TARGET, MILESTONES, MAX_LEVEL, DAY_XP_CAP, PACE_MS,
  _h: { dayXpOf, levelOf, fail, DAY_XP_CAP, POPUP_ALLOWANCE_MS, GRACE_MS, dayStart },
  _pure: { smartSubject, xpFor, kindsFor, pickKind, choosePairs, makeRound, judge, shuffle },
};
