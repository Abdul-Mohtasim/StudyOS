"use strict";

/* The one recommendation engine. Every module (tasks, subjects, flashcards, exams, knowledge gaps, focus, plan) produces CANDIDATES in the
   same versioned shape; this file ranks, de-duplicates and limits them.
   priority = 100 x (0.30 urgency + 0.20 relevance + 0.15 exam closeness + 0.10 subject attention + 0.10 time fit + 0.15 confidence),
   then lowered by up to 30% for earlier "no" feedback. Rules that always win over the score:
     - tier 0 (verified deadlines: overdue, due today or tomorrow, an exam within 3 days) is always listed before estimates,
       so a low-confidence estimate can never push a real deadline down;
     - a dismissed suggestion is hidden for 3 days (12 hours for tier 0), an accepted one for 12 hours;
     - estimates under 35% confidence are not shown; at most 6 are shown; the same key is shown once.
   basis says what the student is looking at: "fact" (counted from their records), "estimate" (statistics or rules on little data) or "llm" (not used here). */
const crypto = require("crypto");
const { addDays, clamp } = require("./features");
const { feedbackScores } = require("./feedback");

const V = 1, MAX = 6, MIN_CONF = 0.35;
const rid = (key, today) => `r_${crypto.createHash("sha1").update(`${key}|${today}`).digest("hex").slice(0, 12)}`;
const label = (c) => (c >= 0.8 ? "high" : c >= 0.55 ? "medium" : "low");
const endOfDay = (today, tz) => new Date(Date.parse(`${addDays(today, 1)}T00:00:00Z`) + (Number(tz) || 0) * 60000).toISOString();

function mk(key, type, o) {
  return { v: V, key, kind: type, type, title: o.title, body: o.body || "", why: o.why || "", evidence: o.evidence || [], basis: o.basis || "estimate", conf: o.conf, action: o.action || null, minutes: o.minutes || null, task: o.task, move: o.move, tier: o.tier === undefined ? 1 : o.tier, fac: { u: o.u, r: o.r, e: o.e || 0, a: o.a || 0 } };
}

// Turns the suggestions of services/intel (tasks, subject balance, exams, focus) into candidates with a prepared action.
function fromLegacy(list, a) {
  const out = [];
  const exReady = new Map((a.readiness || []).map((r) => [r.subject.toLowerCase(), r]));
  for (const r of list) {
    const sub = r.key.includes(":") ? r.key.slice(r.key.indexOf(":") + 1) : "";
    if (r.kind === "first_task") out.push(mk(r.key, r.kind, { ...r, evidence: [r.why], basis: "fact", conf: 0.95, u: (a.ranked[0].score || 50) / 100, r: 0.95, e: 0, tier: a.ranked[0].dueIn !== null && a.ranked[0].dueIn <= 1 ? 0 : 1, minutes: r.task.minutes, action: { type: "start_focus", params: { subject: r.task.subject || "", minutes: clamp(r.task.minutes, 5, 180), taskId: r.task.id } } }));
    else if (r.kind === "overdue") out.push(mk(r.key, r.kind, { ...r, evidence: [r.why], basis: "fact", conf: 0.98, u: 1, r: 0.9, tier: 0, action: { type: "open_screen", params: { screen: "Tasks" } } }));
    else if (r.kind === "due_soon") out.push(mk(r.key, r.kind, { ...r, evidence: [r.why], basis: "fact", conf: 0.98, u: 0.85, r: 0.85, tier: 0, action: { type: "open_screen", params: { screen: "Tasks" } } }));
    else if (r.kind === "overload") out.push(mk(r.key, r.kind, { ...r, evidence: [r.why], basis: "fact", conf: 0.85, u: 0.75, r: 0.8, action: r.move ? { type: "reschedule_task", params: { taskId: r.move.taskId, from: r.move.from, to: r.move.to } } : { type: "open_screen", params: { screen: "Tasks" } } }));
    else if (r.kind === "subject_gap") out.push(mk(r.key, r.kind, { ...r, evidence: [r.body.split(". ")[0]], basis: "estimate", conf: 0.6, u: 0.5, r: 0.7, a: 1, minutes: 25, action: { type: "start_focus", params: { subject: sub, minutes: 25 } } }));
    else if (r.kind === "exam_prep") {
      const subject = sub, rd = exReady.get(subject), days = (a.examPlans.find((x) => x.subject.toLowerCase() === subject) || {}).daysLeft;
      out.push(mk(r.key, r.kind, { ...r, evidence: [r.why, ...(rd && rd.readiness !== null ? [`Readiness estimate ${rd.readiness}% (${rd.confidence} confidence)`] : [])], basis: "estimate", conf: rd && rd.readiness !== null ? (rd.confidence === "medium" ? 0.7 : 0.55) : 0.6, u: days <= 3 ? 0.95 : days <= 7 ? 0.75 : 0.55, r: 0.85, e: days <= 14 ? (15 - days) / 15 : 0, a: 0.5, tier: days <= 3 ? 0 : 1, action: { type: "open_screen", params: { screen: "Exam mode", subject: r.title.split(" exam")[0] } } }));
    } else if (r.kind === "focus") out.push(mk(r.key, r.kind, { ...r, evidence: [r.body], basis: "estimate", conf: 0.5, u: 0.3, r: 0.5, minutes: r.minutes, action: { type: "start_focus", params: { subject: sub === "all" ? "" : sub, minutes: clamp(r.minutes, 5, 180) } } }));
  }
  return out;
}

