// StudyOS personalisation engine.
// Turns the answers from the new-user questions into one "profile" and keeps it on the phone, so the app can use it
// before the student has signed in (the questions save here as soon as each answer is picked) and after.
// Everything here is plain functions: the same numbers are used by the onboarding pages, the home screen and the reminders.

const PROFILE_KEY = "studyos_profile";
const DRAFT_KEY = "studyos_profile_draft";
const COACH_KEY = "studyos_coach_stats";

export const TIME_WINDOWS = {
  morning: { label: "Morning", time: "07:30", say: "7:30 am", from: 5, to: 11, perk: "A fresh brain remembers more. Study first, then the day is yours." },
  afternoon: { label: "Afternoon", time: "14:00", say: "2:00 pm", from: 12, to: 16, perk: "Use the after-school dip for easy wins like flashcards and notes." },
  evening: { label: "Evening", time: "18:30", say: "6:30 pm", from: 17, to: 20, perk: "Review what you learned today while it is still fresh." },
  night: { label: "Night", time: "21:00", say: "9:00 pm", from: 21, to: 26, perk: "Quiet hours help deep focus. Stop on time so you still sleep well." },
};

// A user-picked exact time (the "Custom time" option) becomes its own window here,
// so every downstream calculation (reminder, coach, best-time note) treats it exactly
// like morning/afternoon/evening/night — just built from the HH:MM the user chose.
const pad2 = (n) => String(n).padStart(2, "0");
export function setCustomTimeWindow(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  if (!m) { delete TIME_WINDOWS.custom; return null; }
  const h = Math.max(0, Math.min(23, parseInt(m[1], 10))), min = Math.max(0, Math.min(59, parseInt(m[2], 10)));
  const ampm = h === 0 ? "12:" + pad2(min) + " am" : h < 12 ? `${h}:${pad2(min)} am` : h === 12 ? `12:${pad2(min)} pm` : `${h - 12}:${pad2(min)} pm`;
  const from = h, to = (h + 4) % 24;
  TIME_WINDOWS.custom = { label: "Custom time", time: `${pad2(h)}:${pad2(min)}`, say: ampm, from, to, perk: "Your own time, your own pace. We'll remind you right on schedule." };
  return TIME_WINDOWS.custom;
}

const GOAL_BY_LABEL = (s) => {
  const m = /(\d+(?:\.\d+)?)\s*(min|hour|hr|h)/i.exec(String(s || ""));
  if (!m) return 0;
  const n = parseFloat(m[1]);
  return /^m/i.test(m[2]) ? Math.round(n) : Math.round(n * 60);
};

const clean = (v) => String(v || "").replace(/\s+/g, " ").trim();
const firstName = (v) => clean(v).split(" ")[0];
const pad = (n) => String(n).padStart(2, "0");
const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

export function fmtMin(m) {
  m = Math.max(0, Math.round(m));
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60), r = m % 60;
  return r ? `${h} h ${r} min` : `${h} h`;
}
export function fmtHours(minutes) {
  const h = Math.round((minutes / 60) * 10) / 10;
  return `${String(h).replace(/\.0$/, "")} ${h === 1 ? "hour" : "hours"}`;
}

// "School exams" and "Entrance exams" turn on the exam tools. "College" and "Self learning" use the normal app without exams.
export function modeOf(why) {
  return /school|entrance/i.test(String(why || "")) ? "exam" : "general";
}

export function daysUntil(iso, now = new Date()) {
  if (!iso) return null;
  const a = new Date(`${iso}T12:00:00`), b = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (Number.isNaN(a.getTime())) return null;
  return Math.round((a - b) / 86400000);
}

