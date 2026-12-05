"use strict";

const mongoose = require("mongoose");

// What a student did with a recommendation (accept, reject, dismiss, useful, modify). Used only to stop repeating suggestions they
// keep rejecting. It disappears by itself after 180 days, and the student can delete it any time (DELETE /api/intelligence/data).
const schema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    key: { type: String, required: true, maxlength: 80 },
    action: { type: String, enum: ["accept", "reject", "dismiss", "useful", "modify"], required: true },
    at: { type: Date, default: Date.now },
  },
  { versionKey: false }
);
schema.index({ student: 1, at: -1 });
schema.index({ at: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

module.exports = mongoose.models.IntelFeedback || mongoose.model("IntelFeedback", schema);
