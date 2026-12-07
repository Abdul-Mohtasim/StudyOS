import { Capacitor } from "@capacitor/core";
import { Flame } from "./design/FlameIcon.jsx";
import { flameInner, FLAME_PAL } from "./design/flameicon.js";
import { GoogleSignIn } from "@capawesome/capacitor-google-sign-in";
import { buildSmartState } from "./smartPlan.js";
import { haptic, isHapticsEnabled, setHapticsEnabled } from "./haptics";
import React, { Suspense, lazy, useEffect, useMemo, useRef, useState } from "react";
import { STUDYOS_LOGO_SVG, STUDYOS_LOGO_SRC } from "./brand";
import { GoogleLogin } from "@react-oauth/google";
import { flushSync } from "react-dom";

import {
  FileText,
  Pencil,
  Save,
  LayoutDashboard,
  CalendarDays,
  BookOpen,
  BookMarked,
  Target,
  Settings,
  Search,
  Bell,
  Plus,
  Check,
  Clock3,
  Menu,
  X,
  Play,
  Sparkles,
  GraduationCap,
  ChevronRight,
  Trash2,
  CircleHelp,
  RotateCcw,
  Pause,
  Quote,
  RefreshCw,
  LogOut,
  ChartNoAxesCombined,
  NotebookText,
  SlidersHorizontal,
  ArrowRight,
  ListChecks,
  Timer,
  UserPlus,
  TrendingUp,
  Smartphone,
  Moon,
  Sun,
  Zap,
  Mail,
  Lock,
  User,
  Eye,
  EyeOff,
  ChevronLeft,
  Calculator,
  Atom,
  FlaskConical,
  Dna,
  Laptop,
  Feather,
  Languages,
  Hourglass,
  Globe,
  Landmark,
  Banknote,
  Palette,
  Music,
  Dumbbell,
  Brain,
  Scale,
  Microscope,
  Pin,
  Bold,
  Italic,
  List,
  Flag,
  CalendarClock,
  Hash,
  Coffee,
  Trophy,
  TrendingDown,
  Minus,
  TriangleAlert,
} from "./GIcons";

// The public website page only exists in the website build (VITE_TARGET is "app" for the phone app).
const IS_APP_BUILD = import.meta.env.VITE_TARGET === "app";
const PublicLanding = IS_APP_BUILD ? () => null : lazy(() => import("./Website"));
import "./App.css";
import "./auth.css";
import "./features.css";
import "./studytools.css";
import MarkdownView from "./MarkdownView";
import {
  FlashcardsPage,
  GradesPage,
  StudyTimeCard,
  ReminderSettings,
  OfflineBanner,
  useFlashcards,
  useGrades,
} from "./StudyTools";
import { generateCardsFromNote } from "./srs";
import { fetchAuth, flushOfflineQueue, readCachedMe, readCachedApi, useOfflineStatus, getOfflineInfo, clearSavedCopy } from "./offline";
import {
  forgetOfflineAccounts,
  offlineAccounts,
  offlineGoogleSignIn,
  offlineSignIn,
  rememberAccount,
  tokenExpired,
} from "./offlineAuth";
import AppSkeleton from "./Skeleton";
import Onboarding from "./Onboarding";
import NewUserFlow from "./newflow/NewUserFlow";
import DesignShell from "./design/DesignShell";
import { useWidgetSync, widgetTaskDone, widgetTheme } from "./widgets/widgetSync";
import { startAppIcon, appIconEvents, setAppIconUser, setSplashTheme } from "./icons/appIcon.js";

// Last known profile of the signed-in account, so the loading screen shows the real picture,
// avatar, streak and gems straight away instead of the default character.
const PCACHE_KEY = "studyos-profile-cache";
const PCACHE = (() => { try { return JSON.parse(localStorage.getItem(PCACHE_KEY) || "null") || {}; } catch { return {}; } })();
if (PCACHE.picture && typeof Image !== "undefined") { try { const im = new Image(); im.decoding = "async"; im.src = PCACHE.picture; } catch { /* warm-up only */ } }
import { NativeFlashcards, NativeGrades, NativeNotes } from "./NativePages";
import qrcode from "qrcode-generator";
import { Share } from "@capacitor/share";
import { App as CapApp } from "@capacitor/app";
import { createBackHandler, showBackHint } from "./backNav";
import { Contacts } from "@capacitor-community/contacts";
import "./skeleton.css";
import { ForgotPasswordModal, EmailSettingsCard, EmailNoteButton, EmailFlashcardsButton } from "./EmailFeatures";
import { loadReminderPrefs, saveReminderPrefs, syncReminders, reminderPermission, requestReminderPermission, streakLeadOf, focusLive as focusLiveNative, isRestDay, calendarStatus, calendarRequest, calendarSync, calendarClear, openAppSettings, sendTestReminder } from "./reminders";
import { NDEF, cleanNf, hhmm, smartMinutes, calendarEvents, eventsSig } from "./notifySettings";
import { loadProfile, reminderPrefsFor, blocksFor, loadStreakGoal, saveStreakGoal } from "./profile";
import { learnTask } from "./brain";
import { LocalNotifications } from "@capacitor/local-notifications";
import { PushNotifications } from "@capacitor/push-notifications";
import { setLanguage, getLanguage } from "./i18n";
import {
  PRIORITIES,
  PRIORITY_LABEL,
  nextPriority,
  describeDue,
  isTaskOverdue,
  describeExamCountdown,
  daysUntil,
  localDateKey,
  sortTasks,
  parseTagInput,
  applyMarkdownFormat,
  toggleChecklistLine,
  checklistProgress,
  buildWeeklySummary,
  compareToLast,
  formatHours,
} from "./studyHelpers";

// Pomodoro: a long break after every fourth focus session.
const SHORT_BREAK_MINUTES = 5;

// "Mon, Dec 15, 2026" for a YYYY-MM-DD exam date.
// Tapping anywhere on a task card toggles it, except on its own buttons, inputs and links
// (priority, due date, delete, ...) and while the user is selecting text.
function toggleOnRowClick(event, toggle) {
  if (event.defaultPrevented) return;
  if (event.target.closest("button, a, input, select, textarea, label, [role='button']")) return;
  const selection = window.getSelection && window.getSelection();
  if (selection && !selection.isCollapsed && String(selection).trim()) return;
  toggle();
}

function dateKeyLabel(key) {
  const [year, month, day] = String(key).split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  return Number.isNaN(date.getTime())
    ? ""
    : date.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        year: "numeric",
      });
}
const LONG_BREAK_MINUTES = 15;
const POMODORO_CYCLE = 4;

// The link friends get when you invite them (set VITE_INVITE_URL to your website or store page).
const INVITE_URL = (import.meta.env.VITE_INVITE_URL || "https://play.google.com/store/apps/details?id=com.studyos.app").trim();

// Focus timer alert: a notification that fires when the round or break ends, even if the app is closed.
const TIMER_NOTIFY_ID = 9001;
let timerChannelReady = false;
let timerPermissionAsked = false;
async function ensureTimerChannel() {
  if (timerChannelReady) return;
  try {
    await LocalNotifications.createChannel({
      id: "studyos-timer-v2",
      name: "Focus timer",
      description: "Tells you when a focus round or break ends",
      importance: 4,
      sound: "studyos_timer_end.mp3",
      vibration: true,
      visibility: 1,
    });
    timerChannelReady = true;
  } catch {
    /* the default channel is used */
  }
}
async function scheduleTimerAlert({ at, title, body }) {
  if (!IS_NATIVE || !Number.isFinite(at) || at <= Date.now()) return;
  try {
    if ((await reminderPermission()) !== "granted") {
      if (timerPermissionAsked) return;
      timerPermissionAsked = true;
      const asked = await requestReminderPermission();
      if (asked.state !== "granted") return;
    }
    await ensureTimerChannel();
    await LocalNotifications.schedule({
      notifications: [{
        id: TIMER_NOTIFY_ID,
        title,
        body,
        channelId: "studyos-timer-v2",
        smallIcon: "ic_stat_studyos",
        schedule: { at: new Date(at), allowWhileIdle: true },
      }],
    });
  } catch {
    /* the timer still works inside the app */
  }
}
// A friend request that arrives while the app is open or just came back to the front shows a phone
// notification with the sender's name. (A request sent while the app is fully closed needs push
// from Firebase, which this project does not use yet.)
let friendChannelReady = false;
async function notifyFriendRequest(name, key) {
  if (!IS_NATIVE) return;
  try { if (localStorage.getItem("studyos_push_live") === "1") return; } catch { /* ignore */ }
  try {
    if ((await reminderPermission()) !== "granted") return;
    if (!friendChannelReady) {
      await LocalNotifications.createChannel({
        id: "studyos-friends",
        name: "Friend requests",
        description: "Tells you when someone wants to follow you",
        importance: 4,
        sound: "studyos_notify.mp3",
        vibration: true,
        visibility: 1,
      });
      friendChannelReady = true;
    }
    let id = 0;
    for (const ch of String(key)) id = (id * 31 + ch.charCodeAt(0)) % 800000;
    await LocalNotifications.schedule({
      notifications: [{
        id: 100000 + id,
        title: `${name} wants to follow you`,
        body: "Open StudyOS to accept or decline.",
        channelId: "studyos-friends",
        smallIcon: "ic_stat_studyos",
        schedule: { at: new Date(Date.now() + 400), allowWhileIdle: true },
      }],
    });
  } catch {
    /* the request still shows inside the app */
  }
}

async function cancelTimerAlert() {
  if (!IS_NATIVE) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id: TIMER_NOTIFY_ID }] });
    await LocalNotifications.removeDeliveredNotifications({ notifications: [{ id: TIMER_NOTIFY_ID }] });
  } catch {
    /* nothing to cancel */
  }
}

// Likes and comments from friends: a phone notification for each new one (shown while the app is open or just came back
// to the front; one that arrives while the app is fully closed needs push from Firebase, which this project does not use yet).
// Tapping a Feed notification opens the Feed page (also when the app was closed: it waits until the screens are ready).
function openFeedSoon() {
  let tries = 0;
  const timer = setInterval(() => {
    tries += 1;
    let done = false;
    try { done = Boolean(window.__studyosGo && window.__studyosGo("Feed")); } catch { done = false; }
    if (done || tries > 40) clearInterval(timer);
  }, 250);
}
let feedChannelReady = false;
async function notifyFeedActivity(items) {
  if (!IS_NATIVE || !Array.isArray(items) || !items.length) return;
  // (The Feed only passes items the server could not push, so nothing is shown twice.)
  try {
    if ((await reminderPermission()) !== "granted") return;
    if (!feedChannelReady) {
      await LocalNotifications.createChannel({
        id: "studyos-feed",
        name: "Likes and comments",
        description: "Tells you when a friend reacts to or comments on your Feed",
        importance: 4,
        sound: "studyos_notify.mp3",
        vibration: true,
        visibility: 1,
      });
      feedChannelReady = true;
    }
    const list = items.slice(-4);
    const out = list.map((it, i) => {
      let id = 0;
      for (const ch of String(it.id)) id = (id * 31 + ch.charCodeAt(0)) % 800000;
      return {
        id: 1000000 + id,
        title: String(it.title || "StudyOS").slice(0, 80),
        body: String(it.body || "").slice(0, 160),
        channelId: "studyos-feed",
        smallIcon: "ic_stat_studyos",
        extra: { open: "feed" },
        schedule: { at: new Date(Date.now() + 400 + i * 300), allowWhileIdle: true },
      };
    });
    if (items.length > list.length) {
      out.push({
        id: 1999999,
        title: "StudyOS",
        body: `${items.length - list.length} more likes and comments on your Feed`,
        channelId: "studyos-feed",
        smallIcon: "ic_stat_studyos",
        schedule: { at: new Date(Date.now() + 400 + list.length * 300), allowWhileIdle: true },
      });
    }
    await LocalNotifications.schedule({ notifications: out });
  } catch {
    /* the Feed still shows everything */
  }
}

const API_BASE_URL = import.meta.env.DEV
  ? ""
  : (import.meta.env.VITE_API_URL || "").replace(/\/+$/, "");


const reminders = [
  {
    text: "The secret of getting ahead is getting started.",
    author: "-Abdul Mohtasim-",
    tip: "Choose one small task and begin with that.",
  },
  {
    text: "Great things are done by a series of small things brought together.",
    author: "-Abdul Mohtasim-",
    tip: "Every completed task is progress worth celebrating.",
  },
  {
    text: "It always seems impossible until it's done.",
    author: "-Abdul Mohtasim-",
    tip: "Break a difficult topic into smaller, manageable steps.",
  },
  {
    text: "Believe you can and you're halfway there.",
    author: "-Abdul Mohtasim-",
    tip: "Give yourself permission to learn at your own pace.",
  },
  {
    text: "Learning never exhausts the mind.",
    author: "Leonardo da Vinci",
    tip: "Stay curious, take breaks, and keep asking questions.",
  },
];

function getGreetingName(student) {
  const accountName =
    student?.displayName?.trim() ||
    student?.name?.trim() ||
    student?.givenName?.trim() ||
    student?.firstName?.trim();

  if (accountName) {
    return accountName.split(/\s+/)[0];
  }

  const emailName = student?.email?.trim()?.split("@")[0];
  if (emailName) {
    const firstPart = emailName.split(/[._-]+/).filter(Boolean)[0];
    if (firstPart) {
      return firstPart.charAt(0).toUpperCase() + firstPart.slice(1);
    }
  }

  return "there";
}

function normalizeTask(task) {
  return {
    id: task._id,
    title: task.title,
    subject: task.subject || "Personal",
    time: `${task.duration ?? 25} min`,
    completed: Boolean(task.completed),
    priority: PRIORITIES.includes(task.priority) ? task.priority : "medium",
    dueDate: typeof task.dueDate === "string" ? task.dueDate : "",
    notes: typeof task.notes === "string" ? task.notes : "",
    createdAt: task.createdAt || "",
    archivedAt: task.archivedAt || "",
    dueTime: typeof task.dueTime === "string" ? task.dueTime : "",
    reminder: ["at", "10", "60", "1440"].includes(task.reminder) ? task.reminder : "none",
    repeat: ["daily", "weekdays", "weekly", "monthly"].includes(task.repeat) ? task.repeat : "none",
    // Tasks finished before completion times were stored fall back to updatedAt.
    completedAt:
      task.completedAt || (task.completed ? task.updatedAt : "") || "",
  };
}

function normalizeExam(exam) {
  return {
    id: exam._id || exam.id,
    subject: exam.subject,
    date: exam.date,
  };
}

function normalizeNote(note) {
  return {
    id: note._id || note.id,
    title: note.title,
    subject: note.subject || "Personal",
    content: note.content,
    pinned: Boolean(note.pinned),
    tags: Array.isArray(note.tags) ? note.tags : [],
    createdAt: note.createdAt,
    updatedAt: note.updatedAt,
  };
}

function normalizeFocusSession(session) {
  return {
    id: session._id || session.id,
    durationMinutes: Number(session.durationMinutes),
    completedAt: session.completedAt,
    subject: typeof session.subject === "string" ? session.subject : "",
  };
}

function normalizePlannerTask(task) {
  return {
    id: task._id || task.id,
    title: task.title,
    subject: task.subject || "Mathematics",
    day: task.day,
    deadline: task.deadline || "",
    completed: Boolean(task.completed),
  };
}

const plannerDays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const getTodayPlannerDay = () => plannerDays[(new Date().getDay() + 6) % 7];

function loadDailyGoal() {
  try {
    const value = Number(localStorage.getItem("studyos-daily-goal-minutes"));
    return Number.isFinite(value) && value > 0
      ? Math.min(720, Math.floor(value))
      : 60;
  } catch {
    return 60;
  }
}

