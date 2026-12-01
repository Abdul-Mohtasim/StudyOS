/* On-device "smart" state for study notifications. Plain rules on the student's own data. Nothing is sent anywhere. */
import { usualHour, subjectPriority } from "./brain.js";

const lc = (s) => String(s || "").toLowerCase();
const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

export function buildSmartState({ tasks = [], cards = [], sessions = [], goal = 60, todayMin = 0, streak = 0, exams = [], grades = [], name = "" } = {}) {
  const now = new Date(), today0 = day0(now), nowMs = now.getTime();
  const mapped = tasks.map((t) => {
    const mins = parseInt(String(t.time || "25"), 10) || 25;
    let when = "later";
    if (t.dueDate) { const d = new Date(t.dueDate + "T12:00:00").getTime(); when = d < today0 ? "overdue" : d < today0 + 864e5 ? "today" : "later"; }
    return { title: t.title, subject: t.subject, done: !!t.completed, minutes: mins, when, completedAt: t.completedAt };
  });
  const open = mapped.filter((t) => !t.done);
  const overdue = open.filter((t) => t.when === "overdue").length;
  const cardsDue = cards.filter((c) => !c.dueAt || new Date(c.dueAt).getTime() <= nowMs).length;
  const upcoming = exams.map((e) => ({ subject: e.subject, days: Math.ceil((new Date(e.date).getTime() - nowMs) / 864e5) })).filter((e) => Number.isFinite(e.days) && e.days >= 0).sort((a, b) => a.days - b.days);
  const D = { tasks: mapped, subjects: [...new Set(mapped.map((t) => t.subject).filter(Boolean))], exams: upcoming };
  const gr = grades.map((g) => ({ subject: g.subject, percent: Number(g.percent) || 0 }));
  const pri = subjectPriority(D, gr);
  let nextStop = null;
  for (const p of pri) {
    const mine = open.filter((t) => lc(t.subject) === lc(p.subject)).sort((a, b) => (a.when === "overdue" ? 0 : a.when === "today" ? 1 : 2) - (b.when === "overdue" ? 0 : b.when === "today" ? 1 : 2) || a.minutes - b.minutes);
    if (mine.length) {
      const w = p.why && p.why[0];
      let why = "";
      if (w) why = w[0] === "exam" ? `Exam in ${w[1]} day${w[1] === 1 ? "" : "s"}.` : w[0] === "overdue" ? "It is overdue." : w[0] === "weak" ? `Your average here is ${w[1]}%.` : w[0] === "idle" ? "You have not studied it this week." : "";
      nextStop = { subject: p.subject, title: mine[0].title, min: mine[0].minutes, why };
      break;
    }
  }
  const weak = pri.find((p) => p.avg !== null && p.avg < 70);
  // week: Monday to Sunday, using the weekly-target days the student chose
  let mask = "1111111", gMin = Math.max(5, goal);
  try { const m = localStorage.getItem("studyos_wk_mask"); if (m && /^[01]{7}$/.test(m)) mask = m; } catch { /* ignore */ }
  const dow = (now.getDay() + 6) % 7, mon0 = today0 - dow * 864e5;
  let weekMin = 0;
  sessions.forEach((s) => { const at = new Date(s.completedAt).getTime(); if (Number.isFinite(at) && at >= mon0) weekMin += Number(s.durationMinutes) || 0; });
  const days = mask.split("").filter((x) => x === "1").length, target = gMin * days;
  const left = Math.max(0, target - weekMin);
  let daysLeft = 0;
  for (let i = dow + 1; i < 7; i += 1) if (mask[i] === "1") daysLeft += 1;
  if (mask[dow] === "1" && todayMin < gMin) daysLeft += 1;
  const need = daysLeft ? Math.ceil(left / daysLeft / 5) * 5 : 0;
  const uh = usualHour(sessions.map((s) => s.completedAt).filter(Boolean).sort().reverse().slice(0, 40));
  // the friends' race, as last seen in the League (kept on this phone). Older than two days: ignored.
  let social = null;
  try { const s = JSON.parse(localStorage.getItem("studyos.social.v1") || "null"); if (s && Date.now() - s.at < 2 * 864e5) social = s; } catch { social = null; }
  return {
    social,
    name, streak, goalMin: gMin, todayMin: Math.round(todayMin), bestHour: uh ? uh.hour : null,
    weekTarget: target, weekMin: Math.round(weekMin), weekLeft: left, weekPct: target ? Math.round(weekMin / target * 100) : 0, weekNeed: need, weekStart: mon0,
    nextStop, openTasks: open.length, overdue, cardsDue,
    exam: upcoming[0] && upcoming[0].days <= 14 ? upcoming[0] : null,
    weak: weak ? { subject: weak.subject, avg: Math.round(weak.avg) } : null,
  };
}
