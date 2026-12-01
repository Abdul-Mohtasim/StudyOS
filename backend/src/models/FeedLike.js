const mongoose = require("mongoose");

// One heart on one Feed card. `key` names the card: "<ownerId>:<kind>:<YYYY-MM-DD>".
// One row per (card, person), so a double tap can never count twice.
const feedLikeSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 80, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
  },
  { timestamps: true, versionKey: false }
);
feedLikeSchema.index({ key: 1, user: 1 }, { unique: true });

module.exports = mongoose.models.FeedLike || mongoose.model("FeedLike", feedLikeSchema);
