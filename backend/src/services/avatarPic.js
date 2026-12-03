"use strict";

// Links to a student's picture for push notifications. The link carries a signature, so only links made by this server work
// (a picture cannot be fetched by guessing a student id).
const crypto = require("crypto");
const AvatarPic = require("../models/AvatarPic");

const secret = () => process.env.JWT_SECRET || "";
const base = () => String(process.env.PUBLIC_API_URL || process.env.API_PUBLIC_URL || "https://study-os-backend-psi.vercel.app").replace(/\/+$/, "");
const sign = (id) => crypto.createHmac("sha256", secret()).update("pic:" + String(id)).digest("hex").slice(0, 24);
function valid(id, sig) {
  if (!secret() || typeof sig !== "string" || sig.length !== 24) return false;
  const a = Buffer.from(sign(id)), b = Buffer.from(sig);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// The best picture link for a student: the avatar picture the app uploaded, else their https profile photo, else "".
async function iconFor(fromId) {
  if (!fromId || !secret()) return "";
  try {
    const pic = await AvatarPic.findOne({ user: fromId }).select("updatedAt").lean();
    if (pic) return `${base()}/api/pic/${String(fromId)}?t=${sign(fromId)}&v=${new Date(pic.updatedAt).getTime()}`;
    const Student = require("../models/Student");
    const s = await Student.findById(fromId).select("picture").lean();
    const p = s && s.picture;
    if (typeof p === "string" && /^https:\/\//.test(p) && p.length <= 1000) return p;
  } catch { /* no picture: the notification still shows */ }
  return "";
}

module.exports = { sign, valid, iconFor };
