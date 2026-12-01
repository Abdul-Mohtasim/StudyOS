"use strict";

// POST   /api/push/register { token }  remember this phone for push notifications -> { ok, live }
// DELETE /api/push/register { token }  forget it (sign out)
const express = require("express");
const PushToken = require("../models/PushToken");
const requireAuth = require("../middleware/auth");
const { isLive } = require("../services/push");

const router = express.Router();
router.use(requireAuth);

router.post("/register", async (req, res) => {
  try {
    const token = String((req.body && req.body.token) || "").trim();
    if (token.length < 20 || token.length > 4096) return res.status(400).json({ message: "That phone token is not valid." });
    await PushToken.updateOne({ token }, { $set: { user: req.student._id, platform: "android" } }, { upsert: true });
    res.json({ ok: true, live: isLive() });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save this phone for notifications." });
  }
});

router.delete("/register", async (req, res) => {
  try {
    const token = String((req.body && req.body.token) || "").trim();
    if (token) await PushToken.deleteOne({ token, user: req.student._id });
    res.json({ ok: true });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not remove this phone." });
  }
});

module.exports = router;
