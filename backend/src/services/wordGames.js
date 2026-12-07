"use strict";

const crypto = require("crypto");
const Student = require("../models/Student");
const WordRound = require("../models/WordRound");
const { BANK, SUBJECT_KINDS, SUBJECT_LIST } = require("./wordBank");
const wm = require("./wordMatch");

// Word games: Unscramble, Missing Letter, True or False, and the Daily Challenge (a mix of the three).
// Like Card Match, every rule is decided here and never by the phone: the server makes the questions, keeps them, and judges the answer list
// against the clock and a human pace. League XP counts through the same WordRound records and the same daily XP limit.
const { dayXpOf, levelOf, fail, DAY_XP_CAP, POPUP_ALLOWANCE_MS, GRACE_MS } = wm._h;
const IDEM = /^[A-Za-z0-9_-]{8,60}$/;
const DAY_MS = 86400000;
const shuffle = wm._pure.shuffle;
const rndDefault = () => crypto.randomInt(0, 1 << 30) / (1 << 30);

// A small seeded random number generator: the same text always gives the same numbers (this is what makes the daily set the same for everyone).
function seeded(text) {
  let h = 1779033703 ^ text.length;
  for (let i = 0; i < text.length; i++) { h = Math.imul(h ^ text.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19); }
  let a = (h ^ (h >>> 16)) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GAMES = {
  unscramble: { seconds: 90, pace: 2000, count: 22, target: 15 },
  missing: { seconds: 75, pace: 1200, count: 26, target: 15 },
  tf: { seconds: 45, pace: 700, count: 34, target: 15 },
};
const DAILY = { seconds: 120, pace: 1200, count: 12, target: 12, chestAt: 10 };
const MILES = [5, 10, 15];
const DAILY_MILES = [4, 8, 12];
const DAILY_LEVEL = 4;
const xpFor = (m, daily) => (daily ? (m >= 12 ? 15 : m >= 8 ? 10 : m >= 4 ? 5 : 0) : (m >= 15 ? 15 : m >= 10 ? 10 : m >= 5 ? 5 : 0));

// ---------------------------------------------------------------- choosing words
// All pairs of the given word sets, starting with levels level-1..level and widening until there are enough that pass `valid`.
function gather(kinds, level, need, rnd, valid) {
  let lo = Math.max(1, level - 1), hi = level, flip = true;
  for (;;) {
    const seen = new Set(), out = [];
    for (const kind of kinds) {
      const lv = BANK[kind];
      if (!lv) continue;
      for (let L = lo; L <= hi; L++) {
        for (const p of lv[L - 1] || []) {
          const item = { a: p.a, b: p.b, t: p.t, kind };
          const key = item.a.toLowerCase();
          if (seen.has(key) || !valid(item)) continue;
          seen.add(key);
          out.push(item);
        }
      }
    }
    if (out.length >= need || (lo === 1 && hi === 9)) return shuffle(out, rnd);
    if ((flip && lo > 1) || hi >= 9) lo--; else hi++;
    flip = !flip;
  }
}
// Words from the chosen sets; when a set has too few suitable words (for example only phrases), plain English words fill the gap.
function poolOf(kinds, level, need, rnd, valid) {
  const out = gather(kinds, level, need, rnd, valid);
  if (out.length >= need) return out;
  const seen = new Set(out.map((p) => p.a.toLowerCase()));
  for (const p of gather(["mean"], level, need, rnd, valid)) {
    if (out.length >= need) break;
    if (!seen.has(p.a.toLowerCase())) { seen.add(p.a.toLowerCase()); out.push(p); }
  }
  return out;
}

const ALPHA = /^[A-Za-z]+$/;
const hintOf = (p) => (p.kind === "syn" ? `Means the same as “${p.b}”` : p.kind === "s_gk" ? `Capital city: ${p.b}` : p.b);
// a word that can be scrambled or have a letter hidden: letters only, not given away by its own hint
const wordOk = (p, min, max) => ALPHA.test(p.a) && p.a.length >= min && p.a.length <= max && p.kind !== "s_gram" && !p.b.toLowerCase().includes(p.a.toLowerCase());

const VOWELS = "aeiou", CONSONANTS = "bcdfghjklmnprstvwy";
function qUnscramble(p, i) { return { i, k: "u", a: p.a, b: hintOf(p) }; }
function qMissing(p, i, rnd) {
  const w = p.a, lw = w.toLowerCase();
  const idx = 1 + Math.floor(rnd() * (w.length - 1));           // never the first letter
  const ch = lw[idx];
  const pool = (VOWELS.includes(ch) ? VOWELS : CONSONANTS).split("").filter((c) => c !== ch);
  const opts = shuffle([ch].concat(shuffle(pool, rnd).slice(0, 3)), rnd).join("");
  return { i, k: "m", a: w, b: `${idx}|${opts}|${hintOf(p)}` };
}
// true: the real partner is shown; false: the partner of another pair from the same set is shown
function qTf(p, i, rnd, pool) {
  let truth = rnd() < 0.5, right = p.b;
  if (!truth) {
    const others = pool.filter((x) => x.kind === p.kind && x.a !== p.a && x.b !== p.b && !(p.t && x.t === p.t));
    if (others.length) right = others[Math.floor(rnd() * others.length)].b; else truth = true;
  }
  return { i, k: "t", a: p.a, b: `${truth ? 1 : 0}|${right}` };
}
function buildQuestions(game, kinds, level, count, rnd) {
  if (game === "unscramble") return poolOf(kinds, level, count + 4, rnd, (p) => wordOk(p, 4, 11)).slice(0, count).map((p, i) => qUnscramble(p, i));
  if (game === "missing") return poolOf(kinds, level, count + 4, rnd, (p) => wordOk(p, 4, 14)).slice(0, count).map((p, i) => qMissing(p, i, rnd));
  const pool = poolOf(kinds, level, count + 8, rnd, () => true);
  return pool.slice(0, count).map((p, i) => qTf(p, i, rnd, pool));
}
// Smart mix: three sets, chosen by how much the student needs them (see smartSubject in wordMatch.js)
function mixKinds(stats, rnd) {
  const set = new Set();
  for (let i = 0; i < 14 && set.size < 3; i++) set.add(wm._pure.smartSubject(stats, rnd));
  return Array.from(set);
}

// ---------------------------------------------------------------- the round as the phone sees it
function view(r) {
  const daily = r.mode === "daily", cfg = daily ? DAILY : GAMES[r.kind] || GAMES.tf;
  const left = Math.max(0, r.durationMs - (Date.now() - new Date(r.startedAt).getTime()));
  return {
    id: String(r._id), game: r.kind, daily, subject: r.subject || "", seconds: Math.round(r.durationMs / 1000), leftMs: Math.min(r.durationMs, left),
    target: cfg.target, milestones: daily ? DAILY_MILES : MILES,
    questions: r.pairs.map((p) => ({ i: p.i, k: p.k, a: p.a, b: p.b })),
  };
}
const dupKey = (e) => !!e && (e.code === 11000 || String(e.message || "").includes("E11000"));

async function startGame(studentId, body) {
  const game = body && typeof body.game === "string" && GAMES[body.game] ? body.game : "";
  const mode = body && body.mode === "sub" ? "sub" : "en";
  const subject = mode === "sub" ? String(body.subject || "") : "";
  const idem = body && typeof body.idem === "string" ? body.idem : "";
  if (!game) return fail(400, "Pick a game.");
  if (mode === "sub" && subject !== "mix" && !SUBJECT_KINDS[subject]) return fail(400, "Pick a subject.");
  if (!IDEM.test(idem)) return fail(400, "Could not start the round. Try again.");

  const again = await WordRound.findOne({ student: studentId, idem }).lean();
  if (again) return { ok: true, round: view(again), replay: true };
  const doc = await Student.findById(studentId).select("wordLevel wordStats").lean();
  if (!doc) return fail(404, "Account not found.");
  const stats = doc.wordStats && typeof doc.wordStats === "object" ? doc.wordStats : {};
  const level = Math.min(9, Math.max(1, (Number(stats.gl) | 0) || levelOf(doc)));
  const kinds = mode === "sub" ? (subject === "mix" ? mixKinds(stats, rndDefault) : [SUBJECT_KINDS[subject]]) : ["mean", "syn"];
  const cfg = GAMES[game];
  const questions = buildQuestions(game, kinds, level, cfg.count, rndDefault);
  if (questions.length < 8) return fail(500, "Could not make a round. Try another subject.");
  try {
    const made = await WordRound.create({ student: studentId, idem, mode: "game", subject, kind: game, level, pairs: questions, startedAt: new Date(), durationMs: cfg.seconds * 1000, status: "live" });
    return { ok: true, round: view(made) };
  } catch (e) {
    if (dupKey(e)) { const won = await WordRound.findOne({ student: studentId, idem }).lean(); if (won) return { ok: true, round: view(won), replay: true }; }
    console.error("Word game start failed:", e && e.message);
    return fail(500, "Could not start the round.");
  }
}

// ---------------------------------------------------------------- judging (pure)
// sub: { done: [question ids answered right], wrong, maxCombo, activeMs }
function judgeGame(round, cfg, daily, sub, now, prev) {
  const s = sub && typeof sub === "object" ? sub : {};
  const ids = Array.isArray(s.done) ? s.done : null;
  if (!ids) return { error: "Send the answers you got right." };
  const n = round.pairs.length, seen = new Set();
  for (const id of ids) {
    if (!Number.isInteger(id) || id < 0 || id >= n || seen.has(id)) return { error: "Those answers do not belong to this round." };
    seen.add(id);
  }
  const wall = now - new Date(round.startedAt).getTime();
  if (wall < 0) return { error: "That round has not started." };
  if (wall > round.durationMs + POPUP_ALLOWANCE_MS + GRACE_MS) return { expired: true };
  const active = Math.max(0, Math.min(Number(s.activeMs) || 0, wall + 2000, round.durationMs + 2000));
  const allowed = Math.floor(active / cfg.pace) + 1;                // a human pace limit for this kind of question
  const matches = Math.max(0, Math.min(ids.length, cfg.target, allowed));
  const wrong = Math.max(0, Math.min(Number.isInteger(s.wrong) ? s.wrong : 0, 500));
  const maxCombo = Math.max(0, Math.min(Number.isInteger(s.maxCombo) ? s.maxCombo : 0, matches));
  const xp = xpFor(matches, daily);
  const xpPaid = Math.max(0, Math.min(xp, DAY_XP_CAP - (prev.dayXp || 0)));
  return { matches, wrong, maxCombo, xp, xpPaid, complete: matches >= cfg.target };
}

// What a finished round teaches us: the per-set tally (used by Smart mix and the progress page) and the game level (adaptive difficulty).
async function learn(studentId, round, j) {
  try {
    const answered = j.matches + j.wrong, acc = answered ? j.matches / answered : 0;
    const doc = await Student.findById(studentId).select("wordLevel wordStats").lean();
    const stats = doc && doc.wordStats && typeof doc.wordStats === "object" ? doc.wordStats : {};
    const gl = Math.min(9, Math.max(1, (Number(stats.gl) | 0) || levelOf(doc)));
    let to = gl, adapt = "";
    if (round.mode === "game") {
      if (j.matches >= 8 && acc >= 0.85 && gl < 9) { to = gl + 1; adapt = "up"; }
      else if (answered >= 6 && acc < 0.55 && gl > 1) { to = gl - 1; adapt = "down"; }
    }
    const upd = {};
    if (to !== gl) upd.$set = { "wordStats.gl": to };
    if (round.subject && SUBJECT_KINDS[round.subject]) {
      const k = SUBJECT_KINDS[round.subject];
      upd.$inc = { [`wordStats.${k}.m`]: j.matches, [`wordStats.${k}.w`]: j.wrong, [`wordStats.${k}.n`]: 1 };
    }
    if (upd.$set || upd.$inc) await Student.updateOne({ _id: studentId }, upd);
    return adapt;
  } catch (e) {
    console.error("Word game learn failed:", e && e.message);
    return "";
  }
}

async function after(studentId, round, extra) {
  const daily = round.mode === "daily";
  let chest = null;
  if (daily && round.status === "done" && (round.matches | 0) >= DAILY.chestAt) {
    try { chest = await require("./chests").grantWordChest(studentId, round._id); }
    catch (e) { console.error("Daily chest failed:", e && e.message); }
  }
  const answered = (round.matches | 0) + (round.wrong | 0);
  return {
    ok: true,
    result: {
      matches: round.matches | 0, wrong: round.wrong | 0, maxCombo: round.maxCombo | 0, xp: round.xp | 0, xpPaid: round.xpPaid | 0,
      complete: !!round.complete, levelUp: false, newRecord: false, expired: round.status === "expired",
      accuracy: answered ? Math.round(((round.matches | 0) / answered) * 100) : null,
    },
    daily, adapt: (extra && extra.adapt) || "",
    chest: chest && chest.id ? { id: chest.id, chest: chest.chest, source: "words", key: String(round._id) } : null,
  };
}

async function finishGame(studentId, body) {
  const id = body && typeof body.id === "string" && /^[a-f0-9]{24}$/i.test(body.id) ? body.id : "";
  if (!id) return fail(400, "Unknown round.");
  const round = await WordRound.findOne({ _id: id, student: studentId }).lean();
  if (!round || (round.mode !== "game" && round.mode !== "daily")) return fail(404, "Unknown round.");
  if (round.status !== "live") return after(studentId, round);       // already finished: show the same result again

  const now = Date.now(), daily = round.mode === "daily", cfg = daily ? DAILY : GAMES[round.kind] || GAMES.tf;
  const j = judgeGame(round, cfg, daily, body, now, { dayXp: await dayXpOf(studentId, now) });
  if (j.error) return fail(400, j.error);
  const set = j.expired
    ? { status: "expired", finishedAt: new Date(now) }
    : { status: "done", finishedAt: new Date(now), matches: j.matches, wrong: j.wrong, maxCombo: j.maxCombo, xp: j.xp, xpPaid: j.xpPaid, complete: j.complete };
  // closed in one step: if two answers arrive together only one of them wins, so nothing is paid twice
  const won = await WordRound.findOneAndUpdate({ _id: id, student: studentId, status: "live" }, { $set: set }, { new: true }).lean();
  if (!won) { const cur = await WordRound.findOne({ _id: id, student: studentId }).lean(); return cur ? after(studentId, cur) : fail(404, "Unknown round."); }
  const adapt = j.expired ? "" : await learn(studentId, won, j);
  return after(studentId, won, { adapt });
}

// ---------------------------------------------------------------- Daily Challenge
// The Daily Challenge changes at midnight in Pakistan (UTC+5, no daylight saving), so a new one is ready at 12:00 am for the student, not at 5:00 am.
const TZ_MS = 5 * 3600 * 1000;
const dayKey = (t) => new Date(t + TZ_MS).toISOString().slice(0, 10);
const idemOfDay = (k) => "d" + k.replace(/-/g, "");
const dailySubject = (k) => SUBJECT_LIST[Math.floor(Date.parse(`${k}T00:00:00Z`) / DAY_MS) % SUBJECT_LIST.length];
// 12 questions, the same for everyone on a given day: tap-true-false, missing letter and unscramble in turn, all from the subject of the day
function dailyQuestions(k) {
  const sub = dailySubject(k), rnd = seeded("studyos-daily-" + k), kinds = [sub.kind];
  const t = buildQuestions("tf", kinds, DAILY_LEVEL, 4, rnd);
  const m = buildQuestions("missing", kinds, DAILY_LEVEL, 4, rnd);
  const u = buildQuestions("unscramble", kinds, DAILY_LEVEL, 4, rnd);
  const out = [];
  for (let i = 0; i < 4; i++) for (const list of [t, m, u]) if (list[i]) out.push(list[i]);
  return out.map((q, i) => Object.assign({}, q, { i }));
}

async function dailyState(studentId) {
  const now = Date.now(), k = dayKey(now), sub = dailySubject(k);
  const rows = await WordRound.find({ student: studentId, mode: "daily", startedAt: { $gte: new Date(now - 33 * DAY_MS) } })
    .select("idem status matches xpPaid startedAt durationMs").lean();
  const byIdem = new Map(rows.map((r) => [r.idem, r]));
  const today = byIdem.get(idemOfDay(k));
  let status = "new", result = null;
  if (today) {
    const running = today.status === "live" && now - new Date(today.startedAt).getTime() < today.durationMs;
    status = running ? "live" : "done";
    if (!running) result = { matches: today.matches | 0, xp: today.xpPaid | 0 };
  }
  const played = (day) => { const r = byIdem.get(idemOfDay(day)); return !!r && r.status === "done" && (r.matches | 0) >= 4; };
  let streak = 0, t = now;
  if (!played(dayKey(t))) t -= DAY_MS;
  while (streak < 31 && played(dayKey(t))) { streak++; t -= DAY_MS; }
  return { ok: true, date: k, status, result, streak, seconds: DAILY.seconds, target: DAILY.target, subject: { key: sub.key, title: sub.title, icon: sub.icon } };
}

async function dailyStart(studentId) {
  const now = Date.now(), k = dayKey(now), idem = idemOfDay(k);
  const ex = await WordRound.findOne({ student: studentId, idem }).lean();
  if (ex) {
    if (ex.status === "live" && now - new Date(ex.startedAt).getTime() < ex.durationMs) return { ok: true, round: view(ex), replay: true };
    if (ex.status === "live") await WordRound.updateOne({ _id: ex._id, status: "live" }, { $set: { status: "done", finishedAt: new Date(now) } });
    return fail(409, "You already played today's Daily Challenge. Come back tomorrow!", { daily: await dailyState(studentId) });
  }
  const doc = await Student.findById(studentId).select("_id").lean();
  if (!doc) return fail(404, "Account not found.");
  const questions = dailyQuestions(k);
  if (questions.length < 8) return fail(500, "Could not make today's challenge. Try again later.");
  try {
    const made = await WordRound.create({ student: studentId, idem, mode: "daily", subject: dailySubject(k).key, kind: "daily", level: DAILY_LEVEL, pairs: questions, startedAt: new Date(), durationMs: DAILY.seconds * 1000, status: "live" });
    return { ok: true, round: view(made) };
  } catch (e) {
    if (dupKey(e)) { const won = await WordRound.findOne({ student: studentId, idem }).lean(); if (won && won.status === "live") return { ok: true, round: view(won), replay: true }; return fail(409, "You already played today's Daily Challenge. Come back tomorrow!"); }
    console.error("Daily challenge start failed:", e && e.message);
    return fail(500, "Could not start the Daily Challenge.");
  }
}

// ---------------------------------------------------------------- progress page
async function progress(studentId) {
  const doc = await Student.findById(studentId).select("wordLevel wordBestCombo wordStats").lean();
  if (!doc) return null;
  const stats = doc.wordStats && typeof doc.wordStats === "object" ? doc.wordStats : {};
  const rows = await WordRound.find({ student: studentId, status: "done" }).select("mode kind matches xpPaid").limit(800).lean();
  const mk = () => ({ rounds: 0, right: 0, xp: 0 });
  const games = { card: mk(), unscramble: mk(), missing: mk(), tf: mk(), daily: mk(), quiz: mk(), practice: mk() };
  let rounds = 0, xp = 0;
  for (const r of rows) {
    const key = r.mode === "daily" ? "daily" : r.mode === "quiz" ? "quiz" : r.mode === "practice" ? "practice" : r.mode === "game" ? r.kind : "card";
    if (!games[key]) continue;
    games[key].rounds++; games[key].right += r.matches | 0; games[key].xp += r.xpPaid | 0;
    rounds++; xp += r.xpPaid | 0;
  }
  const subjects = SUBJECT_LIST.map((s) => {
    const x = stats[s.kind] || {}, m = x.m | 0, w = x.w | 0;
    return { key: s.key, title: s.title, icon: s.icon, matched: m, wrong: w, rounds: x.n | 0, accuracy: m + w >= 5 ? Math.round((m / (m + w)) * 100) : null };
  });
  const ds = await dailyState(studentId);
  return {
    ok: true, level: levelOf(doc), maxLevel: 9, gameLevel: Math.min(9, Math.max(1, (Number(stats.gl) | 0) || levelOf(doc))), bestCombo: doc.wordBestCombo || 0,
    subjects, games, daily: { streak: ds.streak, status: ds.status }, totals: { rounds, xp },
  };
}

module.exports = { startGame, finishGame, dailyState, dailyStart, progress, _pure: { judgeGame, buildQuestions, dailyQuestions, xpFor, seeded } };