// raw: { name, why, heard, subjects[], wants[], examIso, focus, goalMin, bestTime }
export function buildProfile(raw = {}, now = new Date()) {
  const why = clean(raw.why);
  const mode = why ? modeOf(why) : "exam";
  const subjects = Array.from(new Set((raw.subjects || []).map(clean).filter((s) => s && s.toLowerCase() !== "other")));
  const goalMin = Math.max(0, Math.round(Number(raw.goalMin) || 0));
  const timeKey = clean(raw.bestTime).toLowerCase();
  const window = TIME_WINDOWS[timeKey] ? timeKey : "";
  const examDays = mode === "exam" ? daysUntil(raw.examIso, now) : null;
  const p = {
    v: 1,
    at: Date.now(),
    name: firstName(raw.name),
    why,
    mode,
    examsOn: mode === "exam",
    heard: clean(raw.heard),
    subjects,
    wants: (raw.wants || []).map(clean).filter(Boolean),
    examIso: mode === "exam" && examDays !== null && examDays >= 0 ? raw.examIso : "",
    focus: mode === "general" ? clean(raw.focus) : "",
    goalMin,
    bestTime: window,
  };
  p.week = weekPlan(p);
  p.reminder = reminderPlan(p);
  p.horizon = horizonOf(p, now);
  p.gains = gainsOf(p);
  return p;
}

// ---- weekly numbers (exact: goal x 7 days, split over the subjects) ----
export function weekPlan(p) {
  const goal = p.goalMin || 0, total = goal * 7;
  const n = p.subjects?.length || 0;
  const each = n ? Math.round(total / n / 5) * 5 : 0;
  return {
    perDay: goal,
    totalMin: total,
    hoursText: fmtHours(total),
    perSubject: (p.subjects || []).map((name) => ({ name, min: each })),
    blocks: blocksFor(goal),
  };
}

// One study day, split into blocks that fit the daily goal.
export function blocksFor(goal) {
  if (!goal) return [];
  if (goal <= 30) return [{ kind: "task", min: 15, label: "1 focused task" }, { kind: "cards", min: 10, label: "10 flashcards" }, { kind: "review", min: 5, label: "Quick recap" }];
  if (goal <= 60) return [{ kind: "task", min: 25, label: "Main task" }, { kind: "task", min: 20, label: "Second task" }, { kind: "cards", min: 10, label: "Flashcards" }, { kind: "review", min: 5, label: "Recap" }];
  if (goal <= 90) return [{ kind: "task", min: 25, label: "Hardest subject" }, { kind: "task", min: 25, label: "Second subject" }, { kind: "cards", min: 15, label: "Flashcards" }, { kind: "task", min: 20, label: "Practice" }, { kind: "review", min: 5, label: "Recap" }];
  return [{ kind: "task", min: 30, label: "Deep work" }, { kind: "task", min: 25, label: "Second subject" }, { kind: "cards", min: 20, label: "Flashcards" }, { kind: "task", min: 25, label: "Practice" }, { kind: "task", min: 15, label: "Weak spots" }, { kind: "review", min: 5, label: "Recap" }];
}

export function reminderPlan(p) {
  const w = TIME_WINDOWS[p.bestTime];
  if (!w) return null;
  const [h, m] = w.time.split(":").map(Number);
  const early = new Date(2000, 0, 1, h, m - 10);
  const streakH = p.bestTime === "morning" ? "20:30" : p.bestTime === "afternoon" ? "20:30" : p.bestTime === "evening" ? "21:30"
    : p.bestTime === "custom" ? `${pad2(Math.min(23, h + 1))}:${pad2(m)}` : "22:30";
  return { time: w.time, say: w.say, headsUp: `${pad(early.getHours())}:${pad(early.getMinutes())}`, streakTime: streakH, window: p.bestTime };
}

