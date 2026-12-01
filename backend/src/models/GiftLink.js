const mongoose = require("mongoose");

// "Gift circle": `from` invited `to` to send gem gifts to each other. Gifts only go to people who accepted (status "accepted").
// One row per pair. A row can only be made between two people who are already friends.
const giftLinkSchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    status: { type: String, enum: ["pending", "accepted"], default: "pending", required: true },
  },
  { timestamps: true, versionKey: false }
);
giftLinkSchema.index({ from: 1, to: 1 }, { unique: true });

module.exports = mongoose.models.GiftLink || mongoose.model("GiftLink", giftLinkSchema);
