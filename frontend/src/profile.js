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

// A student can also type their own study time. TIME_WINDOWS.custom is rewritten by setCustomTime().
TIME_WINDOWS.custom = { label: "Custom", time: "19:00", say: "7:00 pm", from: 18, to: 22, perk: "Your own time, your own rhythm. A time you can keep every day beats a perfect time you skip." };
// Reminders start 30 minutes before the study time and come every 5 minutes closer: 30, 25, 20, 15, 10 and 5 minutes before.
export const LEAD_MINUTES = [30, 25, 20, 15, 10, 5];
export function fmtClock(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  if (!m) return "";
  const h = Math.min(23, +m[1]), mi = Math.min(59, +m[2]);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(mi).padStart(2, "0")} ${h < 12 ? "am" : "pm"}`;
}
export function setCustomTime(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  if (!m) return false;
  const h = Math.min(23, +m[1]), mi = Math.min(59, +m[2]);
  const t = `${String(h).padStart(2, "0")}:${String(mi).padStart(2, "0")}`;
  Object.assign(TIME_WINDOWS.custom, { time: t, say: fmtClock(t), from: h - 1, to: h + 2 });
  return true;
}
export const hhmmMinus = (hhmm, mins) => {
  const [h, m] = hhmm.split(":").map(Number);
  const t = (((h * 60 + m - mins) % 1440) + 1440) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
};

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
  const studyDays = Math.max(1, Math.min(7, Math.round(Number(raw.studyDays) || 7)));
  let timeKey = clean(raw.bestTime).toLowerCase();
  if (timeKey === "custom") { if (!setCustomTime(raw.customTime)) timeKey = ""; }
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
    studyDays,
    bestTime: window,
    customTime: window === "custom" ? TIME_WINDOWS.custom.time : "",
    horizonPick: Math.max(0, Math.min(365, Math.round(Number(raw.horizonDays) || 0))),
    accuracy: Math.max(0, Math.min(1, Number(raw.accuracy) || 0)),
  };
  p.week = weekPlan(p);
  p.reminder = reminderPlan(p);
  p.horizon = horizonOf(p, now);
  p.gains = gainsOf(p);
  return p;
}

// ---- weekly numbers (exact: goal x 7 days, split over the subjects) ----
export function weekPlan(p) {
  const goal = p.goalMin || 0, total = goal * Math.max(1, Math.min(7, p.studyDays || 7));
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
  const streakH = p.bestTime === "morning" ? "20:30" : p.bestTime === "afternoon" ? "20:30" : p.bestTime === "evening" ? "21:30" : "22:30";
  const leads = LEAD_MINUTES.map((min) => ({ min, time: hhmmMinus(w.time, min) }));
  return { time: w.time, say: w.say, headsUp: `${pad(early.getHours())}:${pad(early.getMinutes())}`, leads, streakTime: streakH, window: p.bestTime, label: w.label };
}

// ---- "what you can achieve" ----
export const HORIZONS = [3, 7, 14, 30, 60, 90];
export function labelDays(d) {
  const fixed = { 1: "1 day", 7: "1 week", 14: "2 weeks", 21: "3 weeks", 30: "1 month", 60: "2 months", 90: "3 months", 180: "6 months", 365: "1 year" };
  return fixed[d] || `${d} days`;
}
export function horizonOf(p, now = new Date()) {
  if (p.horizonPick > 0) return { days: p.horizonPick, label: labelDays(p.horizonPick), toExam: false, picked: true };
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

export function gainsOf(p) {
  const h = p.horizon || { days: 90, label: "3 months" };
  const goal = p.goalMin || 60;
  const totalMin = goal * h.days;
  const nSub = Math.max(1, p.subjects?.length || 0);
  const cardMin = Math.round(goal * 0.2);
  const cards = Math.max(10, Math.round(cardMin * 4 * h.days / 10) * 10);
  const revisionsRaw = (totalMin * 0.8) / nSub / 120;
  const revisions = Math.round(revisionsRaw);
  const badge = h.days >= 90 ? 90 : h.days >= 60 ? 60 : h.days >= 30 ? 30 : h.days >= 14 ? 14 : h.days >= 7 ? 7 : 3;
  const subjLine = p.subjects?.length ? `${p.subjects.length} ${p.subjects.length === 1 ? "subject" : "subjects"} (${p.subjects.slice(0, 3).join(", ")}${p.subjects.length > 3 ? "..." : ""})` : "every subject you add";
  const goalWord = p.mode === "exam" ? (h.toExam ? "reach exam day ready" : "stay exam ready") : (p.focus ? `move forward on "${p.focus.toLowerCase()}"` : "keep learning every day");
  const revText = revisions >= 1 ? `about ${revisions} full ${revisions === 1 ? "revision" : "revisions"} of each` : "a solid first pass through each";
  return [
    { id: "confidence", title: "Study for better grades", metric: fmtHours(totalMin), detail: `of focused study across ${subjLine}, ${revText}, so you ${goalWord}.` },
    { id: "remember", title: "Remember more", metric: `${cards.toLocaleString("en-US")} cards`, detail: `reviewed with spaced repetition (${cardMin} min of each day). Facts you review on time are the ones you keep.` },
    { id: "habit", title: "Build a daily habit", metric: `${h.days} ${h.days === 1 ? "day" : "days"}`, detail: h.days >= 3 ? `of ${fmtMin(goal)} a day builds a streak that reaches the ${badge}-day badge${p.reminder ? `, with a reminder at ${p.reminder.say}` : ""}.` : `of ${fmtMin(goal)} is the first step of your streak${p.reminder ? `, with a reminder at ${p.reminder.say}` : ""}.` },
  ];
}


// The three "what you can achieve" cards, translated. `tr` is the app's translate function; every sentence is a template with {0}, {1}, {2}
// so each language can order the words its own way. Numbers and subject names are filled in afterwards.
export function gainTexts(p, tr = (x) => x) {
  const fill = (tpl, ...v) => tr(tpl).replace(/\{(\d)\}/g, (_m, i) => (v[+i] === undefined ? "" : v[+i]));
  const h = p.horizon || { days: 90, label: "3 months" };
  const goal = p.goalMin || 60;
  const totalMin = goal * h.days;
  const nSub = Math.max(1, p.subjects?.length || 0);
  const cardMin = Math.round(goal * 0.2);
  const cards = Math.max(10, Math.round((cardMin * 4 * h.days) / 10) * 10);
  const revisions = Math.round((totalMin * 0.8) / nSub / 120);
  const badge = h.days >= 90 ? 90 : h.days >= 60 ? 60 : h.days >= 30 ? 30 : h.days >= 14 ? 14 : h.days >= 7 ? 7 : 3;
  const n = p.subjects?.length || 0;
  const names = (p.subjects || []).slice(0, 3).map((s) => tr(s)).join(", ") + (n > 3 ? "..." : "");
  const subjLine = n ? fill(n === 1 ? "{0} subject ({1})" : "{0} subjects ({1})", n, names) : tr("every subject you add");
  const goalWord = p.mode === "exam" ? tr(h.toExam ? "reach exam day ready" : "stay exam ready") : p.focus ? fill('move forward on "{0}"', tr(p.focus).toLowerCase()) : tr("keep learning every day");
  const revText = revisions >= 1 ? fill(revisions === 1 ? "about {0} full revision of each" : "about {0} full revisions of each", revisions) : tr("a solid first pass through each");
  const hrs = Math.round((totalMin / 60) * 10) / 10;
  const hrsTxt = String(hrs).replace(/\.0$/, "");
  const rem = p.reminder ? fill(", with a reminder at {0}", p.reminder.say) : "";
  const dayMetric = fill(h.days === 1 ? "{0} day" : "{0} days", h.days);
  const goalTxt = fmtMinT(goal, tr);
  return [
    { id: "confidence", title: tr("Study for better grades"), metric: fill(hrs === 1 ? "{0} hour" : "{0} hours", hrsTxt), detail: fill("of focused study across {0}, {1}, so you {2}.", subjLine, revText, goalWord) },
    { id: "remember", title: tr("Remember more"), metric: fill("{0} cards", cards.toLocaleString("en-US")), detail: fill("reviewed with spaced repetition ({0} of each day). Facts you review on time are the ones you keep.", fmtMinT(cardMin, tr)) },
    { id: "habit", title: tr("Build a daily habit"), metric: dayMetric, detail: h.days >= 3 ? fill("of {0} a day builds a streak that reaches the {1}-day badge{2}.", goalTxt, badge, rem) : fill("of {0} is the first step of your streak{1}.", goalTxt, rem) },
  ];
}
// "1 h 30 min" in the chosen language
export function fmtMinT(m, tr = (x) => x) {
  m = Math.max(0, Math.round(m));
  const f = (tpl, ...v) => tr(tpl).replace(/\{(\d)\}/g, (_x, i) => v[+i]);
  if (m < 60) return f("{0} min", m);
  const h = Math.floor(m / 60), r = m % 60;
  return r ? f("{0} h {1} min", h, r) : f("{0} h", h);
}
export function fmtHoursT(minutes, tr = (x) => x) {
  const h = Math.round((minutes / 60) * 10) / 10;
  return tr(h === 1 ? "{0} hour" : "{0} hours").replace("{0}", String(h).replace(/\.0$/, ""));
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
  return buildProfile({ ...p, subjects: p.subjects, wants: p.wants, examIso: p.examIso, bestTime: p.bestTime, customTime: p.customTime, horizonDays: p.horizonPick, accuracy: p.accuracy, goalMin: p.goalMin, focus: p.focus, heard: p.heard, why: p.why, name: p.name });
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

// Learns when the student really studies: the hour that most of their recent focus sessions end in (recent sessions count more).
// Returns { hour, share, n } or null when there is not enough history yet.
export function learnStudyHour(times = []) {
  const hrs = (times || []).map((t) => new Date(t)).filter((d) => !Number.isNaN(d.getTime())).slice(0, 24).map((d) => d.getHours());
  if (hrs.length < 6) return null;
  const w = new Array(24).fill(0);
  hrs.forEach((h, i) => { const wt = 1 - i / (hrs.length * 1.4); w[h] += wt; w[(h + 23) % 24] += wt * 0.35; w[(h + 1) % 24] += wt * 0.35; });
  const total = hrs.reduce((a, _, i) => a + (1 - i / (hrs.length * 1.4)) * 1.7, 0);
  let best = 0;
  w.forEach((v, h) => { if (v > w[best]) best = h; });
  const share = Math.round((w[best] / total) * 100);
  return share >= 40 ? { hour: best, share: Math.min(95, share), n: hrs.length } : null;
}

export function coach(p, D = {}, now = new Date()) {
  if (!p) return [];
  if (p.bestTime === "custom" && p.customTime) setCustomTime(p.customTime);
  const out = [];
  const goal = Math.max(1, D.goalMin || p.goalMin || 60), done = Math.round(D.todayMin || 0), left = Math.max(0, goal - done);
  const hour = now.getHours() + now.getMinutes() / 60;
  const w = TIME_WINDOWS[p.bestTime];
  const open = (D.tasks || []).filter((t) => !t.done);
  const add = (id, score, title, text, go) => out.push({ id, score, title, text, go });
  const name = p.name ? `${p.name}, ` : "";
  if (left > 0 && done === 0 && w && hour >= w.from && hour <= w.to) add("besttime", 100, "It is your best study time", `${name}${w.perk} Your goal today is ${fmtMin(goal)}.`, "focus");
  // It learns from what the student really does: if they keep studying at another time than their reminder, say so.
  const learned = learnStudyHour(D.sessionTimes);
  if (learned && p.reminder) {
    const [rh, rm] = p.reminder.time.split(":").map(Number);
    if (Math.abs(learned.hour * 60 + 30 - (rh * 60 + rm)) >= 90) {
      const say = fmtClock(`${String(learned.hour).padStart(2, "0")}:00`);
      add("learnedtime", 64, `You usually study around ${say}`, `${name}${learned.share}% of your recent sessions are near ${say}, but your reminder is at ${p.reminder.say}. Moving it closer helps the habit stick.`, "focus");
    }
  }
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
// `lead` makes reminders.js send a heads-up 30, 25, 20, 15, 10 and 5 minutes before the study time, every day.
export function reminderPrefsFor(p, current = {}) {
  const r = p?.reminder;
  if (!r) return current;
  const custom = (current.custom || []).filter((c) => c.id !== "onboard-heads-up");
  return { ...current, daily: true, time: r.time, streak: true, streakTime: r.streakTime, custom, lead: { on: true, time: r.time, mins: LEAD_MINUTES, goalMin: p.goalMin || 0 } };
}

// ---- streak goal: which goal fits this student, what it pays, and what has been claimed ----
export const STREAK_GOALS = [
  { days: 3, name: "Casual", desc: "3 days in a row" },
  { days: 7, name: "Regular", desc: "Every day for a week" },
  { days: 14, name: "Serious", desc: "Two weeks, no breaks" },
  { days: 30, name: "Intense", desc: "A full month of study" },
];
// What the streak chest pays when the goal is completed. The bigger the goal, the better the chest.
export const STREAK_REWARDS = {
  3: { chest: "Rare", tier: "rare", text: "A Rare chest with a surprise prize" },
  7: { chest: "Rare", tier: "rare", text: "A bigger Rare chest with a surprise prize" },
  14: { chest: "Mega", tier: "mega", text: "A Mega chest: gems, XP boosts, themes or widgets" },
  30: { chest: "Mega", tier: "mega", text: "A big Mega chest: gems, XP boosts, themes or widgets" },
  60: { chest: "Mega", tier: "mega", text: "A big Mega chest: gems, XP boosts, themes or widgets" },
  100: { chest: "Mega", tier: "mega", text: "A huge Mega chest: gems, XP boosts, themes or widgets" },
  180: { chest: "Mega", tier: "mega", text: "A huge Mega chest: gems, XP boosts, themes or widgets" },
  365: { chest: "Mega", tier: "mega", text: "The biggest Mega chest: gems, XP boosts, themes or widgets" },
};
export const STREAK_LADDER = [3, 7, 14, 30, 60, 100, 180, 365];
const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clamp01 = (x) => Math.max(0, Math.min(1, x));
// A small, transparent scoring model (not a trained network). It estimates how likely this student is to study on any given day,
// then picks the goal with the best expected streak: days x (chance of surviving that many days in a row).
export function recommendStreak(p = {}, perf = {}, now = new Date()) {
  const goal = p.goalMin || 60;
  const acc = clamp01(perf.accuracy ?? p.accuracy ?? 0.6);
  const exam = p.examsOn && p.examIso ? daysUntil(p.examIso, now) : null;
  const urgency = exam !== null && exam > 0 ? clamp01(1 - exam / 45) : 0;
  const habit = (p.wants || []).some((w) => /habit/i.test(w)) ? 1 : 0;
  const light = 1 - clamp01((goal - 20) / 130);          // short daily goals are easier to keep up every day
  const nSub = p.subjects?.length || 0;
  const parts = [
    ["daily goal", 1.0 * light],
    ["exam score", 1.1 * acc],
    ["upcoming exam", 1.4 * urgency],
    ["wanting a study habit", 0.9 * habit],
    ["number of subjects", -0.15 * Math.max(0, nSub - 4)],
  ];
  const k = parts.reduce((a, [, v]) => a + v, 0) - 1.4;
  const daily = 0.8 + 0.18 * sigmoid(k);                  // chance of studying on a given day
  const scores = {};
  STREAK_GOALS.forEach(({ days }) => { scores[days] = days * Math.pow(daily, days); });
  let best = 7;
  Object.keys(scores).forEach((d) => { if (scores[d] > scores[best]) best = +d; });
  const top = parts.slice().sort((a, b) => b[1] - a[1])[0];
  const WHY = {
    "daily goal": "{0} a day is easy to keep up, so {1} days is realistic.",
    "exam score": "Your exam score shows a strong start, so {1} days is a good stretch.",
    "upcoming exam": "Your exam is close, so a steady {1}-day run pays off most.",
    "wanting a study habit": "You want a daily habit, so {1} days builds it without burning out.",
    "number of subjects": "{1} days fits your workload.",
  };
  const why = WHY[top[0]].replace("{0}", fmtMin(goal)).replace("{1}", best);
  return { days: best, scores, chance: Math.round(daily * 100), reason: why, reasonTpl: WHY[top[0]], goal };
}
const SG_KEY = "studyos_streak_goal";
export function loadStreakGoal() { const g = read(SG_KEY); return g && STREAK_LADDER.includes(g.days) ? g : null; }
export function saveStreakGoal(days, by = "user") {
  const old = loadStreakGoal() || {};
  const g = { days, by, at: Date.now(), claimed: old.claimed || {} };
  write(SG_KEY, g);
  return g;
}
export function markStreakClaimed(days) { const g = loadStreakGoal() || { days, by: "auto", at: Date.now(), claimed: {} }; g.claimed = { ...(g.claimed || {}), [days]: Date.now() }; write(SG_KEY, g); return g; }
// The goal shown on the streak page: the chosen goal while it is still ahead, then the next step of the ladder.
export function activeStreakGoal(n) {
  const g = loadStreakGoal();
  const chosen = g ? g.days : 7;
  const claimed = g?.claimed || {};
  const target = n < chosen ? chosen : STREAK_LADDER.find((x) => x > n) || Math.ceil((n + 1) / 100) * 100;
  const due = STREAK_REWARDS[chosen] && n >= chosen && !claimed[chosen] ? chosen : 0;
  return { target, chosen, due, reward: STREAK_REWARDS[target] || null };
}

// ---- placement exam: XP out of 100 (5 subjects x 20) ----
// A right answer adds, a wrong answer takes away. Harder levels pay and cost more.
export const EXAM_XP = { e: { right: 20, wrong: 8, lab: "Easy" }, m: { right: 20, wrong: 10, lab: "Medium" }, h: { right: 20, wrong: 12, lab: "Hard" } };
export function examXp(results = [], level = "m") {
  // results: [{ subject, ok }] one entry per attempt in the order they happened
  const rule = EXAM_XP[level] || EXAM_XP.m;
  const per = {};
  results.forEach(({ subject, ok }) => {
    per[subject] = per[subject] || { gained: 0, lost: 0 };
    if (ok) per[subject].gained = rule.right; else per[subject].lost += rule.wrong;
  });
  const gained = Object.values(per).reduce((a, v) => a + v.gained, 0);
  const lost = Object.values(per).reduce((a, v) => a + Math.min(v.lost, 20), 0);
  return { per, gained, lost, net: Math.max(0, Math.min(100, gained - lost)), max: 100 };
}