// ---- "what you can achieve" ----
export function horizonOf(p, now = new Date()) {
  const days = p.examsOn && p.examIso ? daysUntil(p.examIso, now) : null;
  let d;
  if (days !== null && days > 0 && days <= 100) d = days;
  else if (p.goalMin >= 120) d = 30;
  else if (p.goalMin >= 90) d = 60;
  else d = 90;
  const label = d <= 7 ? "1 week" : d <= 15 ? "15 days" : d <= 31 ? "1 month" : d <= 62 ? "2 months" : "3 months";
  // the label is rounded, the maths use the label's own number of days so the two always agree
  const real = { "1 week": 7, "15 days": 15, "1 month": 30, "2 months": 60, "3 months": 90 }[label];
  return { days: real, label, toExam: days !== null && days > 0 && days <= 100 };
}

// The fixed choices on the "what you can achieve" screen: the student picks
// one of these instead of always seeing a fixed 3-month projection.
export const GAIN_PERIODS = [
  { days: 3, label: "3 days" },
  { days: 10, label: "10 days" },
  { days: 14, label: "2 weeks" },
  { days: 30, label: "1 month" },
  { days: 90, label: "3 months" },
];

export function gainsOf(p, daysOverride) {
  const h = daysOverride ? { days: daysOverride.days, label: daysOverride.label } : (p.horizon || { days: 7, label: "1 week" });
  const goal = p.goalMin || 60;
  const totalMin = goal * h.days;
  const nSub = Math.max(1, p.subjects?.length || 0);
  const cardMin = Math.round(goal * 0.2);
  const cards = Math.round(cardMin * 4 * h.days / 10) * 10;
  const revisions = Math.max(1, Math.round(totalMin * 0.8 / nSub / 120));
  const badge = h.days >= 90 ? 90 : h.days >= 60 ? 60 : h.days >= 30 ? 30 : h.days >= 15 ? 14 : 7;
  const nSubWord = p.subjects?.length ? `${p.subjects.length} ${p.subjects.length === 1 ? "subject" : "subjects"}` : "every subject";
  return [
    // Short, scannable one-liners: the metric badge already carries the headline number,
    // so the text underneath just says what it means in a few words.
    { id: "confidence", title: "Study with confidence", metric: fmtHours(totalMin), detail: `${nSubWord}, ~${revisions} full ${revisions === 1 ? "revision" : "revisions"} each.` },
    { id: "remember", title: "Remember more", metric: `${cards.toLocaleString("en-US")} cards`, detail: `Spaced repetition, ${cardMin} min a day.` },
    { id: "habit", title: "Build a daily habit", metric: `${h.days} days`, detail: `${fmtMin(goal)} a day toward the ${badge}-day badge.` },
  ];
}

// ---- what the app should switch on for this person ----
const WANT_FEATURES = {
  "better grades": { id: "grades", text: "Log your marks in Grades, so StudyOS can point you at your weakest subject.", go: "grades" },
  "a daily study habit": { id: "habit", text: "Keep your streak: one short session a day is enough.", go: "focus" },
  "exam preparation": { id: "exam", text: "Add your exam dates for a countdown and a daily target.", go: "exam" },
  "stay organised": { id: "plan", text: "Put tomorrow's tasks in your planner tonight.", go: "tasks" },
  "focus without distractions": { id: "focusmode", text: "Start a focus session and leave your phone alone until it ends.", go: "focus" },
  "track my progress": { id: "report", text: "Open your Weekly report to see how this week compares.", go: "report" },
};
export function wantFeatures(p) {
  return (p.wants || []).map((w) => WANT_FEATURES[w.toLowerCase()]).filter(Boolean).filter((f) => p.examsOn || f.id !== "exam");
}

// Tools that replace the exam tools for College and Self learning.
export function generalTools(p) {
  const goal = p.goalMin || 60;
  return [
    { id: "weekly", title: "Weekly target", text: `${fmtHours(goal * 7)} planned this week` },
    { id: "course", title: p.why && /college/i.test(p.why) ? "Course tracker" : "Learning path", text: p.subjects?.length ? `${p.subjects.length} ${p.subjects.length === 1 ? "subject" : "subjects"} to move forward` : "Add what you are learning" },
    { id: "deadline", title: "Deadlines", text: "Assignments and project due dates" },
    { id: "recall", title: "Recall practice", text: "Flashcards and notes you review on a schedule" },
  ];
}

