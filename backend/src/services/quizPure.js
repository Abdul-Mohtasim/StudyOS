"use strict";

// Exam Quiz: questions made from the Word Match word sets, in several quiz types and three levels. This file holds the parts that need no
// database (making the questions and scoring the answers) so they can be tested on their own.
const { BANK, SUBJECT_KINDS, SUBJECT_LIST } = require("./wordBank");

// ---- quiz types and levels (the phone shows the same numbers, but only these decide anything)
// seconds: [easy, normal, hard]. pace: the fastest believable time per answer, in ms.
const TYPES = {
  mcq: { count: 10, pace: 1500, secs: { easy: 240, normal: 180, hard: 120 } },     // multiple choice, terms and meanings both ways
  term: { count: 10, pace: 1500, secs: { easy: 240, normal: 180, hard: 120 } },    // read the term, pick the meaning
  name: { count: 10, pace: 1500, secs: { easy: 240, normal: 180, hard: 120 } },    // read the meaning, pick the term
  tf: { count: 15, pace: 700, secs: { easy: 120, normal: 90, hard: 60 } },         // true or false statements
  spell: { count: 10, pace: 1500, secs: { easy: 240, normal: 180, hard: 120 } },   // pick the correctly spelled word
  speed: { count: 15, pace: 1000, secs: { easy: 90, normal: 75, hard: 60 } },      // multiple choice against a short clock
  mixed: { count: 10, pace: 1500, secs: { easy: 240, normal: 180, hard: 120 } },   // all types in one quiz
};
// The word-bank level each quiz level is centred on (a quiz uses that level and the one below it, and widens when it needs more words).
const LEVELS = { easy: 2, normal: 5, hard: 8 };
const XP = { easy: [3, 6, 10], normal: [5, 10, 15], hard: [8, 15, 20] };
const MIX = ["mcq", "tf", "name", "spell"];
const typeOf = (r) => (r && TYPES[r.kind] ? r.kind : "mcq");           // a quiz saved before the types existed was a plain multiple choice
const diffOf = (r) => (r && LEVELS[r.diff] ? r.diff : "normal");
const cfgOf = (type, diff) => { const t = TYPES[type] || TYPES.mcq; return { count: t.count, pace: t.pace, seconds: t.secs[diff] || t.secs.normal, target: t.count }; };
// XP for the right answers out of the questions in this quiz: 40% / 70% / all of them
const xpFor = (right, count, diff) => {
  const x = XP[diff] || XP.normal, n = Math.max(1, count | 0);
  return right >= n ? x[2] : right >= Math.ceil(n * 0.7) ? x[1] : right >= Math.ceil(n * 0.4) ? x[0] : 0;
};

const shuffle = (arr, rnd) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const clean = (s) => String(s).replace(/\|/g, "/").replace(/\s+/g, " ").trim();

// ---- subjects a quiz can use: the word-set subjects plus English Vocabulary (meanings, synonyms and opposites)
const VOCAB = { key: "vocab", title: "English Vocabulary", icon: "📖", kind: "mean", kinds: ["mean", "syn", "ant"] };
const SUBJECTS = SUBJECT_LIST.map((s) => ({ key: s.key, title: s.title, icon: s.icon, kind: s.kind, kinds: [s.kind] })).concat([VOCAB]);
const kindsOf = (key) => { const s = SUBJECTS.find((x) => x.key === key); return s ? s.kinds : null; };
const subjectOfKind = (kind) => SUBJECTS.find((s) => s.kinds.includes(kind)) || null;

const flatCache = {};
const flat = (kind) => {
  if (!flatCache[kind]) flatCache[kind] = (BANK[kind] || []).reduce((all, lv) => all.concat(lv), []).map((p) => ({ a: p.a, b: p.b, t: p.t, kind }));
  return flatCache[kind];
};
const findPair = (kind, term) => flat(kind).find((p) => p.a === term) || null;
let termSet = null;                                  // every term of every set, lower case: a made-up misspelling must never be a real word of ours
const isKnownTerm = (w) => {
  if (!termSet) { termSet = new Set(); for (const k of Object.keys(BANK)) for (const p of flat(k)) { termSet.add(p.a.toLowerCase()); termSet.add(p.b.toLowerCase()); } }
  return termSet.has(w.toLowerCase());
};

// Pairs of the given sets, starting at levels level-1..level and widening until there are enough that pass `valid` (the same word never twice).
function gatherPairs(kinds, level, need, rnd, valid) {
  let lo = Math.max(1, level - 1), hi = level, flip = true;
  for (;;) {
    const seen = new Set(), out = [];
    for (const kind of kinds) {
      const lv = BANK[kind];
      if (!lv) continue;
      for (let L = lo; L <= hi; L++) for (const p of lv[L - 1] || []) {
        const key = p.a.toLowerCase();                  // a term is asked once per quiz, even when it is in two sets
        if (seen.has(key)) continue;
        const item = { a: p.a, b: p.b, t: p.t, kind };
        if (valid && !valid(item)) continue;
        seen.add(key); out.push(item);
      }
    }
    if (out.length >= need || (lo === 1 && hi === 9)) return shuffle(out, rnd);
    if ((flip && lo > 1) || hi >= 9) lo--; else hi++;
    flip = !flip;
  }
}

