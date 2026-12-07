"use strict";

const express = require("express");
const requireAuth = require("../middleware/auth");
const words = require("../services/wordMatch");
const games = require("../services/wordGames");
const quiz = require("../services/wordQuiz");
const practice = require("../services/wordPractice");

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
// Word games and the Daily Challenge (see services/wordGames.js)
// GET  /api/words/daily                       -> { status: new | live | done, streak, subject, result }
// POST /api/words/daily/start                 -> { round }  (once a day; the same questions for everyone)
// POST /api/words/game/start { game: unscramble | missing | tf, mode: en | sub, subject, idem } -> { round }
// POST /api/words/game/finish { id, done: [question ids answered right], wrong, maxCombo, activeMs } -> { result, chest, adapt }
// GET  /api/words/progress                    -> levels, accuracy per subject, rounds per game, daily streak
router.get("/daily", async (req, res) => {
  try { send(res, await games.dailyState(req.student._id)); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not load the Daily Challenge." }); }
});
router.post("/daily/start", async (req, res) => {
  try { send(res, await games.dailyStart(req.student._id)); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not start the Daily Challenge." }); }
});
router.post("/game/start", async (req, res) => {
  try { send(res, await games.startGame(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not start the round." }); }
});
router.post("/game/finish", async (req, res) => {
  try { send(res, await games.finishGame(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not save the round. Try again." }); }
});
// Card practice XP (see services/wordPractice.js)
// POST /api/words/practice/claim { idem, game, ids: [flashcard ids answered right], wrong, maxCombo, activeMs } -> { result: { counted, xp, xpPaid, skippedNew, skippedUsed, ... } }
router.post("/practice/claim", async (req, res) => {
  try { send(res, await practice.claim(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not add XP." }); }
});

// Exam Quiz (see services/wordQuiz.js)
// GET  /api/words/quiz/weak                   -> { missed, subjects: [weakest subjects] }
// POST /api/words/quiz/start { subject: key | "vocab" | "mix" | "weak", type: mcq | term | name | tf | spell | speed | mixed, diff: easy | normal | hard, idem } -> { round }
// POST /api/words/quiz/finish { id, ans: [[question id, chosen option], ...], activeMs } -> { result, review, per, missed }
router.get("/quiz/weak", async (req, res) => {
  try { send(res, await quiz.weak(req.student._id)); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not load your weak topics." }); }
});
router.post("/quiz/start", async (req, res) => {
  try { send(res, await quiz.startQuiz(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not start the quiz." }); }
});
router.post("/quiz/finish", async (req, res) => {
  try { send(res, await quiz.finishQuiz(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not save the quiz. Try again." }); }
});
router.get("/progress", async (req, res) => {
  try { send(res, await games.progress(req.student._id)); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not load your progress." }); }
});
router.post("/finish", async (req, res) => {
  try { send(res, await words.finish(req.student._id, req.body || {})); }
  catch (error) { req.log?.error?.(error); res.status(500).json({ message: "Could not save the round. Try again." }); }
});

module.exports = router;
