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

const CHANNEL = { like: "studyos-feed", comment: "studyos-feed" };

async function sendOne(token, msg, access) {
  const body = {
    message: {
      token,
      notification: { title: msg.title, body: msg.body || "" },
      data: Object.fromEntries(Object.entries(msg.data || {}).map(([k, v]) => [k, String(v)])),
      android: {
        priority: "HIGH",
        notification: { channel_id: msg.channel || "studyos-friends", icon: "ic_stat_studyos", sound: "studyos_notify" },
      },
    },
  };
  const res = await fetch(`https://fcm.googleapis.com/v1/projects/${account.project_id}/messages:send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.ok) return "ok";
  let text = "";
  try { text = await res.text(); } catch { /* ignore */ }
  if (res.status === 404 || /UNREGISTERED|INVALID_ARGUMENT/.test(text)) return "dead";
  return "fail";
}

// Sends one message to every phone of one student. Never throws.
async function pushToUser(userId, { title, body, type, ref }) {
  try {
    if (!load()) return 0;
    const rows = await PushToken.find({ user: userId }).select("token").limit(8).lean();
    if (!rows.length) return 0;
    const client = await auth.getClient();
    const t = await client.getAccessToken();
    const access = t && (t.token || t);
    if (!access) return 0;
    let sent = 0;
    const dead = [];
    await Promise.all(rows.map(async (r) => {
      try {
        const out = await sendOne(r.token, { title: String(title || "StudyOS").slice(0, 120), body, channel: CHANNEL[type], data: { type: type || "", ref: ref || "" } }, access);
        if (out === "ok") sent++;
        else if (out === "dead") dead.push(r.token);
      } catch { /* one phone failing must not stop the others */ }
    }));
    if (dead.length) await PushToken.deleteMany({ token: { $in: dead } });
    return sent;
  } catch {
    return 0;
  }
}

module.exports = { pushToUser, isLive };
