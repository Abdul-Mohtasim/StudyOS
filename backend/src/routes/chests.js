"use strict";

const express = require("express");
const requireAuth = require("../middleware/auth");
const chests = require("../services/chests");

const router = express.Router();
router.use(requireAuth);

// GET /api/chests/state -> { newBadges: [{ key, chest }], pending: [{ id, chest, source, key }] }
//   newBadges = badges the server counts as unlocked that have not paid their chest yet (these are the NEW tags)
//   pending   = chests earned by tasks, focus sessions or the daily goal that were not opened yet
router.get("/state", async (req, res) => {
  try {
    res.json(await chests.state(req.student._id));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your chests." });
  }
});

// GET /api/chests/collection -> boosts, Streak Freezes, unlocks, collectibles, reward history, odds, waiting chests
router.get("/collection", async (req, res) => {
  try {
    res.json(await chests.collection(req.student._id));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load your rewards." });
  }
});

// POST /api/chests/open { id }                      opens a chest that is waiting
// POST /api/chests/open { source: "badge", key }    opens the chest of a NEW badge
//   -> the shop fields (gems, freezes, doubleUntil, owned, xpBoost) + { chest, reward, bonus }
router.post("/open", async (req, res) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    const spec = {};
    if (typeof body.id === "string") spec.id = body.id.slice(0, 40);
    if (body.source === "badge") { spec.source = "badge"; spec.key = typeof body.key === "string" ? body.key.slice(0, 40) : ""; }
    const result = await chests.open(req.student._id, spec);
    if (result.ok) return res.json({ ...result.state, chest: result.chest, source: result.source, reward: result.reward, bonus: result.bonus || null, replay: !!result.replay });
    res.status(result.status || 400).json({ message: result.message, code: result.code || "" });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not open the chest. Nothing was lost, please try again." });
  }
});

module.exports = router;
