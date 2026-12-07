/* eslint-disable */
// StudyOS planner intelligence: a small machine-learning model that learns from each student's OWN task history, on the phone.
// Nothing leaves the device.
//
// Model: logistic regression "will this task be finished late?", trained by gradient descent on the student's finished and overdue tasks.
// It starts from sensible prior weights and is pulled back toward them with an L2 penalty (a Bayesian-style prior), so with a few tasks
// it behaves like the prior, and with many tasks it follows the student's own habits. Features: task length, time left, priority,
// how often THIS student finishes THIS subject late (leave-one-out, so a task never predicts itself), and whether it is due on a weekend.
// Then a transparent ranking blends the learned risk with the deadline, the exam, weak grades and quick wins, and says WHY.
// It is checked honestly: when there are enough tasks, the newest 25% are held out and the result is reported against a plain baseline.

const DAY = 86400000;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const sig = (z) => 1 / (1 + Math.exp(-clamp(z, -30, 30)));
const lc = (s) => String(s || "").trim().toLowerCase();
// a calendar day as a number, in the phone's own time zone
const dayOfDate = (d) => Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY);
const dayOfIso = (s) => { const d = new Date(s); return Number.isNaN(d.getTime()) ? null : dayOfDate(d); };
const dayOfDue = (s) => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || "")); return m ? Math.floor(Date.UTC(+m[1], +m[2] - 1, +m[3]) / DAY) : null; };

const PRIOR = [-0.6, 0.6, -1.4, -0.15, 2.0, 0.25];          // bias, length, time left, priority, subject habit, weekend
const NAMES = ["", "length", "slack", "priority", "subject", "weekend"];
const A0 = 1.4, B0 = 2.6;                                    // Beta prior for "a subject is finished late": mean 0.35
const KAPPA = 6;                                             // strength of the pull toward the prior
const MIN_TRAIN = 8, MIN_EVAL = 16;

const features = (t, lead, subjRate) => {
  const mins = Number(t.minutes) > 0 ? Number(t.minutes) : 25;
  const dd = dayOfDue(t.dueDate), dow = dd === null ? 0 : new Date(dd * DAY).getUTCDay();
  return [1, Math.log(1 + mins) / Math.log(121), clamp(lead, 0, 14) / 14, t.priority === "high" ? 1 : t.priority === "low" ? -1 : 0, subjRate - 0.35, dow === 0 || dow === 6 ? 1 : 0];
};

// finished tasks with a due date (late = finished after it) and open tasks that are already overdue (late for sure)
export function buildExamples(tasks = [], today = dayOfDate(new Date())) {
  const out = [];
  for (const t of tasks) {
    const due = dayOfDue(t.dueDate);
    if (due === null) continue;
    const made = t.createdAt ? dayOfIso(t.createdAt) : null;
    const lead = made === null ? 3 : clamp(due - made, 0, 14);
    if (t.done) {
      const fin = t.completedAt ? dayOfIso(t.completedAt) : null;
      if (fin === null) continue;
      out.push({ t, y: fin > due ? 1 : 0, lead, at: fin });
    } else if (due < today) out.push({ t, y: 1, lead, at: today });
  }
  return out.sort((a, b) => a.at - b.at);
}
const subjectCounts = (ex) => {
  const m = new Map();
  for (const e of ex) { const k = lc(e.t.subject) || "_"; const c = m.get(k) || { n: 0, late: 0 }; c.n++; c.late += e.y; m.set(k, c); }
  return m;
};
const rateOf = (c, own) => {            // late rate of a subject; `own` removes the example being scored (leave-one-out)
  if (!c) return A0 / (A0 + B0);
  const n = c.n - (own ? 1 : 0), late = c.late - (own || 0);
  return (late + A0) / (n + A0 + B0);
};
function descend(X, y, w0) {
  const n = X.length, w = w0.slice();
  for (let it = 0; it < 300; it++) {
    const g = w.map((wi, j) => KAPPA * (wi - w0[j]));
    for (let i = 0; i < n; i++) { const p = sig(w.reduce((s, wj, j) => s + wj * X[i][j], 0)); const d = p - y[i]; for (let j = 0; j < w.length; j++) g[j] += d * X[i][j]; }
    for (let j = 0; j < w.length; j++) w[j] -= (1.2 / (n + KAPPA)) * g[j];
  }
  return w;
}
const design = (ex) => {
  const counts = subjectCounts(ex);
  return { counts, X: ex.map((e) => features(e.t, e.lead, rateOf(counts.get(lc(e.t.subject) || "_"), e.y))), y: ex.map((e) => e.y) };
};
const brier = (w, X, y) => (X.length ? X.reduce((s, x, i) => s + (sig(w.reduce((a, wj, j) => a + wj * x[j], 0)) - y[i]) ** 2, 0) / X.length : 0);
const accuracy = (w, X, y) => (X.length ? X.filter((x, i) => (sig(w.reduce((a, wj, j) => a + wj * x[j], 0)) >= 0.5 ? 1 : 0) === y[i]).length / X.length : 0);