// ---- persistence ----
const read = (k) => { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch { return null; } };
const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* storage full or blocked */ } };

export const saveDraft = (raw) => { write(DRAFT_KEY, raw); const p = buildProfile(raw); write(PROFILE_KEY, p); return p; };
export const loadDraft = () => read(DRAFT_KEY);
export const loadProfile = () => {
  const p = read(PROFILE_KEY);
  if (!p || typeof p !== "object") return null;
  // numbers that depend on today's date are always worked out again
  return buildProfile({ ...p, subjects: p.subjects, wants: p.wants, examIso: p.examIso, bestTime: p.bestTime, goalMin: p.goalMin, focus: p.focus, heard: p.heard, why: p.why, name: p.name });
};
export const clearProfile = () => { try { localStorage.removeItem(PROFILE_KEY); localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ } };

// ---- the coach: looks at what the student really does and suggests the next best thing ----
// D = the data object the home screen already has (todayMin, goalMin, streak, streakToday, tasks, flashcardCount, ...).
export function loadCoachStats() { return read(COACH_KEY) || { shown: {}, tapped: {}, dismissed: {} }; }
export function recordCoach(id, kind) {
  const s = loadCoachStats();
  const bag = kind === "tap" ? s.tapped : kind === "dismiss" ? s.dismissed : s.shown;
  bag[id] = (bag[id] || 0) + 1;
  write(COACH_KEY, s);
}

// ---- what the placement exam (and every exam/quiz since) showed about each subject ----
// Saved once at the end of the placement exam, and updated after every later quiz, so the
// app keeps learning which subjects need more attention and which are already solid.
const WEAK_KEY = "studyos_subject_strength";
export function recordSubjectResults(results) {
  // results: { Subject: 1 | 0, ... } — 1 correct, 0 missed, from one exam/quiz
  const cur = read(WEAK_KEY) || {};
  for (const [subj, ok] of Object.entries(results || {})) {
    const s = cur[subj] || { seen: 0, right: 0 };
    s.seen += 1; s.right += ok ? 1 : 0;
    cur[subj] = s;
  }
  write(WEAK_KEY, cur);
  return cur;
}
export function loadSubjectStrength() { return read(WEAK_KEY) || {}; }
// The weakest subject the student has actually been tested on (lowest accuracy, ties
// broken by whichever has been seen more times, so one unlucky single miss on a
// subject tried only once doesn't outrank a subject that is wrong more consistently).
export function weakestSubject() {
  const s = loadSubjectStrength();
  const entries = Object.entries(s).filter(([, v]) => v.seen > 0);
  if (!entries.length) return null;
  entries.sort((a, b) => (a[1].right / a[1].seen) - (b[1].right / b[1].seen) || b[1].seen - a[1].seen);
  const [name, v] = entries[0];
  const acc = Math.round((v.right / v.seen) * 100);
  return acc < 80 ? { name, acc } : null;
}

