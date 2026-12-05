"use strict";

/* Recommendation feedback with time decay. One rejection never silences a suggestion: each action is worth less every day
   (half-life 21 days), and a suggestion kind is paused only when the decayed rejections add up to 2 or more (about three recent "no"s).
   Accepting or marking useful pulls the score back down. Nothing here changes a setting. */
const HALF_LIFE_DAYS = 21;
const WEIGHT = { reject: 1, dismiss: 0.5, accept: -1, useful: -0.5, modify: -0.5 };
const THRESHOLD = 2;

function decay(ageMs) { return Math.pow(0.5, Math.max(0, ageMs) / (HALF_LIFE_DAYS * 864e5)); }

// rows: [{ key, action, at }]. Returns Map(key -> score). The key of a suggestion is "<kind>:<detail>"; kinds also get their own score.
function feedbackScores(rows, now) {
  const m = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const w = WEIGHT[r && r.action];
    const at = r && r.at ? new Date(r.at).getTime() : NaN;
    if (w === undefined || !Number.isFinite(at) || at > now + 60000) continue;
    const v = w * decay(now - at);
    for (const k of new Set([r.key, String(r.key || "").split(":")[0]])) if (k) m.set(k, (m.get(k) || 0) + v);
  }
  return m;
}
const isPaused = (scores, key) => (scores.get(key) || 0) >= THRESHOLD || (scores.get(String(key).split(":")[0]) || 0) >= THRESHOLD;
// Removes suggestions the student has repeatedly said no to (the same suggestion, or the same KIND of suggestion, about three recent times).
function filterByFeedback(list, scores) {
  const shown = [], paused = [];
  for (const s of list) (isPaused(scores, s.key) ? paused : shown).push(s);
  return { shown, paused: paused.length };
}
module.exports = { feedbackScores, filterByFeedback, isPaused, decay, HALF_LIFE_DAYS, THRESHOLD, WEIGHT };
