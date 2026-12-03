const mongoose = require("mongoose");

// One phone (Firebase token) that should get push notifications for one student.
// A token belongs to whoever registered it last, so a phone that changes account never gets the old account's messages.
const pushTokenSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    token: { type: String, required: true, unique: true, maxlength: 4096 },
    platform: { type: String, default: "android", maxlength: 20 },
    // 2 = this phone has the app's own notification code (picture + name notifications); 1 = older app, gets the plain format.
    cap: { type: Number, default: 1, min: 1, max: 9 },
  },
  { timestamps: true, versionKey: false }
);
// Tokens that were not refreshed for 90 days are dropped (the app registers again every time it opens).
pushTokenSchema.index({ updatedAt: 1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });

module.exports = mongoose.models.PushToken || mongoose.model("PushToken", pushTokenSchema);
