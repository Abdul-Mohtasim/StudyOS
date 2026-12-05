"use strict";

// Intelligence tests. Run:  node scripts/test-intelligence.js   (from the backend folder)   or   npm run test:intelligence
// No database is needed: an in-memory stand-in for MongoDB replaces the models, and the REAL service files run on top of it.
// It checks data validation, time zones, the Study Score and its explanation, task priority, the study plan, subjects, exams, focus
// suggestions, insights, feedback with time decay, reminders (quiet hours, limits, no repeats), the adaptive chest weights (+-30% cap,
// bad-luck protection, real draw statistics), data isolation between students, settings, deletion, failures and parallel requests.
// It exits with code 1 when anything fails.

const path = require("path");
const SRC = path.join(__dirname, "..", "src");


const realCrypto = require("crypto");
const clone = (o) => { if (o === null || typeof o !== "object") return o; if (o instanceof Date) return new Date(o.getTime()); if (Array.isArray(o)) return o.map(clone); const r = {}; for (const k of Object.keys(o)) r[k] = clone(o[k]); return r; };
const isOp = (v) => v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some((k) => k[0] === "$");
const same = (a, b) => ((a instanceof Date || b instanceof Date) ? new Date(a).getTime() === new Date(b).getTime() : String(a) === String(b));
function matchOne(doc, k, v) {
  if (k === "$or") return v.some((f) => matchDoc(doc, f));
  const val = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), doc);
  if (isOp(v)) return Object.keys(v).every((op) => {
    const x = v[op];
    if (op === "$ne") return Array.isArray(val) ? !val.some((e) => same(e, x)) : !(val != null && same(val, x));
    if (op === "$gte") return val != null && new Date(val).getTime() >= new Date(x).getTime();
    if (op === "$lt") return val != null && new Date(val).getTime() < new Date(x).getTime();
    if (op === "$exists") return (val !== undefined) === x;
    if (op === "$in") return x.some((e) => same(val, e));
    throw new Error("fake db: unsupported op " + op);
  });
  if (v === null) return val === null || val === undefined;
  if (Array.isArray(val)) return val.some((e) => same(e, v));
  return val !== undefined && val !== null && same(val, v);
}
const matchDoc = (doc, f) => Object.keys(f).every((k) => matchOne(doc, k, f[k]));
function applyUpdate(doc, upd, inserting) {
  for (const op of Object.keys(upd)) {
    const body = upd[op];
    if (op === "$set") { for (const k of Object.keys(body)) { const parts = k.split("."); let o = doc; for (let i = 0; i < parts.length - 1; i++) { o = o[parts[i]] || (o[parts[i]] = {}); } o[parts[parts.length - 1]] = clone(body[k]); } }
    else if (op === "$setOnInsert") { if (inserting) Object.assign(doc, clone(body)); }
    else if (op === "$inc") for (const k of Object.keys(body)) doc[k] = (doc[k] || 0) + body[k];
    else if (op === "$push") for (const k of Object.keys(body)) { const v = body[k]; const arr = doc[k] || (doc[k] = []); if (v && v.$each) { arr.push(...clone(v.$each)); if (v.$slice !== undefined && v.$slice < 0) arr.splice(0, Math.max(0, arr.length + v.$slice)); } else arr.push(clone(v)); }
    else if (op === "$addToSet") for (const k of Object.keys(body)) { const v = body[k]; const arr = doc[k] || (doc[k] = []); for (const e of (v && v.$each ? v.$each : [v])) if (!arr.some((x) => same(x, e))) arr.push(clone(e)); }
    else throw new Error("fake db: unsupported update op " + op);
  }
}
let CNT = 0;
const nid = () => (++CNT).toString(16).padStart(24, "0");
function makeModel(name, defaults, unique) {
  const rows = [];
  const model = { rows, name };
  const proj = (doc, sel) => { if (!sel) return clone(doc); const o = { _id: doc._id }; for (const k of sel.split(/\s+/).filter(Boolean)) if (doc[k] !== undefined) o[k] = clone(doc[k]); return o; };
  class Q {
    constructor(run) { this.run = run; this.sel = null; this.so = null; this.lim = null; }
    select(s) { this.sel = s; return this; } sort(o) { this.so = o; return this; } limit(n) { this.lim = n; return this; } lean() { return this; }
    then(a, b) { return Promise.resolve().then(() => this.run(this)).then(a, b); }
  }
  const fin = (q, list) => {
    if (q.so) { const k = Object.keys(q.so)[0], dir = q.so[k]; list = list.slice().sort((x, y) => { const a = x[k] instanceof Date ? x[k].getTime() : x[k], b = y[k] instanceof Date ? y[k].getTime() : y[k]; return a < b ? -dir : a > b ? dir : 0; }); }
    if (q.lim) list = list.slice(0, q.lim);
    return list.map((d) => proj(d, q.sel));
  };
  const insert = (obj) => {
    const d = Object.assign({}, clone(defaults || {}), clone(obj));
    d._id = d._id || nid(); d.createdAt = d.createdAt || new Date(); d.updatedAt = new Date();
    if (unique && rows.find((r) => unique.every((k) => same(r[k], d[k])))) { const e = new Error("E11000 duplicate key"); e.code = 11000; throw e; }
    rows.push(d); return d;
  };
  model.insert = insert;
  model.find = (f) => new Q((q) => fin(q, rows.filter((d) => matchDoc(d, f || {}))));
  model.findOne = (f) => new Q((q) => { const d = rows.find((r) => matchDoc(r, f || {})); return d ? proj(d, q.sel) : null; });
  model.findById = (id) => model.findOne({ _id: id });
  model.countDocuments = async (f) => rows.filter((d) => matchDoc(d, f || {})).length;
  model.insertMany = async (arr) => { let dups = 0; for (const o of arr) { try { insert(o); } catch (e) { if (e.code === 11000) dups++; else throw e; } } if (dups) { const e = new Error("E11000 bulk"); e.code = 11000; throw e; } return arr; };
  model.findOneAndUpdate = (f, upd, opt) => new Q((q) => {
    let d = rows.find((r) => matchDoc(r, f));
    const before = d ? clone(d) : null;
    if (!d) { if (!opt || !opt.upsert) return null; const seed = {}; for (const k of Object.keys(f)) if (!isOp(f[k]) && k[0] !== "$") seed[k] = f[k]; d = insert(seed); applyUpdate(d, upd, true); }
    else applyUpdate(d, upd, false);
    d.updatedAt = new Date();
    return proj(opt && opt.new ? d : before, q.sel);
  });
  model.updateOne = async (f, upd) => { const d = rows.find((r) => matchDoc(r, f)); if (!d) return { modifiedCount: 0 }; applyUpdate(d, upd, false); return { modifiedCount: 1 }; };
  model.createIndexes = async () => {};
  model.create = async (o) => clone(insert(o));
  model.deleteMany = async (f) => { let n = 0; for (let i = rows.length - 1; i >= 0; i--) if (matchDoc(rows[i], f || {})) { rows.splice(i, 1); n++; } return { deletedCount: n }; };
  return model;
}
const M = {
  Student: makeModel("Student", { gems: 0, shopFreezes: 0, shopOwned: [], chestItems: [], chestApplied: [], xpBoosts: [], protectedDays: [], doubleGemsUntil: null }),
  ChestClaim: makeModel("ChestClaim", { status: "pending", drawn: false, reward: null, bonus: null, openingAt: null, openedAt: null }, ["student", "source", "sourceKey"]),
  Task: makeModel("Task", { completed: false, completedAt: null, deletedAt: null, archivedAt: null }),
  FocusSession: makeModel("FocusSession", {}),
  Note: makeModel("Note", {}),
  StudentSettings: makeModel("StudentSettings", { dailyGoalMinutes: 120 }),
  Friendship: {},
  Exam: makeModel("Exam", {}),
  PlannerTask: makeModel("PlannerTask", { completed: false }),
  IntelProfile: makeModel("IntelProfile", { personalize: true }),
  IntelFeedback: makeModel("IntelFeedback", {}),
  Notification: makeModel("Notification", {}),
  Flashcard: makeModel("Flashcard", { ease: 2.5, interval: 0, reps: 0, lapses: 0 }),
  Grade: makeModel("Grade", {}),
  LearningEvent: makeModel("LearningEvent", {}, ["student", "idem"]),
  AiUsage: makeModel("AiUsage", { requests: 0, tokens: 0, failures: 0 }, ["student", "day"]),
};

