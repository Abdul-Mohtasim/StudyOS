"use strict";

/* Language-model provider abstraction. The only provider implemented is the OpenAI-compatible chat API (OpenAI and many others speak it).
   Configure it with environment variables ONLY (never in app code):
     AI_PROVIDER=openai        AI_API_KEY=...        AI_MODEL=...
     AI_BASE_URL=https://api.openai.com/v1   (optional)   AI_TIMEOUT_MS=15000 (optional)   AI_MAX_OUTPUT_TOKENS=700 (optional)
   With no configuration this returns { configured: false } and every other StudyOS feature keeps working. Errors never contain the key. */
function config(env = process.env) {
  const name = String(env.AI_PROVIDER || "").trim().toLowerCase();
  if (!name || name === "none") return { configured: false, reason: "No AI provider is configured on the server." };
  if (name !== "openai") return { configured: false, reason: "That AI provider is not supported." };
  const key = String(env.AI_API_KEY || "").trim(), model = String(env.AI_MODEL || "").trim();
  if (!key || !model) return { configured: false, reason: "The AI provider is missing its key or model name." };
  const base = String(env.AI_BASE_URL || "https://api.openai.com/v1").trim().replace(/\/+$/, "");
  if (!/^https:\/\//i.test(base) && !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(base)) return { configured: false, reason: "The AI base URL must use https." };
  return { configured: true, name, base, model, key, timeoutMs: Math.min(60000, Math.max(2000, Number(env.AI_TIMEOUT_MS) || 15000)), maxOut: Math.min(1500, Math.max(100, Number(env.AI_MAX_OUTPUT_TOKENS) || 700)) };
}
class AiError extends Error { constructor(code, message) { super(message); this.code = code; } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Returns { text, tokens }. Retries once on a network error, timeout, 429 or 5xx. Throws AiError with a safe message.
async function complete({ system, user, maxTokens }, cfg = config(), fetchImpl = globalThis.fetch) {
  if (!cfg.configured) throw new AiError("unavailable", cfg.reason || "No AI provider.");
  if (typeof fetchImpl !== "function") throw new AiError("unavailable", "This server cannot make AI requests.");
  let last = null;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), cfg.timeoutMs);
    try {
      const res = await fetchImpl(`${cfg.base}/chat/completions`, {
        method: "POST", signal: ctl.signal, headers: { "content-type": "application/json", authorization: `Bearer ${cfg.key}` },
        body: JSON.stringify({ model: cfg.model, temperature: 0.3, max_tokens: Math.min(maxTokens || cfg.maxOut, cfg.maxOut), messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      });
      if (res.status === 429 || res.status >= 500) { last = new AiError("busy", "The AI service is busy."); }
      else if (!res.ok) throw new AiError("rejected", "The AI service refused the request.");
      else {
        const data = await res.json();
        const text = data && data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content;
        if (typeof text !== "string" || !text.trim()) throw new AiError("bad_response", "The AI service sent an empty answer.");
        return { text, tokens: Number(data.usage && data.usage.total_tokens) || Math.ceil((system.length + user.length + text.length) / 4) };
      }
    } catch (e) {
      if (e instanceof AiError) { if (e.code === "rejected" || e.code === "bad_response") throw e; last = e; }
      else last = new AiError(e && e.name === "AbortError" ? "timeout" : "network", e && e.name === "AbortError" ? "The AI service took too long." : "Could not reach the AI service.");
    } finally { clearTimeout(timer); }
    if (attempt === 0) await sleep(300);
  }
  throw last || new AiError("network", "Could not reach the AI service.");
}
module.exports = { config, complete, AiError };