function getLocalDateKey(date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(
    2,
    "0"
  )}-${String(date.getDate()).padStart(2, "0")}`;
}

// "Today", "Yesterday", weekday name or short date for the session history.
function describeSessionDay(isoString) {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return "";
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  const diff = Math.round((startOfToday - startOfDay) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff > 1 && diff < 7) return date.toLocaleDateString([], { weekday: "long" });
  return date.toLocaleDateString([], { month: "short", day: "numeric" });
}

// ---------- Public landing page (shown to visitors who are not signed in) ----------

// Counts a number up (or down) smoothly whenever the value changes.
function CountUp({ value, decimals = 0, duration = 1000 }) {
  const target = Number(value) || 0;
  const [shown, setShown] = useState(0);
  const fromRef = useRef(0);

  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    if (reduce) {
      fromRef.current = target;
      setShown(target);
      return undefined;
    }

    const from = fromRef.current;
    const startedAt = performance.now();
    let frame = 0;

    const tick = (now) => {
      const progress = Math.min(1, (now - startedAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 4);
      const next = from + (target - from) * eased;
      fromRef.current = next;
      setShown(next);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, duration]);

  return <>{shown.toFixed(decimals)}</>;
}

// Subject icons: clean line icons on a soft tinted tile (the "Minimal & Premium"
// style). Maths -> calculator, Physics -> atom, English / unknown -> open book.
function hashString(text) {
  let hash = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

// Hue is still used by notes to tint their cards.
function getSubjectHue(name) {
  const clean = String(name || "?").trim() || "?";
  return hashString(clean.toLowerCase()) % 360;
}

// [pattern, icon, tone, motion]. Only three calm tones are used (purple, blue,
// amber) so the icons never look colourful.
const SUBJECT_ICON_RULES = [
  [/math|algebra|calcul|geometry|trigon|arithmetic/, Calculator, "purple", "tilt"],
  [/physic|mechanic|quantum/, Atom, "blue", "spin"],
  [/english|literature|grammar|linguist/, BookOpen, "amber", "lift"],
  [/chem/, FlaskConical, "blue", "tilt"],
  [/bio|botany|zoology|genetic/, Dna, "purple", "spin"],
  [/comput|program|coding|software|informatic|\bit\b|\bics\b|web|cyber/, Laptop, "blue", "lift"],
  [/islam|quran|qur'an|deeniyat|religio|theolog|hadith|fiqh|seerah/, Moon, "amber", "tilt"],
  [/urdu|poetry|poem/, Feather, "amber", "tilt"],
  [/arabic|french|german|spanish|hindi|persian|punjabi|sindhi|language/, Languages, "amber", "lift"],
  [/histor/, Hourglass, "amber", "tilt"],
  [/geograph|geo\b|earth|environment/, Globe, "blue", "spin"],
  [/pakistan|civic|social|politic|govern|constitution|sociolog|study of/, Landmark, "purple", "lift"],
  [/econom|business|account|financ|commerce|banking/, Banknote, "amber", "lift"],
  [/statist|data|probabil/, ChartNoAxesCombined, "purple", "lift"],
  [/\bart\b|arts\b|drawing|design|paint|sketch/, Palette, "amber", "tilt"],
  [/music|singing|piano|guitar/, Music, "purple", "tilt"],
  [/sport|physical|\bpe\b|fitness|gym|health|exercise/, Dumbbell, "blue", "tilt"],
  [/psycholog|mind|philosoph|logic/, Brain, "purple", "lift"],
  [/\blaw\b|legal|justice/, Scale, "blue", "tilt"],
  [/science|lab|medic|anatom/, Microscope, "blue", "lift"],
  [/personal|self|general|life|routine/, User, "purple", "lift"],
];

const SUBJECT_TONES = ["purple", "blue", "amber"];

function getSubjectIconStyle(name) {
  const text = String(name || "").toLowerCase();
  const match = SUBJECT_ICON_RULES.find(([pattern]) => pattern.test(text));
  if (match) return { Icon: match[1], tone: match[2], motion: match[3] };
  return {
    Icon: BookOpen,
    tone: SUBJECT_TONES[hashString(text) % SUBJECT_TONES.length],
    motion: "lift",
  };
}

function SubjectBadge({ name, mini = false }) {
  const clean = String(name || "?").trim() || "?";
  const { Icon, tone, motion } = getSubjectIconStyle(clean);

  return (
    <span
      className={`subject-icon sb-badge sb-${tone} sb-motion-${motion}${mini ? " sb-mini" : ""}`}
      aria-hidden="true"
    >
      <Icon className="sb-glyph" size={mini ? 11 : 21} strokeWidth={mini ? 2.2 : 1.8} aria-hidden="true" />
    </span>
  );
}

// Duolingo-style streak flame: three flickering layers, a morphing outline,
// rising embers, a glow, and a burst when the streak changes.
let flameInstance = 0;

const FLAME_OUTER = [
  [32, 3, 35, 17, 53, 27, 53, 50, 53, 66, 44, 77, 32, 77, 20, 77, 11, 66, 11, 50, 11, 39, 17, 32, 23, 26, 23, 33, 26, 37, 30, 38, 27, 27, 28, 14, 32, 3],
  [36, 3, 38, 16, 54, 28, 53, 50, 53, 66, 44, 77, 32, 77, 20, 77, 11, 66, 11, 50, 11, 41, 15, 34, 20, 28, 22, 34, 27, 38, 31, 38, 31, 27, 34, 14, 36, 3],
  [28, 4, 31, 17, 52, 26, 53, 50, 53, 66, 44, 77, 32, 77, 20, 77, 11, 66, 11, 50, 11, 38, 19, 30, 26, 24, 24, 32, 26, 36, 29, 38, 24, 28, 24, 15, 28, 4],
];

const FLAME_MID = [
  [32, 24, 34, 33, 44, 39, 44, 54, 44, 65, 38, 72, 32, 72, 26, 72, 20, 65, 20, 54, 20, 47, 24, 43, 27, 40, 27, 45, 29, 48, 31, 48, 30, 40, 30, 31, 32, 24],
  [34, 23, 36, 32, 45, 40, 44, 54, 44, 65, 38, 72, 32, 72, 26, 72, 20, 65, 20, 54, 20, 48, 23, 44, 26, 41, 28, 46, 30, 48, 32, 48, 32, 40, 33, 30, 34, 23],
  [30, 25, 33, 34, 43, 38, 44, 54, 44, 65, 38, 72, 32, 72, 26, 72, 20, 65, 20, 54, 20, 46, 25, 42, 28, 39, 26, 44, 28, 48, 30, 48, 29, 40, 29, 32, 30, 25],
];

function buildFlamePath(n) {
  return `M${n[0]} ${n[1]}C${n[2]} ${n[3]} ${n[4]} ${n[5]} ${n[6]} ${n[7]}C${n[8]} ${n[9]} ${n[10]} ${n[11]} ${n[12]} ${n[13]}C${n[14]} ${n[15]} ${n[16]} ${n[17]} ${n[18]} ${n[19]}C${n[20]} ${n[21]} ${n[22]} ${n[23]} ${n[24]} ${n[25]}C${n[26]} ${n[27]} ${n[28]} ${n[29]} ${n[30]} ${n[31]}C${n[32]} ${n[33]} ${n[34]} ${n[35]} ${n[36]} ${n[37]}Z`;
}

const EMBERS = [
  { x: 24, dx: -9, delay: 0, dur: 2.4, r: 1.9 },
  { x: 38, dx: 8, delay: 0.7, dur: 2.9, r: 1.5 },
  { x: 30, dx: -3, delay: 1.3, dur: 2.2, r: 2.1 },
  { x: 42, dx: 12, delay: 1.9, dur: 3.1, r: 1.3 },
  { x: 20, dx: -13, delay: 2.4, dur: 2.7, r: 1.4 },
  { x: 34, dx: 4, delay: 0.3, dur: 3.3, r: 1.1 },
];

function StreakFlame({ streak = 0, size = 48, rich = false }) {
  const idRef = useRef(null);
  if (idRef.current === null) {
    flameInstance += 1;
    idRef.current = flameInstance;
  }
  const id = idRef.current;
  const lit = streak > 0;
  const tier = !lit ? "off" : streak >= 30 ? "blue" : streak >= 7 ? "hot" : "warm";
  const reduce =
    typeof window !== "undefined" &&
    window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const morph = lit && !reduce;
  const embers = lit ? (rich ? EMBERS : EMBERS.slice(0, 3)) : [];

  const outerValues = [...FLAME_OUTER, FLAME_OUTER[0]].map(buildFlamePath).join(";");
  const midValues = [...FLAME_MID, FLAME_MID[0]].map(buildFlamePath).join(";");

  return (
    <span
      key={`${tier}-${streak}`}
      className={`sf-wrap sf-${tier}${rich ? " sf-rich" : ""}`}
      style={{ width: size * 0.8, height: size, fontSize: size }}
      aria-hidden="true"
    >
      <span className="sf-glow" />
      {lit && (
        <span className="sf-burst">
          <span className="sf-shock" />
          {[0, 60, 120, 180, 240, 300].map((angle) => (
            <i key={angle} style={{ "--a": `${angle}deg` }} />
          ))}
        </span>
      )}
      <svg className="sf-svg" viewBox="0 0 100 120" focusable="false">
        <g
          className="fi-wrap"
          dangerouslySetInnerHTML={{
            __html: flameInner(
              tier === "off" ? FLAME_PAL.grey : tier === "blue" ? FLAME_PAL.blue : FLAME_PAL.red,
              `sfi${id}`,
              { cls: true },
            ),
          }}
        />
        {embers.map((ember, index) => (
          <circle
            key={index}
            className="sf-ember"
            cx={ember.x * 1.5}
            cy="96"
            r={ember.r * 1.5}
            style={{
              "--dx": `${ember.dx}px`,
              animationDelay: `${ember.delay}s`,
              animationDuration: `${ember.dur}s`,
            }}
          />
        ))}
      </svg>
    </span>
  );
}

// ---------- Welcome banner: animated "study universe" scene ----------
// Layers: a pointer-reactive particle network (canvas), a 3D tilted orbit
// system with subject icons, a pulsing core, comets, and live glass cards.
const BANNER_RINGS = [
  { d: 44, t: 26, nodes: [[Timer, 0], [Flame, 120], [Check, 240]] },
  { d: 68, t: 38, nodes: [[NotebookText, 40], [Calculator, 160], [Atom, 280]] },
  { d: 92, t: 54, nodes: [[GraduationCap, 0], [Brain, 90], [Languages, 180], [Target, 270]] },
];

function BannerScene({ done, total, streak, minutes, goalPercent }) {
  const stageRef = useRef(null);
  const canvasRef = useRef(null);

  // Pointer parallax for the whole stage.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const host = stage.closest(".welcome-banner") || stage;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) return undefined;

    let frame = 0;
    const onMove = (event) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const box = host.getBoundingClientRect();
        const x = ((event.clientX - box.left) / box.width - 0.5) * 2;
        const y = ((event.clientY - box.top) / box.height - 0.5) * 2;
        stage.style.setProperty("--px", Math.max(-1, Math.min(1, x)).toFixed(3));
        stage.style.setProperty("--py", Math.max(-1, Math.min(1, y)).toFixed(3));
      });
    };
    const onLeave = () => {
      stage.style.setProperty("--px", "0");
      stage.style.setProperty("--py", "0");
    };

    host.addEventListener("pointermove", onMove, { passive: true });
    host.addEventListener("pointerleave", onLeave);
    return () => {
      cancelAnimationFrame(frame);
      host.removeEventListener("pointermove", onMove);
      host.removeEventListener("pointerleave", onLeave);
    };
  }, []);

  // Particle constellation: drifts, links nearby dots, reacts to the pointer,
  // bursts outward on click, pauses when off-screen or the tab is hidden.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const host = canvas.parentElement;
    const banner = canvas.closest(".welcome-banner") || host;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let raf = 0;
    let visible = true;
    let particles = [];
    const pointer = { x: -9999, y: -9999 };

    function resize() {
      const box = host.getBoundingClientRect();
      const lite = document.documentElement.classList.contains("perf-lite");
      const dpr = lite ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, box.width);
      height = Math.max(1, box.height);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const count = Math.max(
        lite ? 10 : 16,
        Math.min(lite ? 24 : 56, Math.round((width * height) / (lite ? 16000 : 8500)))
      );
      particles = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        r: Math.random() * 1.5 + 0.7,
        tw: Math.random() * Math.PI * 2,
      }));
      if (reduce) draw(0);
    }

    function draw(time) {
      ctx.clearRect(0, 0, width, height);
      const link = Math.min(125, width * 0.28);

      for (let i = 0; i < particles.length; i += 1) {
        const p = particles[i];

        if (!reduce) {
          const dx = p.x - pointer.x;
          const dy = p.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 150 && dist > 0.1) {
            const force = (1 - dist / 150) * 0.05;
            p.vx += (dx / dist) * force;
            p.vy += (dy / dist) * force;
          }
          p.vx *= 0.985;
          p.vy *= 0.985;
          const speed = Math.hypot(p.vx, p.vy);
          if (speed < 0.12) {
            p.vx += (Math.random() - 0.5) * 0.02;
            p.vy += (Math.random() - 0.5) * 0.02;
          }
          p.x += p.vx;
          p.y += p.vy;
          if (p.x < -10) p.x = width + 10;
          if (p.x > width + 10) p.x = -10;
          if (p.y < -10) p.y = height + 10;
          if (p.y > height + 10) p.y = -10;
        }

        const glow = 0.45 + 0.4 * Math.sin(time / 700 + p.tw);
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(255,255,255,${glow.toFixed(3)})`;
        ctx.fill();

        for (let j = i + 1; j < particles.length; j += 1) {
          const q = particles[j];
          const d = Math.hypot(p.x - q.x, p.y - q.y);
          if (d < link) {
            ctx.strokeStyle = `rgba(255,255,255,${((1 - d / link) * 0.22).toFixed(3)})`;
            ctx.lineWidth = 0.8;
            ctx.beginPath();
            ctx.moveTo(p.x, p.y);
            ctx.lineTo(q.x, q.y);
            ctx.stroke();
          }
        }

        const pd = Math.hypot(p.x - pointer.x, p.y - pointer.y);
        if (pd < 130) {
          ctx.strokeStyle = `rgba(255,214,200,${((1 - pd / 130) * 0.55).toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(pointer.x, pointer.y);
          ctx.stroke();
        }
      }
    }

    let lastDraw = 0;
    function loop(time) {
      if (!visible || document.hidden) {
        raf = 0;
        return;
      }
      // phones: cap the particle canvas at ~30fps so scrolling stays smooth
      if (document.documentElement.classList.contains("perf-lite") && time - lastDraw < 32) {
        raf = requestAnimationFrame(loop);
        return;
      }
      lastDraw = time;
      draw(time);
      raf = requestAnimationFrame(loop);
    }

    function start() {
      if (reduce || raf) return;
      raf = requestAnimationFrame(loop);
    }

    function onMove(event) {
      const box = canvas.getBoundingClientRect();
      pointer.x = event.clientX - box.left;
      pointer.y = event.clientY - box.top;
    }
    function onLeave() {
      pointer.x = -9999;
      pointer.y = -9999;
    }
    function onDown(event) {
      const box = canvas.getBoundingClientRect();
      const cx = event.clientX - box.left;
      const cy = event.clientY - box.top;
      particles.forEach((p) => {
        const dx = p.x - cx;
        const dy = p.y - cy;
        const dist = Math.hypot(dx, dy);
        if (dist < 220 && dist > 0.1) {
          const push = (1 - dist / 220) * 4.2;
          p.vx += (dx / dist) * push;
          p.vy += (dy / dist) * push;
        }
      });
    }
    function onVisibility() {
      if (!document.hidden) start();
    }

    resize();

    const resizeObserver =
      "ResizeObserver" in window ? new ResizeObserver(resize) : null;
    resizeObserver?.observe(host);

    const io =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            ([entry]) => {
              visible = entry.isIntersecting;
              if (visible) start();
            },
            { threshold: 0.01 }
          )
        : null;
    io?.observe(host);

    banner.addEventListener("pointermove", onMove, { passive: true });
    banner.addEventListener("pointerleave", onLeave);
    banner.addEventListener("pointerdown", onDown, { passive: true });
    document.addEventListener("visibilitychange", onVisibility);
    start();

    return () => {
      cancelAnimationFrame(raf);
      raf = 0;
      resizeObserver?.disconnect();
      io?.disconnect();
      banner.removeEventListener("pointermove", onMove);
      banner.removeEventListener("pointerleave", onLeave);
      banner.removeEventListener("pointerdown", onDown);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  const weekHours = minutes / 60;

  return (
    <div className="banner-stage" ref={stageRef} aria-hidden="true">
      <canvas ref={canvasRef} className="bs-canvas" />

      <span className="bs-comet bs-comet-a" />
      <span className="bs-comet bs-comet-b" />
      <span className="bs-comet bs-comet-c" />

      <div className="bs-scene">
        <div className="bs-plane">
          {BANNER_RINGS.map((ring, ringIndex) => (
            <div
              className="bs-ring"
              key={ring.d}
              style={{ "--d": `${ring.d}cqmin`, "--t": `${ring.t}s`, "--r": ringIndex }}
            >
              {ring.nodes.map(([NodeIcon, angle]) => (
                <span className="bs-node" key={angle} style={{ "--a": `${angle}deg` }}>
                  <span className="bs-node-spin">
                    <span className="bs-node-face">
                      <NodeIcon size={16} strokeWidth={2.2} />
                    </span>
                  </span>
                </span>
              ))}
            </div>
          ))}
        </div>

        <div className="bs-core">
          <span className="bs-pulse" />
          <span className="bs-pulse" />
          <span className="bs-pulse" />
          <span className="bs-core-orb">
            <BookMarked size={38} strokeWidth={1.5} />
          </span>
          <Sparkles className="bs-spark bs-spark-a" size={20} />
          <Sparkles className="bs-spark bs-spark-b" size={14} />
          <Sparkles className="bs-spark bs-spark-c" size={16} />
        </div>
      </div>

      <div className="bs-card bs-card-tasks" style={{ "--k": 14 }}>
        <span className="bs-card-icon">
          <Check size={16} strokeWidth={3} />
        </span>
        <div>
          <strong>
            <CountUp value={done} /> / {total}
          </strong>
          <small>Tasks done</small>
        </div>
      </div>

      <div className="bs-card bs-card-streak" style={{ "--k": -18 }}>
        <StreakFlame streak={streak} size={34} />
        <div>
          <strong>
            <CountUp value={streak} /> {streak === 1 ? "day" : "days"}
          </strong>
          <small>Study streak</small>
        </div>
      </div>

      <div className="bs-card bs-card-goal" style={{ "--k": 22 }}>
        <div className="bs-goal-head">
          <small>Daily goal</small>
          <strong>
            <CountUp value={goalPercent} />%
          </strong>
        </div>
        <div className="bs-goal-track">
          <span style={{ width: `${goalPercent}%` }} />
        </div>
        <div className="bs-goal-foot">
          <Clock3 size={12} />
          <CountUp value={weekHours} decimals={1} /> hrs this week
        </div>
      </div>
    </div>
  );
}


const IS_NATIVE = Capacitor.isNativePlatform();
const PAID_PALETTES = ["theme_ocean", "theme_forest", "theme_sunset", "theme_mono"];
const GUEST_STUDENT = { id: "guest", guest: true, name: "Guest", displayName: "Guest", email: "" };


// Native Google sign-in must be initialised once before signIn(). Every caller awaits this,
// so a tap that happens early (or after a failed first attempt) still works.
let googleInitPromise = null;
function ensureGoogleInit() {
  if (!googleInitPromise) {
    const clientId = import.meta.env.VITE_GOOGLE_CLIENT_ID;
    if (!clientId) {
      return Promise.reject(new Error("Google sign-in is not set up in this build (missing VITE_GOOGLE_CLIENT_ID)."));
    }
    googleInitPromise = Promise.resolve(GoogleSignIn.initialize({ clientId })).catch((e) => {
      googleInitPromise = null;
      throw e;
    });
  }
  return googleInitPromise;
}
async function nativeGoogleSignIn() {
  await ensureGoogleInit();
  try {
    return await GoogleSignIn.signIn();
  } catch (e) {
    if (/not initialized|initialize\(\)/i.test(String(e?.message || e))) {
      googleInitPromise = null;
      await ensureGoogleInit();
      return await GoogleSignIn.signIn();
    }
    throw e;
  }
}

// A chest was just earned (finishing a task, a focus session or the daily goal). The design layer listens and shows it (see design/engine.js).
function announceChests(list) {
  try {
    const chests = (Array.isArray(list) ? list : []).filter((c) => c && c.id);
    if (chests.length) window.dispatchEvent(new CustomEvent("studyos:chest", { detail: chests }));
  } catch {
    /* never blocks the app */
  }
}

export default function App() {
  // ---------- Authentication ----------
  const [student, setStudent] = useState(null);
  const [displayNameDraft, setDisplayNameDraft] = useState("");
  const [profileSaving, setProfileSaving] = useState(false);
  const [authToken, setAuthToken] = useState("");
  const [authChecking, setAuthChecking] = useState(true);
  const [showAuthScreen, setShowAuthScreen] = useState(false);
  const [authFocus, setAuthFocus] = useState("");
  const [authError, setAuthError] = useState("");
  const { online: netOnline, pending: netPending, syncing: netSyncing } = useOfflineStatus();
  const wasOfflineRef = useRef(false);
  const [, setOfflineTick] = useState(0); // re-draws the saved-account list after "Forget"
  const [authLoading, setAuthLoading] = useState(false);
  const [googleStage, setGoogleStage] = useState("");   // "" | "picking" | "auth"
const [authMode, setAuthMode] = useState("login");
const [forgotOpen, setForgotOpen] = useState(false);
const [authName, setAuthName] = useState("");
const [authEmail, setAuthEmail] = useState("");
const [authPassword, setAuthPassword] = useState("");
const [showAuthPassword, setShowAuthPassword] = useState(false);
const [googleSignInReady, setGoogleSignInReady] = useState(false);
  const [newUserFlowOpen, setNewUserFlowOpen] = useState(false);
  const [guestFlowOpen, setGuestFlowOpen] = useState(false);
const [hapticsOn, setHapticsOn] = useState(() => isHapticsEnabled());

const [deletedTasks, setDeletedTasks] = useState([]);
  const [archivedTasks, setArchivedTasks] = useState([]);
  const [archiveState, setArchiveState] = useState("idle"); // idle | loading | ready | error
// Notes: a deleted note waits 7 seconds before it is removed for good, so Undo can bring it back.
const [pendingNoteDelete, setPendingNoteDelete] = useState(null);
const pendingNoteTimer = useRef(null);
const [undoLoading, setUndoLoading] = useState(false);

useEffect(() => {
  if (Capacitor.getPlatform() === "android") ensureGoogleInit().catch(() => {});
}, []);


  // ---------- Tasks ----------
  const [tasks, setTasks] = useState([]);
  const firstLoadDoneRef = useRef(false);
  const [bestStreak, setBestStreak] = useState(0);
  const [tasksLoading, setTasksLoading] = useState(false);
  const [tasksError, setTasksError] = useState("");
  const [newTask, setNewTask] = useState("");
  const [newSubject, setNewSubject] = useState("Personal");
  const [newTaskDuration, setNewTaskDuration] = useState("25");
  const [newTaskPriority, setNewTaskPriority] = useState("medium");
  const [newTaskDue, setNewTaskDue] = useState("");
  const [taskSort, setTaskSort] = useState("newest");

  // ---------- Exam countdowns ----------
  const [exams, setExams] = useState([]);
  const [examSubjectDraft, setExamSubjectDraft] = useState("");
  const [examDateDraft, setExamDateDraft] = useState("");
  const [examSaving, setExamSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [globalSearch, setGlobalSearch] = useState("");
  const [globalSearchOpen, setGlobalSearchOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);

  // ---------- Interface ----------
  const [menuOpen, setMenuOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [activeSection, setActiveSection] = useState("dashboard");
  const [showNotifications, setShowNotifications] = useState(false);
  const [subjectsExpanded, setSubjectsExpanded] = useState(true);
  const [selectedSubjectsForRemoval, setSelectedSubjectsForRemoval] = useState([]);
  const [hiddenSubjectNames, setHiddenSubjectNames] = useState(() => {
    try {
      const saved = JSON.parse(localStorage.getItem("studyos-hidden-subjects") || "[]");
      return Array.isArray(saved) ? saved.filter((name) => typeof name === "string") : [];
    } catch {
      return [];
    }
  });

  // ---------- Settings ----------
  const [settingsTheme, setSettingsTheme] = useState(() => {
    try {
      const savedTheme = localStorage.getItem("studyos-theme");
      if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
    } catch (error) {
      // localStorage may be unavailable in restricted browser contexts.
    }
    return window.matchMedia?.("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  });
  const [studyRemindersEnabled, setStudyRemindersEnabled] = useState(true);
  const [taskNotificationsEnabled, setTaskNotificationsEnabled] =
    useState(true);
  const [settingsLoading, setSettingsLoading] = useState(false);
  const [settingsError, setSettingsError] = useState("");
  const [settingsSaving, setSettingsSaving] = useState(false);

  // ---------- Notes ----------
  const [subjectNotes, setSubjectNotes] = useState([]);
  const [notesLoading, setNotesLoading] = useState(false);
  const [notesError, setNotesError] = useState("");
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteTitle, setNoteTitle] = useState("");
  const [noteSubject, setNoteSubject] = useState("Mathematics");
  const [noteContent, setNoteContent] = useState("");
  const [noteSearch, setNoteSearch] = useState("");
  const [noteFilter, setNoteFilter] = useState("All Subjects");
  const [editingNoteId, setEditingNoteId] = useState(null);
  const [noteTags, setNoteTags] = useState("");
  const [noteTagFilter, setNoteTagFilter] = useState("");
  const noteTextareaRef = useRef(null);

  // ---------- Pomodoro timer ----------
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [endTime, setEndTime] = useState(null);
  const [sessionCompleted, setSessionCompleted] = useState(false);
  const [focusSessions, setFocusSessions] = useState([]);
  const [focusSessionsLoading, setFocusSessionsLoading] = useState(false);
  const [focusSessionsLoadingMore, setFocusSessionsLoadingMore] = useState(false);
  const [focusSessionsHasMore, setFocusSessionsHasMore] = useState(false);
  const [focusSessionsError, setFocusSessionsError] = useState("");
  const [totalFocusMinutes, setTotalFocusMinutes] = useState(0);
  const [totalFocusSessionCount, setTotalFocusSessionCount] = useState(0);
  const completionRecordedRef = useRef(false);

  // Pomodoro cycle: focus -> short break (x3) -> focus ... -> long break.
  const [pomodoroMode, setPomodoroMode] = useState("focus");
  const [cycleCount, setCycleCount] = useState(0);
  const [focusSubject, setFocusSubject] = useState(() => {
    try {
      return localStorage.getItem("studyos-focus-subject") || "";
    } catch {
      return "";
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem("studyos-focus-subject", focusSubject);
    } catch {
      /* storage unavailable */
    }
  }, [focusSubject]);
  const [pomodoroAutoStart, setPomodoroAutoStart] = useState(() => {
    try {
      return localStorage.getItem("studyos-pomodoro-autostart") !== "off";
    } catch {
      return true;
    }
  });
  const phaseMinutes =
    pomodoroMode === "short"
      ? SHORT_BREAK_MINUTES
      : pomodoroMode === "long"
        ? LONG_BREAK_MINUTES
        : durationMinutes;

  // ---------- Weekly planner and daily goal ----------
  const [weeklyPlan, setWeeklyPlan] = useState([]);
  const [plannerLoading, setPlannerLoading] = useState(false);
  const [plannerError, setPlannerError] = useState("");
  const [plannerDay, setPlannerDay] = useState(getTodayPlannerDay);
  const [plannerTitle, setPlannerTitle] = useState("");
  const [plannerSubject, setPlannerSubject] = useState("Mathematics");
  const [plannerDeadline, setPlannerDeadline] = useState("");
  const [dailyGoalMinutes, setDailyGoalMinutes] = useState(loadDailyGoal);
  const [goalDraft, setGoalDraft] = useState(() => String(loadDailyGoal()));
  const [dailyGoalLoading, setDailyGoalLoading] = useState(false);
  const [goalSaving, setGoalSaving] = useState(false);

  // ---------- Reminder ----------
  const [reminderIndex, setReminderIndex] = useState(0);
  const [showStudyTip, setShowStudyTip] = useState(false);
  const [reloadVersion, setReloadVersion] = useState(0);

  // ---------- Flashcards, grades, reminders, offline sync ----------
  const flashcards = useFlashcards(authToken, API_BASE_URL);
  // The Word Match games read the student's cards and notes through these holders, so they always see the latest ones.
  const fcLive = useRef(flashcards);
  fcLive.current = flashcards;
  const notesLive = useRef([]);
  const savedFronts = useRef(new Set());
  const gradeTracker = useGrades(authToken, API_BASE_URL);
  const [flashcardNoteId, setFlashcardNoteId] = useState("");
  const [reminderPrefs, setReminderPrefs] = useState(loadReminderPrefs);
  // The phone's Reminders page (design/engine.js) reads and changes the countdown settings through these two callbacks and always sees the latest values.
  const remLive = useRef(reminderPrefs);
  remLive.current = reminderPrefs;
  // Notifications settings (Reminders, Friends, Leaderboards, Friend Nudges, Announcements, Calendar): kept on the phone and on the server, so the
  // server (league, friends, announcements) and the phone (practice time, calendar) both follow the same switches.
  const [nf, setNf] = useState(() => { try { return { ...NDEF, ...cleanNf(JSON.parse(localStorage.getItem("studyos.nf.v1") || "{}")) }; } catch { return { ...NDEF }; } });
  const nfLive = useRef(nf);
  nfLive.current = nf;
  const [calInfo, setCalInfo] = useState({ granted: false, calendar: "", added: 0 });
  const calLive = useRef(calInfo);
  calLive.current = calInfo;
  const smartLive = useRef({ weekday: NDEF.rt, weekend: NDEF.rt, n: 0, conf: 0 });
  // What the new-user questions told us about this student (null for accounts made before the questions existed).
  const [userProfile, setUserProfile] = useState(() => loadProfile());

  // Offline changes finished syncing: reload everything from the server.
  useEffect(() => {
    const onSynced = () => setReloadVersion((version) => version + 1);
    window.addEventListener("studyos:synced", onSynced);
    return () => window.removeEventListener("studyos:synced", onSynced);
  }, []);

  // ---------- Streak calendar popup ----------
  const [streakCalendarOpen, setStreakCalendarOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const first = new Date();
    first.setDate(1);
    first.setHours(0, 0, 0, 0);
    return first;
  });

  // ---------- Effects ----------
  useEffect(() => {
    setDisplayNameDraft(student?.displayName || student?.name || "");
  }, [student?.displayName, student?.name]);

  // Streak calendar: close with Escape and keep the page from scrolling behind it.
  useEffect(() => {
    if (!streakCalendarOpen) return undefined;

    const onKeyDown = (event) => {
      if (event.key === "Escape") setStreakCalendarOpen(false);
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [streakCalendarOpen]);

  // Restore a saved login session.
  useEffect(() => {
    let cancelled = false;

    const restoreSession = async () => {
      const savedToken = localStorage.getItem("studyos_auth_token");

      if (!savedToken) {
        if (!cancelled) {
          if (Capacitor.isNativePlatform() && localStorage.getItem("studyos_guest") === "1") {
            setStudent(GUEST_STUDENT);
          }
          setAuthChecking(false);
        }
        return;
      }

      // Fast path: this device already knows who you are, so open the app at once
      // and confirm the session with the server in the background.
      const cachedMe = readCachedMe(savedToken);
      if (cachedMe && !cancelled) {
        setStudent(cachedMe.student);
        setAuthToken(savedToken);
        setAuthChecking(false);
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/auth/me`, {
          headers: { Authorization: `Bearer ${savedToken}` },
        });

        // Already showing the app from the saved copy: only an explicit "not signed in" logs out.
        if (cachedMe && !response.ok && ![401, 403, 404].includes(response.status)) {
          return;
        }

        if (!response.ok) {
          throw new Error("Session expired or invalid.");
        }

        const data = await response.json();

        if (!data.student) {
          throw new Error("Student data is missing.");
        }

        if (!cancelled) {
          setStudent(data.student);
          setAuthToken(savedToken);
        }
      } catch (error) {
        localStorage.removeItem("studyos_auth_token");

        if (!cancelled) {
          setStudent(null);
          setAuthToken("");
        }

        console.error("StudyOS session restoration:", error.message);
      } finally {
        if (!cancelled) setAuthChecking(false);
      }
    };

    restoreSession();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load tasks.
  useEffect(() => {
    if (!authToken) {
      setTasks([]);
      firstLoadDoneRef.current = false;
      setTasksLoading(false);
      setTasksError("");
      return;
    }

    const controller = new AbortController();

    async function fetchTasks() {
      setTasksLoading(true);
      setTasksError("");

      // Show the copy saved on this phone straight away (no skeleton wait); the fresh answer replaces it a moment later.
      if (!firstLoadDoneRef.current) {
        const saved = readCachedApi(authToken, "/api/tasks");
        if (saved && Array.isArray(saved.tasks)) {
          setTasks(saved.tasks.map(normalizeTask));
          firstLoadDoneRef.current = true;
        }
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || "Could not load your tasks.");
        }

        setTasks(
          Array.isArray(data.tasks) ? data.tasks.map(normalizeTask) : []
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS tasks:", error);
          setTasksError(error.message || "Could not load tasks.");
        }
      } finally {
        if (!controller.signal.aborted) {
          firstLoadDoneRef.current = true;
          setTasksLoading(false);
        }
      }
    }

    fetchTasks();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Load notes.
  useEffect(() => {
    if (!authToken) {
      setSubjectNotes([]);
      setNotesLoading(false);
      setNotesError("");
      return;
    }

    const controller = new AbortController();

    async function fetchNotes() {
      setNotesLoading(true);
      setNotesError("");

      {
        const saved = readCachedApi(authToken, "/api/notes");
        if (saved && Array.isArray(saved.notes)) setSubjectNotes((cur) => (cur.length ? cur : saved.notes.map(normalizeNote)));
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/notes`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || "Could not load your notes.");
        }

        setSubjectNotes(
          Array.isArray(data.notes) ? data.notes.map(normalizeNote) : []
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS notes:", error);
          setNotesError(error.message || "Could not load your notes.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setNotesLoading(false);
        }
      }
    }

    fetchNotes();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Load exam dates.
  useEffect(() => {
    if (!authToken) {
      setExams([]);
      return;
    }

    const controller = new AbortController();

    async function fetchExams() {
      try {
        const response = await fetch(`${API_BASE_URL}/api/exams`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || "Could not load your exam dates.");
        }

        setExams(
          Array.isArray(data.exams) ? data.exams.map(normalizeExam) : []
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS exams:", error);
        }
      }
    }

    fetchExams();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Load settings (daily goal, theme, notifications) with ONE request.
  useEffect(() => {
    if (!authToken) {
      setDailyGoalLoading(false);
      setSettingsLoading(false);
      setSettingsError("");
      return;
    }

    const controller = new AbortController();

    async function fetchSettings() {
      setDailyGoalLoading(true);
      setSettingsLoading(true);
      setSettingsError("");

      try {
        const response = await fetch(`${API_BASE_URL}/api/settings`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            data.message || data.error || "Could not load your settings."
          );
        }

        if (localStorage.getItem("studyos_auth_token") !== authToken) {
          return;
        }

        const saved = data.settings;

        if (!saved) {
          throw new Error("The server did not return your saved settings.");
        }

        setAccountPrefs(saved.prefs && typeof saved.prefs === "object" ? saved.prefs : {});

        const minutes = saved.dailyGoalMinutes;

        if (Number.isInteger(minutes) && minutes >= 1 && minutes <= 720) {
          setDailyGoalMinutes(minutes);
          setGoalDraft(String(minutes));
          localStorage.setItem("studyos-daily-goal-minutes", String(minutes));
        }

        if (saved.theme === "light" || saved.theme === "dark") {
          setSettingsTheme(saved.theme);
        }

        if (typeof saved.studyRemindersEnabled === "boolean") {
          setStudyRemindersEnabled(saved.studyRemindersEnabled);
        }

      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS settings:", error);
          setSettingsError(error.message || "Could not load your settings.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setDailyGoalLoading(false);
          setSettingsLoading(false);
        }
      }
    }

    fetchSettings();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Apply and persist the selected theme.
  useEffect(() => {
    document.documentElement.dataset.theme = settingsTheme;
    try {
      localStorage.setItem("studyos-theme", settingsTheme);
    } catch (error) {
      // The active theme still works for this session if storage is unavailable.
    }
  }, [settingsTheme]);

  // Dashboard motion: click ripples on buttons. (The cursor-following
  // spotlight and 3D tilt effects were removed.)
  useEffect(() => {
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    function onPointerDown(event) {
      if (reduceMotion) return;
      const button = event.target.closest?.(
        ".study-app .add-task-button, .study-app .primary-link, .study-app .focus-start-button, .study-app .focus-reset-button, .study-app .settings-save-button, .study-app .primary-button"
      );
      if (!button || button.disabled) return;

      const box = button.getBoundingClientRect();
      const size = Math.max(box.width, box.height) * 1.6;
      const ripple = document.createElement("span");
      ripple.className = "sm-ripple";
      ripple.style.width = `${size}px`;
      ripple.style.height = `${size}px`;
      ripple.style.left = `${event.clientX - box.left - size / 2}px`;
      ripple.style.top = `${event.clientY - box.top - size / 2}px`;
      button.appendChild(ripple);
      window.setTimeout(() => ripple.remove(), 700);
    }

    document.addEventListener("pointerdown", onPointerDown, { passive: true });

    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, []);

  // Scroll-reveal fallback (only used where CSS scroll-driven animation is missing).
  useEffect(() => {
    if (!student) return undefined;

    const nativeReveal = window.CSS?.supports?.("animation-timeline: view()");
    const reduceMotion = window.matchMedia?.(
      "(prefers-reduced-motion: reduce)"
    ).matches;

    if (nativeReveal || reduceMotion || !("IntersectionObserver" in window)) {
      return undefined;
    }

    const root = document.documentElement;
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("sm-in");
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: "0px 0px -30px 0px" }
    );

    const timer = window.setTimeout(() => {
      document
        .querySelectorAll(".study-app .panel, .study-app .stat-card")
        .forEach((node) => observer.observe(node));
      root.classList.add("sm-js-reveal");
    }, 60);

    return () => {
      window.clearTimeout(timer);
      observer.disconnect();
      root.classList.remove("sm-js-reveal");
    };
  }, [student]);

  // Load weekly planner tasks.
  useEffect(() => {
    if (!authToken) {
      setWeeklyPlan([]);
      setPlannerLoading(false);
      setPlannerError("");
      return;
    }

    const controller = new AbortController();

    async function fetchPlannerTasks() {
      setPlannerLoading(true);
      setPlannerError("");

      try {
        const response = await fetch(`${API_BASE_URL}/api/planner`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(
            data.message || "Could not load your weekly planner."
          );
        }

        if (localStorage.getItem("studyos_auth_token") !== authToken) {
          return;
        }

        setWeeklyPlan(
          Array.isArray(data.tasks) ? data.tasks.map(normalizePlannerTask) : []
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS planner:", error);
          setPlannerError(error.message || "Could not load your weekly planner.");
        }
      } finally {
        if (!controller.signal.aborted) {
          setPlannerLoading(false);
        }
      }
    }

    fetchPlannerTasks();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Load focus sessions.
  useEffect(() => {
    if (!authToken) {
      setFocusSessions([]);
      setFocusSessionsLoading(false);
      setFocusSessionsHasMore(false);
      setFocusSessionsError("");
      setTotalFocusMinutes(0);
      setTotalFocusSessionCount(0);
      return;
    }

    const controller = new AbortController();

    async function fetchFocusSessions() {
      setFocusSessionsLoading(true);
      setFocusSessionsError("");

      // Saved copy first, so the streak, hours and today's minutes are right the moment the app opens.
      {
        const saved = readCachedApi(authToken, "/api/focus-sessions");
        if (saved && Array.isArray(saved.sessions)) {
          setFocusSessions((cur) => (cur.length ? cur : saved.sessions.map(normalizeFocusSession)));
          setFocusSessionsHasMore(saved.hasMore === true);
          if (Number.isFinite(saved.totalFocusMinutes)) setTotalFocusMinutes(saved.totalFocusMinutes);
          if (Number.isInteger(saved.totalFocusSessionCount)) setTotalFocusSessionCount(saved.totalFocusSessionCount);
        }
      }

      try {
        const response = await fetch(`${API_BASE_URL}/api/focus-sessions`, {
          headers: { Authorization: `Bearer ${authToken}` },
          signal: controller.signal,
        });

        const data = await response.json().catch(() => ({}));

        if (!response.ok) {
          throw new Error(data.message || "Could not load your focus history.");
        }

        const sessions = Array.isArray(data.sessions)
          ? data.sessions.map(normalizeFocusSession)
          : [];

        setFocusSessions(sessions);
        setFocusSessionsHasMore(data.hasMore === true);
        setTotalFocusMinutes(
          Number.isFinite(data.totalFocusMinutes)
            ? data.totalFocusMinutes
            : sessions.reduce(
              (total, session) => total + session.durationMinutes,
              0
            )
        );
        setTotalFocusSessionCount(
          Number.isInteger(data.totalFocusSessionCount)
            ? data.totalFocusSessionCount
            : sessions.length
        );
      } catch (error) {
        if (error.name !== "AbortError") {
          console.error("Loading StudyOS focus history:", error);
          setFocusSessionsError(
            error.message || "Could not load focus session history."
          );
        }
      } finally {
        if (!controller.signal.aborted) {
          setFocusSessionsLoading(false);
        }
      }
    }

    fetchFocusSessions();

    return () => controller.abort();
  }, [authToken, reloadVersion]);

  // Accurate countdown and database persistence for completed sessions.
  useEffect(() => {
    if (!isRunning || endTime === null) return;

    const updateTimer = () => {
      const remaining = Math.max(0, Math.ceil((endTime - Date.now()) / 1000));

      setSecondsLeft(remaining);

      if (remaining !== 0) return;

      setIsRunning(false);
      setEndTime(null);

      // Ensure this timer completion is processed only once.
      if (completionRecordedRef.current) return;
      completionRecordedRef.current = true;
      haptic.celebrate();

      const finishedMode = pomodoroMode;
      const completedAt = new Date().toISOString();

      // Pick the next phase: focus -> break (a long one after every fourth
      // focus session), break -> focus.
      let nextMode = "focus";
      let nextCycle = finishedMode === "long" ? 0 : cycleCount;

      if (finishedMode === "focus") {
        nextCycle = cycleCount + 1;
        nextMode = nextCycle >= POMODORO_CYCLE ? "long" : "short";
      }

      const nextMinutes =
        nextMode === "short"
          ? SHORT_BREAK_MINUTES
          : nextMode === "long"
            ? LONG_BREAK_MINUTES
            : durationMinutes;

      setPomodoroMode(nextMode);
      setCycleCount(nextCycle);
      setSecondsLeft(nextMinutes * 60);

      if (pomodoroAutoStart) {
        completionRecordedRef.current = false;
        setSessionCompleted(false);
        setEndTime(Date.now() + nextMinutes * 60 * 1000);
        setIsRunning(true);
        setNotice(
          finishedMode === "focus"
            ? nextMode === "long"
              ? "Great set! Take a long break."
              : "Focus session done. Break time!"
            : "Break over. Time to focus!"
        );
      } else {
        setSessionCompleted(true);
      }

      // Breaks are not study time, so only focus sessions are saved.
      if (finishedMode !== "focus") return;

      async function saveCompletedSession() {
        if (!authToken) {
          setNotice("Your session finished, but you must sign in to save it.");
          return;
        }

        try {
          const response = await fetch(`${API_BASE_URL}/api/focus-sessions`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${authToken}`,
            },
            body: JSON.stringify({
              durationMinutes,
              completedAt,
              ...(focusSubject.trim() ? { subject: focusSubject.trim() } : {}),
            }),
          });

          const data = await response.json().catch(() => ({}));

          if (!response.ok) {
            throw new Error(
              data.message || "Could not save your completed session."
            );
          }

          if (!data.session) {
            throw new Error(
              "The server did not return the saved focus session."
            );
          }

          if (Number.isFinite(data.gems)) setGemsServer(data.gems);

          if (localStorage.getItem("studyos_auth_token") !== authToken) {
            return;
          }

          const savedSession = normalizeFocusSession(data.session);

          setFocusSessions((current) => [
            savedSession,
            ...current.filter((session) => session.id !== savedSession.id),
          ]);
          setTotalFocusMinutes(
            (current) => current + savedSession.durationMinutes
          );
          setTotalFocusSessionCount((current) => current + 1);
          setFocusSessionsError("");

          setNotice("Focus session saved to your StudyOS account!");
          if (Array.isArray(data.chests)) announceChests(data.chests);
        } catch (error) {
          console.error("Saving StudyOS focus session:", error);

          if (localStorage.getItem("studyos_auth_token") === authToken) {
            setNotice(
              `Your session finished, but saving failed: ${error.message || "Unknown error"
              }`
            );
          }
        }
      }

      saveCompletedSession();
    };

    updateTimer();

    const interval = setInterval(updateTimer, 250);

    return () => clearInterval(interval);
  }, [
    isRunning,
    endTime,
    durationMinutes,
    authToken,
    pomodoroMode,
    cycleCount,
    pomodoroAutoStart,
    focusSubject,
  ]);

  // ---------- Offline sign-in ----------
  // Opens the account saved on this device (no server needed) and shows its saved data.
  function openOfflineSession(account) {
    localStorage.setItem("studyos_auth_token", account.token);
    const saved = readCachedMe(account.token);
    setStudent((saved && saved.student) || account.student);
    setAuthToken(account.token);
    window.dispatchEvent(new Event("offline"));
    wasOfflineRef.current = true;
    haptic.welcome();
    setAuthPassword("");
    setAuthError("");
  }

  async function signInOffline(email, password) {
    const result = await offlineSignIn(email, password);
    if (result.status === "ok") {
      openOfflineSession(result.account);
      return true;
    }
    setAuthError(result.message);
    return false;
  }

  function continueOffline(email) {
    const account = offlineGoogleSignIn(email);
    if (!account) {
      setAuthError("This account can not be opened offline. Please sign in with internet once.");
      return;
    }
    openOfflineSession(account);
  }

  // Back online after an offline session whose login has expired: sign in again so changes can sync.
  useEffect(() => {
    if (!authToken) return;
    if (!netOnline) {
      wasOfflineRef.current = true;
      return;
    }
    if (wasOfflineRef.current && tokenExpired(authToken)) {
      wasOfflineRef.current = false;
      localStorage.removeItem("studyos_auth_token");
      setStudent(null);
      setAuthToken("");
      setAuthMode("login");
      setShowAuthScreen(true);
      setAuthError("You are back online. Please sign in again to sync your changes.");
    }
  }, [netOnline, authToken]);

  // Internet came back by itself: remove the old "No internet" sign-in message and refresh all data.
  useEffect(() => {
    const onReconnected = () => {
      setAuthError((current) => (/internet|offline|back online/i.test(current || "") ? "" : current));
      setReloadVersion((version) => version + 1);
      setOfflineTick((tick) => tick + 1);
    };
    window.addEventListener("studyos:reconnected", onReconnected);
    return () => window.removeEventListener("studyos:reconnected", onReconnected);
  }, []);

  // ---------- Auth handlers ----------
  async function handleEmailAuth(event) {
    event.preventDefault();
    setAuthError("");

    const email = authEmail.trim().toLowerCase();
    const password = authPassword;

    if (authMode === "register" && authName.trim().length < 2) {
      setAuthError("Please enter your name (at least 2 characters).");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setAuthError("Please enter a valid email address.");
      return;
    }
    if (password.length < 8 || password.length > 128) {
      setAuthError("Your password must be between 8 and 128 characters.");
      return;
    }

    // No internet: check the email + password saved on this device instead.
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      if (authMode === "register") {
        setAuthError("You are offline. Creating a new account needs internet access.");
      } else {
        setAuthLoading(true);
        await signInOffline(email, password);
        setAuthLoading(false);
      }
      return;
    }

    setAuthLoading(true);
    try {
      const endpoint = authMode === "register" ? "register" : "login";
      const payload = authMode === "register"
        ? { name: authName.trim(), email, password }
        : { email, password };

      const response = await fetchAuth(`${API_BASE_URL}/api/auth/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const responseText = await response.text();
      let data = {};
      if (responseText.trim()) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(`Server returned an invalid response (HTTP ${response.status}).`);
        }
      }

      if (!response.ok) {
        throw new Error(data.error || data.message || `Authentication failed (HTTP ${response.status}).`);
      }
      if (!data.student || !data.token) {
        throw new Error("The server response is missing account or session data.");
      }

      localStorage.setItem("studyos_auth_token", data.token);
      rememberAccount({ email, password, student: data.student, token: data.token });
      setStudent(data.student);
      setAuthToken(data.token);
      flushOfflineQueue();
      haptic.welcome();
      setAuthPassword("");
      setAuthError("");
    } catch (error) {
      console.error("StudyOS email authentication error:", error);
      if (error instanceof TypeError) {
        // The internet is probably down even though the phone says it is connected.
        window.dispatchEvent(new Event("offline"));
        if (authMode === "login") {
          await signInOffline(email, password);
        } else {
          setAuthError("You are offline. Creating a new account needs internet access.");
        }
      } else {
        setAuthError(error.message || "Unable to authenticate. Please try again.");
      }
    } finally {
      setAuthLoading(false);
    }
  }

  // Native (Capacitor / Android) Google sign-in. This lives OUTSIDE
  // handleGoogleSuccess so it can actually be called from the button.
  async function handleNativeGoogleSignIn() {
    if (googleStage) return;   // one sign-in at a time
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      setAuthError("No internet connection. Google sign-in needs internet. If you signed in before, tap \"Continue offline\" below.");
      return;
    }
    setAuthError("");
    setGoogleStage("picking");   // the Google button shows "Opening Google..."

    try {
      const result = await nativeGoogleSignIn();

      if (!result?.idToken) {
        throw new Error("Google did not return an ID token. Please try again.");
      }

      setGoogleStage("auth");    // the Google button shows "Signing you in..."
      await handleGoogleSuccess({ idToken: result.idToken });
    } catch (error) {
      // The technical details stay in the log; the person only sees a short, clear sentence.
      console.error("Native Google sign-in error:", error);
      const said = String(error?.message || "");
      const code = String(error?.code || "");
      if (code === "SIGN_IN_CANCELED" || /cancel|reauth|UNREGISTERED|\[16\]|\[10\]|\[12500\]/i.test(said)) {
        setAuthError("Google sign-in did not finish. Please try again.");
      } else if (/network|timeout|fetch/i.test(said)) {
        setAuthError("Could not reach Google. Check your connection and try again.");
      } else {
        setAuthError("Google sign-in failed. Please try again.");
      }
    } finally {
      setGoogleStage("");
    }
  }

  async function handleGoogleSuccess(googleResponse) {
    const credential =
      googleResponse?.credential || googleResponse?.idToken;

    if (!credential) {
      setAuthError("Google did not return a credential. Please try again.");
      return;
    }

    setAuthLoading(true);
    setAuthError("");

    try {
      const response = await fetchAuth(`${API_BASE_URL}/api/auth/google`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ credential }),
      });

      const responseText = await response.text();
      let data = {};

      if (responseText.trim()) {
        try {
          data = JSON.parse(responseText);
        } catch {
          throw new Error(
            `Server returned an invalid response (HTTP ${response.status}).`
          );
        }
      }

      if (!response.ok) {
        throw new Error(
          data.error ||
          data.message ||
          `Sign-in request failed (HTTP ${response.status}).`
        );
      }

      if (!data.student || !data.token) {
        throw new Error("Login response is missing student or token data.");
      }

      localStorage.setItem("studyos_auth_token", data.token);
      rememberAccount({ email: data.student.email, student: data.student, token: data.token, viaGoogle: true });

      setStudent(data.student);
      setAuthToken(data.token);
      flushOfflineQueue();
      haptic.welcome();
      setAuthError("");
    } catch (error) {
      console.error("StudyOS Google sign-in error:", error);

      if (error instanceof TypeError) {
        window.dispatchEvent(new Event("offline"));
        setAuthError(
          "No internet connection. Google sign-in needs internet. If you signed in before, tap \"Continue offline\" below."
        );
      } else {
        setAuthError(error.message || "Unable to sign in. Please try again.");
      }
    } finally {
      setAuthLoading(false);
    }
  }


  // ---------- New-user flow (app only): register without committing ----------
  const pendingAuthRef = useRef(null);
  async function flowPost(path, payload) {
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return { ok: false, error: "You are offline. Creating an account needs internet access." };
    }
    try {
      const response = await fetchAuth(`${API_BASE_URL}/api/auth/${path}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const text = await response.text();
      let data = {};
      if (text.trim()) {
        try { data = JSON.parse(text); } catch { return { ok: false, error: `Server returned an invalid response (HTTP ${response.status}).` }; }
      }
      if (!response.ok) return { ok: false, error: data.error || data.message || `Request failed (HTTP ${response.status}).` };
      if (!data.student || !data.token) return { ok: false, error: "The server response is missing account data." };
      return { ok: true, data };
    } catch {
      return { ok: false, error: "Network problem. Please check your connection." };
    }
  }
  async function registerForFlow({ name, email, password, age }) {
    const em = String(email || "").trim().toLowerCase();
    if (name.length < 2) return { ok: false, error: "Please enter your name (at least 2 characters)." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(em)) return { ok: false, error: "Please enter a valid email address." };
    if (!password || password.length < 8 || password.length > 128) return { ok: false, error: "Your password must be between 8 and 128 characters." };
    const r = await flowPost("register", { name, email: em, password });
    if (!r.ok) return r;
    pendingAuthRef.current = { ...r.data, email: em, password, age };
    return { ok: true };
  }
  async function googleForFlow() {
    try {
      const result = await nativeGoogleSignIn();
      if (!result?.idToken) return { ok: false, error: "Google did not return an ID token. Please try again." };
      const r = await flowPost("google", { credential: result.idToken });
      if (!r.ok) return r;
      pendingAuthRef.current = { ...r.data, email: r.data.student.email, viaGoogle: true };
      return { ok: true, email: r.data.student.email, name: r.data.student.name };
    } catch (error) {
      if (error?.code === "SIGN_IN_CANCELED" || error?.message?.toLowerCase()?.includes("cancel")) return { ok: false };
      return { ok: false, error: error?.message || "Google sign-in failed. Please try again." };
    }
  }
  function startGuest(info) {
    try {
      localStorage.setItem("studyos_guest", "1");
      localStorage.setItem("studyos_newuser_pending", JSON.stringify({ at: Date.now(), score: info?.score ?? null, gems: info?.gems ?? 0, goal: info?.x?.goal || 7, placement: info?.x?.res || {}, examDate: info?.intro?.examDate || "" }));
    } catch { /* ignore */ }
    setNewUserFlowOpen(false);
    applyProfileLocal(info?.intro?.profile || loadProfile());
    setStudent(GUEST_STUDENT);
    setAuthToken("");
    haptic.welcome();
  }
  async function inviteForFlow() {
    const name = (student?.displayName || student?.name || "").trim().split(/\s+/)[0];
    const text = `${name ? `${name} is` : "I'm"} studying with StudyOS, the app that keeps your study streak going every day. Join me:`;
    const full = `${text} ${INVITE_URL}`;
    try {
      await Share.share({ title: "Join me on StudyOS", text, url: INVITE_URL, dialogTitle: "Invite friends" });
      return { ok: true };
    } catch (error) {
      const msg = String(error?.message || "").toLowerCase();
      if (msg.includes("cancel")) return { ok: false, cancelled: true };
      try { await navigator.clipboard?.writeText(full); return { ok: false, error: "Sharing is not available, so the invite link was copied." }; } catch { /* ignore */ }
      return { ok: false, error: `Could not open sharing. Send this link: ${INVITE_URL}` };
    }
  }
  // The token of whoever is signed in right now (a brand-new account, a guest turning into a
  // profile, or an existing session). This was the cause of the empty "none of your contacts" screen.
  function flowToken() {
    return pendingAuthRef.current?.token || authToken || localStorage.getItem("studyos_auth_token") || "";
  }
  // Find phone contacts (by email) who already use StudyOS.
  async function findContactsForFlow() {
    try {
      let perm = await Contacts.checkPermissions();
      if (perm.contacts !== "granted") perm = await Contacts.requestPermissions();
      if (perm.contacts !== "granted") return { ok: false, denied: true };
      const res = await Contacts.getContacts({ projection: { name: true, emails: true } });
      const emails = [];
      for (const c of res.contacts || []) for (const e of c.emails || []) if (e?.address) emails.push(e.address);
      if (!emails.length) return { ok: true, matches: [] };
      const token = flowToken();
      if (!token) return { ok: false, error: "Please sign in first, then try again." };
      const { ok, data, status } = await nativeApi("/api/friends/match", "POST", { emails: emails.slice(0, 500) }, token);
      if (!ok) {
        return { ok: false, error: status === 0 ? "No connection. Check your internet and try again." : "Could not check your contacts right now. Please try again." };
      }
      return { ok: true, matches: Array.isArray(data.matches) ? data.matches : [] };
    } catch (error) {
      const reason = String(error?.message || "").toLowerCase();
      if (reason.includes("denied") || reason.includes("permission")) return { ok: false, denied: true };
      return { ok: false, error: "Could not read your contacts. You can still invite friends with a link." };
    }
  }
  // "+ Send Request" next to a contact. The other person gets a notification with your name.
  async function sendRequestForFlow(userId) {
    const token = flowToken();
    if (!token) return { ok: false, error: "Please sign in first." };
    const { ok, data, status } = await nativeApi("/api/friends/request", "POST", { userId }, token);
    if (!ok) return { ok: false, error: status === 0 ? "No connection. Try again." : (data?.message || "Could not send the request.") };
    if (tokenIsCurrent(token)) loadSocial(token);
    return { ok: true, status: data?.status || "sent" };
  }
  // ---------- Personalisation from the new-user questions ----------
  // Sent while the student is still answering (before any sign-in), so the developer's dashboard sees every answer.
  function reportIntro(profile) {
    try {
      if (!profile) return;
      let id = localStorage.getItem("studyos_device_id");
      if (!id) {
        id = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
        localStorage.setItem("studyos_device_id", id);
      }
      const body = {
        deviceId: id,
        heard: profile.heard, why: profile.why, mode: profile.mode, subjects: profile.subjects, wants: profile.wants,
        goalMin: profile.goalMin, bestTime: profile.bestTime, examIso: profile.examIso, focus: profile.focus,
      };
      fetch(`${API_BASE_URL}/api/onboarding/answers`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })
        .then((r) => { if (r.ok) localStorage.setItem("studyos_onboard_sent", "1"); })
        .catch(() => { localStorage.removeItem("studyos_onboard_sent"); });
    } catch { /* never block the questions */ }
  }

  // The parts that work without an account: daily goal and reminders at the student's best time.
  function applyProfileLocal(prof) {
    if (!prof) return;
    setUserProfile(prof);
    try {
      if (prof.goalMin >= 1 && prof.goalMin <= 720) {
        localStorage.setItem("studyos-daily-goal-minutes", String(prof.goalMin));
        setDailyGoalMinutes(prof.goalMin);
        setGoalDraft(String(prof.goalMin));
      }
      if (prof.reminder) {
        const next = reminderPrefsFor(prof, loadReminderPrefs());
        saveReminderPrefs(next);
        setReminderPrefs(next);
        requestReminderPermission().catch(() => {});
      }
    } catch { /* ignore */ }
  }

  // After the account exists: save the same answers on the server so every phone gets them.
  async function applyProfile(token, prof) {
    if (!prof || !token) return;
    const done = `studyos_profile_applied_${token.slice(-12)}`;
    if (localStorage.getItem(done)) return;
    localStorage.setItem(done, "1");
    applyProfileLocal(prof);
    const headers = { "Content-Type": "application/json", Authorization: `Bearer ${token}` };
    try {
      const prefs = {
        subjects: (prof.subjects || []).slice(0, 40).map((name) => ({ name: String(name).slice(0, 100), color: "" })),
        profMode: prof.mode, profWhy: String(prof.why || "").slice(0, 100), profBest: prof.bestTime || "", profCustom: prof.customTime || "", profHorizon: prof.horizonPick || 0, profDays: prof.studyDays || 0, profStreak: (loadStreakGoal() || {}).days || 0,
        profWant: (prof.wants || []).join(", ").slice(0, 100),
      };
      const body = { prefs };
      if (prof.goalMin >= 1 && prof.goalMin <= 720) body.dailyGoalMinutes = Math.round(prof.goalMin);
      const r = await fetch(`${API_BASE_URL}/api/settings`, { method: "PUT", headers, body: JSON.stringify(body) });
      if (r.ok && prefs.subjects.length) setAccountPrefs((cur) => ({ ...cur, ...prefs }));
      // Exam students: the exam date they picked becomes a real countdown. College and self-learning students get no exam.
      if (prof.examsOn && prof.examIso) {
        const subject = (prof.subjects || []).length === 1 ? prof.subjects[0] : "All subjects";
        await fetch(`${API_BASE_URL}/api/exams`, { method: "PUT", headers, body: JSON.stringify({ subject, date: prof.examIso }) }).catch(() => {});
      }
      // A starter plan that fits the daily goal: one task per study block, spread over their own subjects.
      const subs = prof.subjects || [];
      if (subs.length) {
        const titles = ["Review today's topic", "Practice questions", "Fix weak spots"];
        const blocks = blocksFor(prof.goalMin).filter((b) => b.kind === "task").slice(0, 3);
        for (let i = 0; i < blocks.length; i += 1) {
          await fetch(`${API_BASE_URL}/api/tasks`, { method: "POST", headers, body: JSON.stringify({ title: `${subs[i % subs.length]}: ${titles[i]}`, subject: subs[i % subs.length], duration: blocks[i].min, priority: i === 0 ? "high" : "medium" }) }).catch(() => {});
        }
      }
      // Link the anonymous answers to this account for the developer dashboard.
      const deviceId = localStorage.getItem("studyos_device_id");
      if (deviceId) fetch(`${API_BASE_URL}/api/onboarding/claim`, { method: "POST", headers, body: JSON.stringify({ deviceId }) }).catch(() => {});
      setReloadVersion((current) => current + 1);
    } catch { /* the phone already has everything; it is saved again next time */ }
  }

  function finishNewUserFlow(info) {
    const d = pendingAuthRef.current;
    if (!d) return;
    try {
      let pend = {};
      try { pend = JSON.parse(localStorage.getItem("studyos_newuser_pending") || "{}"); localStorage.removeItem("studyos_newuser_pending"); } catch { /* ignore */ }
      localStorage.setItem("studyos_newuser", JSON.stringify({ ...pend, at: Date.now(), age: d.age || "", goal: info?.x?.goal || pend.goal || 7, placement: info?.x?.res || pend.placement || {}, score: info?.score ?? pend.score ?? null, gems: info?.gems ?? pend.gems ?? 0, examDate: info?.intro?.examDate || pend.examDate || "", friends: info?.friends || [] }));
    } catch { /* ignore */ }
    localStorage.setItem("studyos_auth_token", d.token);
    rememberAccount(d.viaGoogle
      ? { email: d.email, student: d.student, token: d.token, viaGoogle: true }
      : { email: d.email, password: d.password, student: d.student, token: d.token });
    pendingAuthRef.current = null;
    localStorage.removeItem("studyos_guest");
    setGuestFlowOpen(false);
    // Close the new-user flow too, otherwise the home screens stay hidden (blank page after sign-up).
    setNewUserFlowOpen(false);
    setStudent(d.student);
    setAuthToken(d.token);
    // Friends picked in the lesson become real friend requests on the server.
    const picked = Array.isArray(info?.friends) ? info.friends.filter((id) => typeof id === "string").slice(0, 50) : [];
    if (picked.length) {
      Promise.all(picked.map((id) => nativeApi("/api/friends/request", "POST", { userId: id }, d.token))).then(() => {
        if (tokenIsCurrent(d.token)) loadSocial(d.token);
      });
    }
    flushOfflineQueue();
    applyProfile(d.token, info?.intro?.profile || loadProfile());
    haptic.welcome();
  }

  const handleLogout = () => {
    // Stop and reset the timer.
    setIsRunning(false);
    setEndTime(null);
    setPomodoroMode("focus");
    setCycleCount(0);
    setSecondsLeft(durationMinutes * 60);
    setSessionCompleted(false);
    completionRecordedRef.current = false;

    // Clear the saved login session. The saved copy of the data stays on this device so the
    // account can still be opened offline (it is removed with "Forget saved account" on the sign-in screen).
    localStorage.removeItem("studyos_auth_token");
    localStorage.removeItem("studyos_guest");

    // Clear authenticated student state.
    setArchivedTasks([]);
    setArchiveState("idle");
    setStudent(null);
    setAuthToken("");
    setAuthError("");
    setAuthLoading(false);
    setShowAuthScreen(false);

    // Close open interface elements.
    setMenuOpen(false);
    setShowNotifications(false);
    setNotice("");
    setGemsServer(null);
    setShopServer(null);
    setShopStatus({ state: "loading", code: 0 });
    setSocial(null);
    setAccountPrefs({});
    setActiveSection("dashboard");
  };

  const newUserInfo = React.useMemo(() => {
    try { return JSON.parse(localStorage.getItem("studyos_newuser") || "null"); } catch { return null; }
  }, [student?.id, student?.guest]);

  // ---------- Native app: gems and friends (stored on the server) ----------
  const [accountPrefs, setAccountPrefs] = useState({});
  const [prePick, setPrePick] = useState("");
  // A streak goal chosen on another phone is remembered here too.
  useEffect(() => {
    const n = Number(accountPrefs.profStreak) || 0;
    if (n && !loadStreakGoal()) saveStreakGoal(n, "account");
  }, [accountPrefs.profStreak]);
  // A new day starts at midnight on this phone: the screens redraw by themselves, so a streak that was not
  // continued today turns grey at 12:00 am, and lights up again as soon as a task or focus session is done.
  const [dayStamp, setDayStamp] = useState(() => getLocalDateKey(new Date()));
  useEffect(() => {
    let timer = 0;
    const arm = () => {
      clearTimeout(timer);
      const n = new Date();
      const next = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1, 0, 0, 1);
      timer = setTimeout(() => { setDayStamp(getLocalDateKey(new Date())); arm(); }, Math.max(1000, next - n));
    };
    const onVisible = () => { if (document.visibilityState === "visible") { setDayStamp(getLocalDateKey(new Date())); arm(); } };
    arm();
    document.addEventListener("visibilitychange", onVisible);
    return () => { clearTimeout(timer); document.removeEventListener("visibilitychange", onVisible); };
  }, []);
  // Paid colour themes (Ocean, Forest, Sunset, Mono) sit on top of Light mode. Only a key from this list is ever applied.
  const activePalette = (() => {
    const key = accountPrefs && typeof accountPrefs.palette === "string" ? accountPrefs.palette : "";
    return PAID_PALETTES.includes(key) && settingsTheme === "light" ? key : "";
  })();
  useEffect(() => {
    if (activePalette) document.documentElement.dataset.palette = activePalette.replace("theme_", "");
    else delete document.documentElement.dataset.palette;
  }, [activePalette]);

  useEffect(() => {
    const wanted = accountPrefs && typeof accountPrefs.lang === "string" ? accountPrefs.lang : "";
    if (wanted && wanted !== getLanguage()) setLanguage(wanted);
  }, [accountPrefs]);

  // Where "back" goes from the older full pages (Subjects, Flashcards, Grades, Notifications): the page you really came from.
  const secHist = useRef([]);
  const prevSec = useRef(activeSection);
  const secBack = useRef(false);
  useEffect(() => {
    const p = prevSec.current;
    if (p === activeSection) return;
    prevSec.current = activeSection;
    if (secBack.current) { secBack.current = false; return; }
    if (activeSection === "dashboard") { secHist.current = []; return; }
    if (p) { secHist.current.push(p); if (secHist.current.length > 20) secHist.current.shift(); }
  }, [activeSection]);
  const popSection = () => {
    const h = secHist.current;
    while (h.length) {
      const s = h.pop();
      if (s && s !== prevSec.current) { secBack.current = true; return s; }
    }
    return "";
  };

  // Android back button and back swipe: one handler (see backNav.js) so Back always goes one step back and never closes the app by accident.
  const backState = useRef({});
  backState.current = { activeSection, hasStudent: Boolean(student), showAuthScreen, newUserFlowOpen, designVisible: ["dashboard", "tasks", "focus", "study", "profile", "settings"].includes(activeSection) };
  const backFns = useRef({});
  backFns.current = { popSection, goTab };
  useEffect(() => {
    if (!IS_NATIVE) return undefined;
    const onBack = createBackHandler({
      getState: () => backState.current,
      closeAuth: () => { setShowAuthScreen(false); setAuthError(""); },
      flowBack: () => Boolean(window.__flowBack && window.__flowBack()),
      introBack: () => Boolean(window.__introBack && window.__introBack()),
      popSection: () => backFns.current.popSection(),
      goTab: (to) => backFns.current.goTab(to),
      designBack: () => Boolean(window.__studyosDesignBack && window.__studyosDesignBack()),
      designScreen: () => (window.__studyosDesignScreen ? window.__studyosDesignScreen() : "Home"),
      designHome: () => Boolean(window.__studyosDesignHome && window.__studyosDesignHome()),
      showHint: (text) => showBackHint(text),
      exitApp: () => { CapApp.exitApp().catch(() => CapApp.minimizeApp()); },
    });
    // The Android side asks the page what to do (see MainActivity.java); the plugin event is kept as a second way in.
    window.__studyosBack = onBack;
    let handle = null;
    let cancelled = false;
    CapApp.addListener("backButton", () => { onBack(); }).then((h) => { if (cancelled) h.remove(); else handle = h; }).catch(() => {});
    const onWindowBack = () => { onBack(); };
    window.addEventListener("studyos-back", onWindowBack);
    return () => {
      cancelled = true;
      handle?.remove();
      window.removeEventListener("studyos-back", onWindowBack);
      if (window.__studyosBack === onBack) delete window.__studyosBack;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    if (!IS_NATIVE) return undefined;
    let s = null;
    const OLD = ["subjects", "flashcards", "grades", "notifications"];
    const down = (e) => {
      const t = e.touches && e.touches[0];
      s = t && t.clientX <= 26 && OLD.includes(backState.current.activeSection) ? { x: t.clientX, y: t.clientY } : null;
    };
    const up = (e) => {
      if (!s) return;
      const t = e.changedTouches && e.changedTouches[0];
      const ok = t && t.clientX - s.x > 80 && Math.abs(t.clientY - s.y) < 70;
      s = null;
      if (ok) { haptic.tap && haptic.tap(); goBackSection(); }
    };
    document.addEventListener("touchstart", down, { passive: true });
    document.addEventListener("touchend", up, { passive: true });
    return () => { document.removeEventListener("touchstart", down); document.removeEventListener("touchend", up); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [gemsServer, setGemsServer] = useState(null);
  const [shopServer, setShopServer] = useState(null); // Gem Shop: { freezes, doubleUntil, protectedDays, owned, prices, live }
  // Why the shop has no data yet: "loading", "offline" (no answer at all) or "error" (the server answered with a failure).
  const [shopStatus, setShopStatus] = useState({ state: "loading", code: 0 });
  const [social, setSocial] = useState(null); // { following, followers, leaderboard }

  async function nativeApi(path, method = "GET", body, token = authToken) {
    if (!token) return { ok: false, data: {}, status: 0 };
    // A request that never answers must not leave a button stuck, so give up after 20 seconds.
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = controller ? setTimeout(() => controller.abort(), 20000) : 0;
    try {
      const response = await fetch(`${API_BASE_URL}${path}`, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
        ...(controller ? { signal: controller.signal } : {}),
      });
      const data = await response.json().catch(() => ({}));
      return { ok: response.ok, data, status: response.status };
    } catch {
      return { ok: false, data: {}, status: 0 };
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  function tokenIsCurrent(token) {
    return localStorage.getItem("studyos_auth_token") === token;
  }

  async function loadGems(token = authToken) {
    const { ok, data } = await nativeApi("/api/gems", "GET", null, token);
    if (ok && Number.isFinite(data.gems) && tokenIsCurrent(token)) setGemsServer(data.gems);
  }

  function shopFrom(data, prev) {
    return {
      freezes: Math.max(0, Number(data.freezes) || 0),
      // Timer Boosts for Word Match.
      timerBoosts: data.timerBoosts !== undefined ? Math.max(0, Number(data.timerBoosts) || 0) : prev?.timerBoosts || 0,
      // Row Blasters for Word Match (each takes the first row of tiles off the grid for one round).
      rowBlasters: data.rowBlasters !== undefined ? Math.max(0, Number(data.rowBlasters) || 0) : prev?.rowBlasters || 0,
      // Mega chests won in the weekly league and not opened yet.
      leagueChests: data.leagueChests !== undefined ? Math.max(0, Number(data.leagueChests) || 0) : prev?.leagueChests || 0,
      doubleUntil: Number(data.doubleUntil) || 0,
      protectedDays: Array.isArray(data.protectedDays) ? data.protectedDays : [],
      // Premium items this account has bought (for example "sound"). An older server sends none.
      owned: Array.isArray(data.owned) ? data.owned.filter((key) => typeof key === "string") : prev?.owned || [],
      prices: data.prices || prev?.prices || null,
      // Pack choices per item (an older server sends none, then only single purchases are offered).
      packs: data.packs && typeof data.packs === "object" ? data.packs : prev?.packs || null,
      // Which items are finished. Missing on an older server: the shop then treats only the old items as live.
      live: data.live && typeof data.live === "object" ? data.live : prev?.live || null,
      // When each Special Offers chest was last opened (milliseconds, 0 = never).
      chestAt: data.chestAt && typeof data.chestAt === "object" ? { early: Number(data.chestAt.early) || 0, night: Number(data.chestAt.night) || 0 } : prev?.chestAt || { early: 0, night: 0 },
      // A running XP boost won in a chest ({ mult, until } or null).
      xpBoost: data.xpBoost && typeof data.xpBoost === "object" && Number(data.xpBoost.until) > Date.now() ? { mult: Number(data.xpBoost.mult) || 2, until: Number(data.xpBoost.until) } : data.xpBoost === null ? null : prev?.xpBoost || null,
    };
  }

  async function loadShop(token = authToken) {
    // Keep showing the last good data while retrying; only a shop with no data shows "loading".
    setShopStatus((prev) => (prev.state === "ok" ? prev : { state: "loading", code: 0 }));
    const { ok, data, status } = await nativeApi("/api/shop", "GET", null, token);
    if (!tokenIsCurrent(token)) return;
    if (ok && Number.isFinite(data.gems)) {
      setGemsServer(data.gems);
      setShopServer((prev) => shopFrom(data, prev));
      setShopStatus({ state: "ok", code: 200 });
    } else {
      // status 0 = the phone got no answer; anything else = the server answered but refused (404 means the shop is not on that server yet).
      setShopStatus({ state: status === 0 ? "offline" : "error", code: status });
      if (status !== 0) console.warn("[shop] /api/shop answered with status", status);
    }
  }

  const SHOP_BOUGHT = {
    freeze: "Streak Freeze added. Your streak is safer now.",
    timerboost: "Timer Boost added!",
    rowblaster: "Row Blaster added!",
    repair: "Streak repaired! Your streak is back.",
    double: "Double Gems is on for the next 24 hours!",
    sound: "Focus Soundscapes unlocked!",
    focusplus: "Focus Plus unlocked!",
    report: "Weekly Report Plus unlocked!",
    exam: "Exam Mode Pro unlocked!",
    widgets: "Widget Pack unlocked!",
    frames: "Avatar Frames unlocked!",
    badges: "Badge Showcase unlocked!",
    theme_ocean: "Ocean theme unlocked! Find it in Settings > Appearance.",
    theme_forest: "Forest theme unlocked! Find it in Settings > Appearance.",
    theme_sunset: "Sunset theme unlocked! Find it in Settings > Appearance.",
    theme_mono: "Mono theme unlocked! Find it in Settings > Appearance.",
  };

  // extra.date is only used by Streak Repair: the missed day to bring back.
  async function shopBuy(item, extra) {
    // The shop screen can hold on to an older copy of this function, so read the saved sign-in token directly.
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to use the shop." };
    const body = { item };
    if (item === "repair") body.date = extra?.date || "";
    if (Number.isInteger(extra?.qty) && extra.qty > 1) body.qty = extra.qty;
    const { ok, data, status } = await nativeApi("/api/shop/buy", "POST", body, token);
    if (Number.isFinite(data.gems)) setGemsServer(data.gems);
    if (data.freezes !== undefined) setShopServer((prev) => shopFrom(data, prev));
    if (ok) return { ok: true, message: SHOP_BOUGHT[item] || "Done!" };
    if (item === "timerboost" && /not in the shop/i.test(String(data.message || ""))) return { ok: false, message: "Timer Boost is not on your server yet. Deploy the latest backend, then try again." };
    if (item === "rowblaster" && /not in the shop/i.test(String(data.message || ""))) return { ok: false, message: "Row Blaster is not on your server yet. Deploy the latest backend, then try again." };
    if (data.message) return { ok: false, message: data.message };
    if (status === 0) return { ok: false, message: "Could not reach the server. Check your connection and try again." };
    return { ok: false, message: `The shop server answered with an error (code ${status}). The backend may need to be redeployed.` };
  }

  // Opens the Early Bird or Night Owl chest. The server decides the reward.
  async function chestOpen(kind) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to open chests." };
    let result = await nativeApi("/api/shop/chest", "POST", { kind }, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await nativeApi("/api/shop/chest", "POST", { kind }, token);
    }
    const { ok, data, status } = result;
    if (Number.isFinite(data.gems)) setGemsServer(data.gems);
    if (data.freezes !== undefined) setShopServer((prev) => shopFrom(data, prev));
    if (ok && data.reward) return { ok: true, reward: data.reward };
    if (data.message) return { ok: false, message: data.message };
    if (status === 0) return { ok: false, message: "No internet connection. Check it and try again." };
    if (status === 404) return { ok: false, message: "Chests are not on your server yet. Deploy the latest backend." };
    return { ok: false, message: `The server could not open the chest (code ${status}). Please try again.` };
  }

  // Reward chests (see backend/src/services/chests.js). The server decides what is in a chest and whether it may be opened.
  async function chestApi(path, method = "GET", body) {
    return nativeApi(`/api/chests${path}`, method, body);
  }

  // StudyOS Intelligence (see backend/src/services/intelligence.js). Every call is for the signed-in student only.
  async function intelApi(path, method = "GET", body) {
    return nativeApi(`/api/intelligence${path}`, method, body);
  }

  // Word Match (see backend/src/services/wordMatch.js). Every call is for the signed-in student only.
  // Starting a round uses one Timer Boost, so the new count in the answer is put into the shop state straight away.
  async function wordApi(path, method = "GET", body) {
    const result = await nativeApi(`/api/words${path}`, method, body);
    const count = result && result.data ? result.data.timerBoosts : undefined;
    if (Number.isFinite(count)) setShopServer((prev) => (prev ? { ...prev, timerBoosts: Math.max(0, count) } : prev));
    const blasters = result && result.data ? result.data.rowBlasters : undefined;
    if (Number.isFinite(blasters)) setShopServer((prev) => (prev ? { ...prev, rowBlasters: Math.max(0, blasters) } : prev));
    return result;
  }

  // Opens a chest that is waiting ({ id }) or the chest of a NEW badge ({ source: "badge", key }).
  // Repeating the request is safe: the server pays once and shows the same prize again if an answer was lost.
  async function rewardChestOpen(spec) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to open chests." };
    let result = await nativeApi("/api/chests/open", "POST", spec, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await nativeApi("/api/chests/open", "POST", spec, token);
    }
    const { ok, data, status } = result;
    if (Number.isFinite(data.gems)) setGemsServer(data.gems);
    if (data.freezes !== undefined) setShopServer((prev) => shopFrom(data, prev));
    if (ok && data.reward) return { ok: true, reward: data.reward, bonus: data.bonus || null, chest: data.chest };
    if (data.message) return { ok: false, message: data.message, code: data.code || "" };
    if (status === 0) return { ok: false, message: "No internet connection. Your chest is safe, try again when you are online." };
    if (status === 404) return { ok: false, message: "Chests are not on your server yet. Deploy the latest backend." };
    return { ok: false, message: `The server could not open the chest (code ${status}). Your chest is safe, please try again.` };
  }

  // "Nudge": tells friends whose streak is at risk to study today (once a day per friend).
  async function nudgeFriends(ids) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to nudge friends." };
    const { ok, data, status } = await nativeApi("/api/friends/nudge", "POST", { ids: Array.isArray(ids) ? ids.slice(0, 10) : [] }, token);
    if (ok) return { ok: true, sent: data.sent || [] };
    if (status === 0) return { ok: false, message: "No internet connection. Check it and try again." };
    if (status === 404) return { ok: false, message: "Nudges are not on your server yet. Deploy the latest backend." };
    return { ok: false, message: data?.message || "Could not send the nudge. Try again." };
  }

  // News from friends (a streak milestone, a trophy, a big study day) for the celebration sheet on Home.
  async function achievementsLoad() {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, items: [] };
    const { ok, data } = await nativeApi("/api/friends/achievements", "GET", null, token);
    return { ok, items: ok && Array.isArray(data.items) ? data.items.slice(0, 6) : [] };
  }
  async function sendCongrats(item) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token || !item) return { ok: false };
    const { ok, status, data } = await nativeApi("/api/friends/congrats", "POST", { key: item.key, friendId: item.friendId }, token);
    return { ok: ok || status === 200, message: data?.message };
  }

  // Weekly League: your trophy and everyone's XP, gems, tasks and subjects for the current 7 day round.
  async function leagueLoad() {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to join the league." };
    let result = await nativeApi("/api/league", "GET", null, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await nativeApi("/api/league", "GET", null, token);
    }
    const { ok, data, status } = result;
    if (ok && data && Array.isArray(data.rows)) return { ok: true, data };
    if (data && data.message) return { ok: false, message: data.message };
    if (status === 0) return { ok: false, message: "No internet connection. Check it and try again." };
    if (status === 404) return { ok: false, message: "The league is not on your server yet. Deploy the latest backend." };
    return { ok: false, message: "Could not load the league. Try again." };
  }

  // ---------- Gift circle: invite friends, then send gems to everyone who accepted (once every 24 hours) ----------
  async function giftCall(path, method, body) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to send gifts." };
    let result = await nativeApi(path, method, body, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await nativeApi(path, method, body, token);
    }
    const { ok, data, status } = result;
    if (data && Number.isFinite(data.gems)) setGemsServer(data.gems);
    if (ok) return { ok: true, data: data || {} };
    const said = data && (data.message || data.error);
    if (said) return { ok: false, message: said, data: data || {}, status };
    if (status === 0) return { ok: false, message: "No internet connection. Check it and try again.", status };
    if (status === 401) return { ok: false, message: "Your sign-in has expired. Please sign in again.", status };
    if (status === 404) return { ok: false, message: "Gift circle is not on your server yet. Deploy the latest backend.", status };
    return { ok: false, message: `The server could not do that (code ${status}). Please try again.`, status };
  }
  const giftLoad = () => giftCall("/api/gifts", "GET", null);
  const giftInvite = (userId) => giftCall("/api/gifts/invite", "POST", { userId });
  const giftRespond = (userId, accept) => giftCall("/api/gifts/respond", "POST", { userId, accept: !!accept });
  const feedLoad = () => giftCall("/api/feed", "GET", null);
  const feedLike = (key, on, kind) => giftCall("/api/feed/like", "POST", { key, on: !!on, kind: kind || "heart" });
  const feedComments = (key) => giftCall(`/api/feed/comments?key=${encodeURIComponent(key)}`, "GET", null);
  const feedComment = (key, text) => giftCall("/api/feed/comment", "POST", { key, text });
  const feedCommentDel = (id) => giftCall(`/api/feed/comment/${encodeURIComponent(id)}`, "DELETE", null);
  const feedActivity = () => giftCall("/api/feed/activity", "GET", null);
  const feedSeen = () => giftCall("/api/feed/seen", "POST", {});
  const pushTest = () => giftCall("/api/push/test", "POST", {});
  const avatarUpload = (img) => giftCall("/api/pic", "PUT", { img });
  const feedPrefs = () => giftCall("/api/feed/prefs", "GET", null);
  const feedPrefsSave = (p) => giftCall("/api/feed/prefs", "PUT", p);
  const giftClaim = async () => {
    const r = await giftCall("/api/gifts/claim", "POST", {});
    if (r.ok) loadSocial();
    return r;
  };
  const giftSend = async () => {
    const r = await giftCall("/api/gifts/send", "POST", {});
    if (r.ok) loadSocial();
    return r;
  };

  async function shopGift(userId) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Create your profile to gift gems." };
    // A busy or sleeping server (502/503/504 or no answer) gets one more try before we give up.
    let result = await nativeApi("/api/shop/gift", "POST", { userId }, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      result = await nativeApi("/api/shop/gift", "POST", { userId }, token);
    }
    const { ok, data, status } = result;
    if (Number.isFinite(data.gems)) setGemsServer(data.gems);
    if (ok) {
      loadSocial();
      return { ok: true, message: "Gift sent! Your friend will see the gems." };
    }
    // Say what really happened instead of always blaming the connection.
    const said = data.message || data.error;
    if (said) return { ok: false, message: said };
    if (status === 0) return { ok: false, message: "No internet connection. Check it and try again." };
    if (status === 401) return { ok: false, message: "Your sign-in has expired. Please sign in again." };
    if (status === 404) return { ok: false, message: "Gifting is not on your server yet. Deploy the latest backend." };
    if (status === 429) return { ok: false, message: "Too many tries. Please wait a minute." };
    return { ok: false, message: `The server could not send the gift (code ${status}). Please try again.` };
  }

  // A friend's real numbers for the Friend profile page.
  async function friendProfile(userId) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Sign in to see your friends." };
    let result = await nativeApi(`/api/friends/${encodeURIComponent(userId)}/profile`, "GET", null, token);
    if (!result.ok && [0, 502, 503, 504].includes(result.status)) {
      await new Promise((resolve) => setTimeout(resolve, 1200));
      result = await nativeApi(`/api/friends/${encodeURIComponent(userId)}/profile`, "GET", null, token);
    }
    if (result.ok) return { ok: true, data: result.data };
    const said = result.data.message || result.data.error;
    if (said) return { ok: false, message: said };
    if (result.status === 0) return { ok: false, message: "No internet connection. Check it and try again." };
    if (result.status === 404) return { ok: false, message: "Friend profiles are not on your server yet. Deploy the latest backend." };
    return { ok: false, message: `Could not load this profile (code ${result.status}).` };
  }

  async function removeFriend(userId) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Sign in first." };
    const { ok, data } = await nativeApi(`/api/friends/${encodeURIComponent(userId)}`, "DELETE", null, token);
    if (ok) {
      await loadSocial();
      return { ok: true, message: "Friend removed." };
    }
    return { ok: false, message: data.message || data.error || "Could not remove that friend." };
  }

  async function blockFriend(userId) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Sign in first." };
    const { ok, status, data } = await nativeApi(`/api/friends/${encodeURIComponent(userId)}/block`, "POST", {}, token);
    if (ok) {
      await loadSocial();
      return { ok: true };
    }
    if (status === 0) return { ok: false, message: "No internet connection. Try again." };
    if (status === 404) return { ok: false, message: "Blocking is not on your server yet. Deploy the latest backend." };
    return { ok: false, message: data.message || data.error || "Could not block this person." };
  }

  async function reportFriend(userId, reason) {
    const token = localStorage.getItem("studyos_auth_token") || authToken;
    if (!token) return { ok: false, message: "Sign in first." };
    const { ok, status, data } = await nativeApi(`/api/friends/${encodeURIComponent(userId)}/report`, "POST", { reason }, token);
    if (ok) return { ok: true };
    if (status === 0) return { ok: false, message: "No internet connection. Try again." };
    if (status === 404) return { ok: false, message: "Reporting is not on your server yet. Deploy the latest backend." };
    return { ok: false, message: data.message || data.error || "Could not send your report." };
  }

  async function loadSocial(token = authToken) {
    const { ok, data } = await nativeApi("/api/friends", "GET", null, token);
    if (ok && (Array.isArray(data.friends) || Array.isArray(data.following)) && tokenIsCurrent(token)) {
      setSocial({
        friends: Array.isArray(data.friends) ? data.friends : data.following,
        incoming: Array.isArray(data.incoming) ? data.incoming : [],
        outgoing: Array.isArray(data.outgoing) ? data.outgoing : [],
        leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : [],
      });
    }
  }

  // Phones that already earned gems before they were stored on the server hand them over once.
  async function claimLocalGems(token) {
    try {
      if (localStorage.getItem("studyos_gems_claimed") === token.slice(-12)) return;
      const local = JSON.parse(localStorage.getItem("studyos_newuser") || "null");
      const amount = Math.floor(Number(local?.gems) || 0);
      if (amount > 0) await nativeApi("/api/gems/onboarding", "POST", { amount }, token);
      localStorage.setItem("studyos_gems_claimed", token.slice(-12));
    } catch { /* ignore */ }
  }

  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest) return undefined;
    let alive = true;
    (async () => {
      await claimLocalGems(authToken);
      if (!alive) return;
      loadGems(authToken);
      loadShop(authToken);
      loadSocial(authToken);
    })();
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, student?.guest]);

  // Check for new friend requests every 30 seconds while the app is open, and when it comes back to the front.
  const announcedRequestsRef = useRef(null);
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest) return undefined;
    let alive = true;
    const check = async () => {
      if (!alive || document.visibilityState === "hidden") return;
      const { ok, data } = await nativeApi("/api/friends", "GET", null, authToken);
      if (!alive || !ok || !Array.isArray(data.incoming) || !tokenIsCurrent(authToken)) return;
      const seen = announcedRequestsRef.current;
      announcedRequestsRef.current = new Set(data.incoming.map((u) => u.id));
      if (seen) {
        for (const u of data.incoming) if (!seen.has(u.id)) notifyFriendRequest(u.name || "Someone", u.id);
      }
      setSocial((prev) => ({
        ...(prev || {}),
        friends: Array.isArray(data.friends) ? data.friends : prev?.friends || [],
        incoming: data.incoming,
        outgoing: Array.isArray(data.outgoing) ? data.outgoing : prev?.outgoing || [],
        leaderboard: Array.isArray(data.leaderboard) ? data.leaderboard : prev?.leaderboard || [],
      }));
    };
    check();
    const timer = setInterval(check, 30000);
    const onVisible = () => { if (document.visibilityState === "visible") check(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { alive = false; clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, student?.guest]);

  // Push notifications from Firebase: friends' likes, comments and requests reach the phone even when the app is closed.
  // Needs android/app/google-services.json and VITE_PUSH=1 (see UPDATE_GUIDE_173.md).
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest || import.meta.env.VITE_PUSH !== "1") return undefined;
    // Crash guard: the flag is set only for the few moments the phone's own push code starts. If the app is killed in
    // that window, push stays off for 24 hours instead of crashing again. Every normal outcome clears the flag.
    const GK = "studyos_push_try2";
    try {
      const v = localStorage.getItem(GK) || "";
      if (v === "1") { localStorage.setItem(GK, `dead:${Date.now()}`); return undefined; }
      if (v.startsWith("dead:")) {
        if (Date.now() - (Number(v.slice(5)) || 0) < 24 * 3600e3) return undefined;
        localStorage.removeItem(GK);
      }
    } catch { /* ignore */ }
    const clearGuard = () => { try { localStorage.removeItem(GK); } catch { /* ignore */ } };
    let alive = true;
    const handles = [];
    (async () => {
      try {
        let perm = await PushNotifications.checkPermissions();
        if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") perm = await PushNotifications.requestPermissions();
        if (perm.receive !== "granted" || !alive) return;
        try { localStorage.setItem(GK, "1"); } catch { /* ignore */ }
        for (const c of [
          { id: "studyos-feed", name: "Likes and comments", description: "Tells you when a friend reacts to or comments on your Feed" },
          { id: "studyos-friends", name: "Friend requests", description: "Tells you when someone wants to follow you" },
        ]) {
          try { await PushNotifications.createChannel({ ...c, importance: 4, sound: "studyos_notify.mp3", vibration: true, visibility: 1 }); } catch { /* the channel may already exist */ }
        }
        handles.push(await PushNotifications.addListener("registration", async (t) => {
          if (!t?.value) return;
          const { ok, data } = await nativeApi("/api/push/register", "POST", { token: t.value, cap: 2 }, authToken);
          try { localStorage.setItem("studyos_push_live", ok && data?.live ? "1" : "0"); } catch { /* ignore */ }
        }));
        // Android does not draw a Firebase notification while the app is open: the app gets it here and shows it itself.
        handles.push(await PushNotifications.addListener("pushNotificationReceived", (n) => {
          try { notifyFeedActivity([{ id: String(n?.id || Date.now()), title: n?.title || "StudyOS", body: n?.body || "" }]); } catch { /* ignore */ }
        }));
        handles.push(await PushNotifications.addListener("pushNotificationActionPerformed", (a) => {
          const ty = String(a?.notification?.data?.type || "");
          if (ty === "like" || ty === "comment" || ty === "streak") openFeedSoon();
        }));
        handles.push(await PushNotifications.addListener("registrationError", () => {
          try { localStorage.setItem("studyos_push_live", "0"); } catch { /* ignore */ }
        }));
        await PushNotifications.register();
      } catch {
        try { localStorage.setItem("studyos_push_live", "0"); } catch { /* ignore */ }
      } finally {
        clearGuard();
      }
    })();
    return () => { alive = false; handles.forEach((h) => { try { h.remove(); } catch { /* ignore */ } }); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken, student?.guest]);

  // Tapping one of the app's own Feed notifications opens the Feed.
  useEffect(() => {
    if (!IS_NATIVE) return undefined;
    let h = null;
    let alive = true;
    LocalNotifications.addListener("localNotificationActionPerformed", (a) => {
      const n = a?.notification;
      if (n?.extra?.open === "feed" || n?.channelId === "studyos-feed") openFeedSoon();
    }).then((x) => { if (alive) h = x; else x.remove(); }).catch(() => {});
    return () => { alive = false; try { h?.remove(); } catch { /* ignore */ } };
  }, []);

  // The phone got its connection back: load the shop if it has no data yet.
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest || !netOnline || shopStatus.state === "ok") return;
    loadShop(authToken);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [netOnline]);

  // Refresh when the person opens a screen that shows this data.
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest) return;
    if (activeSection === "profile") { loadSocial(); loadGems(); }
    else if (activeSection === "dashboard") { loadGems(); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection]);

  async function addFriendByEmail(email) {
    if (!authToken || student?.guest) return { ok: false, message: "Create your profile to add friends." };
    const { ok, data } = await nativeApi("/api/friends/request", "POST", { email });
    if (!ok) return { ok: false, message: data.message || data.error || "Could not add that friend." };
    await loadSocial();
    haptic.success();
    return { ok: true, message: data.message || "Request sent." };
  }

  async function respondToFriend(userId, accept) {
    if (!authToken) return;
    const { ok, data } = await nativeApi("/api/friends/respond", "POST", { userId, accept: Boolean(accept) });
    if (ok) {
      if (accept) { haptic.success(); if (Number.isFinite(data.gems)) setGemsServer(data.gems); }
      await loadSocial();
    } else {
      setNotice(data.message || "Could not answer that request.");
      await loadSocial();
    }
  }

  function goTab(key) {
    setActiveSection(key);
    setMenuOpen(false);
    const anchor = { dashboard: null, tasks: "tasks", focus: "focus", subjects: "subjects" }[key];
    window.setTimeout(() => {
      if (key === "dashboard" || key === "flashcards" || key === "settings" || key === "profile" || key === "notifications") {
        (document.querySelector(".main-content") || window).scrollTo?.({ top: 0, behavior: "smooth" });
        window.scrollTo({ top: 0, behavior: "smooth" });
      } else if (anchor) {
        document.getElementById(anchor)?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }, 60);
  }

  function homeQuick(kind) {
    if (kind === "task") {
      goTab("tasks");
      window.setTimeout(() => document.querySelector(".task-add-form input")?.focus?.(), 450);
    } else if (kind === "note") {
      setActiveSection("dashboard");
      window.setTimeout(() => document.getElementById("subject-notes")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    } else if (kind === "card") {
      goTab("flashcards");
    } else if (kind === "exam") {
      setActiveSection("dashboard");
      window.setTimeout(() => document.getElementById("exam-countdown")?.scrollIntoView({ behavior: "smooth", block: "start" }), 80);
    }
  }

  async function addStarterTask(title, subject) {
    if (!authToken) return;
    try {
      const response = await fetchAuth(`${API_BASE_URL}/api/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
        body: JSON.stringify({ title, subject, duration: 25, priority: "medium" }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.task) throw new Error(data.message || "Could not add the task.");
      setTasks((current) => [normalizeTask(data.task), ...current]);
      haptic.add();
    } catch (error) {
      setNotice(error.message || "Could not add the task.");
    }
  }

  useEffect(() => {
    if (student?.guest && /sign in|log in/i.test(notice || "")) {
      setNotice("Create your profile first to use this feature.");
    }
  }, [notice, student]);

  // Phone reminders for tasks with a due time. Rebuilt whenever the task list changes, so edits, completions,
  // deletes and archiving never leave an old reminder behind. Only the next 60 are scheduled.
  useEffect(() => {
    if (!IS_NATIVE || !authToken) return undefined;
    const timer = setTimeout(async () => {
      try {
        const KEY = "studyos_task_rem_ids";
        let old = [];
        try { old = JSON.parse(localStorage.getItem(KEY) || "[]"); } catch { old = []; }
        if (old.length) await LocalNotifications.cancel({ notifications: old.map((id) => ({ id })) });
        if ((await reminderPermission()) !== "granted") { localStorage.setItem(KEY, "[]"); return; }
        const now = Date.now();
        const list = [];
        for (const t of tasks) {
          if (t.completed || !t.dueDate || !t.dueTime || !t.reminder || t.reminder === "none") continue;
          const [yy, mm, dd] = String(t.dueDate).slice(0, 10).split("-").map(Number);
          const [hh, mi] = t.dueTime.split(":").map(Number);
          if (!(yy && mm && dd) || !Number.isFinite(hh) || !Number.isFinite(mi)) continue;
          const due = new Date(yy, mm - 1, dd, hh, mi, 0, 0).getTime();
          const lead = t.reminder === "at" ? 0 : Number(t.reminder) * 60000;
          const at = due - lead;
          if (!(at > now + 5000)) continue;
          let h = 0;
          for (const ch of String(t.id)) h = (h * 31 + ch.charCodeAt(0)) % 900000;
          const when = t.reminder === "at" ? "now" : t.reminder === "10" ? "in 10 minutes" : t.reminder === "60" ? "in 1 hour" : "tomorrow";
          list.push({ at, id: 1000000 + h, title: t.title, body: `${t.subject || "Task"} · due ${when} (${t.dueTime})` });
        }
        list.sort((a, b) => a.at - b.at);
        const take = list.slice(0, 60);
        const seen = new Set();
        const uniq = take.filter((n) => (seen.has(n.id) ? false : (seen.add(n.id), true)));
        if (!uniq.length) { localStorage.setItem(KEY, "[]"); return; }
        try {
          await LocalNotifications.createChannel({ id: "studyos-tasks", name: "Task reminders", description: "Reminds you before a task is due", importance: 4, vibration: true, visibility: 1 });
        } catch { /* the default channel is used */ }
        await LocalNotifications.schedule({
          notifications: uniq.map((n) => ({ id: n.id, title: n.title, body: n.body, channelId: "studyos-tasks", smallIcon: "ic_stat_studyos", schedule: { at: new Date(n.at), allowWhileIdle: true } })),
        });
        localStorage.setItem(KEY, JSON.stringify(uniq.map((n) => n.id)));
      } catch { /* reminders are a bonus; the tasks themselves are unaffected */ }
    }, 800);
    return () => clearTimeout(timer);
  }, [tasks, authToken]);

  function retryDataLoads() {
    setReloadVersion((current) => current + 1);
  }

  async function loadMoreFocusSessions() {
    if (
      !authToken ||
      !focusSessionsHasMore ||
      focusSessionsLoadingMore ||
      focusSessions.length === 0
    ) {
      return;
    }

    const cursor = focusSessions[focusSessions.length - 1].id;

    setFocusSessionsLoadingMore(true);
    setFocusSessionsError("");

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/focus-sessions?before=${encodeURIComponent(cursor)}`,
        {
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not load older focus sessions.");
      }

      if (!Array.isArray(data.sessions)) {
        throw new Error("The server did not return focus session history.");
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      const olderSessions = data.sessions.map(normalizeFocusSession);
      setFocusSessions((current) => {
        const existingIds = new Set(current.map((session) => session.id));
        return [
          ...current,
          ...olderSessions.filter((session) => !existingIds.has(session.id)),
        ];
      });
      setFocusSessionsHasMore(data.hasMore === true);
    } catch (error) {
      console.error("Loading older StudyOS focus sessions:", error);

      if (localStorage.getItem("studyos_auth_token") === authToken) {
        setFocusSessionsError(
          error.message || "Could not load older focus sessions."
        );
      }
    } finally {
      setFocusSessionsLoadingMore(false);
    }
  }

  // ---------- Timer handlers ----------
  function changeDuration(event) {
    const value = Number(event.target.value);

    if (!Number.isFinite(value)) return;

    const minutes = Math.min(180, Math.max(1, Math.floor(value)));

    setDurationMinutes(minutes);
    if (pomodoroMode === "focus") setSecondsLeft(minutes * 60);
    setSessionCompleted(false);
    setEndTime(null);
  }

  function applyPreset(minutes) {
    if (isRunning) return;
    setDurationMinutes(minutes);
    if (pomodoroMode === "focus") setSecondsLeft(minutes * 60);
    setSessionCompleted(false);
    setEndTime(null);
  }

  // Jump between Focus / Short break / Long break (not while the clock runs).
  function switchPhase(mode) {
    if (isRunning || mode === pomodoroMode) return;

    const minutes =
      mode === "short"
        ? SHORT_BREAK_MINUTES
        : mode === "long"
          ? LONG_BREAK_MINUTES
          : durationMinutes;

    setPomodoroMode(mode);
    setSecondsLeft(minutes * 60);
    setSessionCompleted(false);
    setEndTime(null);
    completionRecordedRef.current = false;
  }

  function changePomodoroAutoStart(event) {
    const enabled = event.target.checked;
    setPomodoroAutoStart(enabled);
    try {
      localStorage.setItem("studyos-pomodoro-autostart", enabled ? "on" : "off");
    } catch {
      // The preference simply won't be remembered.
    }
  }

  function startTimer() {
    const isBreak = pomodoroMode !== "focus";

    if (!isBreak && focusSessionsLoading) {
      setNotice("Loading your focus history. Please wait a moment.");
      return;
    }

    if (!isBreak && !authToken) {
      setNotice("Please sign in to start a focus session.");
      return;
    }

    if (isRunning) return;

    // After a finished session the clock sits at 0; start a fresh one.
    let remaining = secondsLeft;
    if (remaining <= 0) {
      remaining = phaseMinutes * 60;
      setSecondsLeft(remaining);
    }

    completionRecordedRef.current = false;
    setSessionCompleted(false);

    setEndTime(Date.now() + remaining * 1000);
    setIsRunning(true);
    haptic.timerStart();
  }

  function pauseTimer() {
    if (endTime !== null) {
      setSecondsLeft(Math.max(0, Math.ceil((endTime - Date.now()) / 1000)));
    }

    setIsRunning(false);
    setEndTime(null);
  }

  function resetTimer() {
    haptic.warning();
    setIsRunning(false);
    setEndTime(null);
    setSecondsLeft(phaseMinutes * 60);
    setSessionCompleted(false);
  }

  function nextReminder() {
    setReminderIndex((current) => (current + 1) % reminders.length);
    setShowStudyTip(false);
  }

  // ---------- Derived values ----------
  const totalSeconds = phaseMinutes * 60;
  const timerMinutes = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const timerSeconds = String(secondsLeft % 60).padStart(2, "0");
  const timerProgress = Math.min(
    100,
    Math.max(0, ((totalSeconds - secondsLeft) / totalSeconds) * 100)
  );

  const currentReminder = reminders[reminderIndex];

  const completedCount = tasks.filter((task) => task.completed).length;
  const remainingCount = tasks.length - completedCount;

  const today = new Date();
  const todayKey = getLocalDateKey(today);

  const sessionDateKeys = new Set(
    focusSessions
      .map((session) => new Date(session.completedAt))
      .filter((date) => !Number.isNaN(date.getTime()))
      .map(getLocalDateKey)
  );
  // The exact moment of the last finished focus session or task: the streak saver counts 24 hours from it (see reminders.js, streakStages).
  // It is worked out from the student's own sessions and tasks, so it is the same on every phone.
  const lastStreakAt = (() => {
    let t = 0;
    focusSessions.forEach((session) => { const x = new Date(session.completedAt).getTime(); if (Number.isFinite(x) && x > t) t = x; });
    tasks.forEach((task) => { if (!task.completed || !task.completedAt) return; const x = new Date(task.completedAt).getTime(); if (Number.isFinite(x) && x > t) t = x; });
    return t;
  })();
  // Days a Streak Freeze covered count as studied for the streak.
  (shopServer?.protectedDays || []).forEach((key) => sessionDateKeys.add(key));
  // Finishing a task counts for the day too, so one task or one focus session keeps the streak going.
  tasks.forEach((task) => {
    if (!task.completed || !task.completedAt) return;
    const done = new Date(task.completedAt);
    if (!Number.isNaN(done.getTime())) sessionDateKeys.add(getLocalDateKey(done));
  });

  const todayFocusMinutes = focusSessions.reduce((total, session) => {
    const completedAt = new Date(session.completedAt);

    if (
      Number.isNaN(completedAt.getTime()) ||
      getLocalDateKey(completedAt) !== todayKey
    ) {
      return total;
    }

    return total + Math.max(0, Number(session.durationMinutes) || 0);
  }, 0);

  const dailyGoalPercent =
    dailyGoalMinutes > 0
      ? Math.min(100, Math.round((todayFocusMinutes / dailyGoalMinutes) * 100))
      : 0;

  // Current consecutive-day study streak.
  const streakAnchor = new Date(today);

  if (!sessionDateKeys.has(todayKey)) {
    streakAnchor.setDate(streakAnchor.getDate() - 1);
  }

  let studyStreak = 0;
  const streakDate = new Date(streakAnchor);

  while (sessionDateKeys.has(getLocalDateKey(streakDate))) {
    studyStreak += 1;
    streakDate.setDate(streakDate.getDate() - 1);
  }

  // Keep study reminders in step with the streak and today's progress.
  const studiedToday = sessionDateKeys.has(todayKey);

  // The streak celebration plays only when the student finishes a task or a focus session NOW, while the app is open and
  // the data is fully loaded. Signing in (or opening the app) with today's work already on the account never plays it:
  // that work is the starting point, not something new. Once per day and per account.
  const [streakPop, setStreakPop] = useState(0);
  const popBaseRef = useRef({ k: "", studied: false, settleAt: 0 });
  useEffect(() => { popBaseRef.current = { k: "", studied: false, settleAt: 0 }; setStreakPop(0); }, [authToken]);
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest || newUserFlowOpen) return;
    // wait until tasks and sessions are both loaded and the account is known
    const uid = student ? String(student.id || student._id || "") : "";
    if (!uid || tasksLoading || focusSessionsLoading || !firstLoadDoneRef.current) return;
    const base = popBaseRef.current;
    const k = `${uid}|${todayKey}`;
    const key = `studyos-streak-pop:${uid}`;
    const remember = () => { try { localStorage.setItem(key, todayKey); } catch { /* storage blocked */ } };
    if (base.k !== k) {
      // first look at this account today: whatever is already done counts as the starting point
      popBaseRef.current = { k, studied: studiedToday, settleAt: Date.now() + 3000 };
      if (studiedToday) remember();
      return;
    }
    if (Date.now() < base.settleAt) {
      // late data still arriving right after sign-in: keep it as the starting point
      base.studied = base.studied || studiedToday;
      if (studiedToday) remember();
      return;
    }
    if (!studiedToday || base.studied) { base.studied = base.studied || studiedToday; return; }
    base.studied = true;
    let last = "";
    try { last = localStorage.getItem(key) || ""; } catch { /* storage blocked */ }
    if (last === todayKey) return;
    remember();
    setStreakPop((n) => n + 1);
  }, [studiedToday, todayKey, authToken, student?.guest, student?.id, student?._id, newUserFlowOpen, tasksLoading, focusSessionsLoading, tasks.length, focusSessions.length]); // eslint-disable-line react-hooks/exhaustive-deps

  // A Streak Freeze covers one missed day: yesterday was missed but the day before was studied.
  const freezeBusy = useRef(false);
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest || !shopServer || shopServer.freezes < 1 || freezeBusy.current) return;
    const dayKey = (back) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return getLocalDateKey(d); };
    const yesterday = dayKey(1);
    if (sessionDateKeys.has(yesterday) || !sessionDateKeys.has(dayKey(2))) return;
    freezeBusy.current = true;
    nativeApi("/api/shop/protect", "POST", { date: yesterday })
      .then(({ ok, data }) => { if (data.freezes !== undefined && (ok || data.protectedDays)) setShopServer((prev) => shopFrom(data, prev)); })
      .finally(() => { freezeBusy.current = false; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shopServer, focusSessions, authToken]);
  // Streak Repair: yesterday was missed but the day before it was studied, so a streak was just lost.
  // The shop offers to bring yesterday back for gems. Needs the shop data so a Freeze has had its chance first.
  const repairDate = (() => {
    if (!IS_NATIVE || !shopServer) return null;
    const dayKey = (back) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return getLocalDateKey(d); };
    const yesterday = dayKey(1);
    return !sessionDateKeys.has(yesterday) && sessionDateKeys.has(dayKey(2)) ? yesterday : null;
  })();
  // Smart scheduling: when this student really starts studying (from their own finished sessions and tasks). The practice reminder comes 30 minutes before.
  const smartT = useMemo(() => {
    try {
      const ev = [];
      for (const x of focusSessions) { const t = new Date(x.completedAt).getTime(); if (Number.isFinite(t)) ev.push({ t, dur: Number(x.durationMinutes) || 0 }); }
      for (const x of tasks) { if (x.completed && x.completedAt) { const t = new Date(x.completedAt).getTime(); if (Number.isFinite(t)) ev.push({ t, dur: 0 }); } }
      return smartMinutes(ev, Date.now());
    } catch { return { weekday: NDEF.rt, weekend: NDEF.rt, n: 0, conf: 0 }; }
  }, [focusSessions, tasks]);
  smartLive.current = smartT;
  const cardsDueNow = (() => { try { const n = Date.now(); return (flashcards?.cards || []).filter((c) => c.dueAt && new Date(c.dueAt).getTime() <= n).length; } catch { return 0; } })();
  useEffect(() => {
    if (!authToken) return;
    saveReminderPrefs(reminderPrefs);
    let smart = null;
    try {
      smart = buildSmartState({ tasks, cards: flashcards?.cards || [], sessions: focusSessions, goal: dailyGoalMinutes, todayMin: todayFocusMinutes, streak: studyStreak, exams, grades: gradeTracker?.grades || [], name: getGreetingName(student) });
    } catch { smart = null; }
    // The practice reminder time: learned from the student's own study times (smart scheduling) or the time they picked.
    const eff = nf.smart ? { ...reminderPrefs, time: hhmm(smartT.weekday), timeWeekend: hhmm(smartT.weekend) } : { ...reminderPrefs, time: hhmm(nf.rt), timeWeekend: "" };
    syncReminders(eff, { streak: studyStreak, studiedToday, smart, lastDoneAt: lastStreakAt, dataLoaded: !tasksLoading && !focusSessionsLoading });
  }, [authToken, reminderPrefs, nf.smart, nf.rt, smartT.weekday, smartT.weekend, studyStreak, studiedToday, lastStreakAt, tasksLoading, focusSessionsLoading, tasks, flashcards?.cards, focusSessions, dailyGoalMinutes, Math.round(todayFocusMinutes / 5), exams]);

  // The choices come from the server (they are shared with the league, friends and announcement notifications); the time zone goes up so night-time is quiet.
  useEffect(() => {
    if (!authToken || student?.guest) return undefined;
    let dead = false;
    (async () => {
      const got = await nativeApi("/api/notifications/prefs");
      if (!dead && got.ok && got.data && got.data.prefs) {
        const c = cleanNf(got.data.prefs);
        delete c.practice_p;                            // the practice push lives in the reminder settings of this phone
        setNf((cur) => { const next = { ...cur, ...c }; try { localStorage.setItem("studyos.nf.v1", JSON.stringify(next)); } catch { /* ignore */ } return next; });
      }
      let tz = "";
      try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch { tz = ""; }
      if (tz && !dead) nativeApi("/api/notifications/prefs", "PUT", { timeZone: tz });
    })();
    return () => { dead = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authToken]);

  // Calendar integration: study time, exams and due tasks go into the phone's calendar (Google Calendar), a rolling two weeks, rewritten when something changes.
  const calTimer = useRef(0);
  useEffect(() => {
    if (!IS_NATIVE || !authToken || student?.guest || !nf.cal) return undefined;
    clearTimeout(calTimer.current);
    calTimer.current = setTimeout(async () => {
      try {
        const events = calendarEvents({ now: Date.now(), st: nf.st, streak: studyStreak, studiedToday, goalMin: dailyGoalMinutes, tasks, exams, cardsDue: cardsDueNow, isRest: isRestDay });
        const sig = `${eventsSig(events)}|${new Date().toDateString()}`;
        let last = "";
        try { last = localStorage.getItem("studyos.cal.sig") || ""; } catch { last = ""; }
        if (last === sig) return;
        const r = await calendarSync(events);
        if (r && r.ok) {
          try { localStorage.setItem("studyos.cal.sig", sig); } catch { /* ignore */ }
          setCalInfo({ granted: true, calendar: r.calendar || "", added: r.added || 0 });
        } else if (r && r.denied) {
          setNf((cur) => ({ ...cur, cal: 0 }));            // the permission was taken away in the phone's settings
        }
      } catch { /* try again at the next change */ }
    }, 1500);
    return () => clearTimeout(calTimer.current);
  }, [nf.cal, nf.st, authToken, studyStreak, studiedToday, tasks, exams, dailyGoalMinutes, cardsDueNow]);
  useEffect(() => {
    if (!IS_NATIVE || !authToken) return;
    calendarStatus().then((st) => { if (st) setCalInfo((c) => ({ ...c, granted: !!st.granted, calendar: st.calendar || c.calendar })); });
  }, [authToken]);

  // The best streak ever reached on this phone, so streak badges stay earned after a streak ends.
  useEffect(() => {
    const uid = student?.id || student?._id;
    if (!uid) {
      setBestStreak(0);
      return;
    }
    const key = `studyos-best-streak:${uid}`;
    let saved = 0;
    try {
      saved = Number(localStorage.getItem(key)) || 0;
    } catch {
      saved = 0;
    }
    const best = Math.max(saved, studyStreak);
    if (best !== saved) {
      try {
        localStorage.setItem(key, String(best));
      } catch {
        /* ignore */
      }
    }
    setBestStreak(best);
  }, [student?.id, student?._id, studyStreak]);

  // Activity for the last seven calendar days.
  const weeklyActivity = Array.from({ length: 7 }, (_, index) => {
    const date = new Date();
    date.setHours(0, 0, 0, 0);
    date.setDate(date.getDate() - (6 - index));

    const dateKey = getLocalDateKey(date);

    const minutes = focusSessions.reduce((total, session) => {
      const completedAt = new Date(session.completedAt);

      if (
        Number.isNaN(completedAt.getTime()) ||
        getLocalDateKey(completedAt) !== dateKey
      ) {
        return total;
      }

      return total + Math.max(0, Number(session.durationMinutes) || 0);
    }, 0);

    return {
      dateKey,
      label: date.toLocaleDateString([], { weekday: "short" }),
      minutes,
      isToday: dateKey === todayKey,
    };
  });

  const weeklyFocusMinutes = weeklyActivity.reduce(
    (total, day) => total + day.minutes,
    0
  );

  const weeklyDateKeys = new Set(weeklyActivity.map((day) => day.dateKey));

  const weeklySessions = focusSessions.filter((session) => {
    const completedAt = new Date(session.completedAt);

    return (
      !Number.isNaN(completedAt.getTime()) &&
      weeklyDateKeys.has(getLocalDateKey(completedAt))
    );
  });

  const weeklySessionCount = weeklySessions.length;

  const averageSessionMinutes =
    weeklySessionCount > 0
      ? Math.round(weeklyFocusMinutes / weeklySessionCount)
      : 0;

  const mostProductiveDay = weeklyActivity.reduce(
    (best, day) => (day.minutes > best.minutes ? day : best),
    weeklyActivity[0]
  );

  const hasWeeklyActivity = weeklyFocusMinutes > 0;

  const maxDailyMinutes = Math.max(1, ...weeklyActivity.map((day) => day.minutes));

  // Home-screen widgets (Android): report real data; the native widgets and the mood engine do the rest.
  const widgetDayKey = (back) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - back); return getLocalDateKey(d); };
  const widgetDoneOn = (key) => tasks.filter((t) => t.completed && t.completedAt && getLocalDateKey(new Date(t.completedAt)) === key).length;
  const widgetDoneToday = widgetDoneOn(todayKey);
  const widgetPending = tasks.filter((t) => !t.completed && (!t.dueDate || daysUntil(t.dueDate) <= 0));
  // Dynamic app icon: one controller, fed by the same real data the widgets use.
  useEffect(() => { startAppIcon(); }, []);
  // each account has its own icon settings; signed out = default
  const iconUid = authToken && student && !student.guest ? String(student.id || student._id || "") : "";
  useEffect(() => { setAppIconUser(iconUid); }, [iconUid]);
  const myUid = student ? String(student.id || student._id || "") : "";
  const useCache = Boolean(authToken) && Boolean(PCACHE.uid) && (!myUid || myUid === PCACHE.uid);
  const stillLoading = Boolean(authToken) && !firstLoadDoneRef.current;
  useEffect(() => { setSplashTheme(settingsTheme, activePalette); }, [settingsTheme, activePalette]);
  // keep the profile cache fresh once real data is in; forget it when signed out
  useEffect(() => {
    try {
      if (!authToken) { if (PCACHE.uid) { localStorage.removeItem(PCACHE_KEY); Object.keys(PCACHE).forEach((k) => delete PCACHE[k]); } return; }
      if (!myUid || student?.guest || !firstLoadDoneRef.current) return;
      const next = { uid: myUid, picture: typeof student?.picture === "string" ? student.picture : "", avatar: typeof accountPrefs.avatar === "string" ? accountPrefs.avatar : PCACHE.uid === myUid ? PCACHE.avatar || "" : "", streak: studyStreak, gems: gemsServer ?? 0 };
      if (JSON.stringify(next) !== JSON.stringify({ uid: PCACHE.uid, picture: PCACHE.picture, avatar: PCACHE.avatar, streak: PCACHE.streak, gems: PCACHE.gems })) {
        Object.assign(PCACHE, next);
        localStorage.setItem(PCACHE_KEY, JSON.stringify(next));
      }
    } catch { /* storage unavailable */ }
  });
  useEffect(() => {
    appIconEvents.goal(Math.round(todayFocusMinutes), dailyGoalMinutes);
  }, [todayFocusMinutes, dailyGoalMinutes]);
  useEffect(() => {
    appIconEvents.studied(sessionDateKeys.has(todayKey) || widgetDoneToday > 0, sessionDateKeys.has(widgetDayKey(1)) || widgetDoneOn(widgetDayKey(1)) > 0);
  });
  useWidgetSync({
    signedIn: Boolean(authToken) && !student?.guest,
    ready: Boolean(authToken) && firstLoadDoneRef.current,
    uid: student?.id || student?._id || "",
    snapshot: {
      dayKey: todayKey,
      name: (student?.displayName || student?.name || "").trim(),
      unlocked: Array.isArray(shopServer?.owned) ? shopServer.owned.includes("widgets") : undefined,
      streak: studyStreak,
      gems: gemsServer ?? 0,
      goalMin: dailyGoalMinutes,
      todayMin: Math.round(todayFocusMinutes),
      studiedToday: sessionDateKeys.has(todayKey) || widgetDoneToday > 0,
      studiedYesterday: sessionDateKeys.has(widgetDayKey(1)) || widgetDoneOn(widgetDayKey(1)) > 0,
      everStudied: sessionDateKeys.size > 0 || tasks.some((t) => t.completed),
      doneToday: widgetDoneToday,
      totalToday: widgetDoneToday + widgetPending.length,
      tasks: widgetPending.slice(0, 4).map((t) => String(t.title || "").slice(0, 40)),
      weekLabels: weeklyActivity.map((d) => d.label),
      weekMinutes: weeklyActivity.map((d) => Math.round(d.minutes)),
      todayIndex: weeklyActivity.findIndex((d) => d.isToday),
      theme: widgetTheme(settingsTheme, activePalette),
    },
  });

  // Streak calendar (Sunday-first month grid). A day is "studied" when at least
  // one focus session was completed on it.
  const calendarYear = calendarMonth.getFullYear();
  const calendarMonthIndex = calendarMonth.getMonth();
  const calendarLeadingBlanks = new Date(calendarYear, calendarMonthIndex, 1).getDay();
  const calendarDaysInMonth = new Date(calendarYear, calendarMonthIndex + 1, 0).getDate();
  const calendarCells = [
    ...Array.from({ length: calendarLeadingBlanks }, () => null),
    ...Array.from({ length: calendarDaysInMonth }, (_, index) => {
      const key = getLocalDateKey(new Date(calendarYear, calendarMonthIndex, index + 1));
      return {
        day: index + 1,
        key,
        done: sessionDateKeys.has(key),
        isToday: key === todayKey,
      };
    }),
  ];
  const calendarStudiedDays = calendarCells.filter((cell) => cell && cell.done).length;
  const isCurrentCalendarMonth =
    calendarYear === today.getFullYear() && calendarMonthIndex === today.getMonth();
  const calendarTitle = calendarMonth.toLocaleDateString([], {
    month: "long",
    year: "numeric",
  });

  const longestSessionMinutes = focusSessions.reduce(
    (best, session) => Math.max(best, Number(session.durationMinutes) || 0),
    0
  );

  function shiftCalendarMonth(delta) {
    setCalendarMonth(
      (current) => new Date(current.getFullYear(), current.getMonth() + delta, 1)
    );
  }

  const completionPercent =
    tasks.length === 0 ? 0 : Math.round((completedCount / tasks.length) * 100);

  const searchQuery = search.trim().toLowerCase();

