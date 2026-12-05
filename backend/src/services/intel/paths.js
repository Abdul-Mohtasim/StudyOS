"use strict";

/* Learning path for one subject: an ordered, editable list of steps that point at real StudyOS screens. It is a PROPOSAL.
   The student can skip a step (a skip is remembered with the normal feedback decay) or ask for a new path; nothing is saved by the server. */
function buildPath({ subject, notes = [], card = null, tasks = [], exam = null, skipped = new Set() }) {
  const sub = String(subject || "").trim().slice(0, 100);
  if (!sub) return null;
  const steps = [];
  const add = (id, title, minutes, module, action, why) => { const key = `path:${sub.toLowerCase()}:${id}`; if (!skipped.has(key)) steps.push({ key, id, title, minutes, module, action, why }); };
  const nn = notes.slice(0, 2);
  if (nn.length) add("notes", `Read your notes: ${nn.map((n) => `"${n.title}"`).join(", ")}`, 10, "Notes", { type: "open_screen", params: { screen: "Notes", subject: sub } }, "Notes you wrote for this subject.");
  else add("notes", "Write 3 to 5 lines in your own words about the main idea", 10, "Notes", { type: "open_screen", params: { screen: "Notes", subject: sub } }, "No notes for this subject yet.");
  if (card && card.due > 0) add("cards", `Review ${card.due} due flashcard${card.due === 1 ? "" : "s"}`, Math.max(5, Math.min(20, Math.ceil(card.due / 4))), "Flashcards", { type: "open_flashcards", params: { subject: sub, filter: "due" } }, "Cards whose review date has come.");
  for (const t of tasks.slice(0, 2)) add(`task:${t.id}`, `Practice: ${t.title}`, t.minutes, "Tasks", { type: "start_focus", params: { subject: sub, minutes: Math.max(5, Math.min(120, t.minutes)), taskId: t.id } }, t.estMinutes && t.estMinutes !== t.minutes ? `Your estimate was ${t.estMinutes} min; your history suggests ${t.minutes}.` : "An open task for this subject.");
  if (card && card.cards >= 8) add("check", "Short knowledge check: answer 10 cards without peeking", 8, "Flashcards", { type: "open_flashcards", params: { subject: sub, filter: "due" } }, "Testing yourself is the quickest way to find what is still shaky.");
  else add("check", "Explain the topic out loud for 3 minutes, then note what you missed", 5, "Notes", { type: "open_screen", params: { screen: "Notes", subject: sub } }, "A quick self-check.");
  if (card && card.difficult > 0) add("difficult", `Revisit ${card.difficult} difficult card${card.difficult === 1 ? "" : "s"}`, 10, "Flashcards", { type: "open_flashcards", params: { subject: sub, filter: "difficult" } }, "Cards you forgot several times.");
  return { subject: sub, examInDays: exam ? exam.daysLeft : null, steps, totalMinutes: steps.reduce((a, s) => a + s.minutes, 0), editable: true, basis: "plan" };
}
module.exports = { buildPath };
