"use strict";

// Push notifications through Firebase Cloud Messaging (HTTP v1). It uses google-auth-library, which is already installed.
// Set FIREBASE_SERVICE_ACCOUNT in the server settings to the whole service-account JSON (one line). Without it nothing is sent
// and the app keeps using its own in-app checks.
const { GoogleAuth } = require("google-auth-library");
const PushToken = require("../models/PushToken");

let auth = null, account = null, tried = false;
function load() {
  if (tried) return account;
  tried = true;
  try {
    const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
    if (!raw) return null;
    const j = JSON.parse(raw.trim().startsWith("{") ? raw : Buffer.from(raw, "base64").toString("utf8"));
    if (!j.project_id || !j.client_email || !j.private_key) return null;
    j.private_key = String(j.private_key).replace(/\\n/g, "\n");
    account = j;
    auth = new GoogleAuth({ credentials: j, scopes: ["https://www.googleapis.com/auth/firebase.messaging"] });
  } catch {
    account = null;
  }
  return account;
}
const isLive = () => !!load();

const CHANNEL = { like: "studyos-feed", comment: "studyos-feed", streak: "studyos-feed" };
const channelOf = (type) => CHANNEL[type] || "studyos-friends";

const str = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, String(v == null ? "" : v)]));

// Phones with the app's own notification code get a DATA message: the app builds the notification itself (sender's picture,
// name in the header line). Older phones get the plain notification message the system draws.
async function sendOne(token, msg, access, rich) {
  const message = rich
    ? {
        token,
        data: str({ sx: "1", type: msg.type, ref: msg.ref, t: msg.title, b: msg.body, ic: msg.icon, tag: msg.tag, ch: channelOf(msg.type) }),
        android: { priority: "HIGH" },
      }
    : {
        token,
        notification: { title: msg.title, body: msg.body || "" },
        data: str({ type: msg.type, ref: msg.ref }),
        android: {
          priority: "HIGH",
          notification: { channel_id: channelOf(msg.type), icon: "ic_stat_studyos", sound: "studyos_notify", ...(msg.tag ? { tag: String(msg.tag).slice(0, 60) } : {}) },
        },
      };
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify({ message }),
  });
  if (res.ok) return { r: "ok" };
  let text = "";
  try { text = await res.text(); } catch { /* ignore */ }
  const why = `${res.status} ${text.replace(/\s+/g, " ").slice(0, 220)}`;
  if (res.status === 404 || /UNREGISTERED/.test(text)) return { r: "dead", why };
  return { r: "fail", why };
}

// Sends one message to every phone of one student. Never throws. Returns { live, tokens, sent, error }.
// `tag` makes a newer message replace an older one of the same card. `fromId` is who it is about (their picture is shown).
async function pushToUser(userId, { title, body, type, ref, tag, fromId }) {
  const out = { live: false, tokens: 0, sent: 0, error: "" };
  try {
    if (!load()) { out.error = "FIREBASE_SERVICE_ACCOUNT is missing or not valid JSON on the server."; return out; }
    out.live = true;
    const rows = await PushToken.find({ user: userId }).select("token cap").limit(8).lean();
    out.tokens = rows.length;
    if (!rows.length) { out.error = "This account has no phone registered for push yet."; return out; }
    const client = await auth.getClient();
    const t = await client.getAccessToken();
    const access = t && (t.token || t);
    if (!access) { out.error = "Could not get a Google access token with the service account."; return out; }
    let icon = "";
    if (rows.some((r) => (r.cap || 1) >= 2)) { try { icon = await require("./avatarPic").iconFor(fromId); } catch { icon = ""; } }
    const msg = { title: String(title || "StudyOS").slice(0, 120), body: String(body || "").slice(0, 300), type: type || "", ref: ref || "", tag: tag || "", icon };
    const dead = [];
    await Promise.all(rows.map(async (r) => {
      try {
        const o = await sendOne(r.token, msg, access, (r.cap || 1) >= 2);
        if (o.r === "ok") out.sent++;
        else { out.error = o.why || "send failed"; if (o.r === "dead") dead.push(r.token); }
      } catch (err) { out.error = String((err && err.message) || err).slice(0, 200); }
    }));
    if (dead.length) await PushToken.deleteMany({ token: { $in: dead } });
    return out;
  } catch (err) {
    out.error = String((err && err.message) || err).slice(0, 200);
    return out;
  }
}

module.exports = { pushToUser, isLive };
