const mongoose = require("mongoose");

const KINDS = ["heart", "fire", "star", "bolt", "smile"];

// One reaction on one Feed card. `key` names the card: "<ownerId>:<kind>:<YYYY-MM-DD>".
// One row per (card, person), so a double tap can never count twice. Changing your reaction updates `kind`.
const feedLikeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 80, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    kind: { type: String, enum: KINDS, default: "heart" },
  },
  { timestamps: true, versionKey: false }
);
feedLikeSchema.index({ key: 1, user: 1 }, { unique: true });

module.exports = mongoose.models.FeedLike || mongoose.model("FeedLike", feedLikeSchema);
module.exports.REACTIONS = KINDS;
