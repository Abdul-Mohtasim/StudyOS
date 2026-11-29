// StudyOS personalization engine.
//
// One place that turns what a new user answered in the intro questions into a real study profile, and then
// keeps adapting that profile to what the user actually does in the app (like Duolingo's path does).
//
//  1. buildProfile()      answers -> a clean profile (study mode, subjects, goal, reminder time, wants...)
//  2. weeklyPlan()        exact minutes per subject for the first week (always adds up to goal x 7)
//  3. dailyBlueprint()    how one study day is split: focused task / flashcards / recap, sized to the goal
//  4. achievements()      what the user can reach, worked out from their own numbers over a fitting time frame
//  5. analyzeUsage()      reads real focus sessions and tasks: minutes, active days, goal hits, weak subjects, best hour
//  6. adaptivePlan()      status + suggestions + nudge + goal / reminder-time tips that change with the usage
//
// Everything here is pure (no DOM, no network) except the small storage helpers at the bottom, so it is easy to test.

export const PROFILE_KEY = "studyos_profile_v1";
export const DRAFT_KEY = "studyos_onboarding_draft_v1";

export const STUDY_MODES = {
  school: { label: "School exams", examTools: true },
  college: { label: "College", examTools: false },
  entrance: { label: "Entrance exams", examTools: true },
  self: { label: "Self learning", examTools: false },
};

// "What are you studying for?" answer text -> mode key.
export function modeFromLabel(label) {
  const t = String(label || "").toLowerCase();
  if (t.startsWith("school")) return "school";
  if (t.startsWith("college")) return "college";
  if (t.startsWith("entrance")) return "entrance";
  if (t.startsWith("self")) return "self";
  return "";
}

// Exam preparation only makes sense for school and entrance exams. College and self learners get weekly targets and a learning path.
export const modeHasExamTools = (mode) => Boolean(STUDY_MODES[mode]?.examTools);

export const GOAL_OPTIONS = [30, 60, 90, 120];
export function goalFromLabel(label) {
  const t = String(label || "").toLowerCase();
  if (t.includes("2 hour")) return 120;
  const m = t.match(/(\d+)\s*min/);
  const n = m ? Number(m[1]) : 0;
  return GOAL_OPTIONS.includes(n) ? n : 0;
}

// Best time of day -> reminder clock time, plus the benefit text shown to the user.
export const TIMES = {
  morning: {
    key: "morning", label: "Morning", hour: 7, minute: 0, clock: "7:00 am",
    benefit: "Your mind is fresh and nothing has interrupted you yet. Studying first thing locks the habit in before the day gets busy.",
    short: "Fresh mind, no distractions yet.",
  },
  afternoon: {
    key: "afternoon", label: "Afternoon", hour: 14, minute: 0, clock: "2:00 pm",
    benefit: "A study block after lunch turns the day's lessons into memory while they are still fresh.",
    short: "Lock in what you learned today.",
  },
  evening: {
    key: "evening", label: "Evening", hour: 18, minute: 0, clock: "6:00 pm",
    benefit: "Evening is the calm gap after school or work. Ideal for revision, homework and flashcards.",
    short: "A calm slot for revision and homework.",
  },
  night: {
    key: "night", label: "Night", hour: 21, minute: 0, clock: "9:00 pm",
    benefit: "Quiet hours help deep focus. Stop on time so you still sleep well, because sleep is when memory settles.",
    short: "Quiet hours help deep focus.",
  },
};
export const timeKey = (label) => {
  const t = String(label || "").toLowerCase();
  return TIMES[t] ? t : "";
};
export const reminderClock = (key) => {
  const t = TIMES[key];
  return t ? `${String(t.hour).padStart(2, "0")}:${String(t.minute).padStart(2, "0")}` : "18:00";
};
// A clock hour -> which time-of-day bucket it belongs to.
export function bucketOfHour(h) {
  if (h >= 5 && h < 12) return "morning";
  if (h >= 12 && h < 17) return "afternoon";
  if (h >= 17 && h < 21) return "evening";
  return "night";
}