const visibleTasks = sortTasks(
  tasks.filter((task) => {
    const searchableText = [
      task.title,
      task.subject,
      task.time,
      `${task.priority} priority`,
      isTaskOverdue(task) ? "overdue late" : "",
      task.completed ? "completed done" : "pending todo incomplete",
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return searchableText.includes(searchQuery);
  }),
  taskSort
);

  const overdueCount = tasks.filter((task) => isTaskOverdue(task)).length;

  // ---------- Exam countdowns (derived) ----------
  const examBySubject = new Map(
    exams.map((exam) => [exam.subject.trim().toLowerCase(), exam])
  );

  const upcomingExams = exams
    .map((exam) => ({ ...exam, countdown: describeExamCountdown(exam.date) }))
    .filter((exam) => exam.countdown && exam.countdown.days >= 0)
    .sort((a, b) => a.countdown.days - b.countdown.days)
    .slice(0, 5);

  // ---------- Weekly summary (derived) ----------
  const weeklySummary = buildWeeklySummary({ tasks, sessions: focusSessions });
  const summaryMinutesChange = compareToLast(
    weeklySummary.current.minutes,
    weeklySummary.previous.minutes
  );
  const summaryTasksChange = compareToLast(
    weeklySummary.current.tasks,
    weeklySummary.previous.tasks
  );
  const summarySessionsChange = compareToLast(
    weeklySummary.current.sessions,
    weeklySummary.previous.sessions
  );
  const summaryMaxMinutes = Math.max(
    1,
    weeklySummary.current.minutes,
    weeklySummary.previous.minutes
  );

  // My Subjects is based ONLY on subjects used by tasks.
  // Planner entries and notes never create a subject card on their own.
  const subjects = (() => {
    const byName = new Map();
    tasks.forEach((task) => {
      const name = (typeof task.subject === "string" ? task.subject : "").trim();
      if (!name || name.toLowerCase() === "other") return;
      const key = name.toLowerCase();
      if (!byName.has(key)) {
        const colors = ["purple", "blue", "orange", "green"];
        byName.set(key, {
          name,
          detail: `Your ${name} tasks`,
          color: colors[byName.size % colors.length],
        });
      }
    });
    (Array.isArray(accountPrefs.subjects) ? accountPrefs.subjects : []).forEach((item) => {
      const name = (item?.name || "").trim();
      if (!name || byName.has(name.toLowerCase())) return;
      byName.set(name.toLowerCase(), { name, detail: `Your ${name} tasks`, color: "purple", custom: true });
    });
    return Array.from(byName.values()).sort((a, b) => a.name.localeCompare(b.name));
  })();

  // A subject is completed when it has at least one task and every task is done.
  // Completed subjects remain available in the history area; their tasks and notes are untouched.
  const getSubjectTaskStats = (subjectName) => {
    const normalizedName = subjectName.trim().toLowerCase();
    const relatedTasks = tasks.filter(
      (task) => (task.subject || "Personal").trim().toLowerCase() === normalizedName
    );
    const completed = relatedTasks.filter((task) => task.completed).length;
    return { total: relatedTasks.length, completed };
  };
  const completedSubjects = subjects.filter((subject) => {
    const stats = getSubjectTaskStats(subject.name);
    return stats.total > 0 && stats.completed === stats.total;
  });
  const activeSubjects = subjects.filter(
    (subject) => !completedSubjects.includes(subject) &&
      !hiddenSubjectNames.some((name) => name.toLowerCase() === subject.name.toLowerCase())
  );

  function toggleSubjectRemoval(subjectName) {
    setSelectedSubjectsForRemoval((current) =>
      current.includes(subjectName)
        ? current.filter((name) => name !== subjectName)
        : [...current, subjectName]
    );
  }

  function removeSelectedSubjectsFromList() {
    if (selectedSubjectsForRemoval.length === 0) return;
    const nextHidden = Array.from(new Set([...hiddenSubjectNames, ...selectedSubjectsForRemoval]));
    setHiddenSubjectNames(nextHidden);
    try {
      localStorage.setItem("studyos-hidden-subjects", JSON.stringify(nextHidden));
    } catch (error) {
      console.error("Could not save hidden subjects preference:", error);
    }
    setSelectedSubjectsForRemoval([]);
  }

  const globalSearchQuery = globalSearch.trim().toLowerCase();
  const globalSearchResults = globalSearchQuery
    ? [
        ...tasks
          .filter((task) =>
            [task.title, task.subject, task.time, task.completed ? "completed done" : "pending incomplete"]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(globalSearchQuery)
          )
          .map((task) => ({
            id: `task-${task.id}`,
            type: "Task",
            title: task.title,
            detail: `${task.subject} · ${task.time}${task.completed ? " · Completed" : " · Pending"}`,
            onSelect: () => {
              setSearch(task.title);
              document.getElementById("tasks")?.scrollIntoView({ behavior: "smooth", block: "start" });
            },
          })),
        ...subjectNotes
          .filter((note) =>
            [note.title, note.content, note.subject]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(globalSearchQuery)
          )
          .map((note) => ({
            id: `note-${note.id}`,
            type: "Note",
            title: note.title,
            detail: `${note.subject} · Saved note`,
            onSelect: () => {
              setGlobalSearchOpen(false);
              setGlobalSearch("");
              editSubjectNote(note);
              document.getElementById("subject-notes")?.scrollIntoView({ behavior: "smooth", block: "start" });
            },
          })),
        ...subjects
          .filter((subject) => subject.name.toLowerCase().includes(globalSearchQuery))
          .map((subject) => ({
            id: `subject-${subject.name}`,
            type: "Subject",
            title: subject.name,
            detail: "Study subject",
            onSelect: () => {
              setGlobalSearchOpen(false);
              document.getElementById("subjects")?.scrollIntoView({ behavior: "smooth", block: "start" });
            },
          })),
        ...weeklyPlan
          .filter((item) =>
            [item.title, item.subject, item.day, item.deadline, item.completed ? "completed done" : "pending incomplete"]
              .filter(Boolean)
              .join(" ")
              .toLowerCase()
              .includes(globalSearchQuery)
          )
          .map((item) => ({
            id: `planner-${item.id}`,
            type: "Planner",
            title: item.title,
            detail: `${item.subject} · ${item.day}${item.completed ? " · Completed" : " · Pending"}`,
            onSelect: () => {
              if (plannerDays.includes(item.day)) setPlannerDay(item.day);
              setGlobalSearchOpen(false);
              document.getElementById("weekly-planner")?.scrollIntoView({ behavior: "smooth", block: "start" });
            },
          })),
      ].slice(0, 12)
    : [];

  function handleGlobalSearchKeyDown(event) {
    if (event.key === "Escape") {
      setGlobalSearchOpen(false);
      setGlobalSearch("");
    }
  }

  const subjectSuggestions = Array.from(
    new Set([
      ...subjects.map((subject) => subject.name),
      "Islamiat",
      "Urdu",
      "Computer Science",
      "Chemistry",
      "Biology",
      "History",
      "Geography",
      "Personal",
    ])
  ).sort((a, b) => a.localeCompare(b));

  // ---------- Task handlers ----------
  async function addTask(event) {
    event.preventDefault();

    const title = newTask.trim();

    if (!title) {
      setNotice("Please enter a task title first.");
      return;
    }

    const duration = Number(newTaskDuration);

    if (!Number.isInteger(duration) || duration < 1 || duration > 720) {
      setNotice("Choose a task duration between 1 and 720 minutes.");
      return;
    }

    if (!authToken) {
      setNotice("Please sign in before adding tasks.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/tasks`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title,
          subject: newSubject,
          duration,
          priority: newTaskPriority,
          ...(newTaskDue ? { dueDate: newTaskDue } : {}),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not add the task.");
      }

      setTasks((current) => [normalizeTask(data.task), ...current]);
      setTasksError("");

      setNewTask("");
      setNewTaskDuration("25");
      setNewTaskPriority("medium");
      setNewTaskDue("");
      haptic.add();
      setNotice("Your new task has been saved!");
    } catch (error) {
      console.error("Adding StudyOS task:", error);
      setNotice(error.message || "Could not save the task.");
    }
  }

  // Change a task's priority or due date (dueDate: null clears it).
  async function patchTask(id, fields) {
    if (!authToken) return;

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify(fields),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not update the task.");
      }

      setTasks((current) =>
        current.map((item) => (item.id === id ? normalizeTask(data.task) : item))
      );
      setNotice("");
    } catch (error) {
      console.error("Updating StudyOS task:", error);
      setNotice(error.message || "Could not update the task.");
    }
  }

  // ---------- Exam handlers ----------
  async function saveExam(subject, date) {
    if (!authToken) {
      setNotice("Please sign in before saving exam dates.");
      return false;
    }

    setExamSaving(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/exams`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ subject, date }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok || !data.exam) {
        throw new Error(data.message || "Could not save the exam date.");
      }

      const saved = normalizeExam(data.exam);

      setExams((current) =>
        [
          ...current.filter(
            (exam) =>
              exam.subject.trim().toLowerCase() !==
              saved.subject.trim().toLowerCase()
          ),
          saved,
        ].sort((a, b) => a.date.localeCompare(b.date))
      );
      setNotice("");
      return true;
    } catch (error) {
      console.error("Saving StudyOS exam:", error);
      setNotice(error.message || "Could not save the exam date.");
      return false;
    } finally {
      setExamSaving(false);
    }
  }

  async function removeExam(exam) {
    if (!authToken || !exam) return;

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/exams/${encodeURIComponent(exam.id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not remove the exam date.");
      }

      setExams((current) => current.filter((item) => item.id !== exam.id));
    } catch (error) {
      console.error("Removing StudyOS exam:", error);
      setNotice(error.message || "Could not remove the exam date.");
    }
  }

  async function submitExamForm(event) {
    event.preventDefault();

    const subject = examSubjectDraft.trim();

    if (!subject) {
      setNotice("Choose a subject for your exam.");
      return;
    }

    if (!examDateDraft) {
      setNotice("Pick the exam date.");
      return;
    }

    const saved = await saveExam(subject, examDateDraft);

    if (saved) {
      setExamSubjectDraft("");
      setExamDateDraft("");
    }
  }

  // Used by the date field on each subject card.
  function setSubjectExamDate(subjectName, date) {
    const existing = examBySubject.get(subjectName.trim().toLowerCase());

    if (!date) {
      removeExam(existing);
      return;
    }

    saveExam(subjectName, date);
  }

  async function toggleTask(id) {
    const task = tasks.find((item) => item.id === id);

    if (!task || !authToken) return;

    // Optimistic update: show the new state at once, undo it below if the server says no.
    setTasks((current) =>
      current.map((item) => (item.id === id ? { ...item, completed: !task.completed } : item))
    );

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ completed: !task.completed }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not update the task.");
      }

      setTasks((current) => {
        const updated = current.map((item) =>
          item.id === id
            ? data.task ? normalizeTask(data.task) : { ...item, completed: !task.completed }
            : item
        );
        // A repeating task creates its next copy on the server when it is finished.
        if (data.next && !updated.some((x) => x.id === (data.next._id || data.next.id))) return [normalizeTask(data.next), ...updated];
        return updated;
      });

      if (!task.completed) { haptic.success(); widgetTaskDone(); appIconEvents.taskDone(id); if (data.chest) announceChests([data.chest]); }
      setNotice("");
    } catch (error) {
      console.error("Updating StudyOS task:", error);
      setTasks((current) =>
        current.map((item) => (item.id === id ? { ...item, completed: task.completed } : item))
      );
      setNotice(error.message || "Could not update the task.");
    }
  }


async function deleteTask(id) {
  if (!authToken) return;

  const task = tasks.find((item) => item.id === id);
  if (!task) return;

  try {
    const response = await fetch(
      `${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || "Could not delete the task.");
    }

    setTasks((current) => current.filter((item) => item.id !== id));
    setDeletedTasks((current) => [
      { ...task, deletedAt: Date.now() },
      ...current,
    ]);
    haptic.warning();
    setNotice("Task deleted. You can undo this action.");
  } catch (error) {
    console.error("Deleting StudyOS task:", error);
    setNotice(error.message || "Could not delete the task.");
  }
}



