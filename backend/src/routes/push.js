"use strict";

// POST   /api/push/register { token }  remember this phone for push notifications -> { ok, live }
// DELETE /api/push/register { token }  forget it (sign out)
const express = require("express");
const PushToken = require("../models/PushToken");
const requireAuth = require("../middleware/auth");
const { isLive, pushToUser } = require("../services/push");

const router = express.Router();
router.use(requireAuth);

router.post("/register", async (req, res) => {
  try {
    const token = String((req.body && req.body.token) || "").trim();
    if (token.length < 20 || token.length > 4096) return res.status(400).json({ message: "That phone token is not valid." });
    const cap = Number(req.body && req.body.cap) === 2 ? 2 : 1;
    await PushToken.updateOne({ token }, { $set: { user: req.student._id, platform: "android", cap } }, { upsert: true });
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

// POST /api/push/test -> sends a test push to this account's phones and says what happened (for finding problems)
router.post("/test", async (req, res) => {
  try {
    const out = await pushToUser(req.student._id, { title: "StudyOS test", body: "Push notifications work on this phone.", type: "comment", ref: "", tag: "test", fromId: req.student._id });
    res.json(out);
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not run the test." });
  }
});

module.exports = router;
