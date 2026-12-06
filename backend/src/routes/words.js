"use strict";

const express = require("express");
const requireAuth = require("../middleware/auth");
const words = require("../services/wordMatch");

const router = express.Router();
router.use(requireAuth);

const send = (res, r) => {
  if (!r) return res.status(404).json({ message: "Account not found." });
  if (r.ok === false) { const { status, ...rest } = r; return res.status(status || 400).json(rest); }
  const { ok, ...rest } = r;
  return res.json(rest);
};

// GET  /api/words/state            -> { timerBoosts, level, bestCombo, dayXp, dayCap, seconds, target, milestones }
// POST /api/words/start  { mode: "en" | "ur", idem, blaster? }                       -> { round: { id, title, pairs, seconds, ... }, timerBoosts }
//      takes one Timer Boost. The same idem sent again gives the same round and costs nothing more.
// POST /api/words/finish { id, matched: [pair ids], wrong, maxCombo, activeMs } -> { result, level, bestCombo, timerBoosts, chest }
// Every route works on the signed-in student only. A student id is never accepted from the phone.
router.get("/state", async (req, res) => {
  try { send(res, await words.state(req.student._id)); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not load Word Match." }); }
});
router.post("/start", async (req, res) => {
  try { send(res, await words.start(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not start the round. Your Timer Boost was not used." }); }
});
// POST /api/words/extend { id, idem } -> { seconds, durationMs, timerBoosts }
//      the clock ran out: one Timer Boost buys one more minute for that round. The same idem sent again costs nothing more.
router.post("/extend", async (req, res) => {
  try { send(res, await words.extend(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not add the extra minute. Your Timer Boost was not used." }); }
});
router.post("/finish", async (req, res) => {
  try { send(res, await words.finish(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not save the round. Try again." }); }
});

module.exports = router;
