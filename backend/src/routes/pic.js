"use strict";

// PUT /api/pic          { img: "data:image/jpeg;base64,..." }   save my avatar picture (needs sign-in)
// GET /api/pic/:id?t=   the picture (signed link; used by the phone's notification code, no sign-in)
const express = require("express");
const mongoose = require("mongoose");
const AvatarPic = require("../models/AvatarPic");
const requireAuth = require("../middleware/auth");
const { valid } = require("../services/avatarPic");

const router = express.Router();
const MAX_BYTES = 70 * 1024;

router.put("/", requireAuth, async (req, res) => {
  try {
    const img = String((req.body && req.body.img) || "");
    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(img);
    if (!m) return res.status(400).json({ message: "Send a JPEG picture." });
    const buf = Buffer.from(m[1], "base64");
    if (buf.length < 200 || buf.length > MAX_BYTES) return res.status(400).json({ message: "The picture is too big or too small." });
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) return res.status(400).json({ message: "That is not a JPEG picture." });
    await AvatarPic.updateOne({ user: req.student._id }, { $set: { data: buf } }, { upsert: true });
    res.json({ ok: true });
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).json({ message: "Could not save your picture." });
  }
});

router.get("/:id", async (req, res) => {
  try {
    const id = String(req.params.id || "");
    if (!mongoose.isValidObjectId(id) || !valid(id, String(req.query.t || ""))) return res.status(404).end();
    const row = await AvatarPic.findOne({ user: id }).select("data");   // not lean: data stays a real Buffer
    if (!row || !row.data) return res.status(404).end();
    res.set("Content-Type", "image/jpeg");
    res.set("Cache-Control", "public, max-age=86400");
    res.status(200).send(Buffer.from(row.data));
  } catch (error) {
    req.log?.error?.(error);
    res.status(500).end();
  }
});

module.exports = router;
