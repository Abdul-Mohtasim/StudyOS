"use strict";

const Flashcard = require("../models/Flashcard");
const WordRound = require("../models/WordRound");
const wm = require("./wordMatch");
const { P, judgePractice } = require("./practicePure");

// Card practice XP (see practicePure.js for the rules). The phone plays a round made from the student's own flashcards and then claims XP:
// it sends the ids of the cards answered right on the first try. The server checks that every id is a flashcard of THIS student, a day old
// and not counted yet today, applies a human pace limit and the daily limits, and keeps one WordRound record (mode "practice"), so the
// League adds the XP up exactly like every other Word Match round, and the same claim sent twice pays once.
const { dayXpOf, fail, DAY_XP_CAP, dayStart } = wm._h;
const IDEM = /^[A-Za-z0-9_-]{8,60}$/;
const ID = /^[a-f0-9]{24}$/i;
const GAMES = ["card", "unscramble", "missing", "tf"];
const dupKey = (e) => !!e && (e.code === 11000 || String(e.message || "").includes("E11000"));
const int = (v, max) => Math.max(0, Math.min(Number.isInteger(v) ? v : 0, max));

function view(r) {
  const info = r.info && typeof r.info === "object" ? r.info : {};
  return {
    ok: true,
    result: {
      counted: r.matches | 0, xp: r.xp | 0, xpPaid: r.xpPaid | 0, skippedNew: info.skippedNew | 0, skippedUsed: info.skippedUsed | 0,
      skippedPace: info.skippedPace | 0, capBefore: Number.isFinite(info.capBefore) ? info.capBefore : P.dayCap, dayCap: P.dayCap, perXp: P.perXp,
    },
  };
}

async function claim(studentId, body) {
  const idem = body && typeof body.idem === "string" ? body.idem : "";
  const game = body && GAMES.includes(body.game) ? body.game : "card";
  const raw = body && Array.isArray(body.ids) ? body.ids : null;
  if (!IDEM.test(idem)) return fail(400, "Could not add XP. Try again.");
  if (!raw || raw.length === 0 || raw.length > P.maxIds || raw.some((x) => typeof x !== "string" || !ID.test(x))) return fail(400, "Send the cards you got right.");

  const again = await WordRound.findOne({ student: studentId, idem }).lean();
  if (again) return again.mode === "practice" ? view(again) : fail(400, "Could not add XP. Try again.");

  const now = Date.now(), start = dayStart(now);
  const ids = Array.from(new Set(raw.map((x) => x.toLowerCase())));
  const [rows, today] = await Promise.all([
    Flashcard.find({ student: studentId, _id: { $in: ids } }).select("front back createdAt").lean(),
    WordRound.find({ student: studentId, mode: "practice", finishedAt: { $gte: start } }).select("pairs xpPaid finishedAt").lean(),
  ]);
  const found = new Map(rows.map((c) => [String(c._id), c]));
  const usedToday = new Set(), last = { at: 0 };
  let practiceUsed = 0;
  for (const r of today) {
    practiceUsed += r.xpPaid | 0;
    for (const p of r.pairs || []) usedToday.add(String(p.a));
    last.at = Math.max(last.at, new Date(r.finishedAt).getTime() || 0);
  }
  const j = judgePractice({
    ids, found, usedToday, activeMs: body.activeMs, sinceLastMs: last.at ? now - last.at : Infinity, now, practiceUsed,
    dayXp: await dayXpOf(studentId, now), dayCap: DAY_XP_CAP,
  });
  let made;
  try {
    made = await WordRound.create({
      student: studentId, idem, mode: "practice", subject: "", kind: game, level: 1,
      pairs: j.countedIds.map((id, i) => ({ i, a: id, b: "", k: "p" })), startedAt: new Date(now - j.active), durationMs: Math.max(1000, Math.round(j.active)),
      status: "done", finishedAt: new Date(now), matches: j.counted, wrong: int(body.wrong, 500), maxCombo: int(body.maxCombo, 500), xp: j.xp, xpPaid: j.xpPaid, complete: false,
      info: { skippedNew: j.skippedNew, skippedUsed: j.skippedUsed, skippedPace: j.skippedPace, capBefore: j.capBefore },
    });
  } catch (e) {
    if (dupKey(e)) { const won = await WordRound.findOne({ student: studentId, idem }).lean(); if (won && won.mode === "practice") return view(won); }
    console.error("Card practice claim failed:", e && e.message);
    return fail(500, "Could not add XP.");
  }
  // two claims that arrive together could both have seen the same daily room: if the day's total went over, this claim gives back the excess
  if (made.xpPaid > 0) {
    try {
      const all = await WordRound.find({ student: studentId, mode: "practice", finishedAt: { $gte: start } }).select("xpPaid").lean();
      const sum = all.reduce((s, r) => s + (r.xpPaid | 0), 0);
      if (sum > P.dayCap) {
        const cut = Math.min(made.xpPaid, sum - P.dayCap);
        await WordRound.updateOne({ _id: made._id }, { $inc: { xpPaid: -cut } });
        made.xpPaid -= cut;
      }
    } catch (e) { console.error("Card practice settle failed:", e && e.message); }
  }
  return view(made);
}

module.exports = { claim };