// ---- what each question says
const promptOf = (p, rev) => {
  const t = rev ? p.b : p.a;
  if (p.kind === "s_gk") return rev ? `${p.b} is the capital of which country?` : `What is the capital of ${p.a}?`;
  if (p.kind === "s_gram") return rev ? `Which word has the plural or past form “${p.b}”?` : `What is the plural or past form of “${p.a}”?`;
  if (p.kind === "syn") return `Which word means the same as “${t}”?`;
  if (p.kind === "ant") return `Which word is the opposite of “${t}”?`;
  return rev ? `Which term fits this description: “${p.b}”?` : `“${p.a}”: which description fits?`;
};
const statementOf = (p, shown) => {
  if (p.kind === "s_gk") return `The capital of ${p.a} is ${shown}.`;
  if (p.kind === "s_gram") return `The plural or past form of “${p.a}” is “${shown}”.`;
  if (p.kind === "syn") return `“${p.a}” means the same as “${shown}”.`;
  if (p.kind === "ant") return `“${p.a}” is the opposite of “${shown}”.`;
  return `“${p.a}” is described as: “${shown}”.`;
};

// Wrong answers. Easy: any other answer of the set. Normal: three of the ten answers closest in length. Hard: the three closest in length.
function pickWrong(p, rev, rnd, diff, n) {
  const correct = clean(rev ? p.a : p.b);
  const seen = new Set([correct.toLowerCase()]), cands = [];
  for (const x of shuffle(flat(p.kind), rnd)) {
    if (x.a === p.a || x.b === p.b || (p.t && x.t === p.t)) continue;
    const text = clean(rev ? x.a : x.b), k = text.toLowerCase();
    if (!text || seen.has(k)) continue;
    seen.add(k); cands.push(text);
  }
  if (cands.length < n) return null;
  let chosen;
  if (diff === "easy") chosen = cands.slice(0, n);
  else {
    const near = cands.map((t) => ({ t, d: Math.abs(t.length - correct.length) + rnd() * 0.5 })).sort((x, y) => x.d - y.d).map((x) => x.t);
    chosen = diff === "hard" ? near.slice(0, n) : shuffle(near.slice(0, Math.max(n + 6, 10)), rnd).slice(0, n);
  }
  return { correct, wrong: chosen };
}

