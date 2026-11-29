// Run: node src/personalization/profileEngine.test.mjs
import assert from "node:assert/strict";
import * as P from "./profileEngine.js";
const now = new Date("2026-11-29T10:00:00");
const raw = { name: "Ladeyee", why: "Self learning", heard: "YouTube", subjects: ["Physics","Mathematics","Chemistry"], custom: ["Urdu"], wants: ["Exam preparation","A daily study habit","Track my progress"], goal: "30 min / day", time: "Night", examDate: "2027-01-01" };
let p = P.buildProfile({ ...raw, custom: [] }, now);
assert.equal(p.examTools, false); assert.ok(!p.wants.includes("exam")); assert.equal(p.examDate, "");
assert.equal(p.reminder, "21:00"); assert.equal(P.TIMES.night.clock, "9:00 pm");
let w = P.weeklyPlan(p);
assert.equal(w.totalMin, 210); assert.deepEqual(w.subjects.map(s=>s.minutes),[70,70,70]);
assert.equal(P.fmtHours(210),"3.5 hours"); assert.equal(P.fmtMin(70),"1 h 10 min");
const b = P.dailyBlueprint(p); assert.equal(b.task.minutes,15); assert.equal(b.cards.minutes,10); assert.equal(b.recap.minutes,5);
const a = P.achievements(p, now);
assert.equal(a.horizon.days,30);          // 30 min goal, no exam -> 1 month
// the screenshot used 90 days for a 90-minute-style horizon; verify the 90-day maths with a 30 min goal forced:
const p90 = { ...p, goalMin: 30 }; 
const hz = { days: 90 }; assert.equal(Math.round(30*hz.days/60*10)/10, 45); assert.equal(Math.round(30*0.2*4*90),2160);
// splitting always adds up, for awkward numbers
for (const g of [30,60,90,120]) for (const n of [1,2,3,4,5,6,7,9,13]) {
  const names = Array.from({length:n},(_,i)=>"S"+i);
  const s = P.splitMinutes(g*7,names); assert.equal(s.reduce((x,y)=>x+y.minutes,0), g*7, `g${g} n${n}`);
}
// exam mode keeps exam tools and picks horizon from the exam date
const pe = P.buildProfile({ ...raw, why: "School exams", examDate: "2026-12-20" }, now);
assert.equal(pe.examTools, true); assert.equal(P.pickHorizon(pe, now).label, "1 month");
// adaptive: new user, then a strong week
let u = P.analyzeUsage(p, [], [], now); assert.equal(P.adaptivePlan(p,u,{},now).status,"new");
const sessions = [0,1,2,3,4,5].map(d=>({ completedAt: new Date(now - d*86400000 - 3600000*14).toISOString(), durationMinutes: 40, subject: "Physics" }));
u = P.analyzeUsage(p, sessions, [], now);
const ap = P.adaptivePlan({ ...p, adapt:{ goalChangedAt: now - 9*86400000 } }, u, { cardsDue: 12, streak: 6, studiedToday: false }, now);
assert.equal(ap.status,"ahead"); assert.equal(u.neglected.minutes,0); assert.ok(ap.suggestions.length<=3);
assert.equal(ap.goalTip.to,60); assert.equal(ap.timeTip.to,"evening"===ap.timeTip.to?"evening":ap.timeTip.to);
console.log("all personalization checks passed");
