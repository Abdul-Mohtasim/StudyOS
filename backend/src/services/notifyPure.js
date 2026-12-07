"use strict";

// The decisions behind the algorithm-based notifications. Everything here is a plain function of data (no database, no clock),
// so every rule can be tested: when to stay quiet, how often to ping, and what to say, based on one student's own history.
const HOUR = 3600000;
const DAY = 86400000;

// Nothing is pushed at night.
const isQuiet = (hour) => hour >= 22 || hour < 7;

// ---- how much to push --------------------------------------------------------------------------------------
// state = { day, n, last, sent: { key: ms } } kept per student. At most `cap` algorithm pushes a day, at least `gapMs` apart,
// and the same key (the same event) is never pushed twice.
function mayPush(state, dayKey, now, { cap = 3, gapMs = 3 * HOUR } = {}) {
  const s = state || {};
  const n = s.day === dayKey ? Number(s.n) || 0 : 0;
  return n < cap && now - (Number(s.last) || 0) >= gapMs;
}
const already = (state, key) => !!(state && state.sent && state.sent[key]);
function afterPush(state, dayKey, now, key) {
  const prev = state || {};
  const sent = { ...(prev.sent || {}) };
  sent[key] = now;
  for (const k of Object.keys(sent)) if (now - sent[k] > 21 * DAY) delete sent[k];
  return { ...prev, day: dayKey, n: (prev.day === dayKey ? Number(prev.n) || 0 : 0) + 1, last: now, sent };
}

// ---- when a student usually studies --------------------------------------------------------------------------
// stamps = times (ms) of finished focus sessions and tasks; newer ones count more (half-life 3 weeks).
// -> { hour, share, n } or null when there is too little history.
function usualHour(stamps, now, hourOf) {
  const hist = new Array(24).fill(0);
  let n = 0, total = 0;
  for (const t of stamps || []) {
    if (!Number.isFinite(t) || t > now) continue;
    const h = hourOf(t);
    if (!(h >= 0 && h < 24)) continue;
    const w = Math.pow(0.5, (now - t) / (21 * DAY));
    hist[h] += w; total += w; n += 1;
  }
  if (n < 4 || total <= 0) return null;
  let best = 0, bestV = -1;
  for (let h = 0; h < 24; h += 1) {
    const v = hist[h] + 0.5 * (hist[(h + 23) % 24] + hist[(h + 1) % 24]);
    if (v > bestV) { bestV = v; best = h; }
  }
  return { hour: best, share: (hist[best] + hist[(best + 23) % 24] + hist[(best + 1) % 24]) / total, n };
}

// ---- the league -----------------------------------------------------------------------------------------------
const first = (name) => String(name || "").trim().split(/\s+/)[0] || "A friend";

// last = { from, to, rank, xp, up, at } of the round that just ended.
function leagueResultMsg(last, tiers, minXp = 50) {
  if (!last || !(last.rank > 0)) return null;
  const to = tiers[last.to] || "next", from = tiers[last.from] || "your";
  const key = `lr:${last.at}`;
  if (last.up) return { key, type: "league", title: `You moved up to the ${to} League!`, body: `You finished #${last.rank} with ${last.xp} XP. A new week starts now.` };
  if (last.rank <= 3 && last.xp < minXp) return { key, type: "league", title: `You finished #${last.rank}, so close`, body: `You needed ${minXp} XP to move up and had ${last.xp}. A little study every day gets you there.` };
  if (last.rank <= 3) return { key, type: "league", title: `You finished #${last.rank} in the ${from} League`, body: "You are at the top of the highest league. Keep it up!" };
  return { key, type: "league", title: `League result: you finished #${last.rank}`, body: `${last.xp} XP in the ${from} League. Finish in the top 3 this week to move up.` };
}

// d = { rows (sorted, with .me), top, minXp, msLeft, start, lastRank } -> a "you were passed" or "last day" message, or null.
function leagueChaseMsg(d) {
  const rows = d.rows || [], mi = rows.findIndex((r) => r.me);
  if (mi < 0 || rows.length < 2) return null;
  const me = rows[mi], rank = mi + 1, top = d.top || 3;
  const gapTo = () => { const t = rows[top - 1]; return t ? Math.max(1, (t.xp | 0) - (me.xp | 0) + 1) : 0; };
  if (d.lastRank && d.lastRank <= top && rank > top) {
    const by = rows[top - 1];
    return { key: `lp:${d.start}:${rank}`, type: "league", title: `${first(by && by.name)} passed you`, body: `You are #${rank} now. ${gapTo()} more XP puts you back in the top 3.` };
  }
  if (d.msLeft > 0 && d.msLeft <= 24 * HOUR) {
    if (rank > top) {
      const gap = gapTo();
      if (gap > 0 && gap <= 150) return { key: `lc:${d.start}`, type: "league", title: "Last day in your league", body: `You are #${rank}. ${gap} XP gets you into the top 3 and up a league. Every focus minute is 1 XP.` };
    } else if ((me.xp | 0) < (d.minXp || 50)) {
      const need = (d.minXp || 50) - (me.xp | 0);
      return { key: `lm:${d.start}`, type: "league", title: "Last day in your league", body: `You are in the top 3 but need ${need} more XP to move up.` };
    }
  }
  return null;
}

