"use strict";

/* Focus suggestion from the sessions that were really completed. Interrupted or abandoned sessions are NOT stored by StudyOS, so a
   completion rate or an "interruption pattern" cannot be measured and is never claimed. Needs 5 sessions; per subject it needs 5 for that subject.
   The suggestion is the median length rounded to 5 minutes, kept within 10 to 90, and never more than 10 minutes above what the student already does. */
const { median, clamp } = require("./features");

const round5 = (m) => Math.round(m / 5) * 5;
const MIN_SESSIONS = 5;

function lengthsFor(sessions, subject, now, days = 60) {
  return sessions.filter((s) => s.t >= now - days * 864e5 && (!subject || s.subject.toLowerCase() === subject.toLowerCase())).map((s) => s.m);
}
function focusSuggestion(sessions, now, subject) {
  const lens = lengthsFor(sessions, subject, now);
  if (lens.length < MIN_SESSIONS) return { minutes: null, basis: subject ? `Not enough ${subject} sessions yet (needs ${MIN_SESSIONS}).` : `Not enough sessions yet (needs ${MIN_SESSIONS}).`, sample: lens.length, subject: subject || "" };
  const med = median(lens), typical = clamp(round5(med), 10, 90);
  const share = Math.round((lens.filter((m) => Math.abs(m - typical) <= 5).length / lens.length) * 100);
  return { minutes: typical, sample: lens.length, subject: subject || "", median: Math.round(med), sharePct: share, basis: `${share}% of your last ${lens.length} ${subject ? subject + " " : ""}sessions were within 5 minutes of ${typical}. This is based on completed sessions only.`, shorter: typical > 25 ? clamp(round5(typical * 0.6), 10, typical - 5) : null };
}
// The most studied subject in the last 30 days gets its own suggestion when it has enough sessions.
function focusPlan(sessions, now, subjects) {
  const overall = focusSuggestion(sessions, now, "");
  const top = subjects.filter((s) => s.sessions30 >= MIN_SESSIONS).sort((a, b) => b.minutes30 - a.minutes30)[0];
  return { overall, subject: top ? focusSuggestion(sessions, now, top.name) : null };
}
module.exports = { focusSuggestion, focusPlan, MIN_SESSIONS };
