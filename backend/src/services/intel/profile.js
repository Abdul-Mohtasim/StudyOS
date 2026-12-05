"use strict";

/* The Student Learning Profile: one explainable summary built only from the student's own records. Every field says where it came from
   (provenance) and how sure it is. Nothing is invented: a field without enough data is null with a reason. */
const VERSION = "profile-1";
function buildProfile(a, extra = {}) {
  const f = a.f, q = f.quality, lvl = q.level;
  const conf = (ok) => (!ok ? "none" : lvl === "good" ? "medium" : "low");
  const win = a.plan && a.plan.basis === "learned" ? a.plan.window : null;
  const typ = a.focus && a.focus.overall && a.focus.overall.minutes ? a.focus.overall : null;
  return {
    version: VERSION, calculatedAt: new Date(f.now).toISOString(), quality: q,
    history: { activeDays30: q.activeDays30, sessions60: q.sessions60, notes: extra.notes || 0, flashcards: (a.cards && a.cards.overall.cards) || 0, scores: (a.grades && a.grades.count) || 0, windows: ["7 days", "14 days", "30 days", "60 days"] },
    consistency: lvl === "none" ? null : { activeDays30: q.activeDays30, daysOf7: f.last7.days, streak: f.streak, confidence: conf(true) },
    focus: typ ? { typicalSessionMinutes: typ.minutes, sample: typ.sample, confidence: conf(true) } : null,
    usualStudyWindow: win ? { label: win, confidence: conf(true) } : null,
    workload: { typicalActiveDayMinutes: f.typicalDayMinutes, capacityMinutes: a.cap.minutes, capacityBasis: a.cap.basis },
    subjects: a.subs.slice(0, 6).map((s) => ({ name: s.name, minutes30: s.minutes30, share7: s.share7, trend: s.trend })),
    revision: a.cards && a.cards.overall.cards ? { cards: a.cards.overall.cards, due: a.cards.overall.due, difficult: a.cards.overall.difficult, estimatedRecall: a.cards.overall.avgRecall, basis: "estimate" } : null,
    assessments: a.grades && a.grades.count ? { count: a.grades.count, subjects: a.grades.subjects.slice(0, 6).map((g) => ({ name: g.name, n: g.n, avgLast: g.avgLast, direction: g.direction })) } : null,
    preferences: { personalize: extra.personalize !== false, ai: !!extra.ai, reminders: !!extra.reminders },
    provenance: [
      { field: "consistency", source: "focus sessions and finished tasks", window: "30 days" }, { field: "focus", source: "completed focus sessions", window: "60 days" },
      { field: "usualStudyWindow", source: "start hour of focus sessions", window: "60 days" }, { field: "subjects", source: "focus sessions with a subject, tasks", window: "7 and 30 days" },
      { field: "revision", source: "flashcard schedule fields (ease, interval, repetitions, lapses, dates)", window: "all cards" }, { field: "assessments", source: "recorded scores", window: "all scores" },
    ],
  };
}
module.exports = { buildProfile, VERSION };
