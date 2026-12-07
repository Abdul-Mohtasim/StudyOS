const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    type: {
      type: String,
      enum: ["friend_request", "friend_accepted", "new_follower", "gems", "streak", "congrats", "gift", "like", "comment", "system", "invite", "nudge", "quest", "group", "league", "freeze", "announce", "product", "tip"],
      required: true,
    },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, default: "", maxlength: 300 },
    // Student id of the person this is about (friend requests), so the app can show buttons.
    from: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null },
    // The Feed card this is about (likes and comments), so the same person is not announced twice.
    ref: { type: String, default: "", maxlength: 80 },
    // True once a push reached at least one of the person's phones (the app then does not show its own copy).
    pushed: { type: Boolean, default: false },
    read: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);

notificationSchema.index({ student: 1, createdAt: -1 });
// Notifications disappear by themselves after 60 days.
notificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 24 * 60 * 60 });

// Every new notification is also pushed to the person's phones (see services/push.js). Awaited, so it finishes
// before a serverless host stops the request. It never throws.
notificationSchema.post("save", async function (doc) {
  try {
    if (!doc || !doc.student || doc.read) return;
    // The student's own choices (Notifications settings): a switched-off kind is still kept in the in-app list but is not pushed to the phone.
    try { if (!require("../services/notifPrefs").allowsPush(await require("../services/notifPrefs").get(doc.student), doc.type)) return; } catch { /* if the choices cannot be read, push as before */ }
    const tag = doc.ref ? `${doc.type}:${require("crypto").createHash("md5").update(doc.ref).digest("hex").slice(0, 16)}` : "";
    const r = await require("../services/push").pushToUser(doc.student, { title: doc.title, body: doc.body, type: doc.type, ref: doc.ref, tag, fromId: doc.from });
    if (r && r.sent > 0) await doc.constructor.updateOne({ _id: doc._id }, { $set: { pushed: true } });
  } catch { /* the in-app notification is already saved */ }
});

module.exports = mongoose.models.Notification || mongoose.model("Notification", notificationSchema);
