"use strict";

const mongoose = require("mongoose");

// One row per chest a student has earned. It is the claim, the idempotency lock and the reward history in one place:
//   source + sourceKey say WHAT earned it (a task id, a focus session id, a day for the daily goal, a badge key) and are unique per
//   student, so the same task or badge can never pay a second chest, however often the app asks.
//   status: pending (earned, not opened) -> opening (an open request is working on it) -> opened. "seeded" marks a badge that was
//   already unlocked when chests started, so it does not pay (see services/chests.js).
const chestClaimSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    source: { type: String, enum: ["task", "focus", "goal", "badge", "words"], required: true },
    sourceKey: { type: String, required: true, maxlength: 80 },
    chest: { type: String, enum: ["common", "rare", "epic"], required: true },
    status: { type: String, enum: ["pending", "opening", "opened", "seeded"], default: "pending" },
    drawn: { type: Boolean, default: false },           // the prizes are drawn and saved here BEFORE they are paid, so a crash can be finished safely
    reward: { type: mongoose.Schema.Types.Mixed, default: null },
    bonus: { type: mongoose.Schema.Types.Mixed, default: null },
    adapt: { type: mongoose.Schema.Types.Mixed, default: null },   // the adaptive adjustments that influenced this draw (see services/intel/rewardsAdapt.js)
    openingAt: { type: Date, default: null },
    openedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

chestClaimSchema.index({ student: 1, source: 1, sourceKey: 1 }, { unique: true });
chestClaimSchema.index({ student: 1, status: 1, createdAt: -1 });
chestClaimSchema.index({ student: 1, openedAt: -1 });

module.exports = mongoose.models.ChestClaim || mongoose.model("ChestClaim", chestClaimSchema);
