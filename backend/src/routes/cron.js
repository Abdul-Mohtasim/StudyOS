"use strict";

// GET or POST /api/cron/emails  with header  Authorization: Bearer <CRON_SECRET>
// Call it every 30-60 minutes from any scheduler (see UPDATE_GUIDE_4_EMAILS.md).

const express = require("express");
const { runEmailJobs } = require("../services/emailJobs");
const { isMailConfigured } = require("../services/mailer");
const { safeEqual } = require("../utils/emailTokens");

const router = express.Router();

async function handle(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res.status(503).json({ error: "CRON_SECRET is not configured on the server." });
  }
  const header = req.headers.authorization || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!provided || !safeEqual(provided, secret)) {
    return res.status(401).json({ error: "Unauthorized." });
  }
  if (!isMailConfigured()) {
    return res.status(503).json({ error: "Email sending is not configured (RESEND_API_KEY or BREVO_API_KEY, and MAIL_FROM)." });
  }
  try {
    const summary = await runEmailJobs();
    return res.status(200).json({ ok: true, ...summary });
  } catch (error) {
    if (req.log) req.log.error({ errorName: error.name, message: error.message }, "Email jobs failed.");
    return res.status(500).json({ error: "Email jobs failed." });
  }
}

// GET or POST /api/cron/nudges  (same secret) : the smart study reminders. Only for students who turned them on; see services/intelligence.js runNudges.
async function nudges(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return res.status(503).json({ error: "CRON_SECRET is not configured on the server." });
  const header = req.headers.authorization || "";
  const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!provided || !safeEqual(provided, secret)) { require("../services/monitor").log("security.cron_unauthorized", { route: "nudges" }); return res.status(401).json({ error: "Unauthorized." }); }
  try {
    return res.status(200).json({ ok: true, ...(await require("../services/intelligence").runNudges()) });
  } catch (error) {
    if (req.log) req.log.error({ errorName: error.name, message: error.message }, "Reminder run failed.");
    return res.status(500).json({ error: "Reminder run failed." });
  }
}
router.get("/nudges", nudges);
router.post("/nudges", nudges);

// GET or POST /api/cron/notify (same secret, every 15 to 30 minutes): the algorithm-based notifications (league, weekly quest, friends studying, learning tips).
function guarded(fn, label) {
  return async (req, res) => {
    const secret = process.env.CRON_SECRET;
    if (!secret) return res.status(503).json({ error: "CRON_SECRET is not configured on the server." });
    const header = req.headers.authorization || "";
    const provided = header.startsWith("Bearer ") ? header.slice(7) : "";
    if (!provided || !safeEqual(provided, secret)) { require("../services/monitor").log("security.cron_unauthorized", { route: label }); return res.status(401).json({ error: "Unauthorized." }); }
    try {
      return res.status(200).json({ ok: true, ...(await fn(req)) });
    } catch (error) {
      if (req.log) req.log.error({ errorName: error.name, message: error.message }, `${label} run failed.`);
      return res.status(500).json({ error: `${label} run failed.` });
    }
  };
}
const notify = guarded(() => require("../services/notifyEngine").runNotify(), "notify");
router.get("/notify", notify);
router.post("/notify", notify);

// POST /api/cron/announce { kind: "news" | "product" | "research", id, title, body } (same secret): an announcement to everyone who allows it.
// Students get it as a push (news and product kinds) or an e-mail (research, or when they switched the e-mail icon on). The same id is never sent twice.
const announce = guarded(async (req) => {
  const b = req.body || {};
  if (!["news", "product", "research"].includes(b.kind) || !b.id || !b.title) throw new Error("kind, id and title are required.");
  return require("../services/notifyEngine").announce({ kind: b.kind, id: String(b.id).slice(0, 60), title: b.title, body: b.body });
}, "announce");
router.post("/announce", announce);

router.get("/emails", handle);
router.post("/emails", handle);

module.exports = router;
