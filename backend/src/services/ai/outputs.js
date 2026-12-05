"use strict";

/* Checks everything the language model sends back before the app shows it. Anything odd is refused (never "fixed" silently).
   Output is plain text only: tags are stripped, lengths are capped, and answers that look like a leaked prompt or secret are rejected. */
const LEAK = /(system prompt|these instructions|my instructions are|api[_ -]?key|bearer\s+[a-z0-9._\-]{10,}|sk-[a-z0-9]{16,}|AI_API_KEY|mongodb(\+srv)?:\/\/)/i;
const plain = (s, max) => String(s == null ? "" : s).replace(/<[^>]*>/g, "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max);
function json(raw) {
  const m = String(raw).match(/```(?:json)?\s*([\s\S]*?)```/i), s = (m ? m[1] : String(raw)).trim(), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try { return JSON.parse(s.slice(a, b + 1)); } catch (_) { return null; }
}
function parseOutput(mode, raw) {
  const text = String(raw || "");
  if (!text.trim()) return { ok: false, reason: "empty" };
  if (LEAK.test(text)) return { ok: false, reason: "unsafe" };
  if (["ask", "explain_insight", "summarize_note"].includes(mode)) { const t = plain(text, 2000); return t.length >= 2 ? { ok: true, data: { text: t } } : { ok: false, reason: "empty" }; }
  const j = json(text);
  if (!j || typeof j !== "object") return { ok: false, reason: "not_json" };
  if (mode === "flashcards") {
    const cards = (Array.isArray(j.cards) ? j.cards : []).filter((c) => c && typeof c.front === "string" && typeof c.back === "string").map((c) => ({ front: plain(c.front, 200), back: plain(c.back, 500) })).filter((c) => c.front && c.back).slice(0, 8);
    return cards.length ? { ok: true, data: { cards } } : { ok: false, reason: "no_cards" };
  }
  if (mode === "questions") {
    const questions = (Array.isArray(j.questions) ? j.questions : []).filter((c) => c && typeof c.q === "string" && typeof c.a === "string").map((c) => ({ q: plain(c.q, 300), a: plain(c.a, 400) })).filter((c) => c.q && c.a).slice(0, 6);
    return questions.length ? { ok: true, data: { questions } } : { ok: false, reason: "no_questions" };
  }
  if (mode === "breakdown") {
    const steps = (Array.isArray(j.steps) ? j.steps : []).filter((c) => c && typeof c.title === "string").map((c) => ({ title: plain(c.title, 140), minutes: Math.max(5, Math.min(120, Math.round(Number(c.minutes)) || 15)) })).filter((c) => c.title).slice(0, 7);
    return steps.length >= 2 ? { ok: true, data: { steps } } : { ok: false, reason: "no_steps" };
  }
  return { ok: false, reason: "mode" };
}
module.exports = { parseOutput, plain, LEAK };