export function coach(p, D = {}, now = new Date()) {
  if (!p) return [];
  const out = [];
  const goal = Math.max(1, D.goalMin || p.goalMin || 60), done = Math.round(D.todayMin || 0), left = Math.max(0, goal - done);
  const hour = now.getHours() + now.getMinutes() / 60;
  const w = TIME_WINDOWS[p.bestTime];
  const open = (D.tasks || []).filter((t) => !t.done);
  const add = (id, score, title, text, go) => out.push({ id, score, title, text, go });
  const name = p.name ? `${p.name}, ` : "";
  if (left > 0 && done === 0 && w && hour >= w.from && hour <= w.to) add("besttime", 100, "It is your best study time", `${name}${w.perk} Your goal today is ${fmtMin(goal)}.`, "focus");
  if (D.streak > 0 && D.streakToday === false && hour >= 17) add("streak", 95, `Protect your ${D.streak}-day streak`, `${name}one ${goal <= 30 ? "short" : "25 minute"} session keeps it alive.`, "focus");
  if (left > 0 && done > 0) add("finish", 80, `${fmtMin(left)} left today`, `${name}you are ${Math.round((done / goal) * 100)}% to your daily goal. Finish strong.`, "focus");
  if (left === 0 && done > 0) add("won", 70, "Daily goal done", `${name}great work. A few flashcards now will lock it in.`, "flashcards");
  if (open.length) {
    const fit = open.find((t) => (parseInt(String(t.meta).split(" ")[0], 10) || 25) <= Math.max(left, 15));
    const t = fit || open[0];
    add("task", 75, `Start: ${t.title}`, `${t.subject ? t.subject + ". " : ""}${goal <= 30 ? "It fits your short daily goal." : "A good next step toward today's goal."}`, "tasks");
  } else if ((p.subjects || []).length) {
    add("addtask", 74, "Plan today's study", `Add a task for ${p.subjects[Math.floor(now.getDate()) % p.subjects.length]}. ${fmtMin(goal)} is enough for ${blocksFor(goal).filter((b) => b.kind === "task").length} blocks.`, "tasks");
  }
  if (p.mode === "exam" && D.exam && D.exam.days <= 14) add("exam", 90, `${D.exam.subject}: ${D.exam.days === 0 ? "today" : D.exam.days + " days"}`, `${D.exam.ready}% ready. Spend your next session on its open tasks.`, "exam");
  if (p.mode === "exam" && !D.exam && p.examsOn) add("setexam", 60, "Add your exam date", "A countdown and a daily target keep you on schedule.", "exam");
  if ((D.flashcardCount || 0) === 0 && p.wants.some((x) => /remember|better grades|exam/i.test(x)) ) add("cards", 55, "Make your first flashcards", "Cards you review on a schedule are remembered much longer.", "flashcards");
  // The subject the student gets wrong most often outranks almost everything else,
  // so the app visibly steers practice time toward it instead of treating every
  // subject equally.
  const weak = weakestSubject();
  if (weak) add("weak", 97, `Focus on ${weak.name}`, `${name}you're at ${weak.acc}% on ${weak.name} so far — a short session here goes further than one on a subject you already have solid.`, "focus");
  for (const f of wantFeatures(p)) {
    if (f.id === "grades" && (D.gradeCount || 0) === 0) add("grades", 58, "Track your grades", f.text, "grades");
    if (f.id === "report" && (D.sessionsCount || 0) > 2) add("report", 52, "See your progress", f.text, "report");
    if (f.id === "focusmode" && (D.sessionsCount || 0) === 0) add("firstfocus", 66, "Try a focus session", f.text, "focus");
  }
  // it learns from the student: tips they tap more often rise, tips they close sink, tips shown many times without a tap fade
  const st = loadCoachStats();
  out.forEach((c) => {
    c.score += (st.tapped[c.id] || 0) * 3 - (st.dismissed[c.id] || 0) * 12 - Math.max(0, (st.shown[c.id] || 0) - 6 - (st.tapped[c.id] || 0) * 4) * 2;
  });
  return out.sort((a, b) => b.score - a.score).slice(0, 3);
}

// What to write into the reminder settings so the student's own best time is used.
export function reminderPrefsFor(p, current = {}) {
  const r = p?.reminder;
  if (!r) return current;
  const custom = (current.custom || []).filter((c) => c.id !== "onboard-heads-up");
  custom.push({ id: "onboard-heads-up", time: r.headsUp, text: `Your ${TIME_WINDOWS[r.window].label.toLowerCase()} study time starts in 10 minutes${p.goalMin ? `. Today's goal: ${fmtMin(p.goalMin)}` : ""}.`, on: true });
  return { ...current, daily: true, time: r.time, streak: true, streakTime: r.streakTime, custom };
}
