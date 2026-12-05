"use strict";

/* Memory and revision (flashcards). Everything here is an ESTIMATE made from how cards were reviewed; StudyOS cannot measure what a
   student really remembers. The card schedule itself (utils/srs.js, SM-2 style) is not changed here.
   Estimated recall of a card: R = 0.9 ^ (days since the last review / interval). The scheduler aims for about 90% recall on the due day,
   so R is 0.9 on that day, lower when the card is overdue and higher before. New cards have no estimate. */
const DAY = 864e5;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const ms = (d) => { const t = d ? new Date(d).getTime() : NaN; return Number.isFinite(t) ? t : null; };

function cleanCards(rows) {
  const out = [];
  for (const r of Array.isArray(rows) ? rows : []) {
    if (!r || !r._id) continue;
    const interval = Number(r.interval), reps = Number(r.reps), lapses = Number(r.lapses), ease = Number(r.ease);
    out.push({
      id: String(r._id), subject: String(r.subject || "").trim().slice(0, 100), ease: Number.isFinite(ease) ? clamp(ease, 1.3, 5) : 2.5,
      interval: Number.isFinite(interval) && interval >= 0 ? interval : 0, reps: Number.isFinite(reps) && reps >= 0 ? reps : 0,
      lapses: Number.isFinite(lapses) && lapses >= 0 ? lapses : 0, dueAt: ms(r.dueAt), last: ms(r.lastReviewedAt),
    });
  }
  return out;
}
const isNew = (c) => c.reps === 0 && c.lapses === 0 && c.last === null;
function recall(c, now) {
  if (isNew(c) || c.last === null) return null;
  const S = Math.max(0.5, c.interval || 0.5);
  return clamp(Math.pow(0.9, Math.max(0, now - c.last) / DAY / S), 0, 1);
}
const isDue = (c, now) => c.dueAt !== null && c.dueAt <= now;
const isDifficult = (c) => c.lapses >= 3 || (c.lapses >= 2 && c.ease <= 1.8);
const isLeech = (c) => c.lapses >= 5;

const MIN_REVIEWED = 5;       // an average recall is shown only for 5 or more reviewed cards
function analyseCards(rows, now) {
  const cards = cleanCards(rows);
  const mk = (name) => ({ name, cards: 0, due: 0, newCards: 0, reviewed: 0, difficult: 0, leeches: 0, _r: 0, avgRecall: null });
  const all = mk(""), by = new Map();
  for (const c of cards) {
    const k = c.subject.toLowerCase(), o = by.get(k) || (by.set(k, mk(c.subject || "No subject")), by.get(k));
    for (const t of [all, o]) {
      t.cards += 1;
      if (isNew(c)) t.newCards += 1;
      if (isDue(c, now)) t.due += 1;
      if (isDifficult(c)) t.difficult += 1;
      if (isLeech(c)) t.leeches += 1;
      const r = recall(c, now);
      if (r !== null) { t.reviewed += 1; t._r += r; }
    }
  }
  const fin = (t) => { t.avgRecall = t.reviewed >= MIN_REVIEWED ? Math.round((t._r / t.reviewed) * 100) / 100 : null; delete t._r; return t; };
  fin(all);
  const subjects = [...by.entries()].map(([key, o]) => ({ key, ...fin(o) })).sort((a, b) => b.due - a.due || b.cards - a.cards);
  return { overall: all, subjects, by: new Map(subjects.map((s) => [s.key, s])), basis: "estimate", note: "Recall values are estimates from your review history, not a measurement of what you remember." };
}

// Which cards to review first. Returns ids only (the card text stays in the flashcards screen).
function revisionQueue(rows, now, { subject = "", filter = "due", limit = 30 } = {}) {
  const sub = String(subject || "").toLowerCase();
  const list = cleanCards(rows).filter((c) => (!sub || c.subject.toLowerCase() === sub) && (filter === "difficult" ? isDifficult(c) : isDue(c, now)));
  const score = (c) => {
    const r = recall(c, now), over = c.dueAt !== null ? Math.max(0, (now - c.dueAt) / DAY) : 0;
    return (isDue(c, now) ? 1 : 0) + Math.min(2, over / Math.max(1, c.interval || 1)) + 0.25 * Math.min(c.lapses, 6) + (r === null ? 0.3 : 1 - r);
  };
  return list.map((c) => ({ id: c.id, subject: c.subject, score: Math.round(score(c) * 100) / 100 })).sort((a, b) => b.score - a.score).slice(0, clamp(Math.floor(limit) || 30, 1, 100));
}

// Personal review interval: from recorded reviews (FLASHCARD_REVIEWED events with meta {grade, interval, overdue}). Only cards that were
// reviewed on or after their due day count. If the student remembers clearly less (or more) than the 90% the schedule aims for, a
// multiplier is SUGGESTED (0.7 to 1.3). It is never applied silently, and it needs 40 such reviews.
function intervalModifier(events) {
  const r = (Array.isArray(events) ? events : []).filter((e) => e && e.type === "FLASHCARD_REVIEWED" && e.meta && Number(e.meta.interval) >= 1 && Number(e.meta.overdue) >= 0 && [0, 1, 2, 3].includes(e.meta.grade));
  if (r.length < 40) return { multiplier: null, sample: r.length, note: `Needs 40 recorded reviews of cards past their first interval (${r.length} so far).` };
  const p = clamp(r.filter((e) => e.meta.grade >= 1).length / r.length, 0.5, 0.99);
  const k = clamp(Math.round((Math.log(0.9) / Math.log(p)) * 100) / 100, 0.7, 1.3);
  if (Math.abs(k - 1) < 0.1) return { multiplier: null, sample: r.length, observedRecall: Math.round(p * 100), note: "Your recall matches what the schedule expects. No change suggested." };
  return { multiplier: k, sample: r.length, observedRecall: Math.round(p * 100), note: `You recalled ${Math.round(p * 100)}% of reviewed cards when they were due (the schedule aims for 90%). A multiplier of ${k} on intervals is suggested; it is not applied automatically.` };
}
module.exports = { cleanCards, recall, isDue, isDifficult, isLeech, isNew, analyseCards, revisionQueue, intervalModifier, MIN_REVIEWED };
