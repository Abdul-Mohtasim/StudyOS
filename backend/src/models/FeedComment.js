const mongoose = require("mongoose");

// A comment on a Feed card (card keys look like "<ownerId>:<kind>:<YYYY-MM-DD>").
const feedCommentSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, maxlength: 80, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    text: { type: String, required: true, trim: true, maxlength: 200 },
  },
  { timestamps: true, versionKey: false }
);
feedCommentSchema.index({ key: 1, createdAt: 1 });
feedCommentSchema.index({ user: 1, createdAt: -1 });
// Comments disappear by themselves after 30 days (the cards they belong to are only a few days old).
feedCommentSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

module.exports = mongoose.models.FeedComment || mongoose.model("FeedComment", feedCommentSchema);
