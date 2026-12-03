const mongoose = require("mongoose");

// A gem gift that was sent but not received yet. The receiver taps "Receive gifts" and claims every unclaimed row at once.
const giftInboxSchema = new mongoose.Schema(
  {
    from: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    to: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    claimedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);
giftInboxSchema.index({ to: 1, claimedAt: 1 });

module.exports = mongoose.models.GiftInbox || mongoose.model("GiftInbox", giftInboxSchema);