// New candidates: flashcards, knowledge gaps, coming back after a break, today's plan.
function fresh(a) {
  const out = [], f = a.f, c = a.cards && a.cards.overall;
  if (c && c.due >= 5) {
    const top = a.cards.subjects.find((s) => s.due > 0 && s.key !== "");
    out.push(mk(`cards_due:${f.today}`, "cards_due", { title: `${c.due} flashcards are due`, body: `${top && top.due >= c.due * 0.5 ? `Most are in ${top.name}. ` : ""}About ${Math.max(3, Math.ceil(c.due / 4))} minutes clears the queue.`, why: "Counted from the review dates of your flashcards.", evidence: [`${c.due} of ${c.cards} cards are due now`], basis: "fact", conf: 0.9, u: c.due >= 20 ? 0.65 : 0.45, r: 0.7, a: 0.3, minutes: Math.max(3, Math.ceil(c.due / 4)), action: { type: "open_flashcards", params: { subject: top && top.due >= c.due * 0.5 ? top.name : "", filter: "due" } } }));
  }
  if (c && c.difficult >= 3) out.push(mk(`difficult_cards:${Math.floor(Date.parse(`${f.today}T00:00:00Z`) / 864e5 / 7)}`, "difficult_cards", { title: `Review your ${c.difficult} difficult flashcards`, body: "These cards were forgotten several times. A short, focused pass usually helps most.", why: "Cards with 3 or more lapses, or 2 lapses and a low ease value.", evidence: [`${c.difficult} cards flagged`], basis: "fact", conf: 0.8, u: 0.4, r: 0.65, a: 0.4, minutes: 10, action: { type: "open_flashcards", params: { subject: "", filter: "difficult" } } }));
  for (const g of ((a.knowledge && a.knowledge.needs) || []).slice(0, 2)) out.push(mk(`gap:${g.subject.toLowerCase()}`, "knowledge_gap", { title: `${g.subject} could use some revision`, body: `${g.evidence.join(". ")}. A 25 minute session is suggested.`, why: "Two or more kinds of your own records point the same way. It is a suggestion, not a verdict.", evidence: g.evidence, basis: "estimate", conf: g.confidence === "medium" ? 0.65 : 0.45, u: 0.5, r: 0.75, a: 1, minutes: 25, action: { type: "start_focus", params: { subject: g.subject, minutes: 25 } } }));
  if (f.hadHistory && f.idleDays !== null && f.idleDays >= 5) out.push(mk(`comeback:${f.today}`, "comeback", { title: "Welcome back. Start small", body: `It has been ${f.idleDays} days. Ten calm minutes is enough to get going again.`, why: "Counted from your last study day.", evidence: [`${f.idleDays} days since your last study activity`], basis: "fact", conf: 0.9, u: 0.4, r: 0.6, minutes: 10, action: { type: "start_focus", params: { subject: "", minutes: 10 } } }));
  if (a.plan && a.plan.blocks && a.plan.blocks.length >= 2) out.push(mk(`plan:${a.plan.day}`, "plan_today", { title: `Your plan for ${a.plan.day === f.today ? "today" : "tomorrow"} is ready`, body: `${a.plan.blocks.length} blocks, about ${a.plan.plannedMinutes} minutes, inside ${a.plan.window}. Nothing is saved until you accept it.`, why: "Built from your ranked tasks, your usual hours and your daily capacity.", evidence: [`${a.plan.plannedMinutes} min planned of ${a.plan.capacityMinutes} min capacity`], basis: "estimate", conf: a.plan.basis === "learned" ? 0.7 : 0.5, u: 0.35, r: 0.6, minutes: a.plan.plannedMinutes, action: { type: "preview_plan", params: { day: a.plan.day } } }));
  return out;
}