async function undoDeleteTask() {
  if (!authToken || undoLoading || deletedTasks.length === 0) return;

  const taskToRestore = deletedTasks[0];

  setUndoLoading(true);

  try {
    const response = await fetch(
      `${API_BASE_URL}/api/tasks/${encodeURIComponent(taskToRestore.id)}/restore`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${authToken}`,
        },
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.message || "Could not restore the task.");
    }

    setTasks((current) => [
      normalizeTask(data.task),
      ...current.filter((task) => task.id !== taskToRestore.id),
    ]);

    setDeletedTasks((current) =>
      current.filter((task) => task.id !== taskToRestore.id)
    );

    haptic.undo();
    setNotice("Task restored successfully.");
  } catch (error) {
    console.error("Restoring StudyOS task:", error);
    setNotice(error.message || "Could not restore the task.");
  } finally {
    setUndoLoading(false);
  }
}



  async function clearCompleted() {
    if (!authToken) return;

    const completedTasks = tasks.filter((task) => task.completed);

    if (completedTasks.length === 0) return;

    try {
      const results = await Promise.all(
        completedTasks.map(async (task) => {
          const response = await fetch(
            `${API_BASE_URL}/api/tasks/${encodeURIComponent(task.id)}`,
            {
              method: "DELETE",
              headers: { Authorization: `Bearer ${authToken}` },
            }
          );

          if (!response.ok) {
            const data = await response.json().catch(() => ({}));
            throw new Error(data.message || `Could not delete "${task.title}".`);
          }

          return task.id;
        })
      );

      const deletedIds = new Set(results);

      setTasks((current) => current.filter((task) => !deletedIds.has(task.id)));

      setNotice("Completed tasks cleared.");
    } catch (error) {
      console.error("Clearing completed StudyOS tasks:", error);

      // Reload from the server so the UI reflects what was actually saved.
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks`, {
          headers: { Authorization: `Bearer ${authToken}` },
        });

        if (response.ok) {
          const data = await response.json();
          setTasks(
            Array.isArray(data.tasks) ? data.tasks.map(normalizeTask) : []
          );
        }
      } catch (refreshError) {
        console.error("Refreshing StudyOS tasks:", refreshError);
      }

      setNotice(error.message || "Some completed tasks could not be deleted.");
    }
  }

  // ---------- Planner handlers ----------
  async function addPlannerTask(event) {
    event.preventDefault();

    const title = plannerTitle.trim();

    if (!title) {
      setNotice("Please enter a study task title.");
      return;
    }

    if (!authToken) {
      setNotice("Please sign in before adding planner tasks.");
      return;
    }

    if (title.length > 120) {
      setNotice("The task title cannot exceed 120 characters.");
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/api/planner`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title,
          subject: plannerSubject,
          day: plannerDay,
          deadline: plannerDeadline,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not save your planner task.");
      }

      if (!data.task) {
        throw new Error("The server did not return the saved planner task.");
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      const savedTask = normalizePlannerTask(data.task);

      setWeeklyPlan((current) => [
        savedTask,
        ...current.filter((task) => task.id !== savedTask.id),
      ]);
      setPlannerError("");

      setPlannerTitle("");
      setPlannerDeadline("");
      haptic.add();
      setNotice("Study task saved to your StudyOS account!");
    } catch (error) {
      console.error("Adding StudyOS planner task:", error);
      setNotice(error.message || "Could not save the planner task.");
    }
  }

  async function togglePlannerTask(id) {
    const task = weeklyPlan.find((item) => item.id === id);

    if (!task || !authToken) {
      if (!authToken) {
        setNotice("Please sign in to update planner tasks.");
      }
      return;
    }

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/planner/${encodeURIComponent(id)}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${authToken}`,
          },
          body: JSON.stringify({ completed: !task.completed }),
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not update your planner task.");
      }

      if (!data.task) {
        throw new Error("The server did not return the updated planner task.");
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      const updatedTask = normalizePlannerTask(data.task);

      setWeeklyPlan((current) =>
        current.map((item) => (item.id === id ? updatedTask : item))
      );

      if (!task.completed) haptic.success();
      setNotice("");
    } catch (error) {
      console.error("Updating StudyOS planner task:", error);
      setNotice(error.message || "Could not update the planner task.");
    }
  }

  async function deletePlannerTask(id) {
    if (!authToken) {
      setNotice("Please sign in to delete planner tasks.");
      return;
    }

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/planner/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not delete your planner task.");
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      setWeeklyPlan((current) => current.filter((task) => task.id !== id));

      haptic.warning();
      setNotice("Planner task deleted.");
    } catch (error) {
      console.error("Deleting StudyOS planner task:", error);
      setNotice(error.message || "Could not delete the planner task.");
    }
  }

  // ---------- Notes handlers ----------
  async function saveSubjectNote(event) {
    event.preventDefault();

    const title = noteTitle.trim();
    const content = noteContent.trim();

    if (!title || !content) {
      setNotice("Please enter a note title and some content.");
      return;
    }

    if (!authToken) {
      setNotice("Please sign in before saving notes.");
      return;
    }

    if (title.length > 120 || content.length > 20000) {
      setNotice("The title or note content is too long.");
      return;
    }

    setNoteSaving(true);

    try {
      const isEditing = editingNoteId !== null;
      const url = isEditing
        ? `${API_BASE_URL}/api/notes/${encodeURIComponent(editingNoteId)}`
        : `${API_BASE_URL}/api/notes`;
      const response = await fetch(url, {
        method: isEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({
          title,
          subject: noteSubject,
          content,
          tags: parseTagInput(noteTags),
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not save your note.");
      }

      if (!data.note) {
        throw new Error("The server did not return the saved note.");
      }

      const savedNote = normalizeNote(data.note);

      if (isEditing) {
        setSubjectNotes((current) =>
          current.map((note) => (note.id === editingNoteId ? savedNote : note))
        );
        haptic.note();
        setNotice("Note updated successfully!");
      } else {
        setSubjectNotes((current) => [savedNote, ...current]);
        haptic.note();
        setNotice("Note saved successfully!");
      }
      setNotesError("");

      setNoteTitle("");
      setNoteContent("");
      setNoteTags("");
      setNoteSubject("Mathematics");
      setEditingNoteId(null);
    } catch (error) {
      console.error("Saving StudyOS note:", error);
      setNotice(error.message || "Could not save your note.");
    } finally {
      setNoteSaving(false);
    }
  }

  function editSubjectNote(note) {
    setEditingNoteId(note.id);
    setNoteTitle(note.title);
    setNoteSubject(note.subject);
    setNoteContent(note.content);
    setNoteTags((note.tags || []).join(", "));

    document.getElementById("subject-note-editor")?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  }

  function cancelNoteEdit() {
    setEditingNoteId(null);
    setNoteTitle("");
    setNoteContent("");
    setNoteTags("");
    setNoteSubject("Mathematics");
  }

  // Bold / italic / bullets / checklist / heading buttons above the editor.
  function formatNote(type) {
    const field = noteTextareaRef.current;
    if (!field) return;

    const result = applyMarkdownFormat(
      noteContent,
      field.selectionStart ?? noteContent.length,
      field.selectionEnd ?? noteContent.length,
      type
    );

    setNoteContent(result.value.slice(0, 20000));

    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(result.start, result.end);
    });
  }

  // Replace one note in state with the server's copy.
  function applySavedNote(savedNote) {
    setSubjectNotes((current) =>
      current.map((note) => (note.id === savedNote.id ? savedNote : note))
    );
  }

  async function patchNote(id, fields, failMessage) {
    const response = await fetch(
      `${API_BASE_URL}/api/notes/${encodeURIComponent(id)}`,
      {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(fields),
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok || !data.note) {
      throw new Error(data.message || failMessage);
    }

    return normalizeNote(data.note);
  }

  async function toggleNotePin(note) {
    if (!authToken) {
      setNotice("Please sign in before pinning notes.");
      return;
    }

    try {
      applySavedNote(
        await patchNote(
          note.id,
          { pinned: !note.pinned },
          "Could not update the note."
        )
      );
      haptic.note();
    } catch (error) {
      console.error("Pinning StudyOS note:", error);
      setNotice(error.message || "Could not update the note.");
    }
  }

  // Tick a checklist item inside a note without opening the editor.
  async function toggleNoteChecklist(note, lineIndex) {
    if (!authToken) return;

    const content = toggleChecklistLine(note.content, lineIndex);
    if (content === note.content) return;

    // Show the change straight away, then confirm with the server.
    setSubjectNotes((current) =>
      current.map((item) => (item.id === note.id ? { ...item, content } : item))
    );

    try {
      applySavedNote(
        await patchNote(note.id, { content }, "Could not update the checklist.")
      );
    } catch (error) {
      console.error("Updating StudyOS checklist:", error);
      setSubjectNotes((current) =>
        current.map((item) =>
          item.id === note.id ? { ...item, content: note.content } : item
        )
      );
      setNotice(error.message || "Could not update the checklist.");
    }
  }

  async function deleteSubjectNote(id, deferred = false) {
    if (!authToken) {
      setNotice("Please sign in before deleting notes.");
      return;
    }

    try {
      const response = await fetch(
        `${API_BASE_URL}/api/notes/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: { Authorization: `Bearer ${authToken}` },
        }
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(data.message || "Could not delete the note.");
      }

      setSubjectNotes((current) => current.filter((note) => note.id !== id));

      if (editingNoteId === id) {
        cancelNoteEdit();
      }

      if (!deferred) haptic.warning();
      setNotice("Note deleted.");
    } catch (error) {
      console.error("Deleting StudyOS note:", error);
      setNotice(error.message || "Could not delete the note.");
      if (deferred) setReloadVersion((v) => v + 1);
    }
  }

  // Delete with Undo: hide the note at once, delete it on the server after 7 seconds.
  function finishPendingNoteDelete(pending) {
    if (!pending) return;
    clearTimeout(pendingNoteTimer.current);
    pendingNoteTimer.current = null;
    deleteSubjectNote(pending.note.id, true);
  }

  function requestDeleteNote(note) {
    if (!authToken) {
      setNotice("Please sign in before deleting notes.");
      return;
    }
    // A note already waiting is deleted now, so only the newest one can be undone.
    if (pendingNoteDelete) finishPendingNoteDelete(pendingNoteDelete);
    const index = subjectNotes.findIndex((item) => item.id === note.id);
    const pending = { note, index: index < 0 ? 0 : index };
    setSubjectNotes((current) => current.filter((item) => item.id !== note.id));
    if (editingNoteId === note.id) cancelNoteEdit();
    setPendingNoteDelete(pending);
    haptic.warning();
    pendingNoteTimer.current = setTimeout(() => {
      pendingNoteTimer.current = null;
      setPendingNoteDelete(null);
      deleteSubjectNote(note.id, true);
    }, 7000);
  }

  function undoDeleteNote() {
    const pending = pendingNoteDelete;
    if (!pending) return;
    clearTimeout(pendingNoteTimer.current);
    pendingNoteTimer.current = null;
    setPendingNoteDelete(null);
    setSubjectNotes((current) => {
      if (current.some((item) => item.id === pending.note.id)) return current;
      const next = [...current];
      next.splice(Math.min(pending.index, next.length), 0, pending.note);
      return next;
    });
    haptic.undo();
    setNotice("Note restored.");
  }

  const visibleNotes = subjectNotes
    .filter((note) => {
      const query = noteSearch.trim().toLowerCase().replace(/^#/, "");

      const matchesSearch =
        note.title.toLowerCase().includes(noteSearch.toLowerCase()) ||
        note.content.toLowerCase().includes(noteSearch.toLowerCase()) ||
        (query !== "" && note.tags.some((tag) => tag.includes(query)));

      const matchesSubject =
        noteFilter === "All Subjects" ||
        (note.subject || "Personal").trim().toLowerCase() ===
        noteFilter.trim().toLowerCase();

      const matchesTag = !noteTagFilter || note.tags.includes(noteTagFilter);

      return matchesSearch && matchesSubject && matchesTag;
    })
    // Pinned notes first; otherwise keep the server's newest-first order.
    .map((note, index) => ({ note, index }))
    .sort(
      (a, b) =>
        Number(b.note.pinned) - Number(a.note.pinned) || a.index - b.index
    )
    .map((entry) => entry.note);

  // Most-used tags, shown as quick filters above the list.
  const noteTagCounts = new Map();
  subjectNotes.forEach((note) =>
    note.tags.forEach((tag) =>
      noteTagCounts.set(tag, (noteTagCounts.get(tag) || 0) + 1)
    )
  );
  const popularNoteTags = [...noteTagCounts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 10)
    .map(([tag]) => tag);

  // ---------- Settings handlers ----------
  async function saveDailyGoal(event) {
    event.preventDefault();

    const minutes = Number(goalDraft);

    if (!Number.isInteger(minutes) || minutes < 1 || minutes > 720) {
      setNotice("Please enter a whole-number goal between 1 and 720 minutes.");
      return;
    }

    if (!authToken) {
      setNotice("Please sign in before saving your daily goal.");
      return;
    }

    setGoalSaving(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ dailyGoalMinutes: minutes }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message || data.error || "Could not save your daily study goal."
        );
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      const savedMinutes = data.settings?.dailyGoalMinutes;

      if (
        !Number.isInteger(savedMinutes) ||
        savedMinutes < 1 ||
        savedMinutes > 720
      ) {
        throw new Error("The server did not return a valid saved goal.");
      }

      setDailyGoalMinutes(savedMinutes);
      setGoalDraft(String(savedMinutes));
      setSettingsError("");

      localStorage.setItem("studyos-daily-goal-minutes", String(savedMinutes));

      haptic.confirm();
      setNotice("Daily study goal saved to your StudyOS account!");
    } catch (error) {
      console.error("Saving daily study goal:", error);
      setNotice(error.message || "Could not save your daily study goal.");
    } finally {
      setGoalSaving(false);
    }
  }

  // Save the custom StudyOS display name without changing the Google name.
  async function saveDisplayName(event, explicitName) {
    event.preventDefault();

    const trimmedName = (explicitName ?? displayNameDraft).trim();

    if (trimmedName.length < 2 || trimmedName.length > 40) {
      setNotice("Display name must be between 2 and 40 characters.");
      return false;
    }

    if (!authToken) {
      setNotice("Please sign in before updating your display name.");
      return false;
    }

    setProfileSaving(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/profile`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify({ displayName: trimmedName }),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.error || data.message || "Could not update your display name."
        );
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      if (!data.student) {
        throw new Error("The server did not return your updated profile.");
      }

      setStudent((currentStudent) =>
        currentStudent ? { ...currentStudent, ...data.student } : data.student
      );
      setDisplayNameDraft(data.student.displayName || trimmedName);
      haptic.confirm();
      setNotice("Your StudyOS display name has been updated!");
      return true;
    } catch (error) {
      console.error("Saving StudyOS display name:", error);
      setNotice(error.message || "Could not update your display name.");
      return false;
    } finally {
      setProfileSaving(false);
    }
  }

  // Save appearance and notification preferences to the student's account.
  async function saveSettings(updates) {
    // Apply appearance immediately; the account sync happens in the background.
    if (updates.theme === "light" || updates.theme === "dark") {
      setSettingsTheme(updates.theme);
    }

    if (!authToken) {
      setNotice(
        "Your preference is applied on this device. Sign in to sync settings to your account."
      );
      return;
    }

    setSettingsSaving(true);

    try {
      const response = await fetch(`${API_BASE_URL}/api/settings`, {
        method: "PUT",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${authToken}`,
        },
        body: JSON.stringify(updates),
      });

      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        throw new Error(
          data.message || data.error || "Could not save your settings."
        );
      }

      if (localStorage.getItem("studyos_auth_token") !== authToken) {
        return;
      }

      const saved = data.settings;

      if (!saved) {
        throw new Error("The server did not return the saved settings.");
      }

      if (saved.theme === "light" || saved.theme === "dark") {
        setSettingsTheme(saved.theme);
      }

      if (typeof saved.studyRemindersEnabled === "boolean") {
        setStudyRemindersEnabled(saved.studyRemindersEnabled);
      }


      if (
        Number.isInteger(saved.dailyGoalMinutes) &&
        saved.dailyGoalMinutes >= 1 &&
        saved.dailyGoalMinutes <= 720
      ) {
        setDailyGoalMinutes(saved.dailyGoalMinutes);
        setGoalDraft(String(saved.dailyGoalMinutes));
        localStorage.setItem(
          "studyos-daily-goal-minutes",
          String(saved.dailyGoalMinutes)
        );
      }

      setSettingsError("");
      haptic.confirm();
      setNotice("Settings saved successfully!");
    } catch (error) {
      console.error("Saving StudyOS settings:", error);
      setNotice(error.message || "Could not save your settings.");
    } finally {
      setSettingsSaving(false);
    }
  }

  const plannerTasksForDay = weeklyPlan.filter((task) => task.day === plannerDay);
  const plannerCompletedCount = weeklyPlan.filter((task) => task.completed).length;
  const plannerCompletionPercent = weeklyPlan.length
    ? Math.round((plannerCompletedCount / weeklyPlan.length) * 100)
    : 0;

  // ---------- Auth screens ----------
  if (authChecking) {
    return <AppSkeleton />;
  }

  if (!student && showAuthScreen) {
    const isRegister = authMode === "register";

    return (
      <main className={`au-page${IS_NATIVE ? " au-native" : ""}`} data-as-theme={settingsTheme}>
        <section className="au-card">
          <button
            type="button"
            className="au-back"
            onClick={() => {
              setShowAuthScreen(false);
              setAuthError("");
              setAuthFocus("");
            }}
          >
            <ChevronLeft size={16} aria-hidden="true" />
            {IS_NATIVE ? "Back" : "Back to home"}
          </button>

          <div className="au-brand">
            <img src={STUDYOS_LOGO_SRC} alt="" />
            <span data-notr>
              Study<b>OS</b>
            </span>
          </div>

          <h1 className="au-title">{isRegister ? "Create your account" : "Welcome back"}</h1>
          <p className="au-sub">
            {isRegister
              ? "Join StudyOS and plan, focus and learn in one place."
              : "Sign in to pick up right where you left off."}
          </p>

          <form className="au-form" onSubmit={handleEmailAuth}>
            {isRegister && (
              <label className="au-field">
                <span className="au-label">Full name</span>
                <span className="au-input">
                  <User size={17} className="au-icon" aria-hidden="true" />
                  <input
                    type="text"
                    name="name"
                    autoComplete="name"
                    value={authName}
                    onChange={(event) => setAuthName(event.target.value)}
                    minLength={2}
                    maxLength={100}
                    required
                    disabled={authLoading}
                    placeholder="Enter your name"
                  />
                </span>
              </label>
            )}

            <label className="au-field">
              <span className="au-label">Email address</span>
              <span className="au-input">
                <Mail size={17} className="au-icon" aria-hidden="true" />
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  value={authEmail}
                  onChange={(event) => {
                    setAuthEmail(event.target.value);
                    if (authError) setAuthError("");
                  }}
                  maxLength={254}
                  required
                  disabled={authLoading}
                  placeholder="you@example.com"
                />
              </span>
            </label>

            <label className="au-field">
              <span className="au-label">Password</span>
              <span className="au-input">
                <Lock size={17} className="au-icon" aria-hidden="true" />
                <input
                  type={showAuthPassword ? "text" : "password"}
                  autoComplete={isRegister ? "new-password" : "current-password"}
                  value={authPassword}
                  onChange={(event) => {
                    setAuthPassword(event.target.value);
                    if (authError) setAuthError("");
                  }}
                  placeholder="Enter your password"
                  minLength={8}
                  required
                />
                <button
                  type="button"
                  className="au-eye"
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => setShowAuthPassword((previous) => !previous)}
                  aria-label={showAuthPassword ? "Hide password" : "Show password"}
                  aria-pressed={showAuthPassword}
                >
                  {showAuthPassword ? (
                    <EyeOff size={18} aria-hidden="true" />
                  ) : (
                    <Eye size={18} aria-hidden="true" />
                  )}
                </button>
              </span>
            </label>

            {!isRegister && (
              <button type="button" className="au-forgot" onClick={() => setForgotOpen(true)} disabled={authLoading}>
                Forgot password?
              </button>
            )}

            <button className="au-submit" type="submit" disabled={authLoading}>
              {authLoading ? "Please wait..." : isRegister ? "Create account" : "Sign in"}
              {authLoading ? (
                <span className="au-spinner" aria-hidden="true" />
              ) : (
                <ArrowRight size={17} aria-hidden="true" />
              )}
            </button>
          </form>

          {!netOnline && (() => {
            const saved = offlineAccounts();
            const googleSaved = saved.filter((account) => account.viaGoogle);
            return (
              <div className="au-offline" role="status">
                <p>
                  {saved.length
                    ? "No internet. Sign in with your saved email and password to see your data."
                    : "No internet. Offline sign-in works after you have signed in once on this device."}
                </p>
                {googleSaved.map((account) => (
                  <button
                    type="button"
                    key={account.email}
                    className="au-offline-continue"
                    onClick={() => continueOffline(account.email)}
                  >
                    Continue offline as {account.name}
                  </button>
                ))}
                {saved.length > 0 && (
                  <button
                    type="button"
                    className="au-offline-forget"
                    onClick={() => {
                      forgetOfflineAccounts();
                      setOfflineTick((tick) => tick + 1);
                      setAuthError("");
                    }}
                  >
                    Forget saved accounts on this device
                  </button>
                )}
              </div>
            );
          })()}

          <div className="au-divider">
            <span>or continue with</span>
          </div>

          <div className="au-google">
            {Capacitor.getPlatform() === "android" ? (
              <button
                type="button"
                className={`au-google-btn${googleStage ? " busy" : ""}`}
                onClick={handleNativeGoogleSignIn}
                disabled={authLoading || Boolean(googleStage)}
                aria-busy={Boolean(googleStage)}
              >
                {googleStage ? (
                  <>
                    <span className="au-spinner" aria-hidden="true" />
                    <span className="au-gtext" role="status">{googleStage === "auth" ? "Signing you in..." : "Opening Google..."}</span>
                  </>
                ) : (
                  <>
                <svg viewBox="0 0 48 48" width="19" height="19" aria-hidden="true">
                  <path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.6 17.7 9.5 24 9.5z" />
                  <path fill="#4285F4" d="M46.5 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.7c-.6 3-2.3 5.5-4.8 7.2l7.5 5.8c4.4-4.1 7.1-10.1 7.1-17.5z" />
                  <path fill="#FBBC05" d="M10.5 28.7c-.5-1.5-.8-3-.8-4.7s.3-3.2.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" />
                  <path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.5-5.8c-2.1 1.4-4.8 2.3-8.4 2.3-6.3 0-11.6-4.1-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" />
                </svg>
                Continue with Google
                  </>
                )}
              </button>
            ) : (
              <GoogleLogin
                onSuccess={handleGoogleSuccess}
                onError={() => {
                  setAuthError("Google sign-in failed. Please try again.");
                }}
                text="continue_with"
                theme={settingsTheme === "dark" ? "filled_black" : "outline"}
                size="large"
                shape="rectangular"
              />
            )}
          </div>

          {authLoading && !googleStage && (
            <p className="au-status" role="status">
              Authenticating securely...
            </p>
          )}

          {authError && (
            <p className="au-error" role="alert">
              {authError}
            </p>
          )}

          <p className="au-switch">
            {isRegister ? "Already have an account? " : "New to StudyOS? "}
            <button
              type="button"
              disabled={authLoading}
              onClick={() => {
                setAuthMode(isRegister ? "login" : "register");
                setAuthError("");
              }}
            >
              {isRegister ? "Sign in" : "Register for free"}
            </button>
          </p>
        </section>
        {forgotOpen && (
          <ForgotPasswordModal initialEmail={authEmail} onClose={() => setForgotOpen(false)} />
        )}
        <OfflineBanner />
      </main>
    );
  }

  // ---------- Public landing page for visitors ----------
  if (!student) {
    return (
      <>
      <OfflineBanner />
      {Capacitor.isNativePlatform() ? (
        newUserFlowOpen ? (
          <NewUserFlow
            onBack={() => setNewUserFlowOpen(false)}
            register={registerForFlow}
            google={googleForFlow}
            invite={inviteForFlow}
            contacts={findContactsForFlow}
            sendRequest={sendRequestForFlow}
            onFinish={finishNewUserFlow}
            onIntroDone={reportIntro}
            guest={startGuest}
          />
        ) : (
        <Onboarding
          onLogin={() => {
            setAuthMode("login");
            setShowAuthScreen(true);
          }}
          onRegister={() => {
            setAuthMode("register");
            setShowAuthScreen(true);
          }}
          onGetStarted={() => setNewUserFlowOpen(true)}
        />
        )
      ) : (
        <Suspense fallback={null}>
        <PublicLanding
          theme={settingsTheme}
          onThemeChange={setSettingsTheme}
          onLogin={() => {
            setAuthMode("login");
            setShowAuthScreen(true);
          }}
          onRegister={() => {
            setAuthMode("register");
            setShowAuthScreen(true);
          }}
        />
        </Suspense>
      )}
      </>
    );
  }

  // ---------- Native app: data + actions for the design screens ----------
  const designName = (student?.displayName || student?.name || "").trim();
  const designData = IS_NATIVE ? (() => {
    const nameParts = designName.split(/\s+/).filter(Boolean);
    const ex = upcomingExams[0] || null;
    let ready = 0;
    if (ex) {
      const same = tasks.filter((t) => (t.subject || "").trim().toLowerCase() === ex.subject.trim().toLowerCase());
      ready = same.length ? Math.round((same.filter((t) => t.completed).length / same.length) * 100) : 0;
    }
    const joined = student?.createdAt ? new Date(student.createdAt).getFullYear() : new Date().getFullYear();
    return {
      dark: settingsTheme === "dark",
      online: netOnline,
      pending: netPending,
      syncing: netSyncing,
      loading: Boolean(authToken) && !firstLoadDoneRef.current,
      theme: settingsTheme,
      palette: activePalette,
      showcase: typeof accountPrefs.showcase === "string" ? accountPrefs.showcase : "",
      pfIcon: accountPrefs.pfIcon === "m" || accountPrefs.pfIcon === "f" ? accountPrefs.pfIcon : "",
      avatar: typeof accountPrefs.avatar === "string" ? accountPrefs.avatar : useCache ? PCACHE.avatar || "" : "",
      // The small sticker next to your picture (see design/status.js).
      status: typeof accountPrefs.status === "string" ? accountPrefs.status : "",
      picture: typeof student?.picture === "string" && student.picture ? student.picture : useCache ? PCACHE.picture || "" : "",
      inviteUrl: INVITE_URL,
      supportEmail: (import.meta.env.VITE_SUPPORT_EMAIL || "").trim(),
      guest: Boolean(student?.guest),
      first: nameParts[0] || "",
      last: nameParts.slice(1).join(" "),
      fullName: designName,
      email: student?.email || "",
      username: student?.username || (student?.email ? student.email.split("@")[0] : ""),
      joinedYear: Number.isFinite(joined) ? joined : new Date().getFullYear(),
      score: Math.round(todayFocusMinutes),
      streak: stillLoading && useCache ? PCACHE.streak || 0 : studyStreak,
      // Did the student do something that counts (a finished task or a focus session) today? undefined while loading.
      streakToday: stillLoading ? undefined : sessionDateKeys.has(todayKey),
      dayKey: dayStamp,
      streakPop,
      streakDays: Array.from(sessionDateKeys).sort().slice(-800),
      // True while older focus sessions can still be loaded (the streak calendar asks for them when you go back a month).
      streakMore: focusSessionsHasMore,
      bestStreak,
      gems: gemsServer ?? (useCache ? PCACHE.gems || 0 : 0),
      shop: shopServer,
      shopStatus: shopStatus.state,
      shopCode: shopStatus.code,
      repair: repairDate,
      goalMin: dailyGoalMinutes,
      planGoalMin: (userProfile && userProfile.goalMin) || 0,
      goalManual: (() => { try { return localStorage.getItem("studyos_goal_manual") === "1"; } catch { return false; } })(),
      last14Min: focusSessions.reduce((n, s) => { const at = new Date(s.completedAt).getTime(); return Number.isFinite(at) && Date.now() - at < 14 * 86400000 ? n + (Number(s.durationMinutes) || 0) : n; }, 0),
      wkMask: (() => { try { const m = localStorage.getItem("studyos_wk_mask"); if (m && /^[01]{7}$/.test(m)) return m; } catch { /* ignore */ } return /^[01]{7}$/.test(String(accountPrefs.wkMask || "")) ? accountPrefs.wkMask : ""; })(),
      weekCal: (() => {
        const now = new Date();
        const mon0 = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7)).getTime();
        const cal = [0, 0, 0, 0, 0, 0, 0];
        const hist = [0, 0, 0, 0];
        focusSessions.forEach((s) => {
          const at = new Date(s.completedAt).getTime();
          if (!Number.isFinite(at)) return;
          const wkIdx = Math.floor((mon0 - new Date(new Date(at).getFullYear(), new Date(at).getMonth(), new Date(at).getDate()).getTime()) / (7 * 864e5));
          const mins = Number(s.durationMinutes) || 0;
          if (at >= mon0) { const di = Math.min(6, Math.floor((at - mon0) / 864e5)); cal[di] += mins; hist[3] += mins; }
          else { const back = Math.ceil((mon0 - at) / (7 * 864e5)); if (back >= 1 && back <= 3) hist[3 - back] += mins; }
          void wkIdx;
        });
        return { cal, hist };
      })(),
      sessionTimes: focusSessions.map((s) => s.completedAt).filter(Boolean).sort().reverse().slice(0, 40),
      examsOn: (() => { try { const o = localStorage.getItem("studyos_exams_override"); if (o === "1") return true; if (o === "0") return false; } catch { /* ignore */ } if (accountPrefs.examsOn === true) return true; if (accountPrefs.examsOn === false) return false; return userProfile ? userProfile.examsOn !== false : (accountPrefs.profMode ? accountPrefs.profMode === "exam" : true); })(),
      grades: (gradeTracker?.grades || []).slice(0, 200).map((g) => ({ subject: g.subject, percent: g.percent, date: g.date })),
      todayMin: todayFocusMinutes,
      profile: userProfile || (accountPrefs.profMode ? { mode: accountPrefs.profMode, studyDays: Number(accountPrefs.profDays) || 7, examsOn: accountPrefs.profMode === "exam", why: accountPrefs.profWhy || "", goalMin: dailyGoalMinutes, subjects: [], wants: String(accountPrefs.profWant || "").split(", ").filter(Boolean), bestTime: accountPrefs.profBest || "", customTime: accountPrefs.profCustom || "", horizonDays: Number(accountPrefs.profHorizon) || 0, name: "" } : null),
      exam: ex ? { subject: ex.subject, days: ex.countdown.days, ready, dateLabel: new Date(`${ex.date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }) } : null,
      // Exam Mode Pro: every upcoming exam with its daily study target.
      // Target = the minutes of the subject's open tasks spread over the days left (today counts), rounded up to 5 min, between 20 and 180 min a day.
      exams: upcomingExams.map((x) => {
        const key = x.subject.trim().toLowerCase();
        const same = tasks.filter((t) => (t.subject || "").trim().toLowerCase() === key);
        const open = same.filter((t) => !t.completed);
        const openMin = open.reduce((n, t) => n + (parseInt(t.time, 10) || 25), 0);
        const daysLeft = x.countdown.days + 1;
        const target = Math.min(180, Math.max(20, Math.ceil(openMin / daysLeft / 5) * 5));
        const today = focusSessions.reduce((n, s) => {
          const at = new Date(s.completedAt);
          if (Number.isNaN(at.getTime()) || getLocalDateKey(at) !== todayKey) return n;
          return (s.subject || "").trim().toLowerCase() === key ? n + (Number(s.durationMinutes) || 0) : n;
        }, 0);
        return {
          subject: x.subject,
          days: x.countdown.days,
          dateLabel: new Date(`${x.date}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }),
          ready: same.length ? Math.round((same.filter((t) => t.completed).length / same.length) * 100) : 0,
          openTasks: open.length,
          openMin,
          target,
          today: Math.round(today),
        };
      }),
      subjects: subjects.map((x) => x.name),
      subjectCount: subjects.length,
      sessionsCount: focusSessions.length,
      // Times of the latest finished focus sessions (for the Early Bird and Night Owl chests).
      sessionTimes: focusSessions.slice(0, 40).map((x) => x.completedAt).filter(Boolean),
      flashcardCount: Array.isArray(flashcards?.cards) ? flashcards.cards.length : 0,
      cardsDue: Array.isArray(flashcards?.cards) ? flashcards.cards.filter((c) => !c.dueAt || new Date(c.dueAt).getTime() <= Date.now()).length : 0,
      gradeCount: Array.isArray(gradeTracker?.grades) ? gradeTracker.grades.length : 0,
      tasksDone: tasks.filter((t) => t.completed).length,
      hours: Math.round(totalFocusMinutes / 60),
      tasks: tasks.map((t) => {
        const days = t.dueDate ? daysUntil(t.dueDate) : null;
        let when = "today";
        if (days !== null) when = days < 0 && !t.completed ? "overdue" : days <= 0 ? "today" : days <= 7 ? "week" : "later";
        return {
          id: t.id,
          title: t.title,
          subject: t.subject,
          meta: `${t.time}${t.dueDate ? ` · ${describeDue(t.dueDate, t.completed)?.label || ""}` : ""}`,
          done: t.completed,
          when,
          priority: t.priority || "medium",
          dueDate: t.dueDate ? String(t.dueDate).slice(0, 10) : "",
          minutes: Number.parseInt(String(t.time || ""), 10) || 0,
          notes: t.notes || "",
          createdAt: t.createdAt || "",
          completedAt: t.completedAt || "",
          dueTime: t.dueTime || "",
          reminder: t.reminder || "none",
          repeat: t.repeat || "none",
        };
      }),
      tasksState: tasksLoading && tasks.length === 0 ? "loading" : tasksError && tasks.length === 0 ? "error" : "ready",
      tasksError: tasksError || "",
      // Focus Room minutes per day and subject for the last 60 days (used by the Tasks statistics).
      focusLog: (() => {
        const keyOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const since = Date.now() - 60 * 864e5;
        const map = new Map();
        focusSessions.forEach((x) => {
          const at = new Date(x.completedAt);
          const dur = Number(x.durationMinutes);
          if (Number.isNaN(at.getTime()) || at.getTime() < since || !(dur > 0)) return;
          const k = `${keyOf(at)}|${x.subject || ""}`;
          map.set(k, (map.get(k) || 0) + dur);
        });
        return [...map.entries()].map(([k, m]) => { const i = k.indexOf("|"); return { d: k.slice(0, i), s: k.slice(i + 1), m: Math.round(m) }; });
      })(),
      archived: archivedTasks.map((t) => ({
        id: t.id,
        title: t.title,
        subject: t.subject,
        done: t.completed,
        priority: t.priority || "medium",
        dueDate: t.dueDate ? String(t.dueDate).slice(0, 10) : "",
        minutes: Number.parseInt(String(t.time || ""), 10) || 0,
        completedAt: t.completedAt || "",
        archivedAt: t.archivedAt || "",
      })),
      archiveState,
      friends: (social?.friends || []).map((u) => ({ id: u.id, name: u.name, gems: u.gems || 0, picture: u.picture || "", streak: u.streak || 0, today: typeof u.today === "boolean" ? u.today : undefined, avatar: typeof u.avatar === "string" ? u.avatar : "", status: typeof u.status === "string" ? u.status : "" })),
      incoming: (social?.incoming || []).map((u) => ({ id: u.id, name: u.name, picture: u.picture || "", avatar: typeof u.avatar === "string" ? u.avatar : "" })),
      // People you asked to follow who have not accepted yet (they count in Following, not in Followers).
      outgoing: (social?.outgoing || []).map((u) => u.id),
      prefs: accountPrefs,
      plans: weeklyPlan.slice(0, 100).map((x) => ({ id: x.id, title: x.title, subject: x.subject, day: x.day, done: x.completed })),
      notes: subjectNotes.slice(0, 200).map((n) => ({ id: n.id, title: n.title || "Untitled", subject: n.subject || "" })),
      notesCount: subjectNotes.length,
      subjectProgress: subjects
        .map((x) => {
          const same = tasks.filter((t) => (t.subject || "").trim().toLowerCase() === x.name.trim().toLowerCase());
          const key = x.name.trim().toLowerCase();
          const min = focusSessions.reduce((n, f) => ((f.subject || "").trim().toLowerCase() === key ? n + (Number(f.durationMinutes) || 0) : n), 0);
          const done = same.filter((t) => t.completed).length;
          return { name: x.name, pct: same.length ? Math.round((done / same.length) * 100) : 0, done, total: same.length, min: Math.round(min), custom: Boolean(x.custom) };
        })
        .sort((a, b) => b.pct - a.pct),
      week: (() => {
        const now = new Date();
        const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const today0 = dayStart(now);
        const bars = [0, 0, 0, 0, 0, 0, 0];
        const labels = [];
        for (let i = 6; i >= 0; i -= 1) labels.push("SMTWTFS"[new Date(today0 - i * 864e5).getDay()]);
        const bySubject = {};
        let prev = 0;
        let sessions = 0;
        focusSessions.forEach((x) => {
          const at = new Date(x.completedAt).getTime();
          if (!Number.isFinite(at)) return;
          const idx = 6 - Math.floor((today0 - dayStart(new Date(at))) / 864e5);
          if (idx >= 0 && idx <= 6) {
            bars[idx] += x.durationMinutes || 0;
            sessions += 1;
            if (x.subject) bySubject[x.subject] = (bySubject[x.subject] || 0) + (x.durationMinutes || 0);
          } else if (idx >= -7 && idx < 0) prev += x.durationMinutes || 0;
        });
        const minutes = bars.reduce((n, m) => n + m, 0);
        const best = Object.entries(bySubject).sort((a, b) => b[1] - a[1])[0];
        const from = new Date(today0 - 6 * 864e5);
        const fmt = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
        const tasksDone = tasks.filter((t) => t.completed && t.completedAt && new Date(t.completedAt).getTime() >= from.getTime()).length;
        return {
          range: `${fmt(from)} – ${fmt(now)}`,
          minutes,
          bars,
          labels,
          sessions,
          best: best ? best[0] : "",
          tasks: tasksDone,
          change: prev > 0 ? Math.round(((minutes - prev) / prev) * 100) : null,
        };
      })(),
      // Weekly Report Plus: best study hour, this week's subject breakdown and the last six months.
      weekPlus: (() => {
        const now = new Date();
        const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
        const today0 = dayStart(now);
        const hours = new Array(24).fill(0);
        const bySubject = {};
        const byMonth = {};
        let counted = 0;
        let oldest = Infinity;
        focusSessions.forEach((x) => {
          const end = new Date(x.completedAt).getTime();
          const dur = Number(x.durationMinutes);
          if (!Number.isFinite(end) || !(dur > 0)) return;
          counted += 1;
          if (end < oldest) oldest = end;
          // Spread the session's minutes over the clock hours it covered.
          let at = end - dur * 60000;
          while (at < end) {
            const next = new Date(at);
            next.setMinutes(60, 0, 0);
            const stop = Math.min(end, next.getTime());
            if (stop <= at) break;
            hours[new Date(at).getHours()] += (stop - at) / 60000;
            at = stop;
          }
          const d = new Date(end);
          const mKey = d.getFullYear() * 12 + d.getMonth();
          byMonth[mKey] = (byMonth[mKey] || 0) + dur;
          // Same seven days as the Weekly report above.
          const idx = 6 - Math.floor((today0 - dayStart(d)) / 864e5);
          if (idx >= 0 && idx <= 6) {
            const name = (x.subject || "").trim() || "No subject";
            bySubject[name] = (bySubject[name] || 0) + dur;
          }
        });
        let bestHour = -1;
        hours.forEach((m, h) => { if (m > 0 && (bestHour < 0 || m > hours[bestHour])) bestHour = h; });
        const rows = Object.entries(bySubject).sort((a, b) => b[1] - a[1]);
        const weekTotal = rows.reduce((n, r) => n + r[1], 0);
        let subjects = rows.slice(0, 5).map(([name, minutes]) => ({ name, minutes, pct: Math.round((minutes / weekTotal) * 100) }));
        if (rows.length > 5) {
          const rest = rows.slice(5).reduce((n, r) => n + r[1], 0);
          subjects = [...subjects.slice(0, 4), { name: "Other", minutes: subjects[4].minutes + rest, pct: 0 }];
          subjects[4].pct = Math.round((subjects[4].minutes / weekTotal) * 100);
        }
        // Only history that was fully loaded is shown: when older sessions are still on the server,
        // the month of the oldest loaded session (and anything before it) may be incomplete.
        const nowKey = now.getFullYear() * 12 + now.getMonth();
        const oldestKey = oldest === Infinity ? nowKey : new Date(oldest).getFullYear() * 12 + new Date(oldest).getMonth();
        const firstKey = focusSessionsHasMore ? oldestKey + 1 : oldestKey;
        const months = [];
        for (let k = Math.max(nowKey - 5, firstKey); k <= nowKey; k += 1) {
          months.push({
            label: new Date(Math.floor(k / 12), k % 12, 1).toLocaleDateString("en-US", { month: "short" }),
            minutes: Math.round(byMonth[k] || 0),
            current: k === nowKey,
          });
        }
        return {
          sessions: counted,
          bestHour,
          hours: hours.map((m) => Math.round(m)),
          subjects,
          weekTotal,
          months,
        };
      })(),
    };
  })() : null;

  notesLive.current = subjectNotes;
  const designActions = IS_NATIVE ? {
    shopBuy,
    shopGift,
    giftLoad,
    giftInvite,
    giftRespond,
    giftSend,
    giftClaim,
    feedLoad,
    feedLike,
    feedComments,
    feedComment,
    feedCommentDel,
    feedActivity,
    feedSeen,
    notifyFeed: notifyFeedActivity,
    pushTest,
    avatarUpload,
    feedPrefs,
    feedPrefsSave,
    chestOpen,
    chestApi,
    rewardChestOpen,
    intelApi,
    wordApi,
    // Games from the student's own flashcards and notes (practice rounds, see design/engine.js).
    cardsGet: () => (fcLive.current?.cards || []).map((c) => ({ id: c.id, front: c.front, back: c.back, subject: c.subject || "", reps: c.reps || 0, lapses: c.lapses || 0, dueAt: c.dueAt || "", createdAt: c.createdAt || "" })),
    noteCardsGet: () => {
      const out = [];
      for (const n of notesLive.current || []) {
        let list = [];
        try { list = generateCardsFromNote(n); } catch { list = []; }
        for (const c of list) out.push({ id: "", front: c.front, back: c.back, subject: n.subject && n.subject !== "Personal" ? n.subject : "", noteId: String(n.id || ""), reps: 0, lapses: 0, dueAt: "" });
        if (out.length > 600) break;
      }
      return out;
    },
    // "Save your streak" countdown settings: { streakLive, streakLead (4, 3 or 2 hours left), lastHour }
    remGet: () => {
      const p = remLive.current || {};
      return { streakLive: p.streakLive !== false, streakLead: streakLeadOf(p), lastHour: p.lastHour !== false };
    },
    // Changes them. Switching something ON first makes sure Android allows notifications; if not, nothing changes and the answer says why.
    remSet: async (patch) => {
      const clean = {};
      if (patch && typeof patch.streakLive === "boolean") clean.streakLive = patch.streakLive;
      if (patch && typeof patch.lastHour === "boolean") clean.lastHour = patch.lastHour;
      if (patch && [4, 3, 2].includes(Number(patch.streakLead))) clean.streakLead = Number(patch.streakLead);
      if (!Object.keys(clean).length) return { ok: false, message: "" };
      if (clean.streakLive === true || clean.lastHour === true) {
        try {
          const res = await requestReminderPermission();
          if (res && res.state && res.state !== "granted") return { ok: false, message: res.message || "Allow notifications for StudyOS first." };
        } catch { /* the app still saves the choice below */ }
      }
      remLive.current = { ...remLive.current, ...clean };       // the page redraws at once, before React has rendered
      setReminderPrefs((cur) => ({ ...cur, ...clean }));
      return { ok: true };
    },
    // Notifications settings (every page under Notifications). nfGet: the current choices plus what smart scheduling worked out. nfSet: change some.
    nfGet: () => {
      const n = nfLive.current, rp = remLive.current || {}, sm = smartLive.current;
      return { ...n, practice_p: rp.daily ? 1 : 0, smartWeekday: sm.weekday, smartWeekend: sm.weekend, smartConf: sm.conf, smartN: sm.n, calGranted: !!calLive.current.granted, calName: calLive.current.calendar || "", calAdded: calLive.current.added || 0 };
    },
    nfSet: async (patch) => {
      const c = cleanNf(patch);
      if (!Object.keys(c).length) return { ok: false, message: "" };
      if (c.practice_p === 1) {
        try {
          const res = await requestReminderPermission();
          if (res && res.state && res.state !== "granted") return { ok: false, message: res.message || "Allow notifications for StudyOS first." };
        } catch { /* saved below anyway */ }
      }
      if (c.cal === 1) {
        const got = await calendarRequest();
        if (got.unsupported) return { ok: false, message: "Calendar needs the phone app." };
        if (!got.granted) return { ok: false, blocked: !!got.blocked, message: got.blocked ? "Calendar access is blocked. Allow it in the phone settings." : "Calendar access was not allowed." };
        try { localStorage.removeItem("studyos.cal.sig"); } catch { /* ignore */ }   // write the calendar again
      }
      if (c.cal === 0) { calendarClear(); try { localStorage.removeItem("studyos.cal.sig"); } catch { /* ignore */ } setCalInfo((x) => ({ ...x, calendar: "", added: 0 })); }
      const next = { ...nfLive.current, ...c };
      nfLive.current = next;
      setNf(next);
      try { localStorage.setItem("studyos.nf.v1", JSON.stringify(next)); } catch { /* ignore */ }
      if ("practice_p" in c) { remLive.current = { ...remLive.current, daily: !!c.practice_p }; setReminderPrefs((cur) => ({ ...cur, daily: !!c.practice_p })); }
      let saved = !!student?.guest;
      if (!student?.guest) { const r = await nativeApi("/api/notifications/prefs", "PUT", c); saved = !!r.ok; }
      return { ok: true, saved };
    },
    // "Send a test": one on the phone itself and one through the server, and what happened.
    nfTest: async () => {
      const local = await sendTestReminder();
      let server = null;
      if (!student?.guest) { const r = await nativeApi("/api/push/test", "POST"); server = r.ok ? r.data : null; }
      if (!local.ok) return { ok: false, message: local.message || "The phone could not show a notification." };
      if (server && server.live === false) return { ok: true, message: "Shown on this phone. The server push is not set up yet." };
      if (server && server.sent > 0) return { ok: true, message: "Sent. You should get two: one from this phone and one from the server." };
      return { ok: true, message: "Shown on this phone." };
    },
    nfAppSettings: () => openAppSettings(),
    // Save the cards made from notes as real flashcards (the same cards the Flashcards page makes). Cards that already exist are skipped.
    cardsSave: async (list) => {
      const fc = fcLive.current;
      if (!fc || !Array.isArray(list)) return { ok: false, saved: 0, message: "" };
      const have = new Set((fc.cards || []).map((c) => String(c.front || "").trim().toLowerCase()));
      const out = [];
      for (const c of list) {
        const front = String(c.front || "").trim().slice(0, 400), back = String(c.back || "").trim().slice(0, 1000);
        const key = front.toLowerCase();
        if (front.length < 2 || back.length < 2 || have.has(key) || savedFronts.current.has(key)) continue;
        have.add(key);
        out.push({ front, back, subject: String(c.subject || "").slice(0, 100), noteId: String(c.noteId || "").slice(0, 40) });
        if (out.length >= 200) break;
      }
      if (!out.length) return { ok: true, saved: 0, message: "" };
      try {
        const n = await fc.addMany(out);
        out.forEach((c) => savedFronts.current.add(c.front.toLowerCase()));
        return { ok: true, saved: n || out.length };
      } catch (err) {
        return { ok: false, saved: 0, message: String((err && err.message) || "") };
      }
    },
    cardReview: (id, grade) => { if (id && [0, 1, 2, 3].includes(grade) && fcLive.current) fcLive.current.review(id, grade); },
    leagueLoad,
    achievementsLoad,
    sendCongrats,
    nudge: (ids) => nudgeFriends(ids),
    loadOlderSessions: () => loadMoreFocusSessions(),
    friendProfile,
    removeFriend,
    blockFriend,
    reportFriend,
    shopRefresh: () => { if (authToken && !student?.guest) { loadShop(); } },
    toggleTask: (id, forceDone) => {
      const t = tasks.find((x) => x.id === id);
      if (forceDone && t?.completed) return;
      // The brain learns how long this kind of task really takes this student (real focus minutes on the subject today vs the estimate).
      if (t && !t.completed) {
        try {
          const key = String(t.subject || "").trim().toLowerCase();
          const spent = focusSessions.reduce((n, s) => {
            const at = new Date(s.completedAt);
            if (Number.isNaN(at.getTime()) || getLocalDateKey(at) !== todayKey) return n;
            return String(s.subject || "").trim().toLowerCase() === key ? n + (Number(s.durationMinutes) || 0) : n;
          }, 0);
          learnTask(t.subject, Number.parseInt(String(t.time || ""), 10) || 25, spent);
        } catch { /* learning is a bonus */ }
      }
      toggleTask(id);
    },
    // Daily goal chosen on the Home page (30, 45, 60 ... or any number of minutes).
    setGoal: async (minutes) => {
      const m = Math.round(Number(minutes));
      if (!(m >= 5 && m <= 720)) return false;
      setDailyGoalMinutes(m);
      setGoalDraft(String(m));
      try { localStorage.setItem("studyos-daily-goal-minutes", String(m)); localStorage.setItem("studyos_goal_manual", "1"); } catch { /* ignore */ }
      if (!authToken) return true;
      try {
        const response = await fetch(`${API_BASE_URL}/api/settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ dailyGoalMinutes: m }) });
        if (!response.ok) throw new Error("save failed");
        haptic.confirm();
        return true;
      } catch { setNotice("Saved on this phone. It will sync when you are online."); return true; }
    },
    deleteTask: (id) => deleteTask(id),
    // Moves ONE task to another due date. Only called when the student taps "Move" on a suggestion (the server never moves tasks by itself).
    moveTaskDue: async (id, dueDate) => {
      if (!authToken || !id || !/^\d{4}-\d{2}-\d{2}$/.test(String(dueDate || ""))) return false;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ dueDate }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not move the task.");
        const saved = normalizeTask(data.task);
        setTasks((current) => current.map((x) => (x.id === saved.id ? saved : x)));
        haptic.success();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not move the task.");
        return false;
      }
    },
    // A task the SERVER just changed or created for a confirmed suggestion (see /api/intelligence/actions/execute): put it into the list on screen.
    applyServerTask: (raw) => {
      try {
        const saved = normalizeTask(raw);
        setTasks((current) => (current.some((x) => x.id === saved.id) ? current.map((x) => (x.id === saved.id ? saved : x)) : [saved, ...current]));
      } catch { /* the next refresh shows it */ }
    },
    // Edit a task that already exists (title, subject, priority, due date).
    updateTask: async ({ id, title, subject, priority, dueDate, duration, notes, dueTime, reminder, repeat }) => {
      if (!authToken) { setNotice("Create your profile first to save tasks."); return false; }
      if (reminder && reminder !== "none") requestReminderPermission().catch(() => {});
      const cleanTitle = String(title || "").trim().slice(0, 120);
      if (!id || !cleanTitle) return false;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({
            title: cleanTitle,
            subject: subject || "Personal",
            priority: PRIORITIES.includes(priority) ? priority : "medium",
            dueDate: dueDate || null,
            ...(Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 720 ? { duration: Number(duration) } : {}),
            ...(typeof notes === "string" ? { notes: notes.slice(0, 500) } : {}),
            ...(dueDate ? { dueTime: dueTime || "", reminder: reminder || "none", repeat: repeat || "none" } : {}),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not update the task.");
        const saved = normalizeTask(data.task);
        setTasks((current) => current.map((x) => (x.id === saved.id ? saved : x)));
        haptic.success();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not update the task.");
        return false;
      }
    },
    // Undo a deleted task: bring back the same task (same id, same history) from the server.
    restoreTask: async (task) => {
      if (!task?.id || !authToken) return false;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(task.id)}/restore`, {
          method: "POST",
          headers: { Authorization: `Bearer ${authToken}` },
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not restore the task.");
        const saved = normalizeTask(data.task);
        setTasks((current) => [saved, ...current.filter((x) => x.id !== saved.id)]);
        setDeletedTasks((current) => current.filter((x) => x.id !== saved.id));
        haptic.undo();
        setNotice("");
        return true;
      } catch {
        // Fallback: create it again with the same details.
        try { await designActions.undoDelete(task); return true; } catch { return false; }
      }
    },
    // Remove a subject you added yourself (only subjects with no tasks). Undo puts it back.
    removeSubject: async (name) => {
      const key = String(name || "").trim().toLowerCase();
      const list = Array.isArray(accountPrefs.subjects) ? accountPrefs.subjects : [];
      const removed = list.find((x) => String(x?.name || "").trim().toLowerCase() === key);
      if (!removed) return null;
      const next = list.filter((x) => x !== removed);
      await designActions.savePref("subjects", next);
      haptic.warning();
      return { name: removed.name, color: removed.color || "" };
    },
    restoreSubject: async (item) => {
      if (!item?.name) return false;
      const list = Array.isArray(accountPrefs.subjects) ? accountPrefs.subjects : [];
      if (list.some((x) => String(x?.name || "").trim().toLowerCase() === item.name.trim().toLowerCase())) return true;
      await designActions.savePref("subjects", [...list, { name: item.name, color: item.color || "" }]);
      haptic.undo();
      return true;
    },
    undoDelete: async (task) => {
      const old = deletedTasks.find((x) => x.id === task?.id) || tasks.find((x) => x.id === task?.id) || task;
      if (!old || !authToken) return;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({
            title: old.title,
            subject: old.subject || "Personal",
            duration: parseInt(old.time, 10) || 25,
            priority: old.priority || "medium",
            ...(old.dueDate ? { dueDate: old.dueDate, dueTime: old.dueTime || "", reminder: old.reminder || "none", repeat: old.repeat || "none" } : {}),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not restore the task.");
        setTasks((current) => [normalizeTask(data.task), ...current]);
        setDeletedTasks((current) => current.filter((x) => x.id !== old.id));
        setNotice("");
      } catch (error) {
        setNotice(error.message || "Could not restore the task.");
      }
    },
    retryTasks: () => retryDataLoads(),
    // Score on LinkedIn: the Study Score, the public link switch, and opening a web page.
    scoreGet: async () => {
      if (!authToken) return { ok: false, message: "Sign in first." };
      const { ok, data, status } = await nativeApi(`/api/score?tz=${new Date().getTimezoneOffset()}`, "GET", null, authToken);
      if (ok) return { ok: true, data };
      return { ok: false, message: status === 0 ? "No connection. Try again." : status === 404 ? "Score is not on your server yet. Deploy the latest backend." : (data.message || data.error || "Could not load your score.") };
    },
    scoreShare: async (on, rotate) => {
      if (!authToken) return { ok: false, message: "Sign in first." };
      const { ok, data, status } = await nativeApi("/api/score/share", "PUT", { on: !!on, ...(rotate ? { rotate: true } : {}) }, authToken);
      if (ok) return { ok: true, share: data.share };
      return { ok: false, message: status === 0 ? "No connection. Try again." : (data.message || data.error || "Could not change the public link.") };
    },
    scoreUrl: (id) => `${API_BASE_URL || window.location.origin}/score/${encodeURIComponent(id)}`,
    openLink: (url) => { if (!/^https:\/\//i.test(String(url))) return; if (!window.open(url, "_blank", "noopener")) window.location.href = url; },
    // Archive: hide a task without deleting it. Restore brings it back. Permanent delete only works on archived tasks.
    loadArchive: async () => {
      if (!authToken) return false;
      setArchiveState("loading");
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks?archived=1`, { headers: { Authorization: `Bearer ${authToken}` } });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Could not load the archive.");
        setArchivedTasks(Array.isArray(data.tasks) ? data.tasks.map(normalizeTask) : []);
        setArchiveState("ready");
        return true;
      } catch (error) {
        setArchiveState("error");
        return false;
      }
    },
    archiveTask: async (id) => {
      if (!authToken || !id) return false;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ archived: true }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not archive the task.");
        const saved = normalizeTask(data.task);
        setTasks((current) => current.filter((x) => x.id !== saved.id));
        setArchivedTasks((current) => [saved, ...current.filter((x) => x.id !== saved.id)]);
        haptic.success();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not archive the task.");
        return false;
      }
    },
    unarchiveTask: async (id) => {
      if (!authToken || !id) return false;
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ archived: false }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not restore the task.");
        const saved = normalizeTask(data.task);
        setArchivedTasks((current) => current.filter((x) => x.id !== saved.id));
        setTasks((current) => [saved, ...current.filter((x) => x.id !== saved.id)]);
        haptic.undo();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not restore the task.");
        return false;
      }
    },
    deleteArchived: async (ids) => {
      if (!authToken || !Array.isArray(ids) || !ids.length) return false;
      const gone = [];
      for (const id of ids) {
        try {
          const response = await fetch(`${API_BASE_URL}/api/tasks/${encodeURIComponent(id)}?permanent=1`, { method: "DELETE", headers: { Authorization: `Bearer ${authToken}` } });
          if (response.ok) gone.push(id);
        } catch { /* keep the rest */ }
      }
      setArchivedTasks((current) => current.filter((x) => !gone.includes(x.id)));
      return gone.length === ids.length;
    },
    addTask: async ({ title, subject, priority, dueDate, duration, notes, dueTime, reminder, repeat }) => {
      if (!authToken) { setNotice("Create your profile first to save tasks."); return false; }
      if (reminder && reminder !== "none") requestReminderPermission().catch(() => {});
      try {
        const response = await fetch(`${API_BASE_URL}/api/tasks`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({
            title: String(title || "").trim().slice(0, 120),
            subject: subject || "Personal",
            duration: Number.isInteger(Number(duration)) && Number(duration) >= 1 && Number(duration) <= 720 ? Number(duration) : 25,
            priority: PRIORITIES.includes(priority) ? priority : "medium",
            ...(dueDate ? { dueDate } : {}),
            ...(typeof notes === "string" && notes.trim() ? { notes: notes.trim().slice(0, 500) } : {}),
            ...(dueDate ? { dueTime: dueTime || "", reminder: reminder || "none", repeat: repeat || "none" } : {}),
          }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not add the task.");
        setTasks((current) => [normalizeTask(data.task), ...current]);
        haptic.add();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not add the task.");
        return false;
      }
    },
    addNote: async ({ title, subject, content }) => {
      if (!authToken) { setNotice("Create your profile first to save notes."); return false; }
      try {
        const response = await fetch(`${API_BASE_URL}/api/notes`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ title: String(title || "").trim().slice(0, 120), subject: subject || "Personal", content: String(content || "").slice(0, 20000), tags: [] }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.note) throw new Error(data.message || "Could not save your note.");
        setSubjectNotes((current) => [normalizeNote(data.note), ...current]);
        haptic.note();
        return true;
      } catch (error) {
        setNotice(error.message || "Could not save your note.");
        return false;
      }
    },
    setWeekTarget: (mask, minutes) => {
      if (!/^[01]{7}$/.test(String(mask)) || !String(mask).includes("1")) return false;
      try { localStorage.setItem("studyos_wk_mask", mask); } catch { /* ignore */ }
      setAccountPrefs((cur) => ({ ...cur, wkMask: mask }));
      if (authToken && !student?.guest) {
        fetch(`${API_BASE_URL}/api/settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ prefs: { wkMask: mask } }) }).catch(() => {});
      }
      if (minutes) {
        const m = Math.round(Number(minutes));
        if (m >= 5 && m <= 720) {
          try { localStorage.setItem("studyos-daily-goal-minutes", String(m)); localStorage.setItem("studyos_goal_manual", "1"); } catch { /* ignore */ }
          setDailyGoalMinutes(m); setGoalDraft(String(m));
          if (authToken && !student?.guest) {
            fetch(`${API_BASE_URL}/api/settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ dailyGoalMinutes: m }) }).catch(() => {});
          }
        }
      }
      setReminderPrefs((cur) => ({ ...cur }));
      return true;
    },
    setGoal: (minutes) => {
      const m = Math.round(Number(minutes));
      if (!(m >= 5 && m <= 720)) return false;
      try { localStorage.setItem("studyos-daily-goal-minutes", String(m)); localStorage.setItem("studyos_goal_manual", "1"); } catch { /* ignore */ }
      setDailyGoalMinutes(m);
      setGoalDraft(String(m));
      if (authToken && !student?.guest) {
        fetch(`${API_BASE_URL}/api/settings`, { method: "PUT", headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` }, body: JSON.stringify({ dailyGoalMinutes: m }) }).catch(() => {});
      }
      return true;
    },
    saveProfile: async (name, username, curPw, newPw) => {
      setDisplayNameDraft(name);
      const ok = await saveDisplayName({ preventDefault() {} }, name);
      if (!ok) return false;
      const call = async (path, body) => {
        const r = await fetch(`${API_BASE_URL}/api/auth/${path}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify(body),
        });
        const d = await r.json().catch(() => ({}));
        if (!r.ok) { setNotice(d.error || "Could not save. Try again."); return null; }
        return d;
      };
      if (username && username !== (student?.username || "")) {
        const d = await call("profile", { username, displayName: name });
        if (!d) return false;
        if (d.student) setStudent((s) => (s ? { ...s, ...d.student } : d.student));
      }
      if (newPw) {
        const d = await call("password", { currentPassword: curPw || "", newPassword: newPw });
        if (!d) return false;
      }
      return true;
    },
    signOut: () => handleLogout(),
    invite: () => inviteForFlow(),
    // Find friends pages
    findContacts: () => findContactsForFlow(),
    sendRequest: (id) => sendRequestForFlow(id),
    searchUsers: async (q) => {
      if (!authToken) return { ok: false, results: [] };
      const { ok, data, status } = await nativeApi(`/api/friends/search?q=${encodeURIComponent(String(q || "").slice(0, 40))}`, "GET", null, authToken);
      if (ok) return { ok: true, results: Array.isArray(data.results) ? data.results : [] };
      return { ok: false, results: [], message: status === 0 ? "No connection. Try again." : status === 404 ? "Search is not on your server yet. Deploy the latest backend." : (data.message || data.error || "Could not search right now.") };
    },
    friendSuggestions: async () => {
      if (!authToken) return { ok: false, suggestions: [] };
      const { ok, data, status } = await nativeApi("/api/friends/suggestions", "GET", null, authToken);
      if (ok) return { ok: true, suggestions: Array.isArray(data.suggestions) ? data.suggestions : [] };
      return { ok: false, suggestions: [], message: status === 0 ? "No connection." : status === 404 ? "Suggestions are not on your server yet. Deploy the latest backend." : "Could not load suggestions." };
    },
    streakInvites: async () => {
      if (!authToken) return { ok: false, invited: [], remaining: 0 };
      const { ok, data } = await nativeApi("/api/friends/streak-invites", "GET", null, authToken);
      return ok ? { ok: true, invited: data.invited || [], remaining: Number(data.remaining) || 0, perDay: Number(data.perDay) || 3 } : { ok: false, invited: [], remaining: 0 };
    },
    streakInvite: async (id) => {
      if (!authToken) return { ok: false, message: "Sign in first." };
      const { ok, data, status } = await nativeApi(`/api/friends/${encodeURIComponent(id)}/streak-invite`, "POST", {}, authToken);
      if (ok) { haptic.success(); return { ok: true, remaining: Number(data.remaining) || 0 }; }
      return { ok: false, message: status === 0 ? "No connection. Try again." : status === 404 ? "Streak invites are not on your server yet. Deploy the latest backend." : (data.message || "Could not send the invite.") };
    },
    addFriend: (email) => addFriendByEmail(email),
    respond: (id, accept) => respondToFriend(id, accept),
    open: (key, sub) => { setPrePick(sub || ""); goTab(key); },
    share: async (text) => {
      try { await Share.share({ title: "StudyOS", text, dialogTitle: "Share" }); } catch { /* cancelled */ }
    },
    saveSession: async ({ minutes, subject, taskId }) => {
      if (!authToken) { setNotice("Create your profile first to save sessions."); return; }
      try {
        const response = await fetch(`${API_BASE_URL}/api/focus-sessions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ durationMinutes: minutes, completedAt: new Date().toISOString(), ...(subject ? { subject } : {}), ...(/^[a-f0-9]{24}$/i.test(String(taskId || "")) ? { taskId: String(taskId) } : {}) }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.session) throw new Error(data.message || "Could not save the session.");
        if (Number.isFinite(data.gems)) setGemsServer(data.gems);
        const saved = normalizeFocusSession(data.session);
        setFocusSessions((current) => [saved, ...current.filter((x) => x.id !== saved.id)]);
        widgetTaskDone();
        appIconEvents.focusDone(saved.id);
        setTotalFocusMinutes((current) => current + saved.durationMinutes);
        setTotalFocusSessionCount((current) => current + 1);
        haptic.success();
      } catch (error) {
        setNotice(error.message || "Could not save the session.");
      }
    },
    // Help Center and Feedback are web pages served by the StudyOS backend; they open in the phone's browser,
    // in the same light/dark mode and colour theme as the app, with the email filled in.
    help: (which) => {
      const base = API_BASE_URL || (window.location.protocol.startsWith("http") && !import.meta.env.DEV ? window.location.origin : "http://localhost:5000");
      const q = new URLSearchParams();
      q.set("theme", settingsTheme === "dark" ? "dark" : "light");
      const pal = String(activePalette || "").replace(/^theme_/, "");
      if (pal) q.set("pal", pal);
      const mail = student && !student.guest ? String(student.email || "") : "";
      if (mail) q.set("email", mail);
      const url = `${base}${which === "Feedback" ? "/help/feedback" : "/help"}?${q.toString()}`;
      if (!window.open(url, "_blank", "noopener")) window.location.href = url;
    },
    deleteAccount: async (password) => {
      if (!authToken) return { ok: false, message: "Sign in first." };
      if (!netOnline) return { ok: false, message: "Connect to the internet to delete your account." };
      try {
        const response = await fetchAuth(`${API_BASE_URL}/api/auth/account`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ confirm: "DELETE", password: String(password || "") }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) return { ok: false, message: data.error || data.message || "Could not delete your account." };
        try {
          const rest = JSON.parse(localStorage.getItem("studyos-offline-queue") || "[]").filter((q) => q.uid !== student?.id);
          localStorage.setItem("studyos-offline-queue", JSON.stringify(rest));
        } catch { /* ignore */ }
        forgetOfflineAccounts();
        handleLogout();
        return { ok: true };
      } catch {
        return { ok: false, message: "Could not reach the server. Try again." };
      }
    },
    savePref: async (key, value) => {
      setAccountPrefs((current) => ({ ...current, [key]: value }));
      if (!authToken) return;
      try {
        await fetch(`${API_BASE_URL}/api/settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ prefs: { [key]: value } }),
        });
      } catch { /* kept on this phone; it syncs the next time it is changed */ }
    },
    addSubject: async ({ name, color }) => {
      if (!authToken) { setNotice("Create your profile first to save subjects."); return false; }
      const custom = (Array.isArray(accountPrefs.subjects) ? accountPrefs.subjects : []).map((x) => ({ name: x.name, color: x.color || "" }));
      custom.push({ name: String(name).trim().slice(0, 60), color: color || "" });
      try {
        const response = await fetch(`${API_BASE_URL}/api/settings`, {
          method: "PUT",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ prefs: { subjects: custom } }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data.message || "Could not save the subject.");
        setAccountPrefs((current) => ({ ...current, subjects: custom }));
        return true;
      } catch (error) {
        setNotice(error.message || "Could not save the subject.");
        return false;
      }
    },
    addPlan: async ({ title, subject, day }) => {
      if (!authToken) { setNotice("Create your profile first to use the planner."); return false; }
      try {
        const response = await fetch(`${API_BASE_URL}/api/planner`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${authToken}` },
          body: JSON.stringify({ title: String(title).trim().slice(0, 120), subject, day }),
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok || !data.task) throw new Error(data.message || "Could not save to the planner.");
        const saved = normalizePlannerTask(data.task);
        setWeeklyPlan((current) => [saved, ...current.filter((x) => x.id !== saved.id)]);
        return true;
      } catch (error) {
        setNotice(error.message || "Could not save to the planner.");
        return false;
      }
    },
    timerAlert: scheduleTimerAlert,
    timerCancel: cancelTimerAlert,
    focusLive: (s) => focusLiveNative(s),
    toggleTheme: () => saveSettings({ theme: settingsTheme === "dark" ? "light" : "dark" }),
    setTheme: (mode) => {
      if (mode === "dark" || mode === "light") {
        if (mode !== settingsTheme) saveSettings({ theme: mode });
        // Calm Mauve / Midnight / Light / Dark are the plain looks: drop any paid colour theme.
        if (accountPrefs.palette) designActions.savePref("palette", "");
      }
    },
    // Use a paid colour theme the student has bought (key like "theme_ocean"). Empty text turns it off.
    setPalette: (key, justBought) => {
      const next = typeof key === "string" ? key : "";
      if (next) {
        if (!PAID_PALETTES.includes(next) || (!justBought && !(shopServer?.owned || []).includes(next))) return;
        if (settingsTheme !== "light") saveSettings({ theme: "light" });
      }
      if ((accountPrefs.palette || "") !== next) designActions.savePref("palette", next);
    },
    syncNow: async () => {
      const before = getOfflineInfo();
      try { await flushOfflineQueue(); } catch { /* still offline */ }
      setReloadVersion((v) => v + 1);
      return before.pending;
    },
    storageInfo: () => ({
      ...getOfflineInfo(),
      tasks: tasks.length,
      notes: subjectNotes.length,
      flashcards: Array.isArray(flashcards?.cards) ? flashcards.cards.length : 0,
    }),
    clearSaved: () => clearSavedCopy(),
    exportData: async () => {
      const data = {
        app: "StudyOS",
        exportedAt: new Date().toISOString(),
        student: { name: designName, email: student?.email || "" },
        tasks: tasks.map((t) => ({ title: t.title, subject: t.subject, priority: t.priority, due: t.dueDate || "", done: Boolean(t.completed) })),
        notes: subjectNotes.map((n) => ({ title: n.title, subject: n.subject, content: n.content || n.body || "" })),
        focusMinutesTotal: Math.round(totalFocusMinutes),
        streakDays: studyStreak,
      };
      const text = JSON.stringify(data, null, 2);
      try {
        await Share.share({ title: "My StudyOS data", text, dialogTitle: "Save or send your data" });
        return true;
      } catch (error) {
        if (/cancel/i.test(String(error?.message || error))) return true;
        try { await navigator.clipboard.writeText(text); return "copied"; } catch { return false; }
      }
    },
  } : null;

  // The X / back arrow of the older full pages: return to the page you came from (Home, Tasks ...), not always Study.
  function goBackSection() {
    const to = popSection();
    goTab(to || "study");
  }

  function designTab(key) {
    goTab({ home: "dashboard", tasks: "tasks", focus: "focus", study: "study", profile: "profile" }[key] || "dashboard");
  }

  // ---------- Main app ----------
  return (
    <div className={`study-app${student?.guest ? " guest-mode" : ""}${IS_NATIVE ? " native-tabs" : ""}${IS_NATIVE && ["dashboard", "tasks", "focus", "study", "profile", "settings"].includes(activeSection) ? " design-cover" : ""}`}>
      {student?.guest && !guestFlowOpen && (
        <div className="guest-banner" role="region" aria-label="Create your profile">
          <div className="guest-banner-text">
            <strong>Create your profile first</strong>
            <span>Save your progress, tasks and streak.</span>
          </div>
          <button type="button" className="guest-banner-btn" onClick={() => { haptic.press?.(); setGuestFlowOpen(true); }}>
            Create profile
          </button>
        </div>
      )}
      {guestFlowOpen && (
        <NewUserFlow
          startAt="Create profile"
          onBack={() => setGuestFlowOpen(false)}
          register={registerForFlow}
          google={googleForFlow}
          invite={inviteForFlow}
          contacts={findContactsForFlow}
          sendRequest={sendRequestForFlow}
          onFinish={finishNewUserFlow}
            onIntroDone={reportIntro}
        />
      )}
      {menuOpen && (
        <button
          className="mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMenuOpen(false)}
        />
      )}

      <aside className={`sidebar ${menuOpen ? "sidebar-open" : ""}`}>
        <div className="brand">
  <img
    className="studyos-brand-logo"
    src={STUDYOS_LOGO_SRC}
    alt="StudyOS logo"
  />

  <span data-notr>
    Study<span className="brand-accent">OS</span>
  </span>

          <button
            className="icon-button mobile-close"
            onClick={() => setMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
          </div>

        <div className="workspace-label">WORKSPACE</div>

        <nav className="nav-links">
          <a
            className={`nav-link ${activeSection === "dashboard" ? "active" : ""}`}
            href="#dashboard"
            onClick={() => {
              setActiveSection("dashboard");
              setMenuOpen(false);
            }}
          >
            <LayoutDashboard size={18} />
            <span>Dashboard</span>
          </a>

          <a
            className={`nav-link ${activeSection === "tasks" ? "active" : ""}`}
            href="#tasks"
            onClick={() => {
              setActiveSection("tasks");
              setMenuOpen(false);
            }}
          >
            <CalendarDays size={18} />
            <span>My Tasks</span>
            <span className="nav-count">{remainingCount}</span>
          </a>

          <a
            className={`nav-link ${activeSection === "subjects" ? "active" : ""}`}
            href="#subjects"
            onClick={() => {
              setActiveSection("subjects");
              setMenuOpen(false);
            }}
          >
            <BookOpen size={18} />
            <span>Subjects</span>
          </a>

          <a
            className={`nav-link ${activeSection === "focus" ? "active" : ""}`}
            href="#focus"
            onClick={() => {
              setActiveSection("focus");
              setMenuOpen(false);
            }}
          >
            <Target size={18} />
            <span>Focus Room</span>
          </a>

          <a
            className={`nav-link ${activeSection === "flashcards" ? "active" : ""}`}
            href="#flashcards"
            onClick={() => {
              setActiveSection("flashcards");
              setMenuOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Brain size={18} />
            <span>Flashcards</span>
            {flashcards.dueCount > 0 && <span className="nav-count">{flashcards.dueCount}</span>}
          </a>

          <a
            className={`nav-link ${activeSection === "grades" ? "active" : ""}`}
            href="#grades"
            onClick={() => {
              setActiveSection("grades");
              setMenuOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <ChartNoAxesCombined size={18} />
            <span>Grades</span>
          </a>
        </nav>

        <div className="sidebar-bottom">
          <a
            className={`nav-link ${activeSection === "settings" ? "active" : ""}`}
            href="#settings"
            onClick={() => {
              setActiveSection("settings");
              setMenuOpen(false);
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
          >
            <Settings size={18} />
            <span>Settings</span>
          </a>

          <button
            type="button"
            className="nav-link logout-link"
            onClick={handleLogout}
          >
            <LogOut size={18} />
            <span>Sign Out</span>
          </button>

          <div className="profile">
            <div className="avatar profile-avatar">
              <span className="profile-avatar-initial" aria-hidden="true">
                {(
                  student?.displayName?.trim()?.charAt(0) ||
                  student?.name?.trim()?.charAt(0) ||
                  student?.email?.trim()?.charAt(0) ||
                  "S"
                ).toUpperCase()}
              </span>
              {student?.picture && (
                <img
                  className="profile-avatar-image"
                  src={student.picture}
                  alt={`${student?.name || "Student"} profile`}
                  referrerPolicy="no-referrer"
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
            </div>

            <div className="profile-info">
              <strong title={student?.displayName || student?.name || "Student"}>
                {student?.displayName?.trim() ||
                  student?.name?.trim() ||
                  "Student"}
              </strong>
              <span title={student?.email || "Study workspace"}>
                {student?.email?.trim() || "Study workspace"}
              </span>
            </div>

            <Sparkles size={17} className="profile-sparkle" />
          </div>
        </div>
      </aside>

      <main className={`main-content${activeSection === "settings" || activeSection === "flashcards" || activeSection === "grades" || activeSection === "profile" || activeSection === "notifications" ? " settings-page" : ""}`} id="dashboard">
          <nav className={`mobile-top-nav${menuOpen ? " menu-open" : ""}`} aria-label="Main navigation">
            <a className="mobile-navbar-brand" href="#dashboard" aria-label="StudyOS home">
              <img src={STUDYOS_LOGO_SRC} alt="" />
              <span><span data-notr>Study<span className="brand-accent">OS</span></span></span>
            </a>
            <div className="mobile-navbar-links">
            <a className={`nav-link ${activeSection === "dashboard" ? "active" : ""}`} href="#dashboard" onClick={() => setActiveSection("dashboard")} aria-label="Dashboard" title="Dashboard"><LayoutDashboard size={17} /><span>Dashboard</span></a>
            <a className={`nav-link ${activeSection === "tasks" ? "active" : ""}`} href="#tasks" onClick={() => setActiveSection("tasks")}><CalendarDays size={17} /><span>My Tasks</span><span className="nav-count">{remainingCount}</span></a>
            <a className={`nav-link ${activeSection === "subjects" ? "active" : ""}`} href="#subjects" onClick={() => setActiveSection("subjects")}><BookOpen size={17} /><span>Subjects</span></a>
            <a className={`nav-link ${activeSection === "focus" ? "active" : ""}`} href="#focus" onClick={() => setActiveSection("focus")} aria-label="Focus Room" title="Focus Room"><Target size={17} /><span>Focus Room</span></a>
            <a className={`nav-link ${activeSection === "flashcards" ? "active" : ""}`} href="#flashcards" onClick={() => setActiveSection("flashcards")} aria-label="Flashcards" title="Flashcards"><Brain size={17} /><span>Flashcards</span>{flashcards.dueCount > 0 && <span className="nav-count">{flashcards.dueCount}</span>}</a>
            <a className={`nav-link ${activeSection === "grades" ? "active" : ""}`} href="#grades" onClick={() => setActiveSection("grades")} aria-label="Grades" title="Grades"><ChartNoAxesCombined size={17} /><span>Grades</span></a>
            </div>
          <div className="topbar-actions">
            <div className={`global-search-wrapper${mobileSearchOpen ? " mobile-search-open" : ""}`} style={{ position: "relative" }}>
              <button
                type="button"
                className="mobile-search-toggle"
                aria-label={mobileSearchOpen ? "Close search" : "Open search"}
                aria-expanded={mobileSearchOpen}
                onClick={() => setMobileSearchOpen((current) => !current)}
              >
                {mobileSearchOpen ? <X size={21} /> : <Search size={21} />}
              </button>
              <label className="search-box">
                <Search size={17} aria-hidden="true" />
                <input
                  value={globalSearch}
                  onChange={(event) => {
                    setGlobalSearch(event.target.value);
                    setGlobalSearchOpen(true);
                  }}
                  onFocus={() => setGlobalSearchOpen(true)}
                  onKeyDown={handleGlobalSearchKeyDown}
                  placeholder="Search everything..."
                  aria-label="Search tasks, notes, subjects, and planner"
                  aria-expanded={globalSearchOpen && Boolean(globalSearchQuery)}
                  aria-controls="global-search-results"
                  autoComplete="off"
                />
                {globalSearch && (
                  <button
                    type="button"
                    onClick={() => {
                      setGlobalSearch("");
                      setGlobalSearchOpen(false);
                    }}
                    aria-label="Clear global search"
                  >
                    <X size={15} />
                  </button>
                )}
              </label>

              {globalSearchOpen && globalSearchQuery && (
                <div
                  id="global-search-results"
                  className="global-search-results"
                  role="listbox"
                  aria-label="Search results"
                  style={{
                    position: "absolute",
                    top: "calc(100% + 10px)",
                    right: 0,
                    width: "min(380px, 88vw)",
                    maxHeight: "min(420px, 65vh)",
                    overflowY: "auto",
                    zIndex: 1000,
                    padding: "8px",
                    borderRadius: "14px",
                    background: "var(--panel, #171525)",
                    border: "1px solid var(--border, rgba(255,255,255,.12))",
                    boxShadow: "0 18px 45px rgba(0,0,0,.28)",
                  }}
                >
                  {globalSearchResults.length ? (
                    globalSearchResults.map((result) => (
                      <button
                        key={result.id}
                        type="button"
                        role="option"
                        aria-selected="false"
                        className="global-search-result"
                        onClick={() => {
                          result.onSelect();
                          setGlobalSearchOpen(false);
                        }}
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          alignItems: "flex-start",
                          gap: "4px",
                          width: "100%",
                          padding: "11px 12px",
                          border: 0,
                          borderRadius: "9px",
                          background: "transparent",
                          color: "inherit",
                          textAlign: "left",
                          cursor: "pointer",
                        }}
                      >
                        <span style={{ display: "flex", alignItems: "center", gap: "8px", width: "100%" }}>
                          <span style={{ fontSize: "10px", fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase", opacity: .72, flexShrink: 0 }}>
                            {result.type}
                          </span>
                          <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                            {result.title}
                          </strong>
                        </span>
                        <span style={{ fontSize: "12px", opacity: .72, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                          {result.detail}
                        </span>
                      </button>
                    ))
                  ) : (
                    <div style={{ padding: "18px 12px", textAlign: "center" }}>
                      <strong>No results found</strong>
                      <p style={{ margin: "5px 0 0", fontSize: "12px", opacity: .72 }}>
                        Try another task, note, subject, or planner keyword.
                      </p>
                    </div>
                  )}
                </div>
              )}
            </div>

            <div className="notification-wrapper">
              <button
                type="button"
                className="icon-button notification-button"
                aria-label="Notifications"
                aria-expanded={showNotifications}
                aria-controls="notification-panel"
                disabled={!taskNotificationsEnabled}
                onClick={() => setShowNotifications((current) => !current)}
                title={
                  taskNotificationsEnabled
                    ? "Notifications"
                    : "Task notifications are turned off in Settings"
                }
              >
                <Bell size={19} />
                {taskNotificationsEnabled && (
                  <span className="notification-dot" />
                )}
              </button>

              {showNotifications && taskNotificationsEnabled && (
                <div
                  className="notification-popover"
                  id="notification-panel"
                  role="status"
                >
                  <div className="notification-heading">
                    <strong>Task Notifications</strong>

                    <button
                      type="button"
                      className="notification-close"
                      aria-label="Cancel and close notifications"
                      title="Cancel"
                      onClick={() => setShowNotifications(false)}
                    >
                      <span aria-hidden="true">✕</span>
                    </button>
                  </div>

                  <p>
                    {remainingCount > 0
                      ? `You have ${remainingCount} unfinished ${remainingCount === 1 ? "task" : "tasks"
                      }. Keep going!`
                      : "You're all caught up. Great work!"}
                  </p>

                  <button
                    type="button"
                    className="text-button notification-view-tasks"
                    onClick={() => {
                      setShowNotifications(false);
                      setActiveSection("tasks");

                      document.getElementById("tasks")?.scrollIntoView({
                        behavior: "smooth",
                        block: "start",
                      });
                    }}
                  >
                    View tasks →
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="icon-button mobile-nav-hamburger"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={menuOpen}
              title="Open navigation menu"
            >
              <Menu size={20} />
            </button>
            <div className="topbar-account-controls" aria-label="Account actions">
              <button
                type="button"
                className="icon-button topbar-settings-link"
                aria-label="Settings"
                title="Settings"
                onClick={() => {
                  setActiveSection("settings");
                  setMenuOpen(false);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
              >
                <Settings size={19} />
              </button>
              <button
                type="button"
                className="icon-button topbar-account-link"
                aria-label="Sign out"
                title="Sign out"
                onClick={handleLogout}
              >
                <LogOut size={19} />
              </button>
            </div>
          </div>
          
          </nav>

        <header className={`topbar${IS_NATIVE && (activeSection === "dashboard" || activeSection === "tasks" || activeSection === "profile" || activeSection === "settings") ? " topbar-home-hidden" : ""}`}>
          <div className="topbar-left">
            <button
              className="icon-button mobile-menu"
              onClick={() => setMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>

            <div>
              <div className="breadcrumb">
                Workspace <ChevronRight size={13} /> {{ settings: "Settings", flashcards: "Flashcards", grades: "Grades" }[activeSection] || "Dashboard"}
              </div>

              <h1>
                {{ settings: "Settings", flashcards: "Flashcards", grades: "Grade tracker" }[activeSection] ||
                  <>Good day, {getGreetingName(student)}</>}
              </h1>

              <p className="subtitle">
                {{
                  settings: "Personalize your StudyOS experience.",
                  flashcards: "Spaced repetition: cards come back just before you forget them.",
                  grades: "Log your marks and watch the trend.",
                }[activeSection] || "A little progress every day adds up."}
              </p>
            </div>
          </div>
        </header>

        <div className="dashboard-page-content" hidden={activeSection === "settings" || activeSection === "flashcards" || activeSection === "grades" || activeSection === "profile" || activeSection === "notifications"}>
        <section className="welcome-banner">
          <span className="wb-grid" aria-hidden="true" />
          <span className="wb-aurora wb-aurora-a" aria-hidden="true" />
          <span className="wb-aurora wb-aurora-b" aria-hidden="true" />

          <div className="welcome-copy">
            <span className="eyebrow">
              <Sparkles size={14} /> YOUR LEARNING JOURNEY
            </span>

            <h2 className="wb-title" aria-label="Make today count.">
              {["Make", "today", "count."].map((word, wordIndex) => (
                <span className="wb-word" key={word} aria-hidden="true">
                  {word.split("").map((letter, letterIndex) => (
                    <span
                      className="wb-ch"
                      key={`${word}-${letterIndex}`}
                      style={{ "--i": wordIndex * 6 + letterIndex }}
                    >
                      {letter}
                    </span>
                  ))}
                </span>
              ))}
            </h2>

            <p className="wb-ticker" aria-hidden="true">
              Study
              <span className="wb-slot">
                <i>smarter</i>
                <i>calmer</i>
                <i>longer</i>
                <i>smarter</i>
              </span>
            </p>

            <p>Focus on what matters. You are making progress, one task at a time.</p>

            <a href="#tasks" className="primary-link">
              View my tasks <ChevronRight size={16} />
            </a>
          </div>

          <BannerScene
            done={completedCount}
            total={tasks.length}
            streak={studyStreak}
            minutes={weeklyFocusMinutes}
            goalPercent={dailyGoalPercent}
          />
        </section>

        <section className="stats-grid" aria-label="Study statistics">
          <article className="stat-card">
            <div className="stat-top">
              <span className="stat-icon green">
                <Check size={19} />
              </span>
              <span className="stat-tag">TASKS</span>
            </div>

            <div className="stat-value">
              <CountUp value={completedCount} />
              <span> / {tasks.length}</span>
            </div>

            <p>Tasks completed</p>

            <div className="mini-progress">
              <span style={{ width: `${completionPercent}%` }} />
            </div>
          </article>

          <article className="stat-card">
            <div className="stat-top">
              <span className="stat-icon orange">
                <StreakFlame streak={studyStreak} size={30} />
              </span>
              <span className="stat-tag">CONSISTENCY</span>
            </div>

            <div className="stat-value">
              <CountUp value={studyStreak} /> <span>days</span>
            </div>

            <p>Study streak</p>

            <div className="stat-foot">Keep your momentum going!</div>
          </article>

          <article className="stat-card">
            <div className="stat-top">
              <span className="stat-icon blue">
                <Clock3 size={19} />
              </span>
              <span className="stat-tag">FOCUS</span>
            </div>

            <div className="stat-value">
              <CountUp value={weeklyFocusMinutes / 60} decimals={1} /> <span>hrs</span>
            </div>

            <p>Focus time this week</p>

            <div className="stat-foot">Your study time summary</div>
          </article>

          <article className="stat-card">
            <div className="stat-top">
              <span className="stat-icon purple">
                <BookOpen size={19} />
              </span>
              <span className="stat-tag">LEARNING</span>
            </div>

            <div className="stat-value">
              <CountUp value={subjects.length} />
            </div>

            <p>Subjects in progress</p>

            <div className="stat-foot">Keep exploring new ideas</div>
          </article>
        </section>

        <section
          className="goals-grid"
          id="daily-goals"
          aria-label="Daily study goals and streaks"
        >
          <article className="panel daily-goal-panel">
            <div className="panel-heading">
              <div>
                <h2>Daily Study Goal</h2>
                <p>Small, consistent sessions add up.</p>
              </div>
              <span className="goal-flame">
                <StreakFlame streak={studyStreak} size={30} />
              </span>
            </div>

            <div className="goal-progress-row">
              <div
                className="goal-ring"
                style={{ "--goal-progress": `${dailyGoalPercent}%` }}
              >
                <div className="goal-ring-inner">
                  <strong>
                    <CountUp value={dailyGoalPercent} />%
                  </strong>
                  <span>today</span>
                </div>
              </div>

              <div className="goal-copy">
                <strong>
                  {todayFocusMinutes} <span>of {dailyGoalMinutes} min</span>
                </strong>
                <p>
                  {todayFocusMinutes >= dailyGoalMinutes
                    ? "Daily goal achieved. Great work!"
                    : `${Math.max(
                      0,
                      dailyGoalMinutes - todayFocusMinutes
                    )} minutes to reach your goal`}
                </p>
              </div>
            </div>

            <div className="goal-progress-track">
              <span style={{ width: `${dailyGoalPercent}%` }} />
            </div>

            <form className="goal-setting-form" onSubmit={saveDailyGoal}>
              <label htmlFor="dailyGoalMinutes">Daily target (minutes)</label>
              <input
                id="dailyGoalMinutes"
                type="number"
                min="1"
                max="720"
                value={goalDraft}
                onChange={(event) => setGoalDraft(event.target.value)}
              />
              <button
                className="add-task-button"
                type="submit"
                disabled={goalSaving || dailyGoalLoading}
              >
                {dailyGoalLoading
                  ? "Loading goal..."
                  : goalSaving
                    ? "Saving..."
                    : "Save goal"}
              </button>
            </form>

            <div className={`streak-strip streak-hero${studyStreak > 0 ? " is-lit" : ""}`}>
              <button
                type="button"
                className="streak-calendar-button"
                onClick={() => setStreakCalendarOpen(true)}
                aria-label="Open streak calendar"
                title="Streak calendar"
              >
                <CalendarDays size={18} />
              </button>
              <StreakFlame streak={studyStreak} size={72} rich />
              <div className="streak-body">
                <strong>
                  <CountUp value={studyStreak} />-day study streak
                </strong>
                <span>
                  {studyStreak > 0
                    ? "You've studied on consecutive days!"
                    : "Finish a focus session today to start your streak."}
                </span>
                <div className="streak-week" aria-label="Study activity for the last seven days">
                  {weeklyActivity.map((day, index) => (
                    <span
                      key={day.dateKey}
                      className={`streak-day${day.minutes > 0 ? " is-done" : ""}${day.isToday ? " is-today" : ""}`}
                      style={{ "--i": index }}
                    >
                      <i>{day.minutes > 0 && <Flame size={13} strokeWidth={2.4} />}</i>
                      <em>{String(day.label).slice(0, 3)}</em>
                    </span>
                  ))}
                </div>
              </div>
            </div>
          </article>

          <article className="panel planner-summary-panel">
            <div className="panel-heading">
              <div>
                <h2>Weekly Plan Progress</h2>
                <p>Keep your week moving forward.</p>
              </div>
              <span className="planner-summary-icon">
                <CalendarDays size={19} />
              </span>
            </div>

            <div className="planner-total-row">
              <strong>
                {plannerCompletedCount}
                <span> / {weeklyPlan.length}</span>
              </strong>
              <span>planned tasks done</span>
            </div>

            <div className="goal-progress-track">
              <span style={{ width: `${plannerCompletionPercent}%` }} />
            </div>

            <p className="planner-progress-note">
              {plannerCompletionPercent}% of your planned tasks completed
            </p>

            <a className="primary-link" href="#weekly-planner">
              Open weekly planner <ChevronRight size={16} />
            </a>
          </article>
        </section>

        <section
          className="insights-grid"
          id="exam-countdown"
          aria-label="Exam countdown and weekly summary"
        >
          <article className="panel exam-panel">
            <div className="panel-heading">
              <div>
                <h2>Exam Countdown</h2>
                <p>Know exactly how long you have left.</p>
              </div>
              <span className="pill-count">
                {upcomingExams.length} upcoming
              </span>
            </div>

            {upcomingExams.length === 0 ? (
              <div className="exam-empty">
                <CalendarClock size={22} aria-hidden="true" />
                <strong>No exams coming up</strong>
                <p>Add an exam date below and it will count down here.</p>
              </div>
            ) : (
              <ul className="exam-list">
                {upcomingExams.map((exam) => (
                  <li className="exam-row" key={exam.id}>
                    <SubjectBadge name={exam.subject} />

                    <div className="exam-info">
                      <strong>{exam.subject}</strong>
                      <span>
                        {dateKeyLabel(exam.date)}
                      </span>
                    </div>

                    <span className={`exam-chip exam-${exam.countdown.tone}`}>
                      {exam.countdown.label}
                    </span>

                    <button
                      type="button"
                      className="exam-remove"
                      onClick={() => removeExam(exam)}
                      aria-label={`Remove ${exam.subject} exam date`}
                      title="Remove exam date"
                    >
                      <X size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            <form className="exam-form" onSubmit={submitExamForm}>
              <input
                list="studyos-subject-suggestions"
                value={examSubjectDraft}
                onChange={(event) => setExamSubjectDraft(event.target.value)}
                placeholder="Subject"
                aria-label="Exam subject"
                maxLength={60}
              />
              <input
                type="date"
                value={examDateDraft}
                min={localDateKey(new Date())}
                onChange={(event) => setExamDateDraft(event.target.value)}
                aria-label="Exam date"
              />
              <button type="submit" className="add-task-button" disabled={examSaving}>
                <Plus size={16} />
                <span>{examSaving ? "Saving..." : "Add exam"}</span>
              </button>
            </form>
          </article>

          <article className="panel summary-panel">
            <div className="panel-heading">
              <div>
                <h2>Weekly Summary</h2>
                <p>The last 7 days compared with the 7 before.</p>
              </div>
            </div>

            <div className="summary-tiles">
              {[
                ["Hours studied", formatHours(weeklySummary.current.minutes), summaryMinutesChange],
                ["Tasks done", String(weeklySummary.current.tasks), summaryTasksChange],
                ["Sessions", String(weeklySummary.current.sessions), summarySessionsChange],
              ].map(([label, value, change]) => (
                <div className="summary-tile" key={label}>
                  <span className="summary-label">{label}</span>
                  <strong>{value}</strong>
                  <span className={`summary-delta delta-${change.direction}`}>
                    {change.direction === "up" ? (
                      <TrendingUp size={12} aria-hidden="true" />
                    ) : change.direction === "down" ? (
                      <TrendingDown size={12} aria-hidden="true" />
                    ) : (
                      <Minus size={12} aria-hidden="true" />
                    )}
                    {change.text}
                  </span>
                </div>
              ))}
            </div>

            <div className="summary-compare" aria-label="Study time this week versus last week">
              {[
                ["This week", weeklySummary.current.minutes, "is-current"],
                ["Last week", weeklySummary.previous.minutes, "is-previous"],
              ].map(([label, minutes, tone]) => (
                <div className="summary-bar-row" key={label}>
                  <span>{label}</span>
                  <div className="summary-bar" aria-hidden="true">
                    <i
                      className={tone}
                      style={{ width: `${Math.max(minutes > 0 ? 4 : 0, Math.round((minutes / summaryMaxMinutes) * 100))}%` }}
                    />
                  </div>
                  <b>{formatHours(minutes)}</b>
                </div>
              ))}
            </div>

            <div className="summary-best">
              <Trophy size={16} aria-hidden="true" />
              {weeklySummary.best ? (
                <p>
                  Best subject: <strong>{weeklySummary.best.name}</strong>
                  {weeklySummary.best.basis === "focus"
                    ? ` · ${formatHours(weeklySummary.best.minutes)} focused`
                    : ` · ${weeklySummary.best.tasks} ${weeklySummary.best.tasks === 1 ? "task" : "tasks"} done`}
                </p>
              ) : (
                <p>Pick a subject in the Focus Room to find your best subject.</p>
              )}
            </div>
          </article>
        </section>

        <section className="study-time-section" aria-label="Study time by subject">
          <StudyTimeCard authToken={authToken} base={API_BASE_URL} refreshKey={totalFocusSessionCount} />
        </section>

        <section
          className="panel weekly-planner-panel"
          id="weekly-planner"
          aria-label="Weekly study planner"
        >
          <div className="panel-heading planner-heading">
            <div>
              <h2>Weekly Study Planner</h2>
              <p>Organize subjects, assignments, deadlines, and completion status.</p>
            </div>
            <span className="analytics-period">
              {weeklyPlan.length} TASK{weeklyPlan.length === 1 ? "" : "S"}
            </span>
          </div>

          <div className="planner-day-tabs" role="tablist" aria-label="Choose a day">
            {plannerDays.map((day) => {
              const dayCount = weeklyPlan.filter(
                (task) => task.day === day && !task.completed
              ).length;
              return (
                <button
                  key={day}
                  type="button"
                  role="tab"
                  aria-selected={plannerDay === day}
                  className={`planner-day-tab ${plannerDay === day ? "selected" : ""
                    }`}
                  onClick={() => setPlannerDay(day)}
                >
                  <span>{day.slice(0, 3)}</span>
                  <small>{dayCount}</small>
                </button>
              );
            })}
          </div>

          <form className="planner-add-form" onSubmit={addPlannerTask}>
            <label className="planner-field planner-task-field">
              <span>Study task</span>
              <input
                value={plannerTitle}
                onChange={(event) => setPlannerTitle(event.target.value)}
                placeholder="e.g. Revise chapter 4"
                maxLength={120}
                required
              />
            </label>

            <label className="planner-field">
              <span>Subject</span>
              <input
                list="studyos-subject-suggestions"
                value={plannerSubject}
                onChange={(event) => setPlannerSubject(event.target.value)}
                placeholder="e.g. Islamiat"
                maxLength={60}
              />
            </label>

            <label className="planner-field">
              <span>Day</span>
              <select
                value={plannerDay}
                onChange={(event) => setPlannerDay(event.target.value)}
              >
                {plannerDays.map((day) => (
                  <option key={day}>{day}</option>
                ))}
              </select>
            </label>

            <label className="planner-field">
              <span>Deadline</span>
              <input
                type="date"
                value={plannerDeadline}
                onChange={(event) => setPlannerDeadline(event.target.value)}
              />
            </label>

            <button className="add-task-button planner-submit" type="submit">
              <Plus size={17} /> Add task
            </button>
          </form>

          <div className="planner-task-list">
            {plannerLoading ? (
              <div className="planner-empty" role="status">
                <RefreshCw size={24} />
                <strong>Loading your weekly planner...</strong>
                <span>Retrieving your saved tasks from your account.</span>
              </div>
            ) : plannerError ? (
              <div className="data-load-error" role="alert">
                <span>{plannerError}</span>
                <button
                  type="button"
                  className="text-button"
                  onClick={retryDataLoads}
                >
                  Retry
                </button>
              </div>
            ) : plannerTasksForDay.length === 0 ? (
              <div className="planner-empty">
                <CalendarDays size={24} />
                <strong>No tasks planned for {plannerDay}</strong>
                <span>Add a study task above to organize this day.</span>
              </div>
            ) : (
              plannerTasksForDay.map((task) => {
                const overdue =
                  task.deadline &&
                  task.deadline < getLocalDateKey(new Date()) &&
                  !task.completed;
                return (
                  <article
                    className={`planner-task-row ${
                      task.completed ? "planner-task-completed" : ""
                    }`}
                    key={task.id}
                    onClick={(event) => toggleOnRowClick(event, () => togglePlannerTask(task.id))}
                  >
                    <button
                      type="button"
                      className={`task-check ${task.completed ? "checked" : ""}`}
                      onClick={() => togglePlannerTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark ${task.title} incomplete`
                          : `Mark ${task.title} complete`
                      }
                    >
                      {task.completed && <Check size={14} />}
                    </button>

                    <div className="planner-task-main">
                      <strong>{task.title}</strong>
                      <span>
                        <BookOpen size={12} /> {task.subject}
                      </span>
                    </div>

                    <div className={`planner-deadline ${overdue ? "overdue" : ""}`}>
                      {task.deadline ? (
                        <>
                          <span className="planner-due-date">
                            <Clock3 size={12} />
                            {overdue ? "Overdue · " : "Due "}
                            {new Date(`${task.deadline}T00:00:00`).toLocaleDateString(
                              [],
                              { month: "short", day: "numeric" }
                            )}
                          </span>

                          <button
                            type="button"
                            className="task-delete"
                            onClick={() => deletePlannerTask(task.id)}
                            aria-label={`Delete ${task.title}`}
                            title="Delete planned task"
                          >
                            <Trash2 size={15} />
                          </button>
                        </>
                      ) : (
                        <>
                          <span>No deadline</span>

      <button
        type="button"
        className="task-delete"
        onClick={() => deletePlannerTask(task.id)}
        aria-label={`Delete ${task.title}`}
        title="Delete planned task"
      >
        <Trash2 size={15} />
      </button>
    </>
  )}
</div>
                  </article>
                );
              })
            )}
          </div>

          <p className="analytics-note">
            Your weekly planner tasks are saved to your StudyOS account. Your
            daily study goal is saved to your StudyOS account.
          </p>
        </section>

        <section
          className="panel analytics-panel"
          id="analytics"
          aria-label="Study analytics"
        >
          <div className="panel-heading analytics-heading">
            <div>
              <h2>Study Analytics</h2>
              <p>Your focus activity over the last seven days.</p>
            </div>
            <span className="analytics-period">LAST 7 DAYS</span>
          </div>

          <div className="analytics-summary">
            <div className="analytics-metric">
              <span className="analytics-metric-icon">
                <Clock3 size={17} />
              </span>
              <div>
                <strong>{weeklyFocusMinutes} min</strong>
                <span>Weekly focus time</span>
              </div>
            </div>

            <div className="analytics-metric">
              <span className="analytics-metric-icon">
                <Check size={17} />
              </span>
              <div>
                <strong>{weeklySessionCount}</strong>
                <span>Weekly sessions</span>
              </div>
            </div>

            <div className="analytics-metric">
              <span className="analytics-metric-icon">
                <Target size={17} />
              </span>
              <div>
                <strong>{averageSessionMinutes} min</strong>
                <span>Weekly average session</span>
              </div>
            </div>
          </div>

          <div
            className="wc-chart"
            role="img"
            aria-label="Daily focus minutes over the last seven days"
          >
            <div className="wc-lines" aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </div>

            <div className="wc-cols">
              {weeklyActivity.map((day, index) => {
                const heightPercent =
                  day.minutes === 0
                    ? 0
                    : Math.max(12, Math.round((day.minutes / maxDailyMinutes) * 100));
                const isBest =
                  hasWeeklyActivity && day.dateKey === mostProductiveDay.dateKey;

                return (
                  <div
                    className={`wc-col${day.isToday ? " is-today" : ""}${
                      isBest ? " is-best" : ""
                    }${day.minutes === 0 ? " is-empty" : ""}`}
                    key={day.dateKey}
                    style={{ "--i": index }}
                    tabIndex={0}
                  >
                    <span className="wc-tip">
                      {day.minutes > 0 ? `${day.minutes} min` : "No focus"}
                    </span>

                    <div className="wc-track">
                      {day.minutes === 0 ? (
                        <span className="wc-dot" />
                      ) : (
                        <span
                          className="wc-bar"
                          style={{ "--h": `${heightPercent}%` }}
                        >
                          {isBest && (
                            <Flame className="wc-crown" size={17} strokeWidth={2.4} />
                          )}
                          <em className="wc-val">{day.minutes}m</em>
                        </span>
                      )}
                    </div>

                    <span className="wc-label">{day.label}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="analytics-summary">
            <div className="analytics-metric">
              <span className="analytics-metric-icon">
                <Flame size={17} />
              </span>
              <div>
                <strong>
                  {hasWeeklyActivity ? mostProductiveDay.label : "No activity"}
                </strong>
                <span>
                  {hasWeeklyActivity
                    ? `${mostProductiveDay.minutes} minutes · Most productive day`
                    : "Complete a focus session to begin"}
                </span>
              </div>
            </div>

            <div className="analytics-metric">
              <span className="analytics-metric-icon">
                <BookOpen size={17} />
              </span>
              <div>
                <strong>{(totalFocusMinutes / 60).toFixed(1)} hrs</strong>
                <span>All-time focus hours</span>
              </div>
            </div>
          </div>

          <p className="analytics-note">
            Weekly statistics cover the last seven calendar days, including
            today. All-time focus hours use the completed sessions available in
            your StudyOS account. Paused or reset sessions are not counted.
          </p>
        </section>

        <div className="dashboard-grid">
          <section className="panel tasks-panel" id="tasks">
            <div className="panel-heading">
              <div>
                <div className="panel-title-row">
                  <h2>My Tasks</h2>
                  <span className="pill-count">{remainingCount} left</span>
                </div>

                <p>Your next steps, all in one place.</p>
              </div>

              <button
                className="text-button"
                onClick={clearCompleted}
                disabled={completedCount === 0}
              >
                Clear completed
              </button>
            </div>

            <form className="task-add-form" onSubmit={addTask}>
              <input
                value={newTask}
                onChange={(event) => setNewTask(event.target.value)}
                placeholder="What do you need to study?"
                aria-label="New task title"
                maxLength={120}
              />

              <input
                className="task-subject-input"
                list="studyos-subject-suggestions"
                value={newSubject}
                onChange={(event) => setNewSubject(event.target.value)}
                aria-label="Task subject"
                placeholder="Subject (e.g. Islamiat)"
                maxLength={60}
              />

              <input
                className="task-duration-input"
                type="number"
                min="1"
                max="720"
                step="1"
                value={newTaskDuration}
                onChange={(event) => setNewTaskDuration(event.target.value)}
                aria-label="Task duration in minutes"
                title="Choose how many minutes you want to spend on this task (1–720)"
                placeholder="Minutes"
                required
              />

              <datalist id="studyos-subject-suggestions">
                {subjectSuggestions.map((subjectName) => (
                  <option key={subjectName} value={subjectName} />
                ))}
              </datalist>

              <button className="add-task-button" type="submit" aria-label="Add task">
                <Plus size={19} />
                <span>Add</span>
              </button>
            </form>

            <div className="task-add-extra">
              <div className="prio-picker" role="radiogroup" aria-label="Task priority">
                {PRIORITIES.map((level) => (
                  <button
                    type="button"
                    key={level}
                    role="radio"
                    aria-checked={newTaskPriority === level}
                    className={`prio-pill prio-${level}${newTaskPriority === level ? " is-active" : ""}`}
                    onClick={() => setNewTaskPriority(level)}
                  >
                    <Flag size={12} aria-hidden="true" />
                    {PRIORITY_LABEL[level]}
                  </button>
                ))}
              </div>

              <label className="task-due-field">
                <CalendarClock size={14} aria-hidden="true" />
                <span>Due</span>
                <input
                  type="date"
                  value={newTaskDue}
                  onChange={(event) => setNewTaskDue(event.target.value)}
                  aria-label="Task due date (optional)"
                />
              </label>
            </div>

            <div className="task-toolbar">
              <label className="task-sort">
                <span>Sort by</span>
                <select
                  value={taskSort}
                  onChange={(event) => setTaskSort(event.target.value)}
                  aria-label="Sort tasks"
                >
                  <option value="newest">Newest first</option>
                  <option value="due">Due date</option>
                  <option value="priority">Priority</option>
                </select>
              </label>

              {overdueCount > 0 && (
                <span className="task-overdue-flag" role="status">
                  <TriangleAlert size={13} aria-hidden="true" />
                  {overdueCount} overdue
                </span>
              )}
            </div>

            {notice && (
              <p className="task-notice" role="status">
                {notice}
              </p>
            )}

            
{deletedTasks.length > 0 && (
  <button
    type="button"
    onClick={undoDeleteTask}
    disabled={undoLoading}
    className="undo-task-button"
  >
    {undoLoading ? "Restoring..." : "↶ Undo"}
  </button>
)}


            <div className="task-list">
              {tasksLoading ? (
                <p role="status">Loading your tasks...</p>
              ) : tasksError ? (
                <div className="data-load-error" role="alert">
                  <span>{tasksError}</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={retryDataLoads}
                  >
                    Retry
                  </button>
                </div>
              ) : visibleTasks.length === 0 ? (
                <div className="empty-tasks">
                  <div className="empty-icon">
                    <Check size={23} />
                  </div>

                  <strong>
                    {search ? "No matching tasks" : "You're all caught up!"}
                  </strong>

                  <p>
                    {search
                      ? "Try a different search."
                      : "Add a task above whenever you're ready."}
                  </p>
                </div>
              ) : (
                visibleTasks.map((task) => {
                  const due = task.dueDate
                    ? describeDue(task.dueDate, task.completed)
                    : null;

                  return (
                  <article
                    className={`task-row ${task.completed ? "task-completed" : ""}${due?.tone === "overdue" ? " task-overdue" : ""}`}
                    key={task.id}
                    onClick={(event) => toggleOnRowClick(event, () => toggleTask(task.id))}
                  >
                    <button
                      type="button"
                      className={`task-check ${task.completed ? "checked" : ""}`}
                      onClick={() => toggleTask(task.id)}
                      aria-label={
                        task.completed
                          ? `Mark ${task.title} incomplete`
                          : `Mark ${task.title} complete`
                      }
                      title={task.completed ? "Mark incomplete" : "Mark complete"}
                    >
                      {task.completed && <Check size={14} />}
                    </button>

                    <div className="task-main">
                      <span className="task-title">{task.title}</span>

                      <span className="task-meta">
                        <SubjectBadge name={task.subject || "Personal"} mini /> {task.subject || "Personal"}
                        <span className="meta-dot">·</span>
                        <Clock3 size={12} /> {task.time || "Anytime"}
                      </span>

                      <span className="task-tags">
                        <button
                          type="button"
                          className={`prio-chip prio-${task.priority}`}
                          onClick={() =>
                            patchTask(task.id, { priority: nextPriority(task.priority) })
                          }
                          title="Change priority"
                          aria-label={`Priority ${PRIORITY_LABEL[task.priority]}. Click to change.`}
                        >
                          <Flag size={11} aria-hidden="true" />
                          {PRIORITY_LABEL[task.priority]}
                        </button>

                        {due && (
                          <span className={`due-chip due-${due.tone}`}>
                            {due.tone === "overdue" ? (
                              <TriangleAlert size={11} aria-hidden="true" />
                            ) : (
                              <CalendarClock size={11} aria-hidden="true" />
                            )}
                            {due.label}
                          </span>
                        )}

                        <label className={`due-edit${task.dueDate ? "" : " is-empty"}`} title={task.dueDate ? "Change due date" : "Add a due date"}>
                          <input
                            type="date"
                            value={task.dueDate}
                            onChange={(event) =>
                              patchTask(task.id, { dueDate: event.target.value || null })
                            }
                            aria-label={`Due date for ${task.title}`}
                          />
                        </label>
                      </span>
                    </div>

                    <span
                      className={`task-status ${task.completed ? "status-done" : ""}`}
                    >
                      {task.completed ? "Done" : "To do"}
                    </span>

                    <button
                      type="button"
                      className="task-delete"
                      onClick={() => deleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      title="Delete task"
                    >
                      <Trash2 size={16} />
                    </button>
                  </article>
                  );
                })
              )}
            </div>

            <div className="task-summary">
              <span>
                {completedCount} of {tasks.length} tasks completed
              </span>
              <span>{completionPercent}%</span>
            </div>

            <div className="task-progress">
              <span style={{ width: `${completionPercent}%` }} />
            </div>
          </section>

          {/* Editable Focus Room timer */}
          <section className="panel focus-panel" id="focus">
            <div className="panel-heading">
              <div>
                <h2>Focus Room</h2>
                <p>Make space for deep work.</p>
              </div>

              <span className={`focus-live ${isRunning ? "focus-active" : ""}`}>
                <span />
                {isRunning
                  ? pomodoroMode === "focus"
                    ? "FOCUSING"
                    : "ON BREAK"
                  : sessionCompleted
                    ? "COMPLETED"
                    : "READY"}
              </span>
            </div>

            <div className="pomo-bar">
              <div className="pomo-tabs" role="tablist" aria-label="Timer phase">
                {[
                  ["focus", "Focus", durationMinutes],
                  ["short", "Short break", SHORT_BREAK_MINUTES],
                  ["long", "Long break", LONG_BREAK_MINUTES],
                ].map(([mode, label, minutes]) => (
                  <button
                    type="button"
                    key={mode}
                    role="tab"
                    aria-selected={pomodoroMode === mode}
                    className={`pomo-tab${pomodoroMode === mode ? " is-active" : ""}`}
                    onClick={() => switchPhase(mode)}
                    disabled={isRunning}
                  >
                    {mode !== "focus" && <Coffee size={13} aria-hidden="true" />}
                    {label}
                    <small>{minutes}m</small>
                  </button>
                ))}
              </div>

              <div className="pomo-cycle" aria-label={`${cycleCount} of ${POMODORO_CYCLE} focus sessions done in this set`}>
                {Array.from({ length: POMODORO_CYCLE }, (_, index) => (
                  <span key={index} className={index < cycleCount ? "is-done" : ""} />
                ))}
                <em>
                  {cycleCount}/{POMODORO_CYCLE} · long break after {POMODORO_CYCLE}
                </em>
              </div>

              <div className="pomo-options">
                <label className="pomo-subject">
                  <span>Studying</span>
                  <input
                    list="studyos-subject-suggestions"
                    value={focusSubject}
                    onChange={(event) => setFocusSubject(event.target.value)}
                    placeholder="Pick a subject (optional)"
                    maxLength={60}
                    disabled={isRunning}
                    aria-label="Subject for this focus session"
                  />
                </label>

                <label className="pomo-auto">
                  <input
                    type="checkbox"
                    checked={pomodoroAutoStart}
                    onChange={changePomodoroAutoStart}
                  />
                  <span>Auto-start next</span>
                </label>
              </div>
            </div>

            {pomodoroMode === "focus" && (
            <div className="timer-duration-setting">
              <label htmlFor="focusDuration">Session length</label>

              <div className="timer-duration-input">
                <input
                  id="focusDuration"
                  type="number"
                  min="1"
                  max="180"
                  step="1"
                  value={durationMinutes}
                  disabled={isRunning}
                  onChange={changeDuration}
                  aria-label="Focus session length in minutes"
                />

                <span>minutes</span>
              </div>

              <p>Choose between 1 and 180 minutes.</p>
            </div>
            )}

            {pomodoroMode === "focus" && (
            <div className="fr-presets" role="group" aria-label="Quick session lengths">
              {[5, 15, 25, 45, 60, 90].map((minutes) => (
                <button
                  type="button"
                  key={minutes}
                  className={`fr-preset${durationMinutes === minutes ? " is-active" : ""}`}
                  onClick={() => applyPreset(minutes)}
                  disabled={isRunning}
                >
                  {minutes}m
                </button>
              ))}
            </div>
            )}

            <div
              className={`focus-visual fr-stage${isRunning ? " is-running" : ""}${
                sessionCompleted ? " is-complete" : ""
              }`}
            >
              <span className="fr-orbit" aria-hidden="true" />
              <span className="fr-orbit fr-orbit-two" aria-hidden="true" />
              <span className="fr-wave" aria-hidden="true" />
              <span className="fr-wave fr-wave-two" aria-hidden="true" />
              <span className="fr-wave fr-wave-three" aria-hidden="true" />
              {[0, 1, 2, 3, 4, 5].map((spark) => (
                <i
                  key={spark}
                  className="fr-spark"
                  style={{ "--k": spark }}
                  aria-hidden="true"
                />
              ))}
              {sessionCompleted && (
                <div className="fr-confetti" aria-hidden="true">
                  {Array.from({ length: 14 }, (_, index) => (
                    <i key={index} style={{ "--a": `${index * (360 / 14)}deg`, "--d": `${(index % 4) * 0.06}s` }} />
                  ))}
                </div>
              )}
              <div
                className={`focus-ring${isRunning ? " is-running" : ""}${sessionCompleted ? " is-complete" : ""}`}
                style={{ "--timer-progress": `${timerProgress}%` }}
                role="timer"
                aria-label={`${timerMinutes} minutes and ${timerSeconds} seconds remaining`}
              >
                <div className="focus-inner">
                  <span className="focus-emoji">
                    {sessionCompleted ? <Check size={23} /> : <Target size={21} />}
                  </span>

                  <strong>
                    {timerMinutes}<i className="fr-colon">:</i>{timerSeconds}
                  </strong>

                  <span>
                    {sessionCompleted
                      ? "COMPLETE"
                      : pomodoroMode === "focus"
                        ? "TIME LEFT"
                        : "BREAK"}
                  </span>
                </div>
              </div>
            </div>

            <p className="focus-caption" aria-live="polite">
              {sessionCompleted
                ? pomodoroMode === "focus"
                  ? "Break finished. Ready for the next focus session?"
                  : "Amazing work! Your focus session is complete. Take a break."
                : isRunning
                  ? pomodoroMode !== "focus"
                    ? "Stretch, drink some water and rest your eyes."
                    : "Stay focused. You're doing great!"
                  : secondsLeft < totalSeconds
                    ? "Resume whenever you're ready."
                    : "One thing at a time. You've got this."}
            </p>

            <div className="focus-controls">
              {isRunning ? (
                <button
                  type="button"
                  className="focus-start-button"
                  onClick={pauseTimer}
                >
                  <Pause size={16} /> Pause session
                </button>
              ) : (
                <button
                  type="button"
                  className="focus-start-button"
                  onClick={startTimer}
                >
                  <Play size={16} fill="currentColor" />
                  {sessionCompleted
                    ? pomodoroMode === "focus"
                      ? "Start focus session"
                      : "Start break"
                    : secondsLeft < totalSeconds
                      ? "Resume session"
                      : pomodoroMode === "focus"
                        ? "Start focus session"
                        : "Start break"}
                </button>
              )}

              <button
                type="button"
                className="focus-reset-button"
                onClick={resetTimer}
                title="Reset timer to selected duration"
              >
                <RotateCcw size={14} /> Reset
              </button>
            </div>

            <div className="focus-duration">
              <Clock3 size={14} />
              <span>
                {pomodoroMode === "focus"
                  ? `Focus session · ${durationMinutes} minutes`
                  : `${pomodoroMode === "long" ? "Long" : "Short"} break · ${phaseMinutes} minutes`}
              </span>
            </div>
          </section>

          <section className="panel session-history-panel" id="focus-history">
            <div className="panel-heading">
              <div>
                <h2>Focus Session History</h2>
                <p>Your completed focus sessions, saved to your StudyOS account.</p>
              </div>
              <span className="session-history-count">
                {totalFocusSessionCount}
              </span>
            </div>

            {!focusSessionsLoading && focusSessions.length > 0 && (
              <div className="fh-stats">
                <div className="fh-stat">
                  <span className="fh-stat-icon"><Check size={16} /></span>
                  <strong><CountUp value={totalFocusSessionCount} /></strong>
                  <small>Sessions</small>
                </div>
                <div className="fh-stat">
                  <span className="fh-stat-icon"><Clock3 size={16} /></span>
                  <strong><CountUp value={totalFocusMinutes / 60} decimals={1} /></strong>
                  <small>Hours focused</small>
                </div>
                <div className="fh-stat">
                  <span className="fh-stat-icon"><Flame size={16} /></span>
                  <strong><CountUp value={longestSessionMinutes} /></strong>
                  <small>Longest (min)</small>
                </div>
              </div>
            )}

            {focusSessionsLoading ? (
              <div className="session-history-empty" role="status">
                <RefreshCw size={21} />
                <strong>Loading your focus history...</strong>
                <p>Retrieving your saved sessions from your account.</p>
              </div>
            ) : focusSessionsError && focusSessions.length === 0 ? (
              <div className="data-load-error" role="alert">
                <span>{focusSessionsError}</span>
                <button
                  type="button"
                  className="text-button"
                  onClick={retryDataLoads}
                >
                  Retry
                </button>
              </div>
            ) : focusSessions.length === 0 ? (
              <div className="session-history-empty">
                <Clock3 size={21} />
                <strong>No completed sessions yet</strong>
                <p>When your focus timer reaches zero, your session will appear here.</p>
              </div>
            ) : (
              <>
                <div className="session-history-list">
                  {focusSessions.map((session, index) => (
                    <article
                      className="session-history-row"
                      key={session.id}
                      style={{ "--i": Math.min(index, 14) }}
                    >
                      <div className="session-history-icon">
                        <Check size={16} />
                      </div>

                      <div className="session-history-details">
                        <strong>
                          {session.durationMinutes} minute focus session
                          {session.subject && (
                            <span className="fh-subject">{session.subject}</span>
                          )}
                        </strong>

                        <span>
                          {new Date(session.completedAt).toLocaleString([], {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </span>

                        <div className="fh-bar" aria-hidden="true">
                          <i
                            style={{
                              "--w": `${Math.max(
                                6,
                                Math.round(
                                  ((Number(session.durationMinutes) || 0) /
                                    Math.max(1, longestSessionMinutes)) *
                                    100
                                )
                              )}%`,
                            }}
                          />
                        </div>
                      </div>

                      <div className="fh-side">
                        <span className="fh-day">{describeSessionDay(session.completedAt)}</span>
                        <span className="session-history-status">Completed</span>
                      </div>
                    </article>
                  ))}
                </div>
                {focusSessionsError && (
                  <div className="data-load-error" role="alert">
                    <span>{focusSessionsError}</span>
                    <button
                      type="button"
                      className="text-button"
                      onClick={loadMoreFocusSessions}
                      disabled={focusSessionsLoadingMore}
                    >
                      Retry
                    </button>
                  </div>
                )}
                {focusSessionsHasMore && (
                  <button
                    type="button"
                    className="text-button"
                    onClick={loadMoreFocusSessions}
                    disabled={focusSessionsLoadingMore}
                  >
                    {focusSessionsLoadingMore
                      ? "Loading older sessions..."
                      : "Load older sessions"}
                  </button>
                )}
              </>
            )}
          </section>

          <section className="panel notebook-panel" id="notebook">
            <div className="panel-heading">
              <div>
                <h2>Notebook</h2>
                <p>Search and manage your saved notes.</p>
              </div>
              <span className="notes-count">
                <FileText size={16} />
                {subjectNotes.length} {subjectNotes.length === 1 ? "NOTE" : "NOTES"}
              </span>
            </div>
            <div className="notes-library">


              <div className="notes-toolbar">
                <label className="notes-search">
                  <Search size={16} />
                  <input
                    type="search"
                    value={noteSearch}
                    onChange={(event) => setNoteSearch(event.target.value)}
                    placeholder="Search titles and content..."
                    aria-label="Search subject notes"
                  />
                </label>

                <select
                  className="notes-filter"
                  value={noteFilter}
                  onChange={(event) => setNoteFilter(event.target.value)}
                  aria-label="Filter notes by subject"
                >
                  <option>All Subjects</option>
                  {subjectSuggestions.map((subjectName) => (
                    <option key={subjectName}>{subjectName}</option>
                  ))}
                </select>
              </div>

              {(popularNoteTags.length > 0 || noteTagFilter) && (
                <div className="note-tag-filter" role="group" aria-label="Filter notes by tag">
                  <span>Tags</span>
                  {popularNoteTags.map((tag) => (
                    <button
                      type="button"
                      key={tag}
                      className={`note-tag${noteTagFilter === tag ? " is-active" : ""}`}
                      onClick={() => setNoteTagFilter((current) => (current === tag ? "" : tag))}
                      aria-pressed={noteTagFilter === tag}
                    >
                      <Hash size={10} aria-hidden="true" />
                      {tag}
                    </button>
                  ))}
                  {noteTagFilter && (
                    <button type="button" className="text-button" onClick={() => setNoteTagFilter("")}>
                      Clear
                    </button>
                  )}
                </div>
              )}

              {pendingNoteDelete && (
                <div className="undo-toast" role="status" aria-live="polite">
                  <span>Note deleted</span>
                  <button type="button" className="undo-toast-button" onClick={undoDeleteNote}>
                    ↶ Undo
                  </button>
                </div>
              )}

              {notesLoading ? (
                <div className="notes-empty" role="status">
                  <span className="notes-empty-icon">
                    <RefreshCw size={25} />
                  </span>
                  <strong>Loading your notes...</strong>
                  <p>Your saved notes are being loaded from your account.</p>
                </div>
              ) : notesError ? (
                <div className="data-load-error" role="alert">
                  <span>{notesError}</span>
                  <button
                    type="button"
                    className="text-button"
                    onClick={retryDataLoads}
                  >
                    Retry
                  </button>
                </div>
              ) : visibleNotes.length === 0 ? (
                <div className="notes-empty">
                  <span className="notes-empty-icon">
                    <FileText size={25} />
                  </span>

                  <strong>
                    {subjectNotes.length === 0
                      ? "Your notebook is ready"
                      : "No matching notes found"}
                  </strong>

                  <p>
                    {subjectNotes.length === 0
                      ? "Create your first note using the form above."
                      : "Try another search or choose a different subject."}
                  </p>
                </div>
              ) : (
                <div className="notes-list">
                  {visibleNotes.map((note, noteIndex) => (
                    <article
                      className={`note-card${note.pinned ? " is-pinned" : ""}`}
                      key={note.id}
                      style={{
                        "--nh": getSubjectHue(note.subject),
                        "--i": Math.min(noteIndex, 12),
                      }}
                    >
                      <div className="note-card-top">
                        <span className="note-subject-tag">
                          <SubjectBadge name={note.subject} mini /> {note.subject}
                        </span>

                        <div className="note-card-actions">
                          <EmailNoteButton note={note} authToken={authToken} onNotice={setNotice} />

                          <button
                            type="button"
                            className="note-action-button"
                            onClick={() => editSubjectNote(note)}
                            aria-label={`Edit ${note.title}`}
                            title="Edit note"
                          >
                            <Pencil size={15} />
                          </button>

                          <button
                            type="button"
                            className="note-action-button note-delete-button"
                            onClick={() => requestDeleteNote(note)}
                            aria-label={`Delete ${note.title}`}
                            title="Delete note"
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      </div>

                      <div className="note-title-row">
                        <h3>{note.title}</h3>

                        <button
                          type="button"
                          className="note-pin-button"
                          onClick={() => {
                            setFlashcardNoteId(note.id);
                            setActiveSection("flashcards");
                            window.scrollTo({ top: 0, behavior: "smooth" });
                          }}
                          aria-label={`Make flashcards from ${note.title}`}
                          title="Make flashcards from this note"
                        >
                          <Brain size={15} />
                        </button>

                        <button
                          type="button"
                          className={`note-pin-button${note.pinned ? " is-on" : ""}`}
                          onClick={() => toggleNotePin(note)}
                          aria-label={note.pinned ? `Unpin ${note.title}` : `Pin ${note.title}`}
                          aria-pressed={note.pinned}
                          title={note.pinned ? "Unpin note" : "Pin note to the top"}
                        >
                          <Pin size={15} fill={note.pinned ? "currentColor" : "none"} />
                        </button>
                      </div>

                      {note.tags.length > 0 && (
                        <div className="note-tags">
                          {note.tags.map((tag) => (
                            <button
                              type="button"
                              key={tag}
                              className={`note-tag${noteTagFilter === tag ? " is-active" : ""}`}
                              onClick={() => setNoteTagFilter((current) => (current === tag ? "" : tag))}
                              title={`Show notes tagged ${tag}`}
                            >
                              <Hash size={10} aria-hidden="true" />
                              {tag}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="note-card-content">
                        <MarkdownView
                          content={note.content}
                          onToggleCheck={(lineIndex) => toggleNoteChecklist(note, lineIndex)}
                        />
                      </div>

                      <div className="note-card-footer">
                        <span className="note-words">
                          {note.content.trim().split(/\s+/).filter(Boolean).length} words
                        </span>
                        {(() => {
                          const progress = checklistProgress(note.content);
                          return progress.total > 0 ? (
                            <span className="note-check-progress">
                              <ListChecks size={12} aria-hidden="true" />
                              {progress.done}/{progress.total}
                            </span>
                          ) : null;
                        })()}
                        <span className="note-updated">
                          <Clock3 size={13} />
                          <span>
                            Updated{" "}
                            {new Date(
                              note.updatedAt || note.createdAt || Date.now()
                            ).toLocaleDateString([], {
                              month: "short",
                              day: "numeric",
                              year: "numeric",
                            })}
                          </span>
                        </span>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>

          <section className="panel subjects-panel" id="subjects">
            <div className="panel-heading">
              <div>
                <h2>My Subjects</h2>
                <p>Subjects appear here when you use them in Tasks. Select any subject to remove it from this list.</p>
              </div>

              <button
                type="button"
                className="icon-button small-icon"
                aria-label={subjectsExpanded ? "Collapse subjects" : "Expand subjects"}
                aria-expanded={subjectsExpanded}
                onClick={() => setSubjectsExpanded((current) => !current)}
              >
                <ChevronRight
                  size={18}
                  style={{
                    transform: subjectsExpanded ? "rotate(90deg)" : "rotate(0deg)",
                    transition: "transform 180ms ease",
                  }}
                />
              </button>
            </div>

            {subjectsExpanded && (
              <>
              {activeSubjects.length > 0 && (
                <div className="subjects-actions">
                  <span>{selectedSubjectsForRemoval.length} selected</span>
                  <button
                    type="button"
                    className="subject-remove-button"
                    onClick={removeSelectedSubjectsFromList}
                    disabled={selectedSubjectsForRemoval.length === 0}
                  >
                    <Trash2 size={15} /> Remove selected
                  </button>
                </div>
              )}
              <div className="subjects-list">
                {activeSubjects.map((subject) => {
                  // Progress is based on Tasks section items only.
                  const subjectTasks = tasks.filter(
                    (task) =>
                      (task.subject || "Personal").trim().toLowerCase() ===
                      subject.name.toLowerCase()
                  );
                  const allSubjectTasks = subjectTasks;
                  const completedSubjectTasks = allSubjectTasks.filter(
                    (task) => task.completed
                  ).length;
                  const totalSubjectTasks = allSubjectTasks.length;
                  const subjectProgress =
                    totalSubjectTasks > 0
                      ? Math.round((completedSubjectTasks / totalSubjectTasks) * 100)
                      : 0;
                  const subjectNotesCount = subjectNotes.filter(
                    (note) =>
                      (note.subject || "Personal").trim().toLowerCase() ===
                      subject.name.toLowerCase()
                  ).length;
                  const progressLevel =
                    subjectProgress >= 100
                      ? "progress-100"
                      : subjectProgress >= 75
                        ? "progress-75"
                        : subjectProgress >= 50
                          ? "progress-50"
                          : subjectProgress >= 25
                            ? "progress-25"
                            : "progress-low";

                  const subjectExam = examBySubject.get(subject.name.trim().toLowerCase());
                  const subjectExamCountdown = subjectExam
                    ? describeExamCountdown(subjectExam.date)
                    : null;

                  return (
                    <article className={`subject-row${selectedSubjectsForRemoval.includes(subject.name) ? " is-selected" : ""}`} key={subject.name}>
                      <label className="subject-select-control">
                        <input
                          type="checkbox"
                          checked={selectedSubjectsForRemoval.includes(subject.name)}
                          onChange={() => toggleSubjectRemoval(subject.name)}
                          aria-label={`Select ${subject.name} for removal`}
                        />
                      </label>
                      <SubjectBadge name={subject.name} />

                      <div className="subject-info">
                        <div className="subject-name-line">
                          <strong>{subject.name}</strong>
                          <span>{subjectProgress}%</span>
                        </div>

                        <p>{subject.detail}</p>

                        <div
                          className={`subject-progress ${subject.color} ${progressLevel}`}
                          role="progressbar"
                          aria-label={`${subject.name} task completion`}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-valuenow={subjectProgress}
                        >
                          <span style={{ width: `${subjectProgress}%` }} />
                        </div>

                        <div className="subject-progress-details">
                          <span>
                            {completedSubjectTasks} of {totalSubjectTasks} tasks complete
                          </span>
                          <span>
                            {subjectNotesCount} {subjectNotesCount === 1 ? "note" : "notes"}
                          </span>
                        </div>

                        <div className="subject-exam">
                          <label className="subject-exam-field">
                            <CalendarClock size={13} aria-hidden="true" />
                            <span>Exam date</span>
                            <input
                              type="date"
                              value={subjectExam?.date || ""}
                              disabled={examSaving}
                              onChange={(event) =>
                                setSubjectExamDate(subject.name, event.target.value)
                              }
                              aria-label={`Exam date for ${subject.name}`}
                            />
                          </label>

                          {subjectExamCountdown && (
                            <span className={`exam-chip exam-${subjectExamCountdown.tone}`}>
                              {subjectExamCountdown.label}
                            </span>
                          )}
                        </div>

                        {totalSubjectTasks === 0 && (
                          <p className="subject-progress-hint">
                            Add a {subject.name} task to start tracking progress.
                          </p>
                        )}
                      </div>
                    </article>
                  );
                })}
                {activeSubjects.length === 0 && (
                  <p className="subjects-history-empty">No active subjects. Add a subject to a task to show it here.</p>
                )}
              </div>
              </>
            )}

            <section className="subjects-completed" aria-label="Completed subjects history">
              <div className="subjects-completed-heading">
                <div>
                  <h3>Subject Completed</h3>
                  <p>Completed subjects are kept here as history. Removing a subject from My Subjects does not delete its tasks or notes.</p>
                </div>
                <span className="subjects-history-count">{completedSubjects.length}</span>
              </div>
              <div className="subjects-history">
                <h4>Subjects History</h4>
                {completedSubjects.length === 0 ? (
                  <p className="subjects-history-empty">No completed subjects yet. Finish all tasks in a subject and it will appear here.</p>
                ) : (
                  completedSubjects.map((subject) => {
                    const stats = getSubjectTaskStats(subject.name);
                    const notesCount = subjectNotes.filter((note) =>
                      (note.subject || "Personal").trim().toLowerCase() === subject.name.toLowerCase()
                    ).length;
                    return (
                      <article className="subject-history-row" key={`history-${subject.name}`}>
                        <SubjectBadge name={subject.name} />
                        <div className="subject-history-info">
                          <strong>{subject.name}</strong>
                          <span>{stats.completed} of {stats.total} tasks completed · {notesCount} {notesCount === 1 ? "note" : "notes"}</span>
                        </div>
                        <span className="subject-history-status"><Check size={14} /> Completed</span>
                      </article>
                    );
                  })
                )}
              </div>
            </section>

            <div className="subjects-footer">
              <Sparkles size={15} /> Taking small steps leads to big results.
            </div>
          </section>

          <section className="panel notes-panel" id="subject-notes">
            <div className="panel-heading">
              <div>
                <h2>Subject Notes</h2>
                <p>Write, organize, and revisit what you learn.</p>
              </div>

              <span className="notes-count">
                <FileText size={16} />
                {subjectNotes.length} {subjectNotes.length === 1 ? "NOTE" : "NOTES"}
              </span>
            </div>

            <form
              className="notes-editor"
              id="subject-note-editor"
              onSubmit={saveSubjectNote}
            >
              <div className="notes-form-heading">
                <span className="notes-form-icon">
                  {editingNoteId !== null ? <Pencil size={18} /> : <Plus size={18} />}
                </span>

                <div>
                  <h3>{editingNoteId !== null ? "Edit your note" : "Create a new note"}</h3>
                  <p>
                    {editingNoteId !== null
                      ? "Make your changes and save them."
                      : "Keep important concepts in one place."}
                  </p>
                </div>
              </div>

              <label className="notes-field">
                <span>Note title</span>
                <input
                  type="text"
                  value={noteTitle}
                  onChange={(event) => setNoteTitle(event.target.value)}
                  placeholder="e.g. Newton's Laws of Motion"
                  maxLength={120}
                  required
                />
              </label>

              <label className="notes-field">
                <span>Subject</span>
                <input
                  list="studyos-subject-suggestions"
                  value={noteSubject}
                  onChange={(event) => setNoteSubject(event.target.value)}
                  placeholder="e.g. Islamiat"
                  maxLength={60}
                />
              </label>

              <div className="notes-format-bar" role="toolbar" aria-label="Format your note">
                {[
                  ["bold", Bold, "Bold"],
                  ["italic", Italic, "Italic"],
                  ["bullet", List, "Bullet list"],
                  ["checklist", ListChecks, "Checklist"],
                ].map(([type, Icon, label]) => (
                  <button
                    type="button"
                    key={type}
                    onClick={() => formatNote(type)}
                    title={label}
                    aria-label={label}
                  >
                    <Icon size={15} aria-hidden="true" />
                  </button>
                ))}
                <span>Use **bold**, *italic*, - bullets and - [ ] checklists</span>
              </div>

              <label className="notes-field">
                <span>Note content</span>
                <textarea
                  ref={noteTextareaRef}
                  value={noteContent}
                  onChange={(event) => setNoteContent(event.target.value)}
                  placeholder="Write your explanation, definitions, formulas, or revision notes..."
                  rows={6}
                  maxLength={20000}
                  required
                />
              </label>

              <label className="notes-field">
                <span>Tags</span>
                <input
                  type="text"
                  value={noteTags}
                  onChange={(event) => setNoteTags(event.target.value)}
                  placeholder="e.g. formulas, exam, chapter-3 (up to 8)"
                  maxLength={160}
                />
              </label>

              <div className="notes-form-actions">
                <button
                  className="add-task-button"
                  type="submit"
                  disabled={noteSaving || notesLoading}
                >
                  {noteSaving ? (
                    <RefreshCw size={16} />
                  ) : editingNoteId !== null ? (
                    <Save size={16} />
                  ) : (
                    <Plus size={17} />
                  )}
                  {noteSaving
                    ? "Saving..."
                    : editingNoteId !== null
                      ? "Update note"
                      : "Save note"}
                </button>

                {editingNoteId !== null && (
                  <button className="text-button" type="button" onClick={cancelNoteEdit}>
                    Cancel editing
                  </button>
                )}
              </div>
            </form>



            <p className="analytics-note">
              Your notes are saved to your StudyOS account and can sync across devices.
            </p>
          </section>

        </div>
        </div>

        {/* The dashboard quote reminder has been removed. Settings reminder preferences remain unchanged. */}

        {activeSection === "flashcards" && (
          <FlashcardsPage
            fc={flashcards}
            notes={subjectNotes}
            subjectNames={subjects.map((subject) => subject.name)}
            initialNoteId={flashcardNoteId}
            onInitialNoteUsed={() => setFlashcardNoteId("")}
            extraActions={
              <EmailFlashcardsButton
                authToken={authToken}
                subjectNames={subjects.map((subject) => subject.name)}
                onNotice={setNotice}
              />
            }
          />
        )}

        {activeSection === "grades" && (
          <GradesPage gr={gradeTracker} subjectNames={subjects.map((subject) => subject.name)} />
        )}


        {!IS_NATIVE && activeSection === "settings" && (
          <section
            className="settings-section"
            id="settings"
            aria-labelledby="settings-title"
          >
            {settingsLoading && (
              <p className="settings-status" role="status">
                <RefreshCw size={15} /> Loading your saved settings...
              </p>
            )}
            {settingsError && (
              <div className="data-load-error" role="alert">
                <span>{settingsError}</span>
                <button
                  type="button"
                  className="text-button"
                  onClick={retryDataLoads}
                >
                  Retry
                </button>
              </div>
            )}

            <div className="settings-grid">
              <article className="settings-card settings-profile-card">
                <div className="settings-card-heading">
                  <span className="settings-card-icon">
                    <Pencil size={19} />
                  </span>
                  <div>
                    <h3>Profile &amp; display name</h3>
                    <p>
                      Choose the name shown in your StudyOS workspace. Your Google
                      account name stays unchanged.
                    </p>
                  </div>
                </div>

                <div className="profile-account-details">
                  <span className="profile-detail-label">Google account name</span>
                  <strong>{student?.name?.trim() || "Not available"}</strong>
                  <span className="profile-detail-label">Google email</span>
                  <span className="profile-account-email">
                    {student?.email?.trim() || "Not available"}
                  </span>
                </div>

                <form className="settings-profile-form" onSubmit={saveDisplayName}>
                  <label htmlFor="settings-display-name">StudyOS display name</label>
                  <input
                    id="settings-display-name"
                    type="text"
                    value={displayNameDraft}
                    onChange={(event) => setDisplayNameDraft(event.target.value)}
                    minLength={2}
                    maxLength={40}
                    autoComplete="nickname"
                    placeholder="Enter your display name"
                    disabled={profileSaving}
                    required
                  />
                  <span className="settings-help-text">
                    Use 2–40 characters. This name appears in your StudyOS sidebar.
                  </span>
                  <button
                    type="submit"
                    className="settings-save-button settings-profile-save"
                    disabled={profileSaving || !authToken}
                  >
                    {profileSaving ? "Saving profile..." : "Save display name"}
                  </button>
                </form>
              </article>

              <article className="settings-card settings-goal-card">
                <div className="settings-card-heading">
                  <span className="settings-card-icon">
                    <Target size={19} />
                  </span>
                  <div>
                    <h3>Daily study goal</h3>
                    <p>Choose how many minutes you want to study each day.</p>
                  </div>
                </div>

                <form className="settings-goal-form" onSubmit={saveDailyGoal}>
                  <label htmlFor="settings-daily-goal">Goal (minutes)</label>
                  <div className="settings-goal-controls">
                    <input
                      id="settings-daily-goal"
                      type="number"
                      min="1"
                      max="720"
                      step="1"
                      value={goalDraft}
                      onChange={(event) => setGoalDraft(event.target.value)}
                      disabled={dailyGoalLoading || goalSaving}
                      required
                    />
                    <button
                      type="submit"
                      className="settings-save-button"
                      disabled={dailyGoalLoading || goalSaving}
                    >
                      {goalSaving ? "Saving..." : "Save goal"}
                    </button>
                  </div>
                  <span className="settings-help-text">
                    Enter a whole number from 1 to 720 minutes.
                  </span>
                </form>
              </article>

              <article className="settings-card settings-prefs-card">
                <div className="settings-pref-row">
                  <span className={`settings-pref-icon pref-appearance ${settingsTheme === "dark" ? "is-dark" : "is-light"}`} aria-hidden="true">
                    {settingsTheme === "dark" ? <Moon size={20} key="moon" /> : <Sun size={20} key="sun" />}
                  </span>
                  <div className="settings-pref-text">
                    <strong>Appearance</strong>
                    <span>{settingsTheme === "dark" ? "Dark mode" : "Light mode"}</span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${settingsTheme === "dark" ? "is-on" : ""}`}
                    role="switch"
                    aria-checked={settingsTheme === "dark"}
                    aria-label="Dark mode"
                    disabled={settingsLoading || settingsSaving}
                    onClick={() => saveSettings({ theme: settingsTheme === "dark" ? "light" : "dark" })}
                  >
                    <span />
                  </button>
                </div>

                <div className="settings-pref-row">
                  <span className={`settings-pref-icon pref-haptic ${hapticsOn ? "is-on" : ""}`} aria-hidden="true">
                    <Smartphone size={20} />
                  </span>
                  <div className="settings-pref-text">
                    <strong>Haptic feedback</strong>
                    <span>{hapticsOn ? "Vibration on" : "Vibration off"}</span>
                  </div>
                  <button
                    type="button"
                    className={`settings-switch ${hapticsOn ? "is-on" : ""}`}
                    role="switch"
                    aria-checked={hapticsOn}
                    aria-label="Haptic feedback"
                    onClick={() => {
                      setHapticsEnabled(!hapticsOn);
                      setHapticsOn(!hapticsOn);
                    }}
                  >
                    <span />
                  </button>
                </div>
              </article>
            </div>

            <ReminderSettings prefs={reminderPrefs} onChange={setReminderPrefs} />

            <EmailSettingsCard authToken={authToken} student={student} />

            <p className="settings-footnote">
              <Save size={14} />
              Your preferences are saved to your StudyOS account.
            </p>
          </section>

        )}

        {streakCalendarOpen && (
          <div
            className="streak-modal-overlay"
            role="presentation"
            onClick={() => setStreakCalendarOpen(false)}
          >
            <div
              className="streak-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="streak-modal-title"
              onClick={(event) => event.stopPropagation()}
            >
              <div className="streak-modal-head">
                <h3 id="streak-modal-title">Streak Calendar</h3>
                <button
                  type="button"
                  className="streak-modal-close"
                  onClick={() => setStreakCalendarOpen(false)}
                  aria-label="Close streak calendar"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="streak-modal-summary">
                <StreakFlame streak={studyStreak} size={46} />
                <div>
                  <strong>
                    {studyStreak}-day streak
                  </strong>
                  <span>
                    {calendarStudiedDays} {calendarStudiedDays === 1 ? "day" : "days"} studied in {calendarTitle}
                  </span>
                </div>
              </div>

              <div className="streak-cal">
                <div className="streak-cal-nav">
                  <button
                    type="button"
                    onClick={() => shiftCalendarMonth(-1)}
                    aria-label="Previous month"
                  >
                    <ChevronLeft size={22} />
                  </button>
                  <strong>{calendarTitle}</strong>
                  <button
                    type="button"
                    onClick={() => shiftCalendarMonth(1)}
                    disabled={isCurrentCalendarMonth}
                    aria-label="Next month"
                  >
                    <ChevronRight size={22} />
                  </button>
                </div>

                <div className="streak-cal-weekdays" aria-hidden="true">
                  {["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"].map((weekday) => (
                    <span key={weekday}>{weekday}</span>
                  ))}
                </div>

                <div className="streak-cal-grid" key={`${calendarYear}-${calendarMonthIndex}`}>
                  {calendarCells.map((cell, index) =>
                    cell ? (
                      <span
                        key={cell.key}
                        className={`streak-cal-day${cell.done ? " is-done" : ""}${
                          cell.isToday ? " is-today" : ""
                        }`}
                        style={{ "--i": index }}
                        title={cell.done ? "Focus session completed" : undefined}
                      >
                        {cell.day}
                      </span>
                    ) : (
                      <span key={`blank-${index}`} className="streak-cal-blank" />
                    )
                  )}
                </div>
              </div>

              <p className="streak-cal-note">
                Days with a completed focus session are marked in red.
              </p>
            </div>
          </div>
        )}

        <footer className="app-footer">
          <span>
            <GraduationCap size={16} />
            StudyOS
          </span>

          <span>
            <a href="/privacy.html" target="_blank" rel="noreferrer" style={{ color: "inherit", textDecoration: "underline" }}>
              Privacy Policy
            </a>
          </span>

          <span>
            © 2026 Abdul Mohtasim. All rights reserved.
            <Sparkles size={13} />
          </span>
        </footer>
      </main>
      {IS_NATIVE && activeSection === "flashcards" && (
        <NativeFlashcards initSubject={prePick} dark={settingsTheme === "dark"} fc={flashcards} notes={subjectNotes} subjects={subjects.map((x) => x.name)} onBack={goBackSection} setNotice={setNotice} />
      )}
      {IS_NATIVE && activeSection === "grades" && (
        <NativeGrades initSubject={prePick} dark={settingsTheme === "dark"} gr={gradeTracker} subjects={subjects.map((x) => x.name)} tasks={designData ? designData.tasks.map((t) => ({ ...t, completed: t.done })) : []} onBack={goBackSection} setNotice={setNotice} />
      )}
      {IS_NATIVE && activeSection === "subjects" && (
        <NativeNotes dark={settingsTheme === "dark"} loading={notesLoading} notes={subjectNotes} setNotes={setSubjectNotes} subjects={subjects.map((x) => x.name)} tasks={tasks} exams={exams} setExams={setExams} api={nativeApi} normalizeNote={normalizeNote} normalizeExam={normalizeExam} onBack={goBackSection} setNotice={setNotice} examsOn={designData ? designData.examsOn : true} fc={flashcards} grades={designData ? designData.grades : []} onAddSubject={designActions ? designActions.addSubject : null} />
      )}
      {IS_NATIVE && !guestFlowOpen && (
        <DesignShell data={designData} actions={designActions} onTab={designTab} section={activeSection} />
      )}
      <OfflineBanner />
    </div>
  );
}