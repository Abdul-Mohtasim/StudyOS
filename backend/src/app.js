
const express = require("express");
const cors = require("cors");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const pinoHttp = require("pino-http");
const corsOptions = require("./config/cors");
const { compress, guard, apiHeaders } = require("./middleware/performance");

const authRoutes = require("./routes/auth");
const taskRoutes = require("./routes/tasks");
const noteRoutes = require("./routes/notes");
const focusSessionsRouter = require("./routes/focusSessions");
const plannerRoutes = require("./routes/planner");
const settingsRoutes = require("./routes/settings");
const examRoutes = require("./routes/exams");
const flashcardRoutes = require("./routes/flashcards");
const gradeRoutes = require("./routes/grades");
const accountEmailRoutes = require("./routes/accountEmail");
const emailRoutes = require("./routes/email");
const cronRoutes = require("./routes/cron");
const friendRoutes = require("./routes/friends");
const gemRoutes = require("./routes/gems");
const shopRoutes = require("./routes/shop");
const chestRoutes = require("./routes/chests");
const wordRoutes = require("./routes/words");
const intelligenceRoutes = require("./routes/intelligence");
const giftRoutes = require("./routes/gifts");
const feedRoutes = require("./routes/feed");
const pushRoutes = require("./routes/push");
const picRoutes = require("./routes/pic");
const leagueRoutes = require("./routes/league");
const notificationRoutes = require("./routes/notifications");
const supportRoutes = require("./routes/support");
const onboardingRoutes = require("./routes/onboarding");
const scoreRoutes = require("./routes/score");
const Student = require("./models/Student");
const { computeStudyScore } = require("./services/studyScore");
const { scorePage, notFound: scoreNotFound } = require("./pages/scorePage");
const { helpPage, feedbackPage } = require("./pages/helpPages");
const {
  connectDatabase,
  isDatabaseConnected,
} = require("./config/database");

const app = express();

app.set("trust proxy", 1);
app.disable("x-powered-by");

// Cheap "is the process alive" check for load balancers. It answers before anything
// else runs (no database, no logging), so it stays fast even under heavy load.
app.get(["/api/ping", "/api/health/live"], cors(corsOptions), (req, res) => {
  res.status(200).json({ status: "ok", pid: process.pid });
});


app.use(
  helmet({
    crossOriginOpenerPolicy: {
      policy: "same-origin-allow-popups",
    },
  })
);

app.options(/.*/, cors(corsOptions));
app.use(cors(corsOptions));

// Feedback form: mounted first, before compression / overload guard / JSON parsing, and it reads its own body.
// (On Vercel the request body can already be read by the platform, which made express.json fail with
// "Internal server error". The route handles both cases itself.)
app.use("/api/support", supportRoutes);

// Smaller answers (gzip) and "busy, retry" instead of freezing when overloaded.
// (After CORS, so the browser can read the "busy" answer and retry.)
app.use(compress());
app.use("/api", guard());
app.use("/api", apiHeaders);


app.use(express.json({ limit: "100kb" }));

app.use(
  pinoHttp({
    autoLogging: {
      ignore: (req) => req.url === "/api/health" || req.url === "/api/health/live" || req.url === "/api/ping",
    },
    redact: [
      "req.headers.authorization",
      "req.headers.cookie",
      "res.headers.set-cookie",
      "req.body.credential",
    ],
  })
);

// Limits are per IP address. Many students can share one school/mobile-network address,
// so the general limit is generous; sign-in endpoints have their own stricter limit.
const skipLimit = (req) =>
  req.method === "OPTIONS" ||
  req.path === "/health" ||
  req.path === "/health/live" ||
  req.path === "/ping" ||
  req.path.startsWith("/cron/");

const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.API_RATE_LIMIT) || 3000,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  skip: skipLimit,
  message: {
    error: "Too many requests. Please try again later.",
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.AUTH_RATE_LIMIT) || 150,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  message: {
    error: "Too many sign-in attempts. Please wait a few minutes and try again.",
  },
});

app.use("/api", apiLimiter);
app.use(["/api/auth/login", "/api/auth/register", "/api/auth/google"], authLimiter);

app.use("/api", async (req, res, next) => {
  try {
    await connectDatabase();
    next();
  } catch (err) {
    if (req.log) {
      req.log.error(
        { err },
        "Database connection failed"
      );
    }

    return res.status(503).json({
      error: "Database is temporarily unavailable. Please try again.",
    });
  }
});

