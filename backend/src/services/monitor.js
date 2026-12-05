"use strict";

/* Small, safe monitoring: in-process counters plus one-line JSON security/ops logs. Passwords, tokens, keys and any note or card text are
   never logged (those field names are dropped, strings are cut to 80 characters). Counters reset when the server restarts. */
const counters = new Map();
const BLOCK = new Set(["password", "token", "authorization", "content", "text", "key", "secret", "prompt", "answer", "note", "body"]);
const count = (name, n = 1) => { counters.set(name, (counters.get(name) || 0) + n); };
function log(event, fields = {}) {
  const safe = {};
  for (const [k, v] of Object.entries(fields || {})) { if (BLOCK.has(String(k).toLowerCase())) continue; safe[k] = typeof v === "string" ? v.slice(0, 80) : typeof v === "number" || typeof v === "boolean" ? v : undefined; }
  count(event);
  try { console.warn(JSON.stringify({ t: new Date().toISOString(), event, ...safe })); } catch (_) { /* logging must never throw */ }
}
const snapshot = () => Object.fromEntries(counters);
const reset = () => counters.clear();
module.exports = { count, log, snapshot, reset };
