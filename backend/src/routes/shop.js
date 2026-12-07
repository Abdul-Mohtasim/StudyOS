"use strict";

const express = require("express");
const requireAuth = require("../middleware/auth");
const shop = require("../services/shop");

const router = express.Router();
router.use(requireAuth);

function send(res, result) {
  if (result.ok) return res.json(result.state);
  return res.status(result.status || 400).json({ message: result.message, ...(result.state || {}) });
}

// GET /api/shop -> { gems, freezes, doubleUntil, protectedDays, owned, prices, packs, live }
//   owned  = premium items this account has bought, for example ["sound", "theme_ocean"]
//   prices = price of every item (and the gift amount)
//   live   = which items are finished and can be bought
router.get("/", async (req, res) => {
  try {
    const state = await shop.state(req.student._id);
    res.json({ ...state, prices: shop.prices(), packs: shop.packs(), live: shop.live() });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not load the shop." });
  }
});

// POST /api/shop/buy { item, date? }
//   item: any key from the catalog (see services/shop.js)
//   date: "YYYY-MM-DD", only for item "repair" (the missed day to bring back)
//   qty:  how many (a pack size from `packs`; default 1)
router.post("/buy", async (req, res) => {
  try {
    const item = String(req.body?.item || "").slice(0, 40);
    const date = typeof req.body?.date === "string" ? req.body.date.slice(0, 10) : "";
    const qty = Number.isInteger(req.body?.qty) ? req.body.qty : 1;
    send(res, await shop.buy(req.student._id, item, { date, qty }));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not complete that purchase." });
  }
});

// POST /api/shop/protect { date: "YYYY-MM-DD" } -> uses one Streak Freeze for that day
router.post("/protect", async (req, res) => {
  try {
    const result = await shop.protect(req.student._id, req.body?.date);
    send(res, result);
    // "Streak Freeze Used": tell the student (push and/or e-mail, as chosen in Notifications > Reminders). Never delays or breaks the answer.
    if (result && result.ok) require("../services/notifyEngine").freezeUsed(req.student, req.body?.date, result.state).catch(() => {});
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not use the Streak Freeze." });
  }
});

// POST /api/shop/gift { userId } -> sends 25 gems to a friend
router.post("/gift", async (req, res) => {
  try {
    send(res, await shop.gift(req.student._id, req.body?.userId));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not send that gift." });
  }
});

// POST /api/shop/chest { kind: "early" | "night" } -> opens a Special Offers chest
//   -> { reward: { gems, freeze, doubleMin }, gems, freezes, doubleUntil, chestAt, ... }
router.post("/chest", async (req, res) => {
  try {
    const result = await shop.openChest(req.student._id, String(req.body?.kind || ""));
    if (result.ok) return res.json({ ...result.state, reward: result.reward });
    res.status(result.status || 400).json({ message: result.message, ...(result.state || {}) });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not open the chest." });
  }
});

module.exports = router;