// One question: { i, k, a: the term, b: "kind|correctIndex|prompt|option0|option1|..." }   k: q = choose, f = true or false, s = spelling
function makeChoice(p, i, rnd, diff, rev) {
  const w = pickWrong(p, rev, rnd, diff, 3);
  if (!w) return null;
  const opts = shuffle([w.correct].concat(w.wrong), rnd);
  return { i, k: "q", a: p.a, b: [p.kind, opts.indexOf(w.correct), clean(promptOf(p, rev))].concat(opts).join("|") };
}
function makeTf(p, i, rnd, diff) {
  let truth = rnd() < 0.5, shown = clean(p.b);
  if (!truth) { const w = pickWrong(p, false, rnd, diff, 1); if (w) shown = w.wrong[0]; else truth = true; }
  return { i, k: "f", a: p.a, b: [p.kind, truth ? 0 : 1, clean(statementOf(p, shown)), "True", "False"].join("|") };
}
// spelling: a single word of 5-13 letters. For the plural and past pairs the word to spell is the answer form ("child" asks for "children").
// The wrong spellings are made by a small set of common slips.
const spellWord = (p) => (p.kind === "s_gram" ? p.b : p.a);
const spellOk = (p) => (p.kind === "s_gram" ? /^[A-Za-z]{4,13}$/.test(p.b) : /^[A-Za-z]{5,13}$/.test(p.a));
const CONFUSE = { a: "e", e: "a", i: "e", o: "u", u: "o", y: "i" };
function misspell(w, rnd) {
  const out = new Set(), lw = w.toLowerCase(), n = w.length;
  for (let j = 1; j < n - 1; j++) if (lw[j] !== lw[j + 1]) out.add(w.slice(0, j) + w[j + 1] + w[j] + w.slice(j + 2));           // two letters swapped
  for (let j = 1; j < n; j++) if (lw[j] !== lw[j - 1] && lw[j] !== lw[j + 1]) out.add(w.slice(0, j + 1) + w[j] + w.slice(j + 1));   // a letter doubled
  for (let j = 1; j < n; j++) if (lw[j] === lw[j - 1]) out.add(w.slice(0, j) + w.slice(j + 1));                                   // a double letter made single
  for (let j = 1; j < n; j++) if (CONFUSE[lw[j]]) out.add(w.slice(0, j) + CONFUSE[lw[j]] + w.slice(j + 1));                        // a vowel mixed up
  for (let j = 2; j < n - 1; j++) out.add(w.slice(0, j) + w.slice(j + 1));                                                         // a letter left out
  const ie = lw.indexOf("ie"), ei = lw.indexOf("ei");
  if (ie > 0) out.add(w.slice(0, ie) + "ei" + w.slice(ie + 2));
  if (ei > 0) out.add(w.slice(0, ei) + "ie" + w.slice(ei + 2));
  const res = [];
  for (const c of out) if (c.toLowerCase() !== lw && !isKnownTerm(c) && !res.some((x) => x.toLowerCase() === c.toLowerCase())) res.push(c);
  return shuffle(res, rnd);
}
function makeSpell(p, i, rnd, diff) {
  if (!spellOk(p)) return null;
  const word = spellWord(p), wrong = misspell(word, rnd);
  if (wrong.length < 3) return null;
  // the easiest level uses the most different looking slips (the ones that change the length), the hardest the subtle ones
  const ranked = diff === "easy" ? wrong.slice().sort((x, y) => Math.abs(y.length - word.length) - Math.abs(x.length - word.length)) : wrong;
  const opts = shuffle([word].concat(ranked.slice(0, 3)), rnd);
  const hint = p.kind === "s_gk" ? `the country whose capital is ${clean(p.b)}` : p.kind === "s_gram" ? `the plural or past form of “${clean(p.a)}”` : p.kind === "syn" ? `another word for “${clean(p.b)}”` : p.kind === "ant" ? `the opposite of “${clean(p.b)}”` : `“${clean(p.b)}”`;
  return { i, k: "s", a: p.a, b: [p.kind, opts.indexOf(word), clean(`Which spelling is correct for ${hint}?`)].concat(opts).join("|") };
}
function makeQuestion(p, i, rnd, type, diff) {
  if (type === "tf") return makeTf(p, i, rnd, diff);
  if (type === "spell") return makeSpell(p, i, rnd, diff);
  const rev = type === "name" ? true : type === "term" ? false : rnd() < 0.5;
  return makeChoice(p, i, rnd, diff, rev);
}
const pairFilter = (type) => (type === "spell" ? spellOk : null);
function buildQuiz(pairs, count, rnd, type, diff) {
  type = TYPES[type] ? type : "mcq"; diff = LEVELS[diff] ? diff : "normal";
  const out = [];
  for (const p of pairs) {
    if (out.length >= count) break;
    let t = type === "mixed" ? MIX[out.length % MIX.length] : type;
    if (t === "speed") t = "mcq";
    let q = makeQuestion(p, out.length, rnd, t, diff);
    if (!q && type === "mixed" && t !== "mcq") q = makeQuestion(p, out.length, rnd, "mcq", diff);   // a word that cannot be spelled is asked as a choice
    if (q) out.push(q);
  }
  return out;
}
const parseQ = (q) => {
  const p = String(q.b).split("|");
  return { kind: p[0], ci: +p[1], prompt: p[2], opts: p.slice(3), term: q.a, k: q.k || "q" };
};

// Score the answers in the order they were given. Only the first `allowed` answers count (a human pace limit).
// ans: [[question id, chosen option index], ...]
function scoreAnswers(questions, ans, allowed) {
  const list = [], seen = new Set();
  let right = 0, wrong = 0, combo = 0, maxCombo = 0;
  for (const a of ans) {
    if (list.length >= allowed) break;
    const q = questions[a[0]];
    if (!q || seen.has(a[0])) continue;
    seen.add(a[0]);
    const info = parseQ(q), ok = a[1] === info.ci;
    if (ok) { right++; combo++; maxCombo = Math.max(maxCombo, combo); } else { wrong++; combo = 0; }
    list.push({ q: a[0], c: a[1], ok, kind: info.kind, term: info.term });
  }
  return { right, wrong, maxCombo, list };
}
// every answer names a question of this quiz once, and an option that question really has (a true or false question has two)
const validAnswers = (ans, questions) => {
  const n = Array.isArray(questions) ? questions.length : 0;
  if (!Array.isArray(ans) || ans.length > n + 2) return false;
  const seen = new Set();
  for (const a of ans) {
    if (!Array.isArray(a) || a.length !== 2 || !Number.isInteger(a[0]) || !Number.isInteger(a[1]) || a[0] < 0 || a[0] >= n || a[1] < 0 || seen.has(a[0])) return false;
    if (a[1] >= parseQ(questions[a[0]]).opts.length) return false;
    seen.add(a[0]);
  }
  return true;
};

module.exports = { TYPES, LEVELS, XP, typeOf, diffOf, cfgOf, xpFor, shuffle, flat, findPair, gatherPairs, makeQuestion, buildQuiz, pairFilter, spellOk, spellWord, parseQ, scoreAnswers, validAnswers, subjectOfKind, kindsOf, SUBJECTS, SUBJECT_KINDS, SUBJECT_LIST };