// ---- weekly quest ---------------------------------------------------------------------------------------------
// days = sorted unique study day keys (YYYY-MM-DD) of the last 28 days. The quest is "study N days this week", N from this student's own past weeks.
function questTarget(days, weekStartKey) {
  const past = (days || []).filter((d) => d < weekStartKey);
  if (past.length < 3) return 3;
  const perWeek = past.length / 4;
  return Math.max(3, Math.min(6, Math.round(perWeek) + 1));
}
// weekday: 0 = Sunday ... 6 = Saturday (local). -> { key, type: "quest", title, body } or null
function questMsg({ target, done, weekday, weekStartKey }) {
  const daysLeft = 7 - ((weekday + 6) % 7);              // Monday = 7 ... Sunday = 1
  const k = (s) => `q:${weekStartKey}:${s}`;
  if (done >= target) return { key: k("done"), type: "quest", title: "Weekly quest complete!", body: `You studied ${done} days this week. Well done.` };
  if (weekday === 1) return { key: k("new"), type: "quest", title: "New weekly quest", body: `Study on ${target} days this week. Your past weeks say you can do it.` };
  const need = target - done;
  if (need >= daysLeft) return { key: k("last"), type: "quest", title: "Your quest needs every day now", body: `${done} of ${target} study days done and ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left. Study today to stay on track.` };
  if (daysLeft <= 4) return { key: k("mid"), type: "quest", title: "Weekly quest check-in", body: `${done} of ${target} study days done, ${daysLeft} days left. ${need} more to go.` };
  return null;
}

// ---- friends studying together --------------------------------------------------------------------------------
function groupMsg({ friendsToday, studiedToday, hour, dayKey }) {
  if (studiedToday || friendsToday < 2 || hour < 16 || hour > 20) return null;
  return { key: `g:${dayKey}`, type: "group", title: `${friendsToday} friends already studied today`, body: "Join them for one focus session and keep your streak going." };
}

// ---- learning tips --------------------------------------------------------------------------------------------
const GENERIC = [
  ["Test yourself, do not just re-read", "Closing the book and recalling the answer sticks far better than reading it again."],
  ["Short sessions beat long ones", "Three 25 minute sessions with breaks usually teach more than one tired hour."],
  ["Study the hard thing first", "Start with the subject you like least while your head is fresh."],
  ["Sleep is part of studying", "What you learned today is filed away while you sleep. Protect it."],
  ["Mix your subjects", "Switching between subjects feels harder but helps you remember more."],
  ["Explain it out loud", "If you can explain a topic to a friend in your own words, you know it."],
];
// ctx = { weekKey, usual: { hour, share } | null, weakSubject, cardsDue, hourLabel }
function tipMsg(ctx) {
  const k = (s) => `tip:${ctx.weekKey}:${s}`;
  if (ctx.cardsDue >= 10) return { key: k("cards"), type: "tip", title: "Flashcards are waiting", body: `${ctx.cardsDue} cards are due. Ten minutes now keeps them from piling up.` };
  if (ctx.weakSubject) return { key: k("weak"), type: "tip", title: `Give ${ctx.weakSubject} a session`, body: `${ctx.weakSubject} is the subject you studied least lately. One focused session helps.` };
  if (ctx.usual && ctx.usual.share >= 0.25) return { key: k("hour"), type: "tip", title: "You focus best around " + ctx.hourLabel, body: "Plan your hardest subject for that time. It is when you actually get it done." };
  const g = GENERIC[Math.abs(ctx.seed || 0) % GENERIC.length];
  return { key: k("gen"), type: "tip", title: g[0], body: g[1] };
}

// The subject studied least among the subjects the student has used, or "" if there is no clear one. rows = [{ subject, minutes }].
function weakestSubject(rows) {
  const list = (rows || []).filter((r) => r && r.subject && r.subject !== "Personal");
  if (list.length < 2) return "";
  const total = list.reduce((a, r) => a + r.minutes, 0);
  if (total < 120) return "";
  const low = list.slice().sort((a, b) => a.minutes - b.minutes)[0];
  return low.minutes <= total * 0.12 ? low.subject : "";
}

module.exports = { HOUR, DAY, isQuiet, mayPush, already, afterPush, usualHour, leagueResultMsg, leagueChaseMsg, questTarget, questMsg, groupMsg, tipMsg, weakestSubject, GENERIC };