export function trainLateModel(tasks = [], today = dayOfDate(new Date())) {
  const ex = buildExamples(tasks, today), n = ex.length;
  const status = { n, trained: n >= MIN_TRAIN, evalN: 0, accuracy: null, brier: null, baseline: null };
  if (n < MIN_TRAIN) return { w: PRIOR.slice(), counts: subjectCounts(ex), status };
  const D = design(ex);
  if (n >= MIN_EVAL) {                                        // honest check on the newest 25%, never trained on
    const cut = Math.floor(n * 0.75), tr = ex.slice(0, cut), te = ex.slice(cut), a = design(tr);
    const w = descend(a.X, a.y, PRIOR);
    const teX = te.map((e) => features(e.t, e.lead, rateOf(a.counts.get(lc(e.t.subject) || "_"), 0))), teY = te.map((e) => e.y);
    const base = tr.reduce((s, e) => s + e.y, 0) / tr.length;
    status.evalN = te.length;
    status.accuracy = Math.round(accuracy(w, teX, teY) * 100);
    status.brier = +brier(w, teX, teY).toFixed(3);
    status.baseline = +(teY.reduce((s, yy) => s + (base - yy) ** 2, 0) / teY.length).toFixed(3);
  }
  return { w: descend(D.X, D.y, PRIOR), counts: D.counts, status };
}

// the learned chance (0..1) that an OPEN task ends up late; 1 when it is already overdue, null when it has no due date
export function lateRisk(model, t, today = dayOfDate(new Date())) {
  const due = dayOfDue(t.dueDate);
  if (due === null) return null;
  if (due < today) return 1;
  const left = due - today;
  const x = features(t, left, rateOf(model.counts.get(lc(t.subject) || "_"), 0));
  const z = model.w.reduce((s, wj, j) => s + wj * x[j], 0);
  return { p: sig(z), left };
}

