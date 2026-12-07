"use strict";

// Card practice XP: a small, capped reward for practising with the student's OWN saved flashcards.
// The words of these rounds come from the phone, so the server cannot judge the round itself. What it CAN check is the cards:
// each card id must be a real flashcard of this student, old enough, and not already counted today. On top of that, a human pace limit,
// 1 XP for every 3 cards (at most 5 XP in one claim), and a daily limit for card practice. This file has no database, so it can be tested alone.
const P = {
  perXp: 3,                       // 3 different cards = 1 XP
  maxPerClaim: 5,                 // XP in one round
  dayCap: 10,                     // XP a day from card practice (on top of the shared Word Match limit)
  minAgeMs: 24 * 3600 * 1000,     // a card must be a day old (cards made just now cannot be used to farm XP)
  pace: 1500,                     // the fastest believable time per right answer, in ms
  maxIds: 40,
  maxActiveMs: 30 * 60 * 1000,
};
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// found: Map(card id -> { front, back, createdAt }) of this student's cards. usedToday: Set of card ids already counted today.
// sinceLastMs: time since this student's last claim today (Infinity if none); a round cannot have lasted longer than that.
function judgePractice({ ids, found, usedToday, activeMs, sinceLastMs, now, practiceUsed, dayXp, dayCap }) {
  const seen = new Set(), valid = [];
  let skippedNew = 0, skippedUsed = 0;
  for (const id of ids) {
    if (seen.has(id)) continue;
    seen.add(id);
    const c = found.get(id);
    if (!c) continue;                                                            // not this student's card (or deleted): ignored
    if (usedToday.has(id)) { skippedUsed++; continue; }
    const made = new Date(c.createdAt).getTime();
    if (!Number.isFinite(made) || now - made < P.minAgeMs) { skippedNew++; continue; }
    const f = String(c.front || "").trim().toLowerCase(), k = String(c.back || "").trim().toLowerCase();
    if (!f || k.length < 3 || f === k) continue;                                // a card with nothing to learn does not count
    valid.push(id);
  }
  const active = clamp(Number(activeMs) || 0, 0, Math.min(P.maxActiveMs, (Number.isFinite(sinceLastMs) ? sinceLastMs : Infinity) + 2000));
  const allowed = Math.floor(active / P.pace) + 1;
  const counted = Math.min(valid.length, allowed);
  const capBefore = Math.max(0, P.dayCap - (practiceUsed || 0));
  const xp = Math.min(Math.floor(counted / P.perXp), P.maxPerClaim, capBefore);
  const xpPaid = Math.max(0, Math.min(xp, (dayCap || 0) - (dayXp || 0)));
  return { counted, countedIds: valid.slice(0, counted), skippedNew, skippedUsed, skippedPace: valid.length - counted, capBefore, xp, xpPaid, active };
}
module.exports = { P, judgePractice };
