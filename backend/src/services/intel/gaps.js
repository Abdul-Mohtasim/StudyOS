"use strict";

/* Knowledge gaps: where extra revision may help. A subject is flagged only when TWO different kinds of evidence agree
   (little study time, scores, flashcards, an exam soon with little revision). One kind of evidence is only a "watch" note, and a single
   low score proves nothing. These are suggestions about attention, never statements about ability. */
function detectGaps({ f, gradeBy, cardBy, exams = [], openBySubject = new Map() }) {
  const names = new Map(), add = (n) => { const s = String(n || "").trim(); if (s && !names.has(s.toLowerCase())) names.set(s.toLowerCase(), s); };
  f.subjects.forEach((s) => add(s.name)); (gradeBy ? [...gradeBy.values()] : []).forEach((g) => add(g.name)); (cardBy ? [...cardBy.values()] : []).forEach((c) => add(c.name)); exams.forEach((e) => add(e.subject));
  const needs = [], watch = [], insufficient = [];
  for (const [key, name] of names) {
    const sf = f.subjects.find((s) => s.name.toLowerCase() === key), g = gradeBy && gradeBy.get(key), c = cardBy && cardBy.get(key), ex = exams.find((e) => e.key === key && e.days >= 0);
    const open = (sf && sf.open) || openBySubject.get(key) || 0, min30 = sf ? sf.min30 : 0;
    const signals = [], evidence = [];
    if ((open > 0 || (ex && ex.days <= 21)) && (!sf || sf.last === null || sf.last >= 10) && min30 < 30) { signals.push("attention"); evidence.push(sf && sf.last !== null ? `Last studied ${sf.last} days ago` : "No focus time recorded for it in the last 60 days"); }
    if (g && g.n >= 2 && g.avgLast < 60) { signals.push("grades"); evidence.push(`Your last ${Math.min(g.n, 5)} scores average ${g.avgLast}%`); }
    else if (g && g.direction === "declining") { signals.push("grades"); evidence.push(`Scores moved ${g.change} points over ${g.spanDays} days (${g.n} scores)`); }
    if (c && ((c.reviewed >= 5 && c.avgRecall !== null && c.avgRecall < 0.7) || c.difficult >= 3)) { signals.push("flashcards"); evidence.push(c.difficult >= 3 ? `${c.difficult} flashcards were forgotten several times` : `Estimated recall of reviewed cards is about ${Math.round(c.avgRecall * 100)}%`); }
    if (ex && ex.days <= 21 && min30 < 30) { signals.push("exam"); evidence.push(`Exam in ${ex.days} day${ex.days === 1 ? "" : "s"} with ${min30} min of study in 30 days`); }
    if (signals.length >= 2) needs.push({ subject: name, level: "needs_revision", signals, evidence, confidence: signals.length >= 3 || (g && g.n >= 3) ? "medium" : "low", difficultCards: c ? c.difficult : 0, dueCards: c ? c.due : 0 });
    else if (signals.length === 1) watch.push({ subject: name, level: "watch", signals, evidence, confidence: "low", difficultCards: c ? c.difficult : 0, dueCards: c ? c.due : 0 });
    else if ((open > 0 || ex) && !g && !(c && c.reviewed) && min30 < 15) insufficient.push({ subject: name, level: "insufficient_evidence", evidence: ["No scores, reviewed flashcards or much study time recorded for it yet"] });
  }
  const o = (a, b) => b.signals.length - a.signals.length || a.subject.localeCompare(b.subject);
  return { needs: needs.sort(o).slice(0, 4), watch: watch.sort(o).slice(0, 4), insufficient: insufficient.slice(0, 4), basis: "estimate", note: "Suggestions about where to look next. They say nothing about ability." };
}
module.exports = { detectGaps };
