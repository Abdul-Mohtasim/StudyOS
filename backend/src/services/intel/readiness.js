"use strict";

/* Exam readiness: an ESTIMATE of how much of the known preparation is done. It is not a predicted mark and never promises a result.
   Components (weight): workload done (.45) = minutes studied in 30 days / (those + open task minutes + 1 minute per due card);
   memory (.25) = estimated recall of reviewed cards (needs 5); assessments (.15) = average of the last scores (needs 2);
   time (.15) = days left times about half of the usual study day, compared with the work left. Missing components are left out and the
   rest are re-weighted. With fewer than 2 components no number is shown. Confidence is never above "medium". */
const { clamp } = require("./features");
const round5 = (m) => Math.round(m / 5) * 5;

function examReadiness({ f, exams, cardBy, gradeBy, capacity, notesBy = new Map(), openTasks = f.openTasks }) {
  const out = [];
  for (const e of exams.filter((x) => x.days >= 0).sort((a, b) => a.days - b.days).slice(0, 6)) {
    const sf = f.subjects.find((s) => s.name.toLowerCase() === e.key), c = cardBy && cardBy.get(e.key), g = gradeBy && gradeBy.get(e.key);
    const min30 = sf ? sf.min30 : 0, tasks = openTasks.filter((t) => t.subject.toLowerCase() === e.key), openMin = tasks.reduce((a, t) => a + t.duration, 0);
    const dueCards = c ? c.due : 0, remaining = openMin + dueCards;
    const comps = [];
    if (min30 + remaining > 0) comps.push({ key: "workload", label: "Work done", weight: 0.45, value: min30 / (min30 + remaining), detail: `${min30} min studied in 30 days, about ${remaining} min of known work left` });
    if (c && c.reviewed >= 5 && c.avgRecall !== null) comps.push({ key: "memory", label: "Flashcard memory (estimate)", weight: 0.25, value: c.avgRecall, detail: `Estimated recall of ${c.reviewed} reviewed cards` });
    if (g && g.n >= 2) comps.push({ key: "assessments", label: "Recent scores", weight: 0.15, value: clamp(g.avgLast / 100, 0, 1), detail: `Average of your last ${Math.min(g.n, 5)} scores` });
    const perDay = Math.max(10, Math.round((capacity.minutes || 60) * 0.5));
    comps.push({ key: "time", label: "Time left", weight: 0.15, value: remaining > 0 ? Math.min(1, (e.days * perDay) / remaining) : 1, detail: `${e.days} day${e.days === 1 ? "" : "s"} x about ${perDay} min for ${e.subject}` });
    const used = comps;
    const wsum = used.reduce((a, x) => a + x.weight, 0);
    const enough = comps.length >= 2 && (min30 + remaining > 0 || comps.length >= 3);
    const readiness = enough ? Math.round((used.reduce((a, x) => a + x.weight * x.value, 0) / wsum) * 100) : null;
    const perDayNeeded = remaining / Math.max(1, e.days);
    const status = readiness === null ? "unknown" : perDayNeeded > perDay ? "tight" : readiness >= 65 ? "on_track" : "building";
    const confidence = readiness === null ? "none" : comps.length >= 3 && f.quality.level !== "low" ? "medium" : "low";
    const seq = [];
    if (c && c.difficult) seq.push(`Review your ${c.difficult} difficult flashcard${c.difficult === 1 ? "" : "s"} first`);
    if (dueCards) seq.push(`Clear ${dueCards} due flashcard${dueCards === 1 ? "" : "s"}`);
    for (const t of tasks.sort((a, b) => (a.due || "9999").localeCompare(b.due || "9999")).slice(0, 3)) seq.push(`Finish "${t.title}" (${t.duration} min)`);
    if (notesBy.get(e.key)) seq.push(`Read your ${notesBy.get(e.key)} note${notesBy.get(e.key) === 1 ? "" : "s"} for ${e.subject}`);
    seq.push("The day before: a short self-test on the hardest cards");
    out.push({
      subject: e.subject, date: e.date, daysLeft: e.days, readiness, confidence, status, basis: "estimate", remainingMinutes: remaining,
      dailyMinutes: remaining > 0 ? clamp(round5(remaining / Math.max(1, e.days)), 15, 120) : 20,
      components: comps.map((x) => ({ key: x.key, label: x.label, weight: x.weight, value: Math.round(x.value * 100), detail: x.detail })), sequence: seq.slice(0, 6),
      explanation: readiness === null ? "Not enough recorded work for this subject to estimate readiness." : `An estimate of how much of the known preparation is done, from ${comps.length} measured part${comps.length === 1 ? "" : "s"}. It is not a prediction of your mark.`,
    });
  }
  return out;
}
module.exports = { examReadiness };
