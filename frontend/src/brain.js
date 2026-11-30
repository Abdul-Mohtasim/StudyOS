/* eslint-disable */
// StudyOS "brain": learns from what each student really does and turns it into suggestions.
// It runs on the phone (nothing leaves the device), reads the data the app already has (tasks, sessions, grades, profile) and keeps a
// small memory in localStorage so it improves with use:
//   * how long tasks REALLY take compared with the estimate (per subject)         -> better time suggestions
//   * which hours of the day the student really studies (recent days count more)  -> best study time
//   * how much they usually study on an active day                                -> a realistic daily goal
//   * which subject needs attention (overdue, neglected, weak grades, exam close) -> subject priority
//   * grade trend + effort                                                        -> predicted result
const KEY = "studyos_brain_v1";
const DAY = 86400000;
const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || "null") || { v: 1, est: {}, seen: {} }; } catch { return { v: 1, est: {}, seen: {} }; } };
const write = (m) => { try { localStorage.setItem(KEY, JSON.stringify(m)); } catch { /* storage full */ } };
const lc = (s) => String(s || "").trim().toLowerCase();
const dayKey = (d) => { d = new Date(d); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

// Learn from one finished task: the estimate says X minutes, the student's real focus on that subject that day says Y.
// (An exponential moving average keeps the newest behaviour in charge.)
export function learnTask(subject, estimateMin, spentMin) {
  const e = Number(estimateMin), s = Number(spentMin);
  if (!(e > 0) || !(s > 0)) return;
  const m = read(), k = lc(subject) || "_", cur = m.est[k] || { ratio: 1, n: 0 };
  const r = Math.max(0.4, Math.min(3, s / e));
  cur.ratio = cur.n ? cur.ratio * 0.8 + r * 0.2 : r;
  cur.n = Math.min(60, cur.n + 1);
  m.est[k] = cur;
  write(m);
}
// "You say 25 min but it usually takes you about 35": the estimate for a new task of this subject.
export function suggestMinutes(subject, tasks = []) {
  const m = read(), cur = m.est[lc(subject)] || null;
  const done = tasks.filter((t) => t.done && t.minutes && lc(t.subject) === lc(subject)).map((t) => t.minutes);
  const base = done.length >= 2 ? median(done) : (() => { const all = tasks.filter((t) => t.minutes).map((t) => t.minutes); return all.length >= 3 ? median(all) : 25; })();
  const f = cur && cur.n >= 3 ? cur.ratio : 1;
  return { min: round5(base * f), n: done.length, learned: !!(cur && cur.n >= 3), ratio: f };
}

// The hour the student really studies (needs 6+ sessions): { hour, share }.
export function usualHour(times = []) {
  const hrs = (times || []).map((t) => new Date(t)).filter((d) => !Number.isNaN(d.getTime())).slice(0, 40).map((d) => d.getHours());
  if (hrs.length < 6) return null;
  const w = new Array(24).fill(0);
  hrs.forEach((h, i) => { const wt = 1 - i / (hrs.length * 1.3); w[h] += wt; w[(h + 23) % 24] += wt * 0.4; w[(h + 1) % 24] += wt * 0.4; });
  let best = 0; w.forEach((v, h) => { if (v > w[best]) best = h; });
  const total = hrs.reduce((a, _, i) => a + (1 - i / (hrs.length * 1.3)) * 1.8, 0);
  const share = Math.round((w[best] / total) * 100);
  return share >= 38 ? { hour: best, share: Math.min(95, share) } : null;
}
export const clock = (h) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "am" : "pm"}`;

// A daily goal the student can really reach: the typical minutes on an active day, nudged up a little ("progressive overload"),
// never more than +20% above the current goal in one step and never below 20 min.
export function suggestGoal(D = {}) {
  const goal = Math.max(1, D.goalMin || 60);
  const week = D.week && D.week.minutes ? D.week.minutes : 0;
  const days = D.streakDays || [];
  const recent = days.filter((k) => Date.now() - new Date(k + "T12:00:00").getTime() < 14 * DAY).length;
  const perDay = (D.last14Min || 0) && recent ? D.last14Min / recent : (week && recent ? week / Math.min(7, Math.max(1, recent)) : 0);
  if (!perDay || recent < 3) return { min: goal, why: "need", changed: false };
  let target = perDay * 1.1;
  target = Math.min(target, goal * 1.2);
  target = Math.max(target, goal * 0.6, 20);
  const min = round5(target);
  const hit = perDay >= goal * 0.9;
  return { min, perDay: Math.round(perDay), changed: Math.abs(min - goal) >= 10, why: hit ? "grow" : "ease" };
}

// What deserves attention first. Higher score = more urgent.
export function subjectPriority(D = {}, grades = []) {
  const tasks = D.tasks || [], now = Date.now();
  const subs = (D.subjects && D.subjects.length ? D.subjects : [...new Set(tasks.map((t) => t.subject).filter(Boolean))]).slice(0, 20);
  return subs.map((s) => {
    const k = lc(s), mine = tasks.filter((t) => lc(t.subject) === k), open = mine.filter((t) => !t.done), over = open.filter((t) => t.when === "overdue").length;
    const recentDone = mine.filter((t) => t.done && t.completedAt && now - new Date(t.completedAt).getTime() < 7 * DAY).length;
    const gs = grades.filter((g) => lc(g.subject) === k).slice(0, 5), avg = gs.length ? gs.reduce((a, g) => a + g.percent, 0) / gs.length : null;
    const ex = (D.exams || []).find((x) => lc(x.subject) === k);
    let score = 0; const why = [];
    if (ex && ex.days <= 21) { score += 6 + (21 - ex.days) / 3; why.push(["exam", ex.days]); }
    if (over) { score += 4 + over; why.push(["overdue", over]); }
    if (avg !== null && avg < 70) { score += (70 - avg) / 8; why.push(["weak", Math.round(avg)]); }
    if (mine.length && !recentDone) { score += 2.5; why.push(["idle", 0]); }
    if (!mine.length) { score += 1; why.push(["empty", 0]); }
    score -= Math.min(open.length, 6) * 0.15;
    return { subject: s, score, why, open: open.length, avg };
  }).sort((a, b) => b.score - a.score);
}

// ---- grades ----
const grade = (p) => (p >= 90 ? "A+" : p >= 85 ? "A" : p >= 80 ? "A-" : p >= 75 ? "B+" : p >= 70 ? "B" : p >= 65 ? "C+" : p >= 60 ? "C" : p >= 50 ? "D" : "F");
export const letter = grade;
// Predict the next / final percentage for a subject.
//   base   = recency-weighted average of the marks (newest counts most)
//   trend  = least-squares slope of the marks over time (points per 30 days), damped when there are few marks
//   effort = small bonus when the student finished more tasks than usual lately (capped, an estimate and labelled as one)
//   range  = +- spread of the marks, so the student sees how sure the guess is
export function predictSubject(grades = [], tasks = [], subject = "") {
  const gs = grades.filter((g) => !subject || lc(g.subject) === lc(subject)).map((g) => ({ p: Number(g.percent) || 0, t: new Date(g.date || g.createdAt || Date.now()).getTime() })).filter((g) => !Number.isNaN(g.t)).sort((a, b) => a.t - b.t);
  if (!gs.length) return null;
  const n = gs.length, last = gs[n - 1].t;
  let sw = 0, sp = 0;
  gs.forEach((g, i) => { const w = Math.pow(1.6, i - (n - 1)); sw += w; sp += w * g.p; });
  const base = sp / sw;
  let slope = 0;
  if (n >= 3) {
    const xs = gs.map((g) => (g.t - gs[0].t) / (30 * DAY)), mx = xs.reduce((a, b) => a + b, 0) / n, my = gs.reduce((a, g) => a + g.p, 0) / n;
    const den = xs.reduce((a, x) => a + (x - mx) * (x - mx), 0);
    if (den > 0.0001) slope = xs.reduce((a, x, i) => a + (x - mx) * (gs[i].p - my), 0) / den;
    slope = Math.max(-12, Math.min(12, slope)) * Math.min(1, (n - 2) / 4);
  }
  const mine = tasks.filter((t) => t.done && t.completedAt && (!subject || lc(t.subject) === lc(subject)));
  const w1 = mine.filter((t) => Date.now() - new Date(t.completedAt).getTime() < 14 * DAY).length, w0 = mine.filter((t) => { const a = Date.now() - new Date(t.completedAt).getTime(); return a >= 14 * DAY && a < 42 * DAY; }).length / 2;
  const effort = Math.max(-3, Math.min(4, (w1 - w0) * 0.6));
  const next = Math.max(0, Math.min(100, base + slope * Math.min(1, Math.max(0.2, (Date.now() - last) / (30 * DAY) + 0.3)) + effort));
  const sd = Math.sqrt(gs.reduce((a, g) => a + (g.p - base) * (g.p - base), 0) / n);
  const spread = Math.max(2, Math.min(15, sd * (n < 3 ? 1.6 : 1) + 2));
  return { n, base: Math.round(base * 10) / 10, slope: Math.round(slope * 10) / 10, effort: Math.round(effort * 10) / 10, next: Math.round(next * 10) / 10, low: Math.max(0, Math.round(next - spread)), high: Math.min(100, Math.round(next + spread)), letter: grade(next), conf: n >= 6 ? "high" : n >= 3 ? "medium" : "low" };
}
// "I want 80%": the mark needed on the next paper of `outOf` marks so that the average reaches the target (if possible).
export function neededScore(grades, subject, target, outOf = 100) {
  const gs = grades.filter((g) => !subject || lc(g.subject) === lc(subject));
  if (!gs.length) return { need: Math.round(target), ok: target <= 100 };
  const avg = gs.reduce((a, g) => a + g.percent, 0) / gs.length, n = gs.length;
  const need = (target * (n + 1) - avg * n);
  return { need: Math.round(need), ok: need <= 100, score: Math.round(need * outOf / 100) };
}