// What the user wants from StudyOS (the six options) -> internal key, in priority order for choosing a main focus.
export const WANTS = {
  grades: { label: "Better grades", focus: "Raise my grades" },
  habit: { label: "A daily study habit", focus: "Build a daily habit" },
  exam: { label: "Exam preparation", focus: "Be exam ready" },
  organised: { label: "Stay organised", focus: "Stay organised" },
  focus: { label: "Focus without distractions", focus: "Focus without distractions" },
  progress: { label: "Track my progress", focus: "Track my progress" },
};
export function wantKey(label) {
  const t = String(label || "").toLowerCase();
  if (t.includes("grade")) return "grades";
  if (t.includes("habit")) return "habit";
  if (t.includes("exam")) return "exam";
  if (t.includes("organis")) return "organised";
  if (t.includes("focus")) return "focus";
  if (t.includes("progress")) return "progress";
  return "";
}

export const DEFAULT_SUBJECTS = ["Mathematics", "Physics", "Chemistry", "Biology", "English", "Computer Science", "History"];

const cleanName = (s) => String(s || "").replace(/\s+/g, " ").trim().slice(0, 40);
const uniq = (list) => {
  const seen = new Set();
  return list.filter((x) => {
    const k = x.toLowerCase();
    if (!x || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

// Days between today and an ISO date (yyyy-mm-dd). Null when there is no date. Never negative.
export function daysUntil(iso, now = new Date()) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const a = new Date(`${iso}T12:00:00`);
  const b = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12);
  if (Number.isNaN(a.getTime())) return null;
  return Math.max(0, Math.round((a - b) / 86400000));
}

/**
 * Turn the raw intro answers into the profile every other part of the app reads.
 * raw: { name, why, heard, subjects: [..], custom: [..], wants: [..], goal, time, examDate, weak: [..], placement }
 * Every field is optional: missing answers produce safe defaults, never a crash.
 */
export function buildProfile(raw = {}, now = new Date()) {
  const mode = modeFromLabel(raw.why) || "self";
  const examTools = modeHasExamTools(mode);
  const subjects = uniq([...(raw.subjects || []).filter((s) => s !== "Other"), ...(raw.custom || [])].map(cleanName)).slice(0, 14);
  let wants = uniq((raw.wants || []).map(wantKey)).filter(Boolean);
  // Exam preparation is not offered to college and self learners.
  if (!examTools) wants = wants.filter((w) => w !== "exam");
  const goalMin = GOAL_OPTIONS.includes(Number(raw.goal)) ? Number(raw.goal) : goalFromLabel(raw.goal) || 60;
  const time = timeKey(raw.time) || "evening";
  const examDate = examTools && raw.examDate ? String(raw.examDate) : "";
  const priority = ["exam", "grades", "habit", "focus", "organised", "progress"];
  const main = priority.find((p) => wants.includes(p)) || "habit";
  return {
    v: 1,
    createdAt: now.getTime(),
    name: cleanName(raw.name),
    mode,
    modeLabel: STUDY_MODES[mode].label,
    examTools,
    heard: cleanName(raw.heard),
    subjects,
    wants,
    mainFocus: main,
    mainFocusLabel: WANTS[main].focus,
    goalMin,
    time,
    reminder: reminderClock(time),
    examDate,
    weak: uniq((raw.weak || []).map(cleanName)),
    placement: raw.placement && typeof raw.placement === "object" ? raw.placement : {},
    // Adaptive state, filled in while the user uses the app.
    adapt: { goalChangedAt: now.getTime(), dismissed: {}, lastStatus: "", lastReview: 0 },
    uploaded: false,
  };
}

// ---------------------------------------------------------------- formatting

/** 70 -> "1 h 10 min", 45 -> "45 min", 120 -> "2 h", 210 -> "3 h 30 min". */
export function fmtMin(total) {
  const m = Math.max(0, Math.round(total));
  const h = Math.floor(m / 60);
  const r = m % 60;
  if (!h) return `${r} min`;
  return r ? `${h} h ${r} min` : `${h} h`;
}
/** 210 -> "3.5 hours", 420 -> "7 hours", 60 -> "1 hour". */
export function fmtHours(total) {
  const h = Math.round((total / 60) * 10) / 10;
  const text = String(h).replace(/\.0$/, "");
  return `${text} ${h === 1 ? "hour" : "hours"}`;
}

// ---------------------------------------------------------------- week plan

/**
 * Split `total` minutes between subjects in 5-minute steps so the parts always add up to exactly `total`
 * (largest-remainder method). weights: optional { subject: number }; default is an equal split.
 */
export function splitMinutes(total, names, weights = {}) {
  if (!names.length) return [];
  const step = 5;
  const units = Math.floor(total / step);
  const w = names.map((n) => Math.max(0.1, Number(weights[n]) || 1));
  const sum = w.reduce((a, b) => a + b, 0);
  const raw = w.map((x) => (x / sum) * units);
  const base = raw.map(Math.floor);
  let left = units - base.reduce((a, b) => a + b, 0);
  const order = raw.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left -= 1) base[order[k][1]] += 1;
  const out = base.map((u) => u * step);
  // Anything that is not a multiple of 5 goes to the first subject so the total stays exact.
  out[0] += total - out.reduce((a, b) => a + b, 0);
  return names.map((name, i) => ({ name, minutes: out[i] }));
}

/**
 * First-week plan. Exactly goal x 7 minutes, split across the user's subjects.
 * Subjects the placement exam marked as weak get a bit more time (x1.25).
 */
export function weeklyPlan(profile) {
  const goal = profile.goalMin || 60;
  const total = goal * 7;
  const names = profile.subjects.length ? profile.subjects : [];
  const weights = {};
  (profile.weak || []).forEach((s) => {
    const hit = names.find((n) => n.toLowerCase() === s.toLowerCase());
    if (hit) weights[hit] = 1.25;
  });
  const rows = splitMinutes(total, names, weights);
  return { goalMin: goal, days: 7, totalMin: total, subjects: rows };
}

// ---------------------------------------------------------------- one study day

const round5 = (n) => Math.max(5, Math.round(n / 5) * 5);

/**
 * How one study day is built from the goal. 30 min = 15 min task + 10 flashcards + 5 min recap.
 * Short goals get quick wins; long goals get deep-focus blocks (25 min each).
 */
export function dailyBlueprint(profile) {
  const g = profile.goalMin || 60;
  const recap = round5(g / 6);
  const cards = round5(g / 3);
  const task = Math.max(5, g - recap - cards);
  const blocks = Math.max(1, Math.round(task / 25));
  const style = g <= 30 ? "quick" : g <= 60 ? "steady" : "deep";
  return {
    goalMin: g,
    style,
    task: { minutes: task, label: g <= 30 ? "1 focused task" : `${blocks} focus ${blocks === 1 ? "block" : "blocks"}` },
    cards: { minutes: cards, count: cards },
    recap: { minutes: recap },
  };
}

// ---------------------------------------------------------------- achievements

const HORIZONS = [
  [7, "1 week"], [15, "15 days"], [30, "1 month"], [60, "2 months"], [90, "3 months"],
];
const BADGE_DAYS = [7, 14, 30, 60, 90];
const REVISION_HOURS = 2.5; // hours of focused study that make one full revision of a subject

/** Pick a time frame that fits the user: their exam date if they have one, otherwise their daily goal. */
export function pickHorizon(profile, now = new Date()) {
  const left = daysUntil(profile.examDate, now);
  if (profile.examTools && left && left > 0) {
    const h = HORIZONS.find(([d]) => d >= left) || HORIZONS[HORIZONS.length - 1];
    return { days: Math.min(h[0], left <= 90 ? Math.max(left, 7) : 90), label: h[1], reason: "exam" };
  }
  const days = profile.goalMin <= 30 ? 30 : profile.goalMin <= 60 ? 60 : 90;
  const h = HORIZONS.find(([d]) => d === days);
  return { days, label: h[1], reason: "goal" };
}

/**
 * What the user can reach, worked out only from their own numbers.
 * hours    = goal x days
 * cards    = 20% of the goal spent on spaced repetition, 4 reviews a minute
 * revision = hours per subject / 2.5 h
 * habit    = the biggest streak badge that fits the time frame
 */
export function achievements(profile, now = new Date()) {
  const hz = pickHorizon(profile, now);
  const g = profile.goalMin || 60;
  const hours = Math.round(((g * hz.days) / 60) * 10) / 10;
  const subjectCount = Math.max(1, profile.subjects.length);
  const revisions = Math.max(1, Math.floor(hours / subjectCount / REVISION_HOURS));
  const srMin = Math.round(g * 0.2);
  const cards = Math.round(srMin * 4 * hz.days);
  const badge = [...BADGE_DAYS].reverse().find((d) => d <= hz.days) || 7;
  const names = profile.subjects.length ? profile.subjects : [];
  const list = names.length <= 3 ? names.join(", ") : `${names.slice(0, 3).join(", ")} and ${names.length - 3} more`;
  const tone = {
    grades: "so your marks rise on the back of steady revision",
    exam: "so you walk into your exams having covered every subject",
    habit: "so studying becomes something you do without thinking",
    focus: "in focused blocks, free of distractions",
    organised: "all planned and tracked in one place",
    progress: "with every hour tracked so you can see yourself improve",
  }[profile.mainFocus] || "so you keep moving forward";
  const hrs = String(hours).replace(/\.0$/, "");
  return {
    horizon: hz,
    items: [
      {
        key: "confidence",
        title: profile.mainFocus === "grades" ? "Study for better grades" : "Study with confidence",
        pill: `${hrs} hours`,
        text: names.length
          ? `of focused study across ${names.length} ${names.length === 1 ? "subject" : "subjects"} (${list}), about ${revisions} full ${revisions === 1 ? "revision" : "revisions"} of each, ${tone}.`
          : `of focused study, ${tone}. Add your subjects any time to split it between them.`,
      },
      {
        key: "remember",
        title: "Remember more",
        pill: `${cards.toLocaleString("en-US")} cards`,
        text: `reviewed with spaced repetition (${srMin} min of each day). Facts you review on time are the ones you keep.`,
      },
      {
        key: "habit",
        title: "Build a daily habit",
        pill: `${hz.days} days`,
        text: `of ${g} min a day builds a streak that reaches the ${badge}-day badge, with a reminder at ${TIMES[profile.time].clock}.`,
      },
    ],
  };
}

// ---------------------------------------------------------------- reading real usage

const keyOfDate = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * Read what the user really did. sessions: [{ completedAt, durationMinutes, subject }], tasks: [{ completed, subject, dueDate }].
 * Looks at the last 7 days and the 7 days before that.
 */
export function analyzeUsage(profile, sessions = [], tasks = [], now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dayIndex = (d) => Math.floor((today - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const perDay = {};
  const subj = {};
  const buckets = { morning: 0, afternoon: 0, evening: 0, night: 0 };
  let last7 = 0;
  let prev7 = 0;
  let todayMin = 0;
  let lastActive = null;
  let counted = 0;
  sessions.forEach((s) => {
    const at = new Date(s.completedAt);
    const mins = Number(s.durationMinutes) || 0;
    if (Number.isNaN(at.getTime()) || mins <= 0) return;
    const idx = dayIndex(at);
    if (idx < 0) return;
    if (!lastActive || at > lastActive) lastActive = at;
    if (idx < 7) {
      last7 += mins;
      perDay[keyOfDate(at)] = (perDay[keyOfDate(at)] || 0) + mins;
      const name = String(s.subject || "").trim();
      if (name) subj[name.toLowerCase()] = (subj[name.toLowerCase()] || 0) + mins;
    } else if (idx < 14) prev7 += mins;
    if (idx === 0) todayMin += mins;
    if (idx < 28) { buckets[bucketOfHour(at.getHours())] += mins; counted += 1; }
  });
  const goal = profile.goalMin || 60;
  const activeDays = Object.keys(perDay).length;
  const hitDays = Object.values(perDay).filter((m) => m >= goal).length;
  const daysSinceActive = lastActive ? dayIndex(lastActive) : null;
  // Subject minutes in the last 7 days for every subject the user follows (zero when untouched).
  const bySubject = profile.subjects.map((name) => ({ name, minutes: subj[name.toLowerCase()] || 0 }));
  const weakNames = (profile.weak || []).map((x) => x.toLowerCase());
  // Most neglected subject: fewest minutes, weak subjects first when tied.
  const neglected = [...bySubject].sort((a, b) =>
    a.minutes - b.minutes || Number(weakNames.includes(b.name.toLowerCase())) - Number(weakNames.includes(a.name.toLowerCase()))
  )[0] || null;
  const topBucket = Object.entries(buckets).sort((a, b) => b[1] - a[1])[0];
  const learnedTime = counted >= 5 && topBucket[1] > 0 && topBucket[1] / Object.values(buckets).reduce((a, b) => a + b, 0) >= 0.6 ? topBucket[0] : "";
  const overdue = tasks.filter((t) => !t.completed && t.dueDate && String(t.dueDate).slice(0, 10) < keyOfDate(today)).length;
  const openTasks = tasks.filter((t) => !t.completed).length;
  const weekTarget = goal * 7;
  return {
    last7, prev7, todayMin, activeDays, hitDays, daysSinceActive, bySubject, neglected, learnedTime,
    overdue, openTasks, sessionCount: sessions.length, weekTarget,
    weekPct: Math.min(100, Math.round((last7 / weekTarget) * 100)),
    avgActive: activeDays ? Math.round(last7 / activeDays) : 0,
    trend: prev7 ? Math.round(((last7 - prev7) / prev7) * 100) : null,
  };
}

// ---------------------------------------------------------------- adapting to the user

/** Where the user stands: new, inactive, behind, on-track or ahead. */
export function statusOf(profile, u, now = new Date()) {
  if (!u.sessionCount) return "new";
  if (u.daysSinceActive === null || u.daysSinceActive >= 3) return "inactive";
  const ageDays = Math.floor((now - (profile.createdAt || now)) / 86400000);
  if (u.hitDays >= 5 || u.last7 >= u.weekTarget * 1.1) return "ahead";
  if (ageDays < 3 && u.last7 > 0) return "on-track";
  if (u.hitDays >= 3 || u.last7 >= u.weekTarget * 0.6) return "on-track";
  return "behind";
}

const greeting = (key) => ({ morning: "Good morning", afternoon: "Good afternoon", evening: "Good evening", night: "Studying late" }[key] || "Hi");

const NEXT_GOAL = (g) => GOAL_OPTIONS.find((x) => x > g) || 0;
const PREV_GOAL = (g) => [...GOAL_OPTIONS].reverse().find((x) => x < g) || 0;

/**
 * The adaptive layer. Returns what the app should show right now:
 *   status, headline, suggestions (max 3, sized to the daily goal), nudge, goalTip, timeTip
 * ctx: { cardsDue, hasGrades, hasExamSoon, streak, studiedToday }
 */
export function adaptivePlan(profile, u, ctx = {}, now = new Date()) {
  const status = statusOf(profile, u, now);
  const g = profile.goalMin || 60;
  const left = Math.max(0, g - Math.round(u.todayMin));
  const bp = dailyBlueprint(profile);
  const name = profile.name || "there";
  const subjectName = u.neglected?.name || profile.subjects[0] || "";
  const sug = [];
  const push = (id, title, body, action) => sug.push({ id, title, body, action });

  // 1. The core suggestion: the next block of today's goal, on the subject that has had the least attention.
  if (left > 0) {
    const mins = bp.style === "quick" ? Math.min(left, 15) : bp.style === "steady" ? Math.min(left, 30) : Math.min(left, 45);
    const target = subjectName ? `${mins} min of ${subjectName}` : `a ${mins} min focus session`;
    push("core", `Study ${target}`,
      u.neglected && u.neglected.minutes === 0 && subjectName
        ? `You have not studied ${subjectName} this week. A short block now keeps every subject moving.`
        : `${fmtMin(left)} left to reach your ${g} min goal today.`,
      { type: "focus", subject: subjectName, minutes: mins });
  } else {
    push("done", "Goal reached. Lock it in with a 2 min recap",
      "Recall the key point of today's study from memory without looking. It makes the hour stick.", { type: "recap" });
  }
  // 2. Flashcards sized to the goal (about 1 card a minute of the cards block).
  if (ctx.cardsDue > 0) {
    const n = Math.min(ctx.cardsDue, bp.cards.count);
    push("cards", `Review ${n} flashcard${n === 1 ? "" : "s"}`, `About ${Math.max(2, Math.round(n * 0.6))} min. Cards reviewed on time are the ones you keep.`, { type: "flashcards" });
  } else if (bp.cards.count > 0 && status !== "new") {
    push("cards-new", `Make ${Math.min(10, bp.cards.count)} flashcards from today's notes`, `Fits your ${bp.cards.minutes} min cards block.`, { type: "flashcards" });
  }
  // 3. Overdue work.
  if (u.overdue > 0) push("overdue", `Clear ${u.overdue} overdue ${u.overdue === 1 ? "task" : "tasks"}`, "Finishing late work first frees your head for new study.", { type: "tasks" });
  // 4. Suggestions that come from what the user said they want.
  if (profile.wants.includes("grades") && !ctx.hasGrades) push("grades", "Log your latest grade", "Seeing marks next to study time shows what is working.", { type: "grades" });
  if (profile.wants.includes("progress") && status !== "new") push("progress", "Check your weekly report", `${fmtMin(u.last7)} studied in the last 7 days.`, { type: "report" });
  if (profile.wants.includes("organised") && u.openTasks === 0) push("plan", "Plan tomorrow in 2 minutes", "Add the one task that matters most.", { type: "tasks" });
  if (profile.wants.includes("focus")) push("focus", "Try a distraction-free session", "Silence the phone and study one topic for 25 minutes.", { type: "focus", subject: subjectName, minutes: 25 });
  if (profile.examTools && ctx.hasExamSoon) push("exam", "Open Exam mode", "See your countdown and today's target.", { type: "exam" });
  // 5. A streak that is at risk gets priority.
  if (ctx.streak >= 2 && !ctx.studiedToday) sug.unshift({
    id: "streak", title: `Protect your ${ctx.streak}-day streak`,
    body: bp.style === "quick" ? "Even 10 minutes counts." : "One short session today keeps it alive.",
    action: { type: "focus", subject: subjectName, minutes: 10 },
  });
  const seen = new Set();
  const suggestions = sug.filter((s) => !seen.has(s.id) && seen.add(s.id)).slice(0, 3);

  // Headline for the top of the plan page.
  const headline = {
    new: `Your plan is ready, ${name}. Start with ${fmtMin(Math.min(g, 15))} today.`,
    inactive: `Welcome back, ${name}. One short session restarts your momentum.`,
    behind: `You are at ${u.weekPct}% of this week's target. A few more sessions closes the gap.`,
    "on-track": `You are on track: ${u.weekPct}% of this week's target done.`,
    ahead: `You are ahead of plan, ${name}. ${u.weekPct}% of this week's target already.`,
  }[status];

  // The nudge text (also used for the home screen banner and notification wording).
  const tkey = profile.time;
  const nudge = {
    new: { title: `${greeting(tkey)}, ${name}`, body: `Your first ${g} min is waiting. ${TIMES[tkey].short}` },
    inactive: { title: `${name}, we saved your spot`, body: u.daysSinceActive ? `${u.daysSinceActive} days since your last session. ${fmtMin(Math.min(g, 15))} is enough to start again.` : "A short session is enough to start again." },
    behind: { title: "Small steps still count", body: `${fmtMin(left || g)} today puts you back on plan.` },
    "on-track": { title: "Right on track", body: `${fmtMin(left)} more reaches today's goal.` },
    ahead: { title: "You are on fire", body: "Ahead of plan. Add a recap so it all sticks." },
  }[status];
  if (!left && status !== "new") nudge.body = "Goal reached today. Nice work.";

  // Tips that the user can accept or ignore (the app never changes the goal or reminder by itself).
  let goalTip = null;
  const ageDays = Math.floor((now - (profile.adapt?.goalChangedAt || now)) / 86400000);
  if (ageDays >= 7 && u.hitDays >= 5 && u.avgActive >= g * 1.15 && NEXT_GOAL(g)) {
    goalTip = { to: NEXT_GOAL(g), text: `You hit ${g} min on ${u.hitDays} of the last 7 days. Ready for ${NEXT_GOAL(g)} min a day?` };
  } else if (ageDays >= 7 && u.activeDays >= 2 && u.hitDays <= 1 && PREV_GOAL(g)) {
    goalTip = { to: PREV_GOAL(g), text: `A smaller goal of ${PREV_GOAL(g)} min a day is easier to keep, and a kept habit beats a missed big one.` };
  }
  let timeTip = null;
  if (u.learnedTime && u.learnedTime !== profile.time) {
    timeTip = { to: u.learnedTime, text: `Most of your study happens in the ${u.learnedTime}. Move your reminder to ${TIMES[u.learnedTime].clock}?` };
  }
  return { status, headline, suggestions, nudge, goalTip, timeTip, blueprint: bp };
}

// ---------------------------------------------------------------- learning path (college and self learning)

/**
 * Learning path for users without exams: each subject gets a short ordered path whose first unfinished
 * stage is "next". Stages unlock from the real minutes studied on that subject (all time not needed; the
 * path uses the 7-day minutes plus finished tasks so it stays quick to compute).
 */
export function learningPath(profile, u, tasks = []) {
  const stages = [
    { key: "learn", label: "Learn the basics", need: 60 },
    { key: "practise", label: "Practise with tasks", need: 120 },
    { key: "recall", label: "Recall with flashcards", need: 180 },
    { key: "master", label: "Master and revise", need: 300 },
  ];
  return profile.subjects.map((name) => {
    const mins = (u.bySubject.find((s) => s.name === name) || {}).minutes || 0;
    const done = tasks.filter((t) => t.completed && String(t.subject || "").toLowerCase() === name.toLowerCase()).length;
    const score = mins + done * 25;
    const idx = stages.findIndex((s) => score < s.need);
    const cur = idx === -1 ? stages.length : idx;
    return {
      name, minutes: mins, tasksDone: done,
      stage: cur >= stages.length ? "Mastered" : stages[cur].label,
      pct: Math.min(100, Math.round((score / stages[stages.length - 1].need) * 100)),
      stages: stages.map((s, i) => ({ label: s.label, state: i < cur ? "done" : i === cur ? "next" : "todo" })),
    };
  });
}

// ---------------------------------------------------------------- storage helpers (the only impure part)

export function loadProfile() {
  try {
    const p = JSON.parse(localStorage.getItem(PROFILE_KEY) || "null");
    return p && p.v === 1 && Array.isArray(p.subjects) ? p : null;
  } catch {
    return null;
  }
}
export function saveProfile(p) {
  try { localStorage.setItem(PROFILE_KEY, JSON.stringify(p)); } catch { /* storage full or blocked */ }
  return p;
}
export function patchProfile(patch) {
  const cur = loadProfile();
  if (!cur) return null;
  return saveProfile({ ...cur, ...patch, adapt: { ...cur.adapt, ...(patch.adapt || {}) } });
}
export function saveDraft(draft) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...draft, at: Date.now() })); } catch { /* ignore */ }
}
export function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || "null");
    // A draft older than 7 days is stale.
    return d && Date.now() - (d.at || 0) < 7 * 86400000 ? d : null;
  } catch {
    return null;
  }
}
export function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* ignore */ }
}