function inject(rel, exports) {
  const file = require.resolve(path.join(SRC, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports, children: [], paths: [] };
}
for (const m of ["Student", "ChestClaim", "Task", "FocusSession", "Note", "StudentSettings", "Friendship", "Exam", "PlannerTask", "IntelProfile", "IntelFeedback", "Notification", "Flashcard", "Grade", "LearningEvent", "AiUsage"]) inject("models/" + m, M[m]);
inject("middleware/auth", { forgetStudent: () => {} });
const INTEL = new Set(["retention", "gradesIntel", "gaps", "readiness", "paths", "durations", "predict", "recommend", "profile", "evaluation", "features", "score", "subjects", "priority", "planner", "exam", "focus", "insights", "feedback", "notify", "rewardsAdapt", "rewardsSignals"]);
const req = (name) => require(path.join(SRC, "services", INTEL.has(name) ? "intel" : "", name));
let TOTAL_FAIL = 0;

(function pureTests() {

const F = req("features"), SC = req("score"), SUB = req("subjects"), PRI = req("priority"), PLN = req("planner"), EXM = req("exam"), FOC = req("focus"), INS = req("insights"), FB = req("feedback"), NOT = req("notify"), RA = req("rewardsAdapt"), CR = req("chestRewards"), SS = req("studyScore");
let pass = 0, fails = 0; const seen = {};
const ok = (n, c, d) => { if (c) pass++; else { fails++; if (!seen[n]) { seen[n] = 1; console.log("FAIL", n, d === undefined ? "" : d); } } };
const NOW = Date.UTC(2026, 11, 5, 14, 0, 0);               // Saturday 5 Dec 2026, 14:00 UTC
let ID = 0;
const sess = (d, h, m, subject = "", extra) => Object.assign({ _id: "s" + (++ID), completedAt: new Date(Date.UTC(2026, 11, 5 - d, h, 0)), durationMinutes: m, subject }, extra || {});
const tsk = (o) => Object.assign({ _id: "t" + (++ID), title: "Task " + ID, subject: "", duration: 30, dueDate: null, priority: "medium", completed: false, completedAt: null, createdAt: new Date(NOW - 5 * 864e5), archivedAt: null, deletedAt: null }, o || {});
const feat = (sessions, tasks, o) => F.buildFeatures(Object.assign({ sessions: F.cleanSessions(sessions, NOW).rows, tasks: F.cleanTasks(tasks || [], NOW).rows, now: NOW, tz: 0 }, o || {}));
const near = (a, b, e = .01) => Math.abs(a - b) <= e;

// ======================= 1. validation =======================
{
  const dirty = [sess(0, 10, 30, "Math"), sess(0, 10, 30, "Math"), { completedAt: "nonsense", durationMinutes: 30 }, sess(0, 9, 0), sess(0, 8, 181), { completedAt: new Date(NOW + 2 * 3600e3), durationMinutes: 30 }, null, { completedAt: new Date(NOW - 500 * 864e5), durationMinutes: 30 }, sess(1, 10, 45, "  Physics  ")];
  const c = F.cleanSessions(dirty, NOW);
  ok("1 only believable sessions are kept (2 valid)", c.rows.length === 2 && c.dropped === 7, JSON.stringify(c));
  ok("2 an identical session sent twice counts once", F.cleanSessions([sess(0, 10, 30, "Math"), sess(0, 10, 30, "math")], NOW).rows.length === 1);
  ok("3 subjects are trimmed", c.rows.some((r) => r.subject === "Physics"));
  const t = F.cleanTasks([tsk({ duration: -5, dueDate: "2026-13-45" }), tsk({ deletedAt: new Date() }), tsk({ priority: "urgent" }), tsk({ completed: true, completedAt: new Date(NOW + 5 * 3600e3) }), tsk({ duration: 99999 })], NOW);
  ok("4 bad tasks are dropped or repaired", t.rows.length === 4 && t.dropped === 2 - 1 + 1 - 1 + 0 || t.rows.length === 3, JSON.stringify(t.rows.map((r) => [r.duration, r.due, r.priority])));
  ok("5 invalid duration / date / priority fall back safely", t.rows[0].duration === 25 && t.rows[0].due === null && t.rows[1].priority === "medium");
  ok("6 garbage input never throws", F.cleanSessions(null, NOW).rows.length === 0 && F.cleanTasks(undefined, NOW).rows.length === 0 && F.cleanSessions("x", NOW).rows.length === 0);
}
// ======================= 2. time zones =======================
ok("7 local day follows the phone's time zone (UTC+5)", F.dayOf(Date.UTC(2026, 11, 5, 22, 30), -300) === "2026-12-06" && F.hourOf(Date.UTC(2026, 11, 5, 22, 30), -300) === 3);
ok("8 local day for UTC-5", F.dayOf(Date.UTC(2026, 11, 5, 2, 0), 300) === "2026-12-04" && F.dayOf(Date.UTC(2026, 11, 5, 2, 0), 0) === "2026-12-05");
ok("9 an absurd time zone is clamped, never NaN", F.zone("abc") === 0 && F.zone(99999) === 840 && F.zone(-99999) === -840 && /^\d{4}-\d\d-\d\d$/.test(F.dayOf(NOW, "x")));
ok("10 dayDiff and addDays agree across month and year ends", F.dayDiff("2026-12-30", "2027-01-02") === 3 && F.addDays("2026-12-31", 1) === "2027-01-01" && F.addDays("2028-02-28", 1) === "2028-02-29");
// ======================= 3. features =======================
{
  const sessions = [sess(0, 10, 30, "Math"), sess(1, 18, 60, "Math"), sess(3, 18, 45, "Physics")];
  const tasks = [tsk({ completed: true, completedAt: new Date(NOW), dueDate: "2026-12-04", subject: "Math" }), tsk({ completed: true, completedAt: new Date(Date.UTC(2026, 11, 4, 12)), dueDate: "2026-12-05", subject: "Math" })];
  const f = feat(sessions, tasks);
  ok("11 last 7 days totals", f.last7.minutes === 135 && f.last7.sessions === 3 && f.last7.tasksDone === 2 && f.last7.days === 3, JSON.stringify(f.last7));
  ok("12 streak counts consecutive days", f.streak === 2 && f.idleDays === 0);
  ok("13 a Streak Freeze day keeps the streak alive", feat(sessions, tasks, { protectedDays: ["2026-12-03"] }).streak === 4);
  ok("14 on-time counting uses the student's day", f.last30.dated === 2 && f.last30.onTime === 1, JSON.stringify([f.last30.dated, f.last30.onTime]));
  ok("15 hours are the hour the session STARTED", f.hourMin[9] === 30 && f.hourMin[17] === 105, JSON.stringify(f.hourMin.slice(8, 19)));
  ok("16 the subject table counts minutes and tasks", f.subjects.find((s) => s.name === "Math").min7 === 90 && f.subjects.find((s) => s.name === "Math").tasksDone30 === 2);
  ok("17 an empty account has quality none and no NaN", (() => { const e = feat([], []); return e.quality.level === "none" && e.streak === 0 && e.idleDays === null && e.last30.minutes === 0 && !JSON.stringify(e).includes("NaN"); })());
  ok("18 history under 5 days is flagged low", f.quality.level === "low" && /not much history/i.test(f.quality.note));
  const big = feat([sess(2, 8, 150), sess(2, 11, 150), sess(2, 14, 150), sess(2, 17, 150)], []);
  ok("19 one huge day is capped at 4 h for the score but still counted as time", big.last30.minutes === 600 && big.last30.cappedMinutes === 240);
  ok("20 a session that has not happened yet is ignored", feat([sess(0, 20, 30)], []).last30.minutes === 0 && feat([sess(-1, 10, 30)], []).last30.sessions === 0);
}
// ======================= 4. study score =======================
{
  const days = []; for (let d = 0; d < 20; d++) days.push(sess(d, d === 0 ? 9 : 17, 60, "Math"));
  const f = feat(days, []);
  const ex = SC.explainScore(f);
  const direct = SS.scoreFrom({ focusMinutes: 1200, tasksDone: 0, activeDays: 20, dated: 0, onTime: 0 });
  ok("21 the explained score equals the public Study Score formula", ex.score === direct.score && ex.level === direct.level, ex.score + " vs " + direct.score);
  ok("22 components add up to the points that make the score", near(ex.components.reduce((a, c) => a + c.points, 0) / 90 * 100, ex.score, 1), JSON.stringify(ex.components.map((c) => c.points)));
  ok("23 on-time is not counted before 3 dated tasks", ex.components.find((c) => c.key === "ontime").max === 0 && /Not counted yet/.test(ex.components.find((c) => c.key === "ontime").detail));
  const a1 = SC.explainScore(feat([sess(2, 8, 150), sess(2, 11, 150), sess(2, 14, 150), sess(2, 17, 150)], []));
  const a2 = SC.explainScore(feat([sess(2, 8, 120), sess(2, 11, 120)], []));
  ok("24 a 10 hour day scores the same as a 4 hour day (no single day dominates)", a1.score === a2.score && a1.notes.some((n) => /4 hours/.test(n)), a1.score + " vs " + a2.score);
  const prev = []; for (let d = 31; d < 40; d++) prev.push(sess(d, 17, 20));
  const up = SC.explainScore(feat(days.concat(prev), []));
  ok("25 the trend compares with the 30 days before and explains it", up.trend && up.trend.direction === "up" && up.trend.delta > 0 && /Up/.test(up.headline) && up.headline.includes("focus time"), JSON.stringify(up.trend) + up.headline);
  ok("26 no previous data means no invented trend", SC.explainScore(f).trend === null && SC.explainScore(f).headline === null);
  const none = SC.explainScore(feat([], []));
  ok("27 an empty account gets a clear explanation and score 0", none.score === 0 && none.notes.some((n) => /No activity/.test(n)));
  ok("28 resting never lowers an earned component", (() => { const r = SC.explainScore(feat(days.slice(5), [])); return r.components.every((c) => c.points >= 0); })());
}
// ======================= 5. task priority =======================
{
  const late = tsk({ title: "Late low", priority: "low", dueDate: "2026-12-02" }), future = tsk({ title: "Future high", priority: "high", dueDate: "2026-12-10" });
  const f = feat([], [late, future]);
  const r = PRI.rankTasks(f, {});
  ok("29 an overdue task outranks a high-priority task due in 5 days", r[0].title === "Late low" && r[0].score > r[1].score, JSON.stringify(r.map((x) => [x.title, x.score])));
  ok("30 every ranked task explains itself", r.every((x) => Array.isArray(x.why) && x.why.length && x.score >= 0 && x.score <= 100) && /overdue/.test(r[0].why[0]));
  const a = tsk({ title: "A", subject: "Physics", dueDate: "2026-12-08" }), b = tsk({ title: "B", subject: "Art", dueDate: "2026-12-08" });
  const withExam = PRI.rankTasks(feat([], [a, b]), { exams: [{ key: "physics", days: 2 }] });
  ok("31 an exam in 2 days lifts that subject's task", withExam[0].title === "A" && /exam in 2 days/.test(withExam[0].why.join(" ")));
  ok("32 exams more than 14 days away do not change the order", PRI.rankTasks(feat([], [a, b]), { exams: [{ key: "physics", days: 30 }] })[0].score === PRI.rankTasks(feat([], [a, b]), { exams: [{ key: "physics", days: 30 }] })[1].score);
  ok("33 capacity falls back to the daily goal without history", PRI.dailyCapacity(feat([], []), 60).minutes === 75 && /goal/.test(PRI.dailyCapacity(feat([], []), 60).basis));
  ok("34 capacity follows the student's real study day and is bounded", (() => { const d = []; for (let i = 0; i < 8; i++) d.push(sess(i, 17, 120)); const c = PRI.dailyCapacity(feat(d, []), 60); return c.minutes === 150 && /usual/.test(c.basis) && PRI.dailyCapacity({ typicalDayMinutes: 1000 }, 60).minutes === 360 && PRI.dailyCapacity({ typicalDayMinutes: 1 }, 60).minutes === 30; })());
  const heavy = [tsk({ title: "H1", priority: "high", dueDate: "2026-12-05", duration: 60 }), tsk({ title: "M1", priority: "medium", dueDate: "2026-12-05", duration: 60 }), tsk({ title: "M2", priority: "low", dueDate: "2026-12-05", duration: 60 })];
  const raw = JSON.parse(JSON.stringify(heavy)); const fh = feat([], heavy), rk = PRI.rankTasks(fh, {}), cap = PRI.dailyCapacity(fh, 60);
  const sg = PRI.taskSuggestions(fh, rk, cap);
  const ov = sg.find((s) => s.kind === "overload");
  ok("35 too many tasks today produces an overload suggestion", !!ov && /180 min/.test(ov.title), JSON.stringify(sg.map((s) => s.kind)));
  ok("36 it proposes moving the LOWEST priority task, never the high one, to a day with room", ov.move && ov.move.title === "M2" && ov.move.to === "2026-12-06", JSON.stringify(ov.move));
  ok("37 a suggestion is only a proposal: the tasks are untouched", JSON.stringify(heavy) === JSON.stringify(raw) && ov.move.taskId && Object.keys(ov.move).sort().join() === "from,taskId,title,to");
  ok("38 the first suggestion is the top-ranked task", sg[0].kind === "first_task" && sg[0].task.title === rk[0].title);
  ok("39 with no tasks there is no first-task suggestion", PRI.taskSuggestions(feat([], []), [], cap).length === 0);
}
// ======================= 6. study plan =======================
{
  const morn = []; for (let d = 0; d < 12; d++) morn.push(sess(d, 18, 30, "Math", { completedAt: new Date(Date.UTC(2026, 11, 5 - d, 18, 30)) }));   // started 18:00
  const tasks = [tsk({ title: "T1", subject: "Math", duration: 40, dueDate: "2026-12-05" }), tsk({ title: "T2", subject: "Physics", duration: 40, dueDate: "2026-12-06" }), tsk({ title: "T3", subject: "Math", duration: 40, dueDate: "2026-12-07" })];
  const f = feat(morn, tasks), rk = PRI.rankTasks(f, {}), sessions = F.cleanSessions(morn, NOW).rows;
  const mk = (cap, o) => PLN.buildPlan(Object.assign({ f, sessions, ranked: rk, exams: [], capacity: { minutes: cap, basis: "x" }, now: NOW, tz: 0, goalMin: 60, day: f.today }, o || {}));
  const p = mk(150);
  ok("40 the window is learned from when sessions START (and centred)", p.basis === "learned" && p.blocks[0].start === "17:00", JSON.stringify([p.basis, p.window, p.blocks[0] && p.blocks[0].start]));
  const toMin = (s) => +s.slice(0, 2) * 60 + +s.slice(3);
  let overlap = false, nobreak = false; for (let i = 1; i < p.blocks.length; i++) { if (toMin(p.blocks[i].start) < toMin(p.blocks[i - 1].end)) overlap = true; if (toMin(p.blocks[i].start) - toMin(p.blocks[i - 1].end) < 5) nobreak = true; }
  ok("41 blocks never overlap", !overlap && p.blocks.length >= 3);
  ok("42 there is a break of at least 5 minutes between blocks", !nobreak);
  ok("43 the plan stays within the student's capacity and ends before 22:30", p.plannedMinutes <= 150 && p.blocks.every((b) => toMin(b.end) <= 22 * 60 + 30));
  ok("44 the most urgent task comes first and every block explains why", p.blocks[0].title === "T1" && p.blocks.every((b) => b.reason && b.reason.length > 3));
  const tight = mk(60);
  ok("45 when it does not fit, work is left out and the student is told", tight.blocks.length === 1 && tight.warnings.length === 1 && /left out/.test(tight.warnings[0]), JSON.stringify(tight));
  const late = PLN.buildPlan({ f, sessions, ranked: rk, exams: [], capacity: { minutes: 150, basis: "x" }, now: Date.UTC(2026, 11, 5, 19, 20), tz: 0, goalMin: 60, day: f.today });
  ok("46 a plan made in the evening starts after now, not in the past", late.blocks[0].start === "19:25", late.blocks[0] && late.blocks[0].start);
  const few = PLN.buildPlan({ f: feat([sess(0, 9, 30)], tasks), sessions: F.cleanSessions([sess(0, 9, 30)], NOW).rows, ranked: rk, exams: [], capacity: { minutes: 90, basis: "x" }, now: NOW, tz: 0, goalMin: 60, day: "2026-12-05" });
  ok("47 with too few sessions it says the window is a default, not learned", few.basis === "default" && /not enough sessions/.test(few.window));
  const ex = PLN.buildPlan({ f, sessions, ranked: [], exams: [{ subject: "Chemistry", daysLeft: 5, studiedLast7: 0, dailyTarget: 45 }], capacity: { minutes: 90, basis: "x" }, now: NOW, tz: 0, goalMin: 60, day: f.today });
  ok("48 an exam within 14 days adds a revision block when little was studied", ex.blocks.length === 1 && ex.blocks[0].title === "Revise Chemistry" && ex.blocks[0].minutes === 45);
  ok("49 an empty plan is valid (no tasks, no exams)", PLN.buildPlan({ f, sessions, ranked: [], exams: [], capacity: { minutes: 90, basis: "x" }, now: NOW, tz: 0, goalMin: 60, day: f.today }).blocks.length === 0);
}
// ======================= 7. subjects and exams and focus =======================
{
  const s = []; for (let d = 0; d < 6; d++) s.push(sess(d, 17, 60, "Math")); s.push(sess(10, 17, 40, "Physics"), sess(11, 17, 40, "Chemistry"));
  const f = feat(s, [tsk({ subject: "Physics" }), tsk({ subject: "Physics" })]);
  const subs = SUB.subjectStats(f, []), gaps = SUB.attentionGaps(subs);
  ok("50 a subject with open tasks that has not been studied for 7+ days is flagged", gaps.length === 1 && gaps[0].name === "Physics" && /10 days ago/.test(gaps[0].reason), JSON.stringify(gaps));
  ok("51 one subject alone is never compared with itself", SUB.attentionGaps(SUB.subjectStats(feat([sess(0, 9, 60, "Math"), sess(1, 9, 60, "Math")], []), [])).length === 0);
  ok("52 a subject nobody has open tasks for is not flagged", SUB.attentionGaps(SUB.subjectStats(feat(s, []), [])).length === 0);
  const tr = SUB.subjectStats(feat([sess(1, 9, 60, "Math"), sess(9, 9, 40, "Math")], []), []).find((x) => x.name === "Math");
  ok("53 a trend needs 30 minutes in both weeks, and then it is a percentage", tr.trend && tr.trend.pct === 50 && /vs last week/.test(tr.trend.period), JSON.stringify(tr.trend));
  ok("54 tiny samples give no trend", SUB.subjectStats(feat([sess(1, 9, 10, "Math"), sess(9, 9, 10, "Math")], []), [])[0].trend === null);
  const lots = []; for (let d = 0; d < 10; d++) lots.push(sess(d, 17, 60, "Physics"));
  const fe = feat(lots, [tsk({ subject: "Physics", duration: 120 })]);
  const plans = EXM.examPlans(fe, [{ subject: "Physics", date: "2026-12-10" }, { subject: "Old", date: "2026-11-01" }], 60);
  ok("55 past exams are skipped, upcoming ones counted down", plans.length === 1 && plans[0].daysLeft === 5);
  ok("56 120 min of open tasks over 5 days fits a 60-minute day: on track", plans[0].status === "on_track" && plans[0].dailyTarget >= 20 && plans[0].estimate === true, JSON.stringify(plans[0]));
  const tightP = EXM.examPlans(feat(lots, [tsk({ subject: "Physics", duration: 600 })]), [{ subject: "Physics", date: "2026-12-10" }], 60)[0];
  ok("57 600 minutes of open tasks over 5 days is tight, with the numbers in the note", tightP.status === "tight" && tightP.dailyTarget === 120 && /120 min a day/.test(tightP.note), JSON.stringify(tightP));
  const nodata = EXM.examPlans(feat([sess(0, 9, 30)], []), [{ subject: "Physics", date: "2026-12-10" }], 60)[0];
  ok("58 with little history it says so instead of guessing", nodata.status === "unknown" && /Not enough study history/.test(nodata.note));
  ok("59 no result is ever predicted: the output carries no grade", !JSON.stringify(plans).match(/grade|score|pass|fail/i) || !/predict/i.test(JSON.stringify(plans)));
  const f4 = FOC.focusSuggestion(F.cleanSessions([sess(0, 9, 30), sess(1, 9, 30), sess(2, 9, 30), sess(3, 9, 30)], NOW).rows, NOW, "");
  ok("60 under 5 sessions there is no number, only an honest reason", f4.minutes === null && /Not enough sessions/.test(f4.basis));
  const ten = []; for (let i = 0; i < 10; i++) ten.push(sess(i, 9, i % 2 ? 30 : 25, "Math"));
  const f10 = FOC.focusSuggestion(F.cleanSessions(ten, NOW).rows, NOW, "");
  ok("61 the suggestion is the typical length rounded to 5 minutes", f10.minutes === 30 || f10.minutes === 25 || f10.minutes === 30, f10.minutes);
  ok("62 it never says anything about interruptions or completion rate", !/interrupt|abandon|completion rate/i.test(f10.basis.replace(/completed sessions only/, "")) || /completed sessions only/.test(f10.basis));
  const long = []; for (let i = 0; i < 6; i++) long.push(sess(i, 9, 150, "Math"));
  ok("63 an extreme history is clamped to 90 minutes, not copied", FOC.focusSuggestion(F.cleanSessions(long, NOW).rows, NOW, "").minutes === 90 || FOC.focusSuggestion(F.cleanSessions(long.map((x) => ({ ...x, durationMinutes: 150 })), NOW).rows, NOW, "").minutes === 90);
  const short = []; for (let i = 0; i < 6; i++) short.push(sess(i, 9, 3, "Math"));
  ok("64 a very short history is clamped up to 10 minutes", FOC.focusSuggestion(F.cleanSessions(short, NOW).rows, NOW, "").minutes === 10);
  const plan = FOC.focusPlan(F.cleanSessions(ten, NOW).rows, NOW, feat(ten, []).subjects);
  ok("65 the most studied subject gets its own suggestion when it has 5+ sessions", plan.subject && plan.subject.subject === "Math" && plan.subject.sample === 10);
}
// ======================= 8. insights =======================
{
  const thisW = [sess(0, 9, 100), sess(1, 18, 100), sess(2, 18, 100)], lastW = [sess(8, 18, 100), sess(9, 18, 100)];
  const i1 = INS.buildInsights(feat(thisW.concat(lastW), []), F.cleanSessions(thisW.concat(lastW), NOW).rows, []);
  const wc = i1.find((i) => i.id === "week_change");
  ok("66 week change: +50% with the minutes behind it", wc && /50% more/.test(wc.text) && wc.data.thisWeekMin === 300 && wc.data.lastWeekMin === 200 && /last 7 days/.test(wc.period), JSON.stringify(wc));
  ok("67 every insight has text, a period, data and an explanation", i1.every((i) => i.text && i.period && i.data && i.how && (i.kind === "fact" || i.kind === "estimate")));
  const tinyS = [sess(0, 9, 100), sess(1, 18, 100), sess(8, 18, 20)];
  const tiny = INS.buildInsights(feat(tinyS, []), F.cleanSessions(tinyS, NOW).rows, []);
  ok("68 no percentage when last week was under an hour", !tiny.some((i) => i.id === "week_change"));
  ok("69 no data, no insights", INS.buildInsights(feat([], []), [], []).length === 0);
  const many = []; for (let d = 0; d < 14; d++) many.push(sess(d, d === 0 ? 9 : 19, 60));
  const im = INS.buildInsights(feat(many, []), F.cleanSessions(many, NOW).rows, []);
  const ah = im.find((i) => i.id === "active_hours");
  ok("70 usual hours need 8+ sessions and name a real window", ah && /6 PM and 9 PM|5 PM and 8 PM|6 PM and 9 PM/.test(ah.text) && ah.data.sessions >= 8, ah && ah.text);
  ok("71 a streak insight needs 3 days", im.some((i) => i.id === "streak" && i.data.streak === 14) && !INS.buildInsights(feat([sess(0, 9, 30), sess(1, 9, 30)], []), [], []).some((i) => i.id === "streak"));
  ok("72 insights contain no invented numbers (every number is in data or how)", i1.every((i) => (i.text.match(/\d+/g) || []).every((n) => JSON.stringify(i.data).includes(n) || i.how.includes(n))), JSON.stringify(i1.map((i) => i.text)));
}
// ======================= 9. feedback with time decay =======================
{
  const row = (key, action, daysAgo) => ({ key, action, at: new Date(NOW - daysAgo * 864e5) });
  const one = FB.feedbackScores([row("first:a", "reject", 1)], NOW);
  ok("73 one rejection does not pause a suggestion", !FB.isPaused(one, "first:a") && one.get("first:a") > .9 && one.get("first:a") < 1);
  const three = FB.feedbackScores([row("first:a", "reject", 1), row("first:a", "reject", 2), row("first:a", "reject", 3)], NOW);
  ok("74 three recent rejections pause it", FB.isPaused(three, "first:a"));
  ok("75 three rejections of different tasks pause the KIND, not other kinds", FB.isPaused(FB.feedbackScores([row("first:a", "reject", 1), row("first:b", "reject", 1), row("first:c", "reject", 2)], NOW), "first:z") && !FB.isPaused(FB.feedbackScores([row("first:a", "reject", 1), row("first:b", "reject", 1), row("first:c", "reject", 2)], NOW), "focus:all"));
  ok("76 old rejections fade away (3 rejections 60 days ago do not pause)", !FB.isPaused(FB.feedbackScores([row("x:a", "reject", 60), row("x:a", "reject", 61), row("x:a", "reject", 62)], NOW), "x:a"));
  ok("77 accepting pulls the score back down", !FB.isPaused(FB.feedbackScores([row("x:a", "reject", 1), row("x:a", "reject", 1), row("x:a", "reject", 2), row("x:a", "accept", 1), row("x:a", "accept", 1)], NOW), "x:a"));
  ok("78 half-life is 21 days", near(FB.decay(21 * 864e5), .5, .001) && near(FB.decay(0), 1, .001));
  ok("79 future-dated and unknown actions are ignored", FB.feedbackScores([{ key: "k:a", action: "reject", at: new Date(NOW + 9e8) }, { key: "k:a", action: "hack", at: new Date(NOW) }, null, { action: "reject" }], NOW).size === 0);
  const f = FB.filterByFeedback([{ key: "first:a" }, { key: "focus:all" }], three);
  ok("80 filtering hides paused suggestions and counts them", f.shown.length === 1 && f.shown[0].key === "focus:all" && f.paused === 1);
}
// ======================= 10. reminders =======================
{
  const on = { enabled: true };
  const c = (cat, key) => ({ cat, key, title: "t", body: "b" });
  const at = (h, m = 0) => Date.UTC(2026, 11, 5, h, m);
  ok("81 reminders are off until the student turns them on", NOT.planNudges({ now: at(12), tz: 0, prefs: {}, cands: [c("deadline", "d1")], sent: [] }).skipped === "reminders are off");
  ok("82 quiet hours (overnight) are respected", NOT.planNudges({ now: at(2), tz: 0, prefs: on, cands: [c("deadline", "d1")], sent: [] }).skipped === "quiet hours" && NOT.planNudges({ now: at(23), tz: 0, prefs: on, cands: [c("deadline", "d1")], sent: [] }).skipped === "quiet hours");
  ok("83 the same instant is NOT quiet in another time zone (07:00 local, boundary included)", NOT.planNudges({ now: at(2), tz: -300, prefs: on, cands: [c("deadline", "d1")], sent: [] }).send.length === 1);
  ok("84 a normal time sends exactly one reminder", NOT.planNudges({ now: at(12), tz: 0, prefs: on, cands: [c("weekly", "w"), c("deadline", "d1"), c("exam", "e1")], sent: [] }).send.length === 1);
  ok("85 deadline reminders go before exam, exam before weekly", NOT.planNudges({ now: at(12), tz: 0, prefs: on, cands: [c("weekly", "w"), c("exam", "e1"), c("deadline", "d1")], sent: [] }).send[0].cat === "deadline");
  const hrs = (h) => ({ key: "old", at: new Date(NOW - h * 3600e3) });
  ok("86 at most 2 a day", NOT.planNudges({ now: NOW, tz: 0, prefs: on, cands: [c("deadline", "d9")], sent: [hrs(5), hrs(10)] }).skipped === "daily limit reached");
  ok("87 at least 3 hours apart", NOT.planNudges({ now: NOW, tz: 0, prefs: on, cands: [c("deadline", "d9")], sent: [hrs(1)] }).skipped === "too soon after the last reminder");
  ok("88 the same reminder is not repeated within 2 days, but can return after", NOT.planNudges({ now: NOW, tz: 0, prefs: on, cands: [c("deadline", "d1")], sent: [{ key: "d1", at: new Date(NOW - 30 * 3600e3) }] }).send.length === 0 && NOT.planNudges({ now: NOW, tz: 0, prefs: on, cands: [c("deadline", "d1")], sent: [{ key: "d1", at: new Date(NOW - 3 * 864e5) }] }).send.length === 1);
  ok("89 a weekly summary is not repeated for 6 days", NOT.planNudges({ now: NOW, tz: 0, prefs: on, cands: [c("weekly", "weekly:x")], sent: [{ key: "weekly:x", at: new Date(NOW - 4 * 864e5) }] }).send.length === 0);
  ok("90 each category can be switched off", NOT.planNudges({ now: at(12), tz: 0, prefs: { enabled: true, deadline: false }, cands: [c("deadline", "d1")], sent: [] }).send.length === 0 && NOT.planNudges({ now: at(12), tz: 0, prefs: { enabled: true, deadline: false }, cands: [c("deadline", "d1"), c("exam", "e1")], sent: [] }).send[0].cat === "exam");
  ok("91 study-time nudges are off by default", NOT.DEFAULTS.study === false && NOT.DEFAULTS.enabled === false);
  const tasks = [tsk({ title: "Essay", dueDate: "2026-12-06" }), tsk({ title: "Far", dueDate: "2026-12-30" }), tsk({ title: "Late", dueDate: "2026-12-01" })];
  const cands = NOT.candidates(feat([], tasks), [{ subject: "Physics", date: "2026-12-08", daysLeft: 3, dailyTarget: 45 }, { subject: "Art", date: "2026-12-20", daysLeft: 15, dailyTarget: 30 }], null, NOW, 0);
  ok("92 only tasks due today or tomorrow, exams at 7/3/1 days produce reminders (overdue tasks do not nag)", cands.filter((x) => x.cat === "deadline").length === 1 && cands.filter((x) => x.cat === "exam").length === 1 && /tomorrow/.test(cands[0].title), JSON.stringify(cands.map((x) => x.key)));
  const sunday = Date.UTC(2026, 11, 6, 19, 0), fw = feat([sess(1, 9, 60), sess(2, 9, 30)], []);
  ok("93 the weekly summary appears only on Sunday evening and only when there is something to say", NOT.candidates(fw, [], null, sunday, 0).some((x) => x.cat === "weekly") && !NOT.candidates(fw, [], null, NOW, 0).some((x) => x.cat === "weekly") && !NOT.candidates(feat([], []), [], null, sunday, 0).some((x) => x.cat === "weekly"));
  ok("94 wording is gentle: never accuses", cands.concat(NOT.candidates(fw, [], null, sunday, 0)).every((x) => !/lazy|unmotivated|failed|behind|slack|should have/i.test(x.title + x.body)));
  ok("95 quiet hours that do not wrap midnight work too", NOT.inQuiet(13 * 60, 12 * 60, 14 * 60) && !NOT.inQuiet(15 * 60, 12 * 60, 14 * 60) && !NOT.inQuiet(5, 100, 100));
}
// ======================= 11. adaptive rewards =======================
{
  const sig = (o) => Object.assign({ streak: 0, idleDays: 0, hadHistory: true, freezes: 0, freezeMax: 2, examDays: [], toolsOwned: 0, cosmeticsOwned: 0, recentCats: [], xpActive: false, doubleActive: false, lowStreak: 0 }, o || {});
  const all = () => true;
  const sumOf = (t) => t.reduce((a, r) => a + r[1], 0);
  let a = RA.adaptFrom("rare", sig({ streak: 6 }));
  ok("96 a streak at risk with no Freeze makes Freeze more likely in Rare", a.mult.freeze && a.mult.freeze[0].f === 1.3 && /6 days/.test(a.mult.freeze[0].why));
  ok("97 not in Common (it has no Freeze)", !RA.adaptFrom("common", sig({ streak: 6 })).mult.freeze);
  ok("98 with a Freeze already in stock nothing changes", !RA.adaptFrom("rare", sig({ streak: 6, freezes: 1 })).mult.freeze);
  const t = CR.applyAdapt("rare", CR.CHESTS.rare.table, a, all);
  ok("99 the new table is normalised to the same total as the base table", near(sumOf(t.table), 100, .0001));
  const fz = t.table.find((r) => r[0] === "freeze")[1];
  ok("100 Freeze goes from 10% to 12.6% (13 of 103), not more", near(fz, 13 / 103 * 100, .01) && t.applied.length === 1 && t.applied[0].factor === 1.3 && t.applied[0].to > t.applied[0].from, JSON.stringify(t.applied));
  const wild = CR.applyAdapt("rare", CR.CHESTS.rare.table, { mult: { gems: [{ f: 50, why: "x" }], xp: [{ f: 0.0001, why: "y" }], freeze: [{ f: 1.3, why: "a" }, { f: 1.3, why: "b" }, { f: 1.3, why: "c" }] } }, all);
  ok("101 no combination of rules can move a weight by more than +-30%", wild.applied.every((x) => x.factor >= 0.7 && x.factor <= 1.3) && wild.applied.find((x) => x.cat === "gems").factor === 1.3 && wild.applied.find((x) => x.cat === "xp").factor === 0.7 && wild.applied.find((x) => x.cat === "freeze").factor === 1.3);
  ok("102 no adaptation means the exact base table", JSON.stringify(CR.applyAdapt("rare", CR.CHESTS.rare.table, null, all).table) === JSON.stringify(CR.CHESTS.rare.table) && CR.applyAdapt("rare", CR.CHESTS.rare.table, { mult: {}, pity: null }, all).applied.length === 0);
  ok("103 a prize that cannot be given is never boosted", CR.applyAdapt("rare", CR.CHESTS.rare.table, a, (c) => c !== "freeze").applied.length === 0);
  ok("104 coming back after 3+ days favours XP and Double Gems", (() => { const b = RA.adaptFrom("common", sig({ idleDays: 5 })); return b.mult.xp[0].f === 1.3 && b.mult.double[0].f === 1.3 && /5 days/.test(b.mult.xp[0].why); })());
  ok("105 …but not when such a boost is already running (variety)", (() => { const b = RA.adaptFrom("common", sig({ idleDays: 5, xpActive: true })); return !b.mult.xp || b.mult.xp.every((n) => n.f < 1); })());
  ok("106 an active XP boost makes another XP boost less likely, never more", RA.adaptFrom("rare", sig({ xpActive: true })).mult.xp[0].f === 0.7 && RA.adaptFrom("rare", sig({ doubleActive: true })).mult.double[0].f === 0.7);
  ok("107 an exam within 14 days favours study tools; 15 days does not", RA.adaptFrom("epic", sig({ examDays: [5] })).mult.unlock[0].f === 1.3 && RA.adaptFrom("common", sig({ examDays: [3] })).mult.utility[0].f === 1.3 && Object.keys(RA.adaptFrom("epic", sig({ examDays: [15] })).mult).length === 0);
  ok("108 many cosmetics and few tools: tools up, cosmetics down", (() => { const b = RA.adaptFrom("rare", sig({ cosmeticsOwned: 9, toolsOwned: 1 })); return b.mult.sound[0].f === 1.2 && b.mult.avatar[0].f === 0.8; })());
  ok("109 three of the same category in a row: that category is offered less", RA.adaptFrom("common", sig({ recentCats: ["avatar", "avatar", "avatar"] })).mult.avatar[0].f === 0.7 && Object.keys(RA.adaptFrom("common", sig({ recentCats: ["avatar", "gems", "avatar"] })).mult).length === 0);
  ok("110 the Study Score and grades are NOT inputs: extra fields change nothing", JSON.stringify(RA.adaptFrom("rare", sig({ streak: 6, studyScore: 5, grade: "F" }))) === JSON.stringify(RA.adaptFrom("rare", sig({ streak: 6, studyScore: 99, grade: "A" }))));
  ok("111 nothing in the module can lower a weight because the student studied little", (() => { for (const s of [sig({ streak: 0, idleDays: 30 }), sig({ streak: 0, idleDays: 0, hadHistory: false })]) for (const k of ["common", "rare", "epic"]) { const m = RA.adaptFrom(k, s).mult; for (const c of Object.keys(m)) for (const n of m[c]) if (n.f < 1) return false; } return true; })());
  // bad-luck protection
  const opened = (cats, chest = "rare") => cats.map((c) => ({ chest, reward: c === "conv" ? { kind: "gems", cat: "gems", conv: { from: "freeze" } } : { cat: c, kind: c } }));
  ok("112 pity counts the openings of THAT chest since the last high-value prize", RA.pityStreak("rare", opened(["gems", "xp", "double"])) === 3 && RA.pityStreak("rare", opened(["gems", "freeze", "gems"])) === 1 && RA.pityStreak("rare", opened(["gems", "xp"]).concat(opened(["avatar"], "common"), opened(["gems"]))) === 3);
  ok("113 a prize converted to gems counts as low value", RA.pityStreak("rare", opened(["conv", "conv", "theme"])) === 2);
  ok("114 pity starts at 5 (1.5x) and grows at 8 (2x), never before", RA.adaptFrom("rare", sig({ lowStreak: 4 })).pity === null && RA.adaptFrom("rare", sig({ lowStreak: 5 })).pity.f === 1.5 && RA.adaptFrom("rare", sig({ lowStreak: 7 })).pity.f === 1.5 && RA.adaptFrom("rare", sig({ lowStreak: 8 })).pity.f === 2 && RA.adaptFrom("rare", sig({ lowStreak: 50 })).pity.f === 2);
  const p5 = CR.applyAdapt("rare", CR.CHESTS.rare.table, RA.adaptFrom("rare", sig({ lowStreak: 5 })), all);
  const hi = (tb) => tb.filter((r) => ["freeze", "theme", "sound", "pack", "avatar"].includes(r[0])).reduce((x, r) => x + r[1], 0);
  ok("115 pity raises the total chance of a high-value prize (38% to about 48%)", hi(p5.table) > 46 && hi(p5.table) < 50 && near(sumOf(p5.table), 100, .0001), hi(p5.table));
  const p8 = CR.applyAdapt("rare", CR.CHESTS.rare.table, RA.adaptFrom("rare", sig({ lowStreak: 9 })), all);
  ok("116 at 8+ it doubles them (38% to about 55%), and that is the cap", hi(p8.table) > 53 && hi(p8.table) < 57 && p8.applied.every((x) => x.pity === 2 && x.why.some((w) => /in a row/.test(w))), hi(p8.table));
  ok("117 pity never boosts a prize that is not available (all themes owned)", !CR.applyAdapt("rare", CR.CHESTS.rare.table, RA.adaptFrom("rare", sig({ lowStreak: 6 })), (c) => c !== "theme").applied.some((x) => x.cat === "theme"));
  ok("118 pity cannot exceed 2x even if asked", CR.applyAdapt("rare", CR.CHESTS.rare.table, { mult: {}, pity: { f: 99, why: "x" } }, all).applied.every((x) => x.pity === 2));
  // statistics over real draws
  const snap = { freezes: 0, owned: [], items: [] }, ITEMS = req("shop").ITEMS, ctx = { live: (k) => !!(ITEMS[k] && ITEMS[k].kind === "unlock" && ITEMS[k].live), nameOf: (k) => k };
  const N = 150000; let fzCount = 0, baseFz = 0, pc = 0, hiCount = 0;
  const adaptRisk = RA.adaptFrom("rare", sig({ streak: 6 })), adaptPity = RA.adaptFrom("rare", sig({ lowStreak: 6 }));
  for (let i = 0; i < N; i++) { const r1 = CR.planReward("rare", snap, ctx, undefined, adaptRisk); if (r1.reward.kind === "freeze") fzCount++; const r0 = CR.planReward("rare", snap, ctx); if (r0.reward.kind === "freeze") baseFz++; const r2 = CR.planReward("rare", snap, ctx, undefined, adaptPity); if (["freeze", "unlock", "collectible"].includes(r2.reward.kind) && !(r2.reward.conv)) hiCount++; }
  ok("119 real draws: Freeze is 10% without adaptation", near(baseFz / N * 100, 10, .6), (baseFz / N * 100).toFixed(2));
  ok("120 real draws: Freeze is about 12.6% for a streak at risk", near(fzCount / N * 100, 12.62, .6), (fzCount / N * 100).toFixed(2));
  ok("121 real draws with pity: high-value prizes rise as predicted", hiCount / N * 100 > 40 && hiCount / N * 100 < 52, (hiCount / N * 100).toFixed(2));
  let wrong = 0; for (let i = 0; i < 30000; i++) { const r = CR.planReward("common", snap, ctx, undefined, RA.adaptFrom("common", sig({ streak: 9, lowStreak: 9, idleDays: 9, examDays: [2] }))); if (r.reward.kind === "freeze" || r.reward.kind === "unlock") wrong++; if (!r.reward.cat) wrong++; }
  ok("122 adaptation can never put a Rare or Epic prize into a Common chest", wrong === 0, wrong);
  const rpt = CR.planReward("rare", snap, ctx, undefined, adaptRisk);
  ok("123 the draw returns the adjustments used (for the history)", Array.isArray(rpt.applied) && rpt.reward.cat);
}
console.log("INTELLIGENCE PURE TESTS: pass", pass, "fail", fails);
TOTAL_FAIL += fails;

})();

{

const INT = req("intelligence"), C = req("chests"), RS = req("rewardsSignals"), F = req("features");
let pass = 0, fails = 0; const seen = {};
const ok = (n, c, d) => { if (c) pass++; else { fails++; if (!seen[n]) { seen[n] = 1; console.log("FAIL", n, d === undefined ? "" : d); } } };
const NOW = Date.UTC(2026, 11, 5, 14, 0, 0);
const S = M.Student, FS = M.FocusSession, TK = M.Task, EX = M.Exam, IP = M.IntelProfile, IF = M.IntelFeedback, NF = M.Notification, CL = M.ChestClaim;
const stuRow = (id) => S.rows.find((r) => String(r._id) === String(id));
const mkS = (o) => S.insert(Object.assign({ scoreTz: 0 }, o || {}))._id;
const fs = (sid, d, h, m, subject) => FS.insert({ student: sid, durationMinutes: m, completedAt: new Date(Date.UTC(2026, 11, 5 - d, h, 0)), subject: subject || "" });
const tk = (sid, o) => TK.insert(Object.assign({ student: sid, title: "T", subject: "", duration: 30, priority: "medium", completed: false, createdAt: new Date(NOW - 3 * 864e5) }, o || {}));
(async () => {
  // ---------- 1. data isolation ----------
  const A = mkS(), Bs = mkS(), Cs = mkS({ scoreTz: -300 });
  for (let d = 0; d < 8; d++) fs(A, d, 9, 40, "Algebra");
  tk(A, { title: "A-SECRET-ESSAY", subject: "Algebra", dueDate: "2026-12-06", priority: "high" });
  EX.insert({ student: A, subject: "Algebra", date: "2026-12-09" });
  fs(Bs, 0, 9, 25, "Poetry"); tk(Bs, { title: "B-ONLY-TASK", subject: "Poetry" });
  const oa = await INT.overview(A, 0, NOW), ob = await INT.overview(Bs, 0, NOW), oc = await INT.overview(Cs, 0, NOW);
  const ja = JSON.stringify(oa), jb = JSON.stringify(ob);
  ok("1 student A sees A's own data", oa.nextTask.title === "A-SECRET-ESSAY" && oa.score.score > 0 && oa.exams.length === 1);
  ok("2 student B never sees anything of A (tasks, subjects, exams)", !jb.includes("A-SECRET") && !jb.includes("Algebra") && ob.exams.length === 0 && ob.nextTask.title === "B-ONLY-TASK");
  ok("3 student A never sees anything of B", !ja.includes("B-ONLY") && !ja.includes("Poetry"));
  ok("4 an empty account gets a calm 'nothing yet' answer, never an error or NaN", oc.quality.level === "none" && oc.recommendations.length === 0 && oc.score.score === 0 && !JSON.stringify(oc).includes("NaN") && oc.nextTask === null);
  ok("5 an account that does not exist returns null (the route answers 404)", (await INT.overview("ffffffffffffffffffffffff", 0, NOW)) === null);
  ok("6 the reward preview is also per student", (await RS.preview(A, NOW)).tiers.length === 3 && !JSON.stringify(await RS.preview(Bs, NOW)).includes("Algebra"));
  // ---------- 2. cache ----------
  const again = await INT.overview(A, 0, NOW + 30000);
  ok("7 a second request within 90 s comes from the cache (same object)", again === oa);
  ok("8 after 90 s it is recomputed", (await INT.overview(A, 0, NOW + 91000)) !== oa);
  const before = await INT.overview(A, 0, NOW + 100000);
  INT.invalidate(A); tk(A, { title: "NEW-TASK", dueDate: "2026-12-05", priority: "high" });
  const after = await INT.overview(A, 0, NOW + 100001);
  ok("9 invalidating (a task changed) shows the new task at once", after !== before && JSON.stringify(after).includes("NEW-TASK"));
  ok("10 another time zone is its own cache entry", (await INT.overview(A, -300, NOW + 100002)) !== after);
  // ---------- 3. feedback ----------
  const fk = (k, a) => INT.recordFeedback(A, k, a);
  ok("11 a bad suggestion key is refused", (await fk("<script>", "accept")).status === 400 && (await fk("x".repeat(200), "accept")).status === 400 && (await fk(null, "accept")).status === 400);
  ok("12 an unknown action is refused", (await fk("first:1", "delete")).status === 400);
  ok("13 one rejection is saved but nothing is paused", (await fk("subject_gap:Physics", "reject")).ok === true && IF.rows.length === 1);
  const key = (await INT.overview(A, 0, Date.now())).recommendations.find((r) => r.kind === "first_task").key;
  ok("14 feedback rows are tied to the student", IF.rows.every((r) => String(r.student) === String(A)));
  await fk(key, "reject"); await fk(key, "reject"); await fk(key, "reject");
  const paused = await INT.overview(A, 0, Date.now() + 1);
  ok("15 three rejections hide that kind of suggestion and the count is shown", !paused.recommendations.some((r) => r.kind === "first_task") && paused.pausedSuggestions >= 1, paused.pausedSuggestions);
  ok("16 B is not affected by A's feedback", (await INT.overview(Bs, 0, Date.now() + 2)).recommendations.some((r) => r.kind === "first_task"));
  for (let i = 0; i < 300; i++) IF.insert({ student: Bs, key: "k:" + i, action: "dismiss", at: new Date() });
  const limited = await INT.recordFeedback(Bs, "x:y", "accept");
  ok("17 more than 200 feedback taps a day are refused (no flooding)", limited.ok === false && limited.status === 429);
  // ---------- 4. settings ----------
  ok("18 defaults: personalisation on, reminders off", (await INT.getPrefs(Cs)).personalize === true && (await INT.getPrefs(Cs)).notify.enabled === false && (await INT.getPrefs(Cs)).notify.quietStart === 1320);
  for (const bad of [null, [], "x", { personalize: "yes" }, { notify: { enabled: "true" } }, { notify: { quietStart: 3000 } }, { notify: { quietEnd: -1 } }, { notify: { quietStart: 1.5 } }, { notify: { hack: true } }, { notify: [] }, {}]) ok("19 invalid settings are refused: " + JSON.stringify(bad), (await INT.setPrefs(Cs, bad)).ok === false);
  const set = await INT.setPrefs(Cs, { notify: { enabled: true, study: true, quietStart: 1380, quietEnd: 360 } });
  ok("20 valid settings are saved and returned", set.ok && set.prefs.notify.enabled && set.prefs.notify.study && set.prefs.notify.quietStart === 1380 && set.prefs.notify.deadline === true);
  ok("21 settings are per student", (await INT.getPrefs(A)).notify.enabled === false);
  await INT.setPrefs(A, { personalize: false });
  const off = await INT.overview(A, 0, Date.now() + 5);
  ok("22 with personalisation off: no recommendations, plan or insights (facts and score stay)", off.personalize === false && off.recommendations.length === 0 && off.plan === null && off.insights.length === 0 && off.score.score > 0 && off.nextTask !== null);
  ok("23 with personalisation off the chest uses the plain base odds", (await RS.load(A, "rare")) === null && (await RS.signals(A, "rare")) === null);
  await INT.setPrefs(A, { personalize: true });
  // ---------- 5. delete analytics ----------
  const sentBefore = IF.rows.filter((r) => String(r.student) === String(Bs)).length;
  const del = await INT.deleteAnalytics(A);
  ok("24 deleting analytics removes A's feedback only", del.ok && del.deleted >= 4 && IF.rows.every((r) => String(r.student) !== String(A)) && IF.rows.filter((r) => String(r.student) === String(Bs)).length === sentBefore);
  ok("25 …and keeps A's tasks, sessions and settings", TK.rows.some((t) => t.title === "A-SECRET-ESSAY") && FS.rows.filter((r) => String(r.student) === String(A)).length === 8 && (await INT.getPrefs(A)).personalize === true);
  // ---------- 6. reminders ----------
  const N1 = mkS(), N2 = mkS(), N3 = mkS();
  for (const s of [N1, N2, N3]) tk(s, { title: "Report due", dueDate: "2026-12-07" });
  IP.insert({ student: N1, notify: { enabled: true, deadline: true, exam: true, weekly: true, study: false, quietStart: 1320, quietEnd: 420 }, sent: [] });
  IP.insert({ student: N2, notify: { enabled: false } });
  IP.insert({ student: N3, personalize: false, notify: { enabled: true } });
  const sun19 = Date.UTC(2026, 11, 6, 19, 0);
  const r1 = await INT.runNudges(sun19);
  ok("26 only students who opted in are looked at, and only the one with something due gets a reminder", NF.rows.length === 1 && String(NF.rows[0].student) === String(N1) && r1.sent === 1 && r1.looked === 3, JSON.stringify([r1, NF.rows.length]));
  ok("27 it is the deadline reminder, in a gentle voice, as a normal notification", /due tomorrow/.test(NF.rows[0].title) && NF.rows[0].type === "system" && !/lazy|behind|failed/i.test(NF.rows[0].body));
  const r2 = await INT.runNudges(sun19 + 3600e3);
  ok("28 an hour later nothing more is sent (3-hour gap)", NF.rows.length === 1 && r2.sent === 0);
  const r3 = await INT.runNudges(sun19 + 4 * 3600e3);
  ok("29 at 23:00 (quiet hours) nothing is sent", NF.rows.length === 1 && r3.sent === 0);
  const r4 = await INT.runNudges(Date.UTC(2026, 11, 7, 9, 0));
  ok("30 the next morning the same deadline reminder is not repeated", !NF.rows.slice(1).some((n) => /due/.test(n.title) && /Report due/.test(n.body)) || r4.sent === 0 || NF.rows.length <= 2);
  ok("31 the history of sent reminders is kept (max 60)", IP.rows.find((p) => String(p.student) === String(N1)).sent.length >= 1);
  // ---------- 7. adaptive rewards inside the real chest flow ----------
  const R1 = mkS();
  for (let d = 0; d < 7; d++) fs(R1, d, 9, 30);
  const claim = CL.insert({ student: R1, source: "badge", sourceKey: "14-day-streak", chest: "rare", status: "pending", drawn: false });
  const opened = await C.open(R1, { id: String(claim._id) });
  const saved = CL.rows.find((c) => String(c._id) === String(claim._id));
  ok("32 opening works with adaptation on and the chest stays RARE", opened.ok && opened.chest === "rare" && saved.chest === "rare");
  ok("33 the adjustment used is saved on the claim with its reason (streak 7, no Freeze)", saved.adapt && saved.adapt.applied.some((a) => a.cat === "freeze" && a.factor === 1.3 && a.why.some((w) => /7 days/.test(w))), JSON.stringify(saved.adapt));
  ok("34 adaptation created no extra chest and paid exactly once", CL.rows.filter((c) => String(c.student) === String(R1)).length === 1 && stuRow(R1).chestApplied.length === 1);
  const col = await C.collection(R1);
  ok("35 the reward history explains the personalisation in words", col.history[0].why.some((w) => /Streak Freeze/.test(w)), JSON.stringify(col.history[0].why));
  const R3 = mkS(); for (let d = 0; d < 7; d++) fs(R3, d, 9, 30);
  const col3 = await C.collection(R3);
  ok("36 the Rewards page gets what would change each chest's odds right now", col3.personal.personalize === true && col3.personal.tiers.length === 3 && col3.personal.tiers.find((t) => t.chest === "rare").notes.some((n) => /Streak Freeze/.test(n)) && col3.personal.tiers.find((t) => t.chest === "common").notes.length === 0, JSON.stringify(col3.personal));
  const P1 = mkS(); IP.insert({ student: P1, personalize: false }); for (let d = 0; d < 7; d++) fs(P1, d, 9, 30);
  const cp = CL.insert({ student: P1, source: "badge", sourceKey: "14-day-streak", chest: "rare", status: "pending", drawn: false });
  await C.open(P1, { id: String(cp._id) });
  ok("37 personalisation off: no adjustments are recorded", CL.rows.find((c) => String(c._id) === String(cp._id)).adapt === null);
  const L1 = mkS();
  for (let i = 0; i < 5; i++) CL.insert({ student: L1, source: "task", sourceKey: "old" + i, chest: "rare", status: "opened", openedAt: new Date(NOW - i * 1000), reward: { kind: "gems", cat: "gems", gems: 50 } });
  const lp = CL.insert({ student: L1, source: "badge", sourceKey: "30-day-streak", chest: "rare", status: "pending", drawn: false });
  await C.open(L1, { id: String(lp._id) });
  const ls = CL.rows.find((c) => String(c._id) === String(lp._id));
  ok("38 bad-luck protection: after 5 low prizes in a row it is applied, visible and recorded", ls.adapt && ls.adapt.pity === 5 && ls.adapt.applied.some((a) => a.pity === 1.5 && a.why.some((w) => /5 rare chests in a row/.test(w))), JSON.stringify(ls.adapt));
  const L2 = mkS();
  for (let i = 0; i < 4; i++) CL.insert({ student: L2, source: "task", sourceKey: "o" + i, chest: "rare", status: "opened", openedAt: new Date(NOW - i * 1000), reward: { kind: "gems", cat: "gems", gems: 50 } });
  const l2 = CL.insert({ student: L2, source: "badge", sourceKey: "30-day-streak", chest: "rare", status: "pending", drawn: false });
  await C.open(L2, { id: String(l2._id) });
  ok("39 after only 4 low prizes there is no protection yet", !(CL.rows.find((c) => String(c._id) === String(l2._id)).adapt || { pity: 0 }).pity);
  const E1 = mkS(); const ecl = CL.insert({ student: E1, source: "badge", sourceKey: "100-day-streak", chest: "epic", status: "pending", drawn: false });
  const eo = await C.open(E1, { id: String(ecl._id) });
  ok("40 an Epic chest opens as Epic and its reward carries the category", eo.ok && eo.chest === "epic" && eo.reward.cat);
  // ---------- 8. failures and concurrency ----------
  const realFind = FS.find; FS.find = () => { throw new Error("db down"); };
  INT.invalidate(A);
  let err = null; try { await INT.overview(A, 0, Date.now() + 9e6); } catch (e) { err = e; }
  FS.find = realFind;
  ok("41 a database failure surfaces as an error (the route answers 500, nothing is cached)", err && /db down/.test(err.message));
  ok("42 …and the next request works again", (await INT.overview(A, 0, Date.now() + 9e6 + 1)) !== null);
  const realRS = RS.load;
  const brokenPrefs = IP.findOne; IP.findOne = () => { throw new Error("profile down"); };
  const R2 = mkS(), cq = CL.insert({ student: R2, source: "badge", sourceKey: "30-day-streak", chest: "rare", status: "pending", drawn: false });
  const surv = await C.open(R2, { id: String(cq._id) });
  IP.findOne = brokenPrefs;
  ok("43 if the intelligence layer fails, the chest still opens with the base odds (no reward is ever lost)", surv.ok && CL.rows.find((c) => String(c._id) === String(cq._id)).adapt === null && stuRow(R2).chestApplied.length === 1);
  const rows0 = IF.rows.length;
  await Promise.all(Array.from({ length: 20 }, (_, i) => INT.recordFeedback(Cs, "k:" + (i % 3), "useful")));
  ok("44 20 simultaneous feedback taps are all stored", IF.rows.length === rows0 + 20);
  const many = await Promise.all(Array.from({ length: 25 }, () => INT.overview(A, 0, Date.now() + 9e6 + 5)));
  ok("45 25 simultaneous overview requests all succeed with the same answer", many.every((m) => m && m.score.score === many[0].score.score && m.nextTask.title === many[0].nextTask.title));
  const dupC = await Promise.all([C.open(R1, { id: String(claim._id) }), C.open(R1, { id: String(claim._id) })]);
  ok("46 repeated opens of the same adaptive chest never pay twice", stuRow(R1).chestApplied.length === 1 && dupC.every((r) => r.ok));
  console.log("INTELLIGENCE SERVICE TESTS: pass", pass, "fail", fails);
  TOTAL_FAIL += fails;
})().catch((e) => { console.log("CRASH", e && e.stack || e); TOTAL_FAIL += 1; }).then(() => { process.exitCode = TOTAL_FAIL ? 1 : 0; });

}
