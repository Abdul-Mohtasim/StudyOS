"use strict";

const crypto = require("crypto");
const Student = require("../models/Student");
const WordRound = require("../models/WordRound");
const wm = require("./wordMatch");
const Q = require("./quizPure");

// Exam Quiz: several quiz types (multiple choice, what does it mean, name it, true or false, spelling, speed round, mixed) at three levels
// (easy, normal, hard) that the student picks before starting. As in the other word games, the server makes the questions, keeps them,
// and judges the answers (the phone sends which option it chose for each question, never a score), against the clock and a human pace.
// Weak-topic review: every wrong answer is remembered (Student.quizMiss, newest 80). A "Weak topics" quiz asks those questions again first;
// a right answer takes the term off the list.
const { dayXpOf, fail, DAY_XP_CAP, POPUP_ALLOWANCE_MS, GRACE_MS } = wm._h;
const IDEM = /^[A-Za-z0-9_-]{8,60}$/;
const MISS_MAX = 80;
const rndDefault = () => crypto.randomInt(0, 1 << 30) / (1 << 30);
const dupKey = (e) => !!e && (e.code === 11000 || String(e.message || "").includes("E11000"));

function view(r) {
  const type = Q.typeOf(r), diff = Q.diffOf(r);
  const left = Math.max(0, r.durationMs - (Date.now() - new Date(r.startedAt).getTime()));
  return {
    id: String(r._id), game: "quiz", type, diff, subject: r.subject || "", seconds: Math.round(r.durationMs / 1000), leftMs: Math.min(r.durationMs, left),
    target: r.pairs.length, questions: r.pairs.map((p) => ({ i: p.i, k: p.k || "q", a: p.a, b: p.b })),
  };
}
const missOf = (doc) => (Array.isArray(doc && doc.quizMiss) ? doc.quizMiss.filter((m) => m && m.k && m.a) : []);

// the subjects a student needs most, from the per-set tally kept by every word game: [{ key, title, icon, kinds, accuracy, answered }]
function weakList(stats) {
  const st = stats && typeof stats === "object" ? stats : {};
  return Q.SUBJECTS.map((s) => {
    let m = 0, w = 0;
    for (const k of s.kinds) { const x = st[k] || {}; m += x.m | 0; w += x.w | 0; }
    const n = m + w;
    return { key: s.key, title: s.title, icon: s.icon, kinds: s.kinds, answered: n, accuracy: n >= 5 ? Math.round((m / n) * 100) : null };
  }).filter((s) => s.accuracy !== null && s.accuracy < 75).sort((a, b) => a.accuracy - b.accuracy);
}

async function weak(studentId) {
  const doc = await Student.findById(studentId).select("wordStats quizMiss").lean();
  if (!doc) return null;
  const list = weakList(doc.wordStats).slice(0, 4).map(({ kinds, ...s }) => s);
  return { ok: true, missed: missOf(doc).length, subjects: list };
}

async function startQuiz(studentId, body) {
  const subject = body && typeof body.subject === "string" ? body.subject : "";
  const idem = body && typeof body.idem === "string" ? body.idem : "";
  const type = body && body.type !== undefined ? String(body.type) : "mcq";
  const diff = body && body.diff !== undefined ? String(body.diff) : "normal";
  if (!Q.TYPES[type]) return fail(400, "Pick a quiz type.");
  if (!Q.LEVELS[diff]) return fail(400, "Pick easy, normal or hard.");
  if (subject !== "mix" && subject !== "weak" && !Q.kindsOf(subject)) return fail(400, "Pick a subject.");
  if (!IDEM.test(idem)) return fail(400, "Could not start the quiz. Try again.");

  const again = await WordRound.findOne({ student: studentId, idem }).lean();
  if (again) return { ok: true, round: view(again), replay: true };
  const doc = await Student.findById(studentId).select("wordStats quizMiss").lean();
  if (!doc) return fail(404, "Account not found.");
  const stats = doc.wordStats && typeof doc.wordStats === "object" ? doc.wordStats : {};
  const level = Q.LEVELS[diff], cfg = Q.cfgOf(type, diff), rnd = rndDefault, valid = Q.pairFilter(type);

  let pairs = [];
  if (subject === "weak") {
    // the questions this student got wrong before come first (up to 6), then the weakest subjects fill the rest
    const seen = new Set();
    for (const m of missOf(doc)) {
      if (pairs.length >= 6) break;
      const p = Q.findPair(m.k, m.a);
      if (p && (!valid || valid(p)) && !seen.has(p.a.toLowerCase())) { seen.add(p.a.toLowerCase()); pairs.push(p); }
    }
    const weakKinds = [].concat(...weakList(stats).slice(0, 3).map((s) => s.kinds));
    const kinds = weakKinds.length ? weakKinds : Q.SUBJECTS[Math.floor(rnd() * Q.SUBJECTS.length)].kinds;
    for (const p of Q.gatherPairs(kinds, level, cfg.count + 8, rnd, valid)) if (!seen.has(p.a.toLowerCase())) { seen.add(p.a.toLowerCase()); pairs.push(p); }
    pairs = pairs.slice(0, 6).concat(Q.shuffle(pairs.slice(6), rnd));
  } else if (subject === "mix") {
    const kinds = new Set();
    for (let i = 0; i < 14 && kinds.size < 3; i++) kinds.add(wm._pure.smartSubject(stats, rnd));
    pairs = Q.gatherPairs(Array.from(kinds), level, cfg.count + 8, rnd, valid);
  } else {
    pairs = Q.gatherPairs(Q.kindsOf(subject), level, cfg.count + 8, rnd, valid);
  }
  const questions = Q.buildQuiz(pairs, cfg.count, rnd, type, diff);
  if (questions.length < 6) return fail(500, type === "spell" ? "This subject has too few single words for a spelling quiz. Try another subject or quiz type." : "Could not make a quiz. Try another subject.");
  try {
    const made = await WordRound.create({ student: studentId, idem, mode: "quiz", subject, kind: type, diff, level, pairs: questions, startedAt: new Date(), durationMs: cfg.seconds * 1000, status: "live" });
    return { ok: true, round: view(made) };
  } catch (e) {
    if (dupKey(e)) { const won = await WordRound.findOne({ student: studentId, idem }).lean(); if (won) return { ok: true, round: view(won), replay: true }; }
    console.error("Quiz start failed:", e && e.message);
    return fail(500, "Could not start the quiz.");
  }
}