// Register API routes once.
app.use("/api/auth", authRoutes);
app.use("/api/auth", accountEmailRoutes);
// Any successful change to data the intelligence reads (cards, scores, notes, exams, planner, settings, tasks) drops that student's cached analysis.
app.use(["/api/tasks", "/api/notes", "/api/flashcards", "/api/grades", "/api/exams", "/api/planner", "/api/settings", "/api/focus-sessions"], (req, res, next) => {
  if (req.method !== "GET" && req.method !== "HEAD" && req.method !== "OPTIONS") {
    res.on("finish", () => { try { if (res.statusCode < 400 && req.student) require("./services/intelligence").invalidate(req.student._id); } catch (_) { /* cache only */ } });
  }
  next();
});
app.use("/api/tasks", taskRoutes);
app.use("/api/notes", noteRoutes);
app.use("/api/focus-sessions", focusSessionsRouter);
app.use("/api/planner", plannerRoutes);
app.use("/api/settings", settingsRoutes);
app.use("/api/exams", examRoutes);
app.use("/api/flashcards", flashcardRoutes);
app.use("/api/grades", gradeRoutes);
app.use("/api/email", emailRoutes);
app.use("/api/cron", cronRoutes);
app.use("/api/friends", friendRoutes);
app.use("/api/gems", gemRoutes);
app.use("/api/shop", shopRoutes);
app.use("/api/chests", chestRoutes);
app.use("/api/words", wordRoutes);
app.use("/api/intelligence", intelligenceRoutes);
app.use("/api/gifts", giftRoutes);
app.use("/api/feed", feedRoutes);
app.use("/api/push", pushRoutes);
app.use("/api/pic", picRoutes);
app.use("/api/league", leagueRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/onboarding", onboardingRoutes);
app.use("/api/score", scoreRoutes);

// Public Help Center and Feedback pages (the app opens these in the phone's browser).
// They use a few inline styles and scripts and Google Fonts, so they get their own content security policy.
const PAGE_CSP =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; " +
  "font-src https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";
const sendPage = (build) => (req, res) => {
  res.set({
    "Content-Security-Policy": PAGE_CSP,
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "public, max-age=300",
  });
  res.send(build(req.query || {}));
};
app.get(["/help", "/help/"], sendPage(helpPage));
app.get(["/help/feedback", "/help/feedback/"], sendPage(feedbackPage));

// Public Study Score page (the link behind "Add to LinkedIn"). Only works while the student has the public link turned on.
// Lives outside /api, so it connects to the database itself and has its own, stricter rate limit.
const scoreLimiter = rateLimit({ windowMs: 5 * 60 * 1000, limit: Number(process.env.SCORE_PAGE_LIMIT) || 120, standardHeaders: "draft-8", legacyHeaders: false, message: "Too many requests. Please try again later." });
const SCORE_CSP = "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const SCORE_CACHE = new Map(); // id -> { at, html }  (one minute, so a switched-off link disappears quickly)
app.get("/score/:id", scoreLimiter, async (req, res) => {
  const headers = { "Content-Security-Policy": SCORE_CSP, "Content-Type": "text/html; charset=utf-8", "X-Robots-Tag": "noindex, nofollow", "Referrer-Policy": "no-referrer" };
  const id = String(req.params.id || "");
  if (!/^[A-Za-z0-9_-]{16,40}$/.test(id)) return res.status(404).set({ ...headers, "Cache-Control": "no-store" }).send(scoreNotFound());
  try {
    const hit = SCORE_CACHE.get(id);
    if (hit && Date.now() - hit.at < 60000) return res.set({ ...headers, "Cache-Control": "public, max-age=60" }).send(hit.html);
    await connectDatabase();
    const st = await Student.findOne({ scoreShareId: id, scoreShareOn: true }).select("name displayName scoreTz").lean();
    if (!st) { SCORE_CACHE.delete(id); return res.status(404).set({ ...headers, "Cache-Control": "no-store" }).send(scoreNotFound()); }
    const html = scorePage(st, await computeStudyScore(st._id, st.scoreTz || 0));
    if (SCORE_CACHE.size > 500) SCORE_CACHE.clear();
    SCORE_CACHE.set(id, { at: Date.now(), html });
    res.set({ ...headers, "Cache-Control": "public, max-age=60" }).send(html);
  } catch (error) {
    if (req.log) req.log.error({ err: error }, "Score page failed");
    res.status(500).set({ ...headers, "Cache-Control": "no-store" }).send(scoreNotFound());
  }
});

// Developer dashboard: what new students answered (where they heard about StudyOS, goals, subjects...).
// Open /admin/onboarding and type the ADMIN_KEY once; the key stays in this browser tab only.
const ADMIN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>StudyOS onboarding answers</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:0;background:#0f1317;color:#ebe8ea}main{max-width:1000px;margin:0 auto;padding:20px 14px 60px}h1{font-size:22px}h2{font-size:13px;letter-spacing:.1em;text-transform:uppercase;color:#8f9ca8;margin:0 0 8px}
.g{display:grid;grid-template-columns:repeat(auto-fit,minmax(230px,1fr));gap:12px}.c{background:#1b2128;border-radius:14px;padding:14px}.r{display:flex;justify-content:space-between;gap:8px;padding:3px 0}.bar{height:5px;background:#2f3a44;border-radius:3px;margin-bottom:4px}.bar i{display:block;height:5px;background:#c9b8c3;border-radius:3px}
table{width:100%;border-collapse:collapse;font-size:13px}td,th{text-align:left;padding:6px 8px;border-bottom:1px solid #2f3a44;vertical-align:top}th{color:#8f9ca8;font-weight:700}.w{overflow-x:auto}input,button{font:inherit;padding:8px 12px;border-radius:10px;border:1px solid #3b4752;background:#151b20;color:#ebe8ea}button{background:#c9b8c3;color:#1b1e25;font-weight:700;cursor:pointer}#err{color:#e8776a}</style></head>
<body><main><h1>StudyOS: new student answers</h1><p><input id="k" type="password" placeholder="Admin key"> <button id="go">Load</button> <span id="err"></span></p><div id="out"></div></main>
<script>
var out=document.getElementById("out"),err=document.getElementById("err"),k=document.getElementById("k");
k.value=sessionStorage.getItem("ak")||"";
function el(t,c,x){var e=document.createElement(t);if(c)e.className=c;if(x!==undefined)e.textContent=x;return e}
function card(title,rows,max){var c=el("div","c");c.appendChild(el("h2","",title));if(!rows.length)c.appendChild(el("div","","No answers yet"));rows.forEach(function(r){var d=el("div");var l=el("div","r");l.appendChild(el("span","",String(r.value)));l.appendChild(el("b","",String(r.count)));var b=el("div","bar"),i=el("i");i.style.width=Math.round(r.count/max*100)+"%";b.appendChild(i);d.appendChild(l);d.appendChild(b);c.appendChild(d)});return c}
function load(){err.textContent="";sessionStorage.setItem("ak",k.value);fetch("/api/onboarding/stats",{headers:{Authorization:"Bearer "+k.value}}).then(function(r){return r.json().then(function(j){if(!r.ok)throw new Error(j.error||"Failed");return j})}).then(function(s){
out.textContent="";out.appendChild(el("p","",s.total+" phones answered, "+s.signedUp+" created an account."));
var g=el("div","g");[["Where they heard about StudyOS",s.heard],["Studying for",s.why],["Mode",s.mode],["Daily goal (min)",s.goalMin],["Best time",s.bestTime],["Wants from StudyOS",s.wants],["Subjects",s.subjects]].forEach(function(p){var m=Math.max.apply(null,p[1].map(function(r){return r.count}).concat([1]));g.appendChild(card(p[0],p[1],m))});out.appendChild(g);
out.appendChild(el("h2","","Latest 100 students"));var w=el("div","w"),t=el("table"),h=el("tr");["Updated","Student","Heard","Studying for","Subjects","Wants","Goal","Best time","Exam / focus"].forEach(function(x){h.appendChild(el("th","",x))});t.appendChild(h);
s.recent.forEach(function(r){var tr=el("tr");[new Date(r.at).toLocaleString(),r.student?(r.student.name+" ("+r.student.email+")"):"not signed up yet",r.heard,r.why,(r.subjects||[]).join(", "),(r.wants||[]).join(", "),r.goalMin?r.goalMin+" min":"",r.bestTime,r.examIso||r.focus||""].forEach(function(x){tr.appendChild(el("td","",x))});t.appendChild(tr)});w.appendChild(t);out.appendChild(w)}).catch(function(e){err.textContent=e.message})}
document.getElementById("go").onclick=load;if(k.value)load();
</script></body></html>`;
app.get(["/admin/onboarding", "/admin/onboarding/"], (req, res) => {
  res.set({
    "Content-Security-Policy": "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'",
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Robots-Tag": "noindex",
  });
  res.send(ADMIN_PAGE);
});

app.get("/", (req, res) => {
  res.json({
    name: "Study OS API",
    status: "running",
  });
});

app.get("/api/health", (req, res) => {
  const databaseConnected = isDatabaseConnected();

  res.status(databaseConnected ? 200 : 503).json({
    status: databaseConnected ? "ok" : "unavailable",
    service: "study-os-api",
    database: databaseConnected ? "connected" : "disconnected",
    timestamp: new Date().toISOString(),
  });
});

app.use((req, res) => {
  res.status(404).json({
    error: "Route not found",
  });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  if (err.type === "entity.too.large") {
    return res.status(413).json({
      error: "Request body is too large.",
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      error: "Invalid JSON request body.",
    });
  }

  if (req.log) {
    req.log.error({ err }, "Request failed");
  } else {
    console.error("Request failed:", err.message);
  }

  return res.status(500).json({
    error: "Internal server error",
  });
});

module.exports = app;