const stable = (k) => String(k).replace(/:\d{4}-\d{2}-\d{2}(:\d+)?$/, "");
function rank(cands, { rows = [], now, today, tz = 0, capLeft = 120 }) {
  const scores = feedbackScores(rows, now), cool = new Map();
  for (const r of rows) {
    const at = r && r.at ? new Date(r.at).getTime() : NaN;
    if (!Number.isFinite(at)) continue;
    const k = stable(r.key), tier0 = /^(overdue|due_soon)/.test(k);
    const hold = r.action === "reject" || r.action === "dismiss" ? (tier0 ? 12 : 72) * 3600e3 : r.action === "accept" ? 12 * 3600e3 : 0;
    if (hold && at + hold > now) cool.set(k, Math.max(cool.get(k) || 0, at + hold));
  }
  const seen = new Set(), sup = { duplicate: 0, feedback: 0, cooldown: 0, lowConfidence: 0 }, keep = [];
  for (const c of cands) {
    if (seen.has(c.key)) { sup.duplicate += 1; continue; }
    seen.add(c.key);
    if (cool.has(stable(c.key))) { sup.cooldown += 1; continue; }
    const sc = scores.get(c.key) || 0, kindSc = scores.get(c.kind) || 0;
    if (sc >= 2 || kindSc >= 2) { sup.feedback += 1; continue; }
    if (c.tier !== 0 && c.conf < MIN_CONF) { sup.lowConfidence += 1; continue; }
    const fit = c.minutes ? (c.minutes <= capLeft ? 1 : 0.5) : 0.8;
    const raw = 100 * (0.3 * c.fac.u + 0.2 * c.fac.r + 0.15 * c.fac.e + 0.1 * c.fac.a + 0.1 * fit + 0.15 * c.conf);
    const pri = Math.round(clamp(raw * (1 - 0.15 * clamp(Math.max(sc, kindSc), 0, 2)), 0, 100));
    keep.push({ ...c, priority: pri });
  }
  keep.sort((x, y) => x.tier - y.tier || y.priority - x.priority || x.key.localeCompare(y.key));
  const shown = keep.slice(0, MAX).map((c) => {
    const { fac, conf, tier, ...rest } = c;
    return { ...rest, id: rid(c.key, today), confidence: Math.round(conf * 100) / 100, confidenceLabel: label(conf), tier, expiresAt: endOfDay(today, tz) };
  });
  return { list: shown, suppressed: { ...sup, overLimit: Math.max(0, keep.length - MAX) } };
}

function recommend(a, legacy, rows, now) {
  const cands = [...fromLegacy(legacy, a), ...fresh(a)];
  const capLeft = Math.max(0, a.cap.minutes - (a.f.dailyMinutes.get(a.f.today) || 0));
  return rank(cands, { rows, now, today: a.f.today, tz: a.tz, capLeft });
}
module.exports = { recommend, rank, fromLegacy, fresh, rid, stable, V, MAX, MIN_CONF };
