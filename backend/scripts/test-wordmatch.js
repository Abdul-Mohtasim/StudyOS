"use strict";

// Word Match tests. Run from the backend folder:   node scripts/test-wordmatch.js   (or npm run test:words)
// No database is needed: an in-memory stand-in for MongoDB (scripts/lib/fakeDb.js) replaces the models and the REAL service files run on top.
// Covers: the word lists (clean, no double meanings), choosing pairs for every level and mode, the scoring and anti-cheat rules, the Timer Boost
// being taken exactly once (double taps, parallel requests, lost answers), one payout per round, the daily XP and chest limits, level ups,
// other students being unable to touch a round, and the Gem Shop Timer Boost purchase. It exits with code 1 when anything fails.
// It does NOT test a real database, the HTTP routes or the phone screens.

const path = require("path");
const SRC = path.join(__dirname, "..", "src");
const { makeModel } = require("./lib/fakeDb");

const M = {
  Student: makeModel("Student", { gems: 0, shopFreezes: 0, timerBoosts: 0, wordLevel: 1, wordBestCombo: 0, shopOwned: [], chestItems: [], chestApplied: [], xpBoosts: [], protectedDays: [], doubleGemsUntil: null }),
  ChestClaim: makeModel("ChestClaim", { status: "pending", drawn: false }, ["student", "source", "sourceKey"]),
  WordRound: makeModel("WordRound", { status: "live", matches: 0, wrong: 0, maxCombo: 0, xp: 0, xpPaid: 0, complete: false, levelUp: false, newRecord: false, finishedAt: null }, ["student", "idem"]),
  Task: makeModel("Task", {}), FocusSession: makeModel("FocusSession", {}), Note: makeModel("Note", {}), StudentSettings: makeModel("StudentSettings", {}), Friendship: {},
};
function inject(rel, exports) { const file = require.resolve(path.join(SRC, rel)); require.cache[file] = { id: file, filename: file, loaded: true, exports, children: [], paths: [] }; }
for (const m of Object.keys(M)) inject("models/" + m, M[m]);
inject("middleware/auth", { forgetStudent: () => {} });
const WM = require(path.join(SRC, "services", "wordMatch"));
const SHOP = require(path.join(SRC, "services", "shop"));
const { BANK, KINDS } = require(path.join(SRC, "services", "wordBank"));
const P = WM._pure;

let pass = 0, fails = 0; const seen = {};
const ok = (n, c, d) => { if (c) pass++; else { fails++; if (!seen[n]) { seen[n] = 1; console.log("FAIL", n, d === undefined ? "" : (typeof d === "string" ? d : JSON.stringify(d)).slice(0, 400)); } } };
let seed = 12345; const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };

(async () => {
  // ---------------- 1. the word lists ----------------
  for (const [kind, def] of Object.entries(KINDS)) {
    ok("1 " + kind + " has 9 levels", BANK[kind].length === 9, BANK[kind].length);
    const as = new Set(), bs = new Set(); let dupA = 0, dupB = 0, both = 0, empty = 0, longB = 0, longA = 0, total = 0;
    BANK[kind].forEach((lv) => lv.forEach((p) => {
      total++; if (!p.a || !p.b) empty++;
      if (as.has(p.a)) dupA++; if (bs.has(p.b)) dupB++; as.add(p.a); bs.add(p.b);
      if (p.b.length > 52) longB++; if (p.a.length > 36) longA++;
    }));
    for (const a of as) if (bs.has(a)) both++;
    ok("2 " + kind + ": no empty side, no repeated word, no word on both sides", !empty && !dupA && !dupB && !both, { empty, dupA, dupB, both });
    ok("3 " + kind + ": tiles are short enough to fit", !longA && !longB, { longA, longB });
    ok("4 " + kind + " has enough pairs for a round", total >= WM.GRID_PAIRS, total);
  }
  ok("5 every Urdu answer is written in Urdu letters", BANK.ur.every((lv) => lv.every((p) => /[\u0600-\u06FF]/.test(p.b) && !/[A-Za-z]/.test(p.b))));
  ok("6 English sides are plain English", ["mean", "syn", "ant", "idiom", "ur"].every((k) => BANK[k].every((lv) => lv.every((p) => /^[A-Za-z' -]+$/.test(p.a)))));

  // ---------------- 2. choosing pairs ----------------
  let bad = 0, shortRounds = 0, tagClash = 0, dupStr = 0, wrongKind = 0, rounds = 0;
  for (const mode of ["en", "ur"]) for (let level = 1; level <= 9; level++) for (let n = 0; n < 60; n++) {
    const r = P.makeRound(mode, level, rnd); rounds++;
    if (r.pairs.length !== WM.GRID_PAIRS) shortRounds++;
    const strs = r.pairs.flatMap((p) => [p.a, p.b]); if (new Set(strs).size !== strs.length) dupStr++;
    const allowed = P.kindsFor(mode, level).map((x) => x[0]); if (!allowed.includes(r.kind)) wrongKind++;
    const tags = []; for (const p of r.pairs) { const src = BANK[r.kind].flat().find((x) => x.a === p.a && x.b === p.b); if (!src) bad++; else if (src.t) tags.push(src.t); }
    if (new Set(tags).size !== tags.length) tagClash++;
    if (r.pairs.some((p, i) => p.i !== i)) bad++;
  }
  ok("7 every mode and level gives a full round (" + rounds + " rounds tried)", shortRounds === 0, shortRounds);
  ok("8 a word never appears twice in one round", dupStr === 0, dupStr);
  ok("9 pairs that could be mixed up never share a round", tagClash === 0, tagClash);
  ok("10 only the right kinds are used and every pair comes from the lists", wrongKind === 0 && bad === 0, { wrongKind, bad });
  ok("11 the Urdu mode only uses Urdu pairs; idioms start at level 6", [1, 5].every((l) => { for (let i = 0; i < 80; i++) { if (P.makeRound("en", l, rnd).kind === "idiom") return false; if (P.makeRound("ur", l, rnd).kind !== "ur") return false; } return true; }));
  { // level 1 uses the easiest words
    let hard = 0; for (let i = 0; i < 100; i++) { const r = P.makeRound("en", 1, rnd); const lvOf = (p) => BANK[r.kind].findIndex((lv) => lv.some((x) => x.a === p.a)) + 1; if (r.pairs.some((p) => lvOf(p) > 4)) hard++; }
    ok("12 a level 1 round stays on easy words", hard === 0, hard);
  }

  // ---------------- 3. scoring and anti-cheat (pure) ----------------
  ok("13 XP steps are 0 / 5 / 10 / 20", [[0, 0], [4, 0], [5, 5], [9, 5], [10, 10], [19, 10], [20, 20]].every(([m, x]) => P.xpFor(m) === x));
  const T0 = Date.UTC(2026, 11, 6, 10, 0, 0);
  const round = { startedAt: new Date(T0), durationMs: WM.DURATION_MS, level: 3, pairs: Array.from({ length: 24 }, (_, i) => ({ i, a: "a" + i, b: "b" + i })) };
  const ids = (n) => Array.from({ length: n }, (_, i) => i);
  const prev = { level: 3, bestCombo: 4, dayXp: 0 };
  let j = P.judge(round, { matched: ids(20), wrong: 3, maxCombo: 9, activeMs: 60000 }, T0 + 62000, prev);
  ok("14 an honest full round pays 20 XP, completes, levels up", j.matches === 20 && j.xp === 20 && j.xpPaid === 20 && j.complete && j.levelUp && j.newRecord, j);
  j = P.judge(round, { matched: ids(20), wrong: 0, maxCombo: 20, activeMs: 3000 }, T0 + 3500, prev);
  ok("15 matching 20 pairs in 3 seconds is impossible: only a human pace is counted", j.matches <= 6 && !j.complete, j);
  j = P.judge(round, { matched: ids(12), wrong: 1, maxCombo: 30, activeMs: 50000 }, T0 + 51000, prev);
  ok("16 the combo can never be bigger than the matches", j.maxCombo === 12 && j.xp === 10 && !j.complete && !j.levelUp, j);
  ok("17 matches that repeat or do not belong to the round are refused", [[0, 0], [1, 99], [-1], [1.5], ["3"], [null]].every((m) => P.judge(round, { matched: m, activeMs: 50000 }, T0 + 51000, prev).error));
  ok("18 a missing list is refused", P.judge(round, {}, T0 + 51000, prev).error && P.judge(round, null, T0 + 51000, prev).error);
  ok("19 a round finished far too late pays nothing", P.judge(round, { matched: ids(20), activeMs: 60000 }, T0 + 20 * 60000, prev).expired === true);
  ok("20 a round answered before it started is refused", !!P.judge(round, { matched: [], activeMs: 0 }, T0 - 5000, prev).error);
  j = P.judge(round, { matched: ids(20), wrong: 0, maxCombo: 5, activeMs: 60000 }, T0 + 61000, { level: 3, bestCombo: 0, dayXp: 50 });
  ok("21 the daily XP limit stops the payout at 60", j.xp === 20 && j.xpPaid === 10, j);
  j = P.judge(round, { matched: ids(20), wrong: 0, maxCombo: 5, activeMs: 60000 }, T0 + 61000, { level: 3, bestCombo: 0, dayXp: 60 });
  ok("22 nothing more is paid after the limit", j.xpPaid === 0 && j.xp === 20, j);
  j = P.judge(round, { matched: ids(20), wrong: 0, maxCombo: 5, activeMs: 60000 }, T0 + 61000, { level: 4, bestCombo: 0, dayXp: 0 });
  ok("23 an old easier round does not push the level up again", j.complete && !j.levelUp, j);
  j = P.judge(round, { matched: ids(20), wrong: 0, maxCombo: 5, activeMs: 60000 }, T0 + 61000, { level: 9, bestCombo: 0, dayXp: 0 });
  ok("24 level 9 stays level 9", !P.judge({ ...round, level: 9 }, { matched: ids(20), maxCombo: 5, activeMs: 60000 }, T0 + 61000, { level: 9, bestCombo: 0, dayXp: 0 }).levelUp);
  j = P.judge(round, { matched: ids(6), wrong: 0, maxCombo: 1, activeMs: 20000 }, T0 + 21000, { level: 3, bestCombo: 0, dayXp: 0 });
  ok("25 a combo of 1 is not a record", j.newRecord === false && j.xp === 5, j);
  ok("26 the round length is 1:45 (45 seconds + 1 minute from the Timer Boost)", WM.DURATION_MS === 105000 && WM.BASE_SECONDS === 45 && WM.BOOST_SECONDS === 60);

  // ---------------- 4. the stateful service ----------------
  const newStudent = (extra) => M.Student.insert(Object.assign({ gems: 0 }, extra || {}));
  const S1 = newStudent({ timerBoosts: 0 }), S2 = newStudent({ timerBoosts: 3 });
  const id1 = String(S1._id), id2 = String(S2._id);
  let r = await WM.start(id1, { mode: "en", idem: "round-aaaaaa01" });
  ok("27 no Timer Boost: no round", r.ok === false && r.status === 409 && M.WordRound.rows.length === 0, r);
  ok("28 a wrong mode or a bad id is refused and costs nothing", (await WM.start(id2, { mode: "fr", idem: "round-aaaaaa02" })).ok === false && (await WM.start(id2, { mode: "en", idem: "x" })).ok === false && (await WM.start(id2, {})).ok === false && M.Student.rows.find((s) => String(s._id) === id2).timerBoosts === 3);
  r = await WM.start(id2, { mode: "en", idem: "round-bbbbbb01" });
  ok("29 starting takes exactly one Timer Boost and gives 24 pairs and 105 seconds", r.ok && r.timerBoosts === 2 && r.round.pairs.length === 24 && r.round.seconds === 105 && r.round.level === 1, r.ok ? { b: r.timerBoosts, n: r.round.pairs.length } : r);
  const firstId = r.round.id;
  let r2 = await WM.start(id2, { mode: "en", idem: "round-bbbbbb01" });
  ok("30 the same START tap asked again gives the same round and costs nothing", r2.ok && r2.round.id === firstId && r2.timerBoosts === 2 && r2.replay === true && M.WordRound.rows.length === 1, r2);
  { // five parallel taps with the same id and 3 boosts in stock: one round, one boost
    const S3 = newStudent({ timerBoosts: 3 }), id3 = String(S3._id);
    const out = await Promise.all([1, 2, 3, 4, 5].map(() => WM.start(id3, { mode: "ur", idem: "round-cccccc01" })));
    const rows = M.WordRound.rows.filter((x) => String(x.student) === id3);
    ok("31 five parallel taps make ONE round and use ONE boost", rows.length === 1 && M.Student.rows.find((s) => String(s._id) === id3).timerBoosts === 2, { rows: rows.length, boosts: M.Student.rows.find((s) => String(s._id) === id3).timerBoosts });
    ok("32 every parallel tap sees that same round or a clear refusal", out.every((o) => (o.ok && o.round.id === String(rows[0]._id)) || o.ok === false));
  }
  { // one boost, five parallel taps with DIFFERENT ids: only one round can start
    const S4 = newStudent({ timerBoosts: 1 }), id4 = String(S4._id);
    const out = await Promise.all([1, 2, 3, 4, 5].map((n) => WM.start(id4, { mode: "en", idem: "round-dddddd0" + n })));
    ok("33 one boost can never start two rounds", out.filter((o) => o.ok).length === 1 && M.WordRound.rows.filter((x) => String(x.student) === id4).length === 1 && M.Student.rows.find((s) => String(s._id) === id4).timerBoosts === 0);
  }
  // an honest round
  const play = (round, n, extra) => Object.assign({ id: round.id, matched: round.pairs.slice(0, n).map((p) => p.i), wrong: 2, maxCombo: Math.min(n, 7), activeMs: 40000 }, extra || {});
  // time must really pass: the server measures the round on its own clock, so the tests move the start time back
  const age = (roundId, ms) => { M.WordRound.rows.find((x) => String(x._id) === roundId).startedAt = new Date(Date.now() - ms); };
  const fin = (sid, rd, n, extra) => { age(rd.id, ((extra && extra.activeMs) || 40000) + 1500); return WM.finish(sid, play(rd, n, extra)); };
  let f = await fin(id2, r.round, 20);
  ok("34 finishing 20 pairs pays 20 XP, a chest, a level and the best combo", f.ok && f.result.xpPaid === 20 && f.result.complete && f.result.levelUp && f.result.newRecord && f.level === 2 && f.bestCombo === 7 && f.chest && f.chest.chest === "common" && f.chest.source === "words", f);
  ok("35 the chest is really saved once", M.ChestClaim.rows.filter((c) => c.source === "words" && String(c.student) === id2).length === 1);
  let f2 = await WM.finish(id2, play(r.round, 20));
  ok("36 finishing the same round again pays nothing new (same result, same chest)", f2.ok && f2.result.xpPaid === 20 && f2.level === 2 && f2.chest && f2.chest.id === f.chest.id && M.ChestClaim.rows.filter((c) => c.source === "words" && String(c.student) === id2).length === 1, f2);
  { // parallel finish
    const S5 = newStudent({ timerBoosts: 1 }), id5 = String(S5._id); const st = await WM.start(id5, { mode: "en", idem: "round-eeeeee01" });
    age(st.round.id, 41500); const out = await Promise.all([1, 2, 3, 4].map(() => WM.finish(id5, play(st.round, 20))));
    ok("37 four parallel finishes pay once", out.every((o) => o.ok && o.result.xpPaid === 20) && M.ChestClaim.rows.filter((c) => String(c.student) === id5).length === 1 && M.Student.rows.find((s) => String(s._id) === id5).wordLevel === 2 && M.WordRound.rows.filter((x) => String(x.student) === id5 && x.status === "done").length === 1);
  }
  { // parallel finishes that disagree: only the first one counts, and every answer shows that same result
    const S5b = newStudent({ timerBoosts: 1 }), id5b = String(S5b._id); const st = await WM.start(id5b, { mode: "en", idem: "round-eeeeee02" });
    age(st.round.id, 41500);
    const out = await Promise.all([20, 5, 10].map((n) => WM.finish(id5b, play(st.round, n))));
    const first = out[0].result;
    ok("37b parallel finishes that disagree all get the same single result", out.every((o) => o.ok && o.result.matches === first.matches && o.result.xpPaid === first.xpPaid) && M.WordRound.rows.filter((x) => String(x.student) === id5b && x.status === "done").length === 1 && M.WordRound.rows.find((x) => String(x.student) === id5b).matches === first.matches, out.map((o) => o.result && o.result.matches));
  }
  { // cheating
    const S6 = newStudent({ timerBoosts: 3 }), id6 = String(S6._id); const st = await WM.start(id6, { mode: "en", idem: "round-ffffff01" });
    const cheat = await WM.finish(id6, play(st.round, 20, { activeMs: 0 }));
    ok("38 a round 'solved' in zero seconds earns almost nothing", cheat.ok && cheat.result.matches <= 1 && cheat.result.xpPaid === 0 && !cheat.result.complete && cheat.chest === null, cheat);
    ok("39 someone else's round can not be finished", (await WM.finish(id1, play(st.round, 20))).ok === false && (await WM.finish(id1, { id: "zzz", matched: [] })).ok === false);
    const st2 = await WM.start(id6, { mode: "en", idem: "round-ffffff02" });
    ok("40 bad pair ids are refused and the round stays open", (await WM.finish(id6, { id: st2.round.id, matched: [0, 0, 1], activeMs: 40000 })).ok === false && M.WordRound.rows.find((x) => String(x._id) === st2.round.id).status === "live");
    const old = M.WordRound.rows.find((x) => String(x._id) === st2.round.id); old.startedAt = new Date(Date.now() - 20 * 60000);
    const late = await WM.finish(id6, play(st2.round, 20));
    ok("41 a round finished 20 minutes late is expired and pays nothing", late.ok && late.result.expired === true && late.result.xpPaid === 0 && late.chest === null, late);
  }
  { // partial rounds and the daily limits
    const S7 = newStudent({ timerBoosts: 12 }), id7 = String(S7._id); const xps = [];
    for (let n = 1; n <= 5; n++) { const st = await WM.start(id7, { mode: "en", idem: "round-gggggg0" + n }); const ff = await fin(id7, st.round, 20, { maxCombo: 3 }); xps.push(ff.result.xpPaid); if (n === 4) ok("42 the 4th chest of the day is not given", M.ChestClaim.rows.filter((c) => String(c.student) === id7).length === 3); }
    ok("43 Word Match XP stops at 60 a day (20 + 20 + 20 + 0 + 0)", JSON.stringify(xps) === "[20,20,20,0,0]", xps);
    ok("44 levels climb one at a time (level 1 -> 6 after five completed rounds)", M.Student.rows.find((s) => String(s._id) === id7).wordLevel === 6);
    const st = await WM.start(id7, { mode: "ur", idem: "round-gggggg06" });
    const half = await fin(id7, st.round, 10, { activeMs: 30000 });
    ok("45 10 pairs is worth 10 XP counted by the limit, no chest, no level", half.ok && half.result.xp === 10 && half.result.xpPaid === 0 && !half.result.complete && half.chest === null && half.level === 6, half);
    const sn = await WM.state(id7);
    ok("46 the state shows the level, boosts left and today's XP", sn.level === 6 && sn.timerBoosts === 6 && sn.dayXp === 60 && sn.dayCap === 60 && sn.seconds.total === 105, sn);
    ok("47 Urdu rounds hold Urdu pairs", st.round.pairs.every((p) => /[\u0600-\u06FF]/.test(p.b)) && st.round.mode === "ur");
  }
  { // 5 pairs
    const S8 = newStudent({ timerBoosts: 1 }), id8 = String(S8._id); const st = await WM.start(id8, { mode: "en", idem: "round-hhhhhh01" });
    const o = await fin(id8, st.round, 5, { activeMs: 20000, maxCombo: 5 });
    ok("48 5 pairs earns 5 XP", o.result.xp === 5 && o.result.xpPaid === 5 && o.bestCombo === 5, o);
  }
  ok("49 other students are untouched by all of this", M.Student.rows.find((s) => String(s._id) === id1).timerBoosts === 0 && M.Student.rows.find((s) => String(s._id) === id1).wordLevel === 1 && !M.WordRound.rows.some((x) => String(x.student) === id1));

  // ---------------- 5. the Gem Shop: Timer Boost ----------------
  { const S9 = newStudent({ gems: 10000, timerBoosts: 0 }), id9 = String(S9._id);
    const price = (k) => SHOP.packs().timerboost.find((p) => p.n === k).price;
    ok("50 the three packs cost 450 / 1800 / 4500", price(1) === 450 && price(5) === 1800 && price(15) === 4500, SHOP.packs().timerboost);
    let b = await SHOP.buy(id9, "timerboost", { qty: 1 }); ok("51 a single Timer Boost: 450 gems", b.ok && b.state.gems === 9550 && b.state.timerBoosts === 1, b);
    b = await SHOP.buy(id9, "timerboost", { qty: 5 }); ok("52 the 5 pack: 1800 gems, +5", b.ok && b.state.gems === 7750 && b.state.timerBoosts === 6, b);
    b = await SHOP.buy(id9, "timerboost", { qty: 15 }); ok("53 the 15 pack: 4500 gems, +15", b.ok && b.state.gems === 3250 && b.state.timerBoosts === 21, b);
    b = await SHOP.buy(id9, "timerboost", { qty: 15 }); ok("54 not enough gems: refused, nothing changes", b.ok === false && b.state.gems === 3250 && b.state.timerBoosts === 21, b);
    b = await SHOP.buy(id9, "timerboost", { qty: 3 }); ok("55 a pack size that does not exist is refused", b.ok === false && b.status === 400);
    const S10 = newStudent({ gems: 99999, timerBoosts: 90 }); b = await SHOP.buy(String(S10._id), "timerboost", { qty: 15 });
    ok("56 you can hold 99 at most (90 + 15 is refused, the gems are kept)", b.ok === false && b.state.timerBoosts === 90 && b.state.gems === 99999 && /99/.test(b.message), b);
    const out = await Promise.all([1, 2, 3].map(() => SHOP.buy(String(newStudent({ gems: 450, timerBoosts: 0 })._id), "timerboost", { qty: 1 })));
    ok("57 450 gems buy exactly one boost", out.every((o) => o.ok && o.state.gems === 0 && o.state.timerBoosts === 1));
    const S11 = newStudent({ gems: 450, timerBoosts: 0 }); const par = await Promise.all([1, 2, 3, 4].map(() => SHOP.buy(String(S11._id), "timerboost", { qty: 1 })));
    ok("58 four parallel taps with 450 gems buy only one", par.filter((o) => o.ok).length === 1 && M.Student.rows.find((s) => s._id === S11._id).timerBoosts === 1 && M.Student.rows.find((s) => s._id === S11._id).gems === 0);
  }

  console.log(`Word Match: ${pass} checks passed, ${fails} failed`);
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.error("TEST CRASHED", e); process.exit(1); });