// Exam Quiz scores per subject name: { "Biology": { r: right, w: wrong } }. A quiz subject and a task subject match when they start alike
// ("Maths" and "Mathematics", "Computer" and "Computer Science"); History is matched by the word itself.
const key4 = (s) => { const t = lc(s); return t.includes("history") ? "hist" : t.replace(/[^a-z]/g, "").slice(0, 4); };
const quizOf = (quiz, subject) => {
  if (!quiz || typeof quiz !== "object") return null;
  const k = key4(subject);
  if (k.length < 3) return null;
  let r = 0, w = 0;
  for (const [name, v] of Object.entries(quiz)) if (v && key4(name) === k) { r += Number(v.r) || 0; w += Number(v.w) || 0; }
  const n = r + w;
  return n >= 10 ? { acc: (100 * r) / n, n } : null;                       // fewer than 10 answers say too little
};
// "weak" 0..1 from the grade tracker and the quiz scores. Both are shrunk toward 70 so one score cannot decide.
const gradeWeak = (grades, subject, quiz) => {
  const g = (grades || []).filter((x) => lc(x.subject) === lc(subject) && Number.isFinite(Number(x.percent)));
  let avg = g.length ? (g.reduce((s, x) => s + Number(x.percent), 0) + 70 * 2) / (g.length + 2) : null;
  const qz = quizOf(quiz, subject);
  if (qz) {
    const k = Math.min(4, qz.n / 5), qAvg = (qz.acc * k + 70 * 2) / (k + 2);
    avg = avg === null ? qAvg : avg * 0.6 + qAvg * 0.4;
  }
  if (avg === null) return { weak: 0, avg: null, quiz: false };
  return { weak: clamp((75 - avg) / 50, 0, 1), avg: Math.round(avg), quiz: !!qz };
};

// Rank the open tasks. Returns { list: [{ id, score, risk, reasons }], status }
export function rankTasks(D = {}, today = dayOfDate(new Date())) {
  const tasks = Array.isArray(D.tasks) ? D.tasks : [];
  const model = trainLateModel(tasks, today);
  const exams = new Map();
  for (const e of D.exams || []) if (e && Number.isFinite(+e.days)) { const k = lc(e.subject), c = exams.get(k); if (c === undefined || +e.days < c) exams.set(k, +e.days); }
  const list = [];
  for (const t of tasks) {
    if (t.done) continue;
    const r = lateRisk(model, t, today);
    const risk = r === null ? 0.1 : r === 1 ? 1 : r.p;
    const left = r === null ? null : r === 1 ? -1 : r.left;
    const urg = left === null ? 0.1 : left < 0 ? 1.1 : left === 0 ? 0.95 : Math.max(0.12, Math.exp(-left / 4));
    const ed = exams.get(lc(t.subject)), exam = ed !== undefined && ed <= 14 ? ((14 - ed) / 14) * 0.9 : 0;
    const gw = gradeWeak(D.grades, t.subject, D.quiz);
    const mins = Number(t.minutes) > 0 ? Number(t.minutes) : 25;
    const quick = 1 - Math.min(mins, 90) / 90, pri = t.priority === "high" ? 1 : t.priority === "low" ? 0 : 0.5;
    const c = { risk: 0.38 * risk, urg: 0.27 * urg, exam: 0.15 * exam, weak: 0.10 * gw.weak, pri: 0.05 * pri, quick: 0.05 * quick };
    const score = Object.values(c).reduce((a, b) => a + b, 0);
    const reasons = [];
    if (left !== null && left < 0) reasons.push({ k: "overdue", w: 9 });
    if (ed !== undefined && ed <= 14) reasons.push({ k: "exam", n: ed, w: c.exam * 4 });
    if (left === 0) reasons.push({ k: "today", w: 1.2 });
    if (r && r !== 1 && r.p >= 0.55) reasons.push({ k: "late", p: Math.round(r.p * 100), w: c.risk * 2.2 });
    if (gw.avg !== null && gw.weak >= 0.2) reasons.push({ k: "weak", avg: gw.avg, q: gw.quiz ? 1 : 0, w: c.weak * 4 });
    const sc = model.counts.get(lc(t.subject) || "_");
    if (model.status.trained && sc && sc.n >= 3 && rateOf(sc, 0) >= 0.55) reasons.push({ k: "habit", subject: t.subject, w: 0.5 });
    if (mins <= 15 && !reasons.length) reasons.push({ k: "quick", min: mins, w: 0.2 });
    reasons.sort((a, b) => b.w - a.w);
    list.push({ id: t.id, score, risk: r === null ? null : Math.round(risk * 100), reasons: reasons.slice(0, 2).map(({ w, ...x }) => x) });
  }
  list.sort((a, b) => b.score - a.score);
  return { list, status: model.status };
}