// What a finished quiz teaches us: the per-set tally (Smart mix, weak subjects, progress page) and the list of missed terms.
async function learn(studentId, list) {
  try {
    const inc = {};
    for (const x of list) { const k = `wordStats.${x.kind}.${x.ok ? "m" : "w"}`; inc[k] = (inc[k] || 0) + 1; }
    const doc = await Student.findById(studentId).select("quizMiss").lean();
    let miss = missOf(doc);
    for (const x of list) {
      miss = miss.filter((m) => !(m.k === x.kind && m.a === x.term));
      if (!x.ok) miss.unshift({ k: x.kind, a: x.term });
    }
    await Student.updateOne({ _id: studentId }, { $inc: inc, $set: { quizMiss: miss.slice(0, MISS_MAX) } });
    return miss.length;
  } catch (e) {
    console.error("Quiz learn failed:", e && e.message);
    return null;
  }
}

// the answer view: score, what was wrong (with the right answer), and how each subject went in this quiz
function review(round) {
  const out = [], per = {};
  const answers = Array.isArray(round.answers) ? round.answers : [];
  for (const a of answers) {
    const q = round.pairs[a.q];
    if (!q) continue;
    const info = Q.parseQ(q), ok = a.c === info.ci, sub = Q.subjectOfKind(info.kind);
    if (sub) { const p = per[sub.key] || (per[sub.key] = { key: sub.key, title: sub.title, icon: sub.icon, right: 0, wrong: 0 }); if (ok) p.right++; else p.wrong++; }
    if (!ok && out.length < 10) out.push({ prompt: info.prompt, yours: info.opts[a.c] || "", correct: info.opts[info.ci] || "" });
  }
  return { review: out, per: Object.values(per) };
}
async function after(studentId, round, extra) {
  const answered = (round.matches | 0) + (round.wrong | 0);
  const doc = await Student.findById(studentId).select("quizMiss").lean();
  return Object.assign({
    ok: true,
    result: {
      matches: round.matches | 0, wrong: round.wrong | 0, maxCombo: round.maxCombo | 0, xp: round.xp | 0, xpPaid: round.xpPaid | 0,
      complete: !!round.complete, levelUp: false, newRecord: false, expired: round.status === "expired",
      accuracy: answered ? Math.round(((round.matches | 0) / answered) * 100) : null, total: round.pairs.length, answered,
    },
    type: Q.typeOf(round), diff: Q.diffOf(round), missed: missOf(doc).length, chest: null,
  }, review(round), extra || {});
}

async function finishQuiz(studentId, body) {
  const id = body && typeof body.id === "string" && /^[a-f0-9]{24}$/i.test(body.id) ? body.id : "";
  if (!id) return fail(400, "Unknown quiz.");
  const round = await WordRound.findOne({ _id: id, student: studentId }).lean();
  if (!round || round.mode !== "quiz") return fail(404, "Unknown quiz.");
  if (round.status !== "live") return after(studentId, round);       // already finished: show the same result again

  const now = Date.now(), ans = body.ans;
  if (!Q.validAnswers(ans, round.pairs)) return fail(400, "Those answers do not belong to this quiz.");
  const wall = now - new Date(round.startedAt).getTime();
  if (wall < 0) return fail(400, "That quiz has not started.");
  const type = Q.typeOf(round), diff = Q.diffOf(round), cfg = Q.cfgOf(type, diff);
  let set, scored = null;
  if (wall > round.durationMs + POPUP_ALLOWANCE_MS + GRACE_MS) {
    set = { status: "expired", finishedAt: new Date(now) };
  } else {
    const active = Math.max(0, Math.min(Number(body.activeMs) || 0, wall + 2000, round.durationMs + 2000));
    const allowed = Math.floor(active / cfg.pace) + 1;               // a human pace limit for this kind of question
    scored = Q.scoreAnswers(round.pairs, ans, allowed);
    const xp = Q.xpFor(scored.right, round.pairs.length, diff), paid = Math.max(0, Math.min(xp, DAY_XP_CAP - (await dayXpOf(studentId, now))));
    set = {
      status: "done", finishedAt: new Date(now), matches: scored.right, wrong: scored.wrong, maxCombo: scored.maxCombo, xp, xpPaid: paid,
      complete: scored.right + scored.wrong >= round.pairs.length, answers: scored.list.map((x) => ({ q: x.q, c: ans.find((a) => a[0] === x.q)[1] })),
    };
  }
  // closed in one step: if two answers arrive together only one of them wins, so nothing is paid or learned twice
  const won = await WordRound.findOneAndUpdate({ _id: id, student: studentId, status: "live" }, { $set: set }, { new: true }).lean();
  if (!won) { const cur = await WordRound.findOne({ _id: id, student: studentId }).lean(); return cur ? after(studentId, cur) : fail(404, "Unknown quiz."); }
  if (scored) await learn(studentId, scored.list);
  return after(studentId, won);
}

module.exports = { startQuiz, finishQuiz, weak, _pure: { weakList, review, view } };
