"use strict";

const mongoose = require("mongoose");

// One meaningful learning event (a session was abandoned, a flashcard was reviewed, a task was moved ...). Append-only, small,
// versioned. Never holds passwords, tokens, note text or card text: only ids, a subject and a few whitelisted numbers.
// "idem" makes every event exactly-once per student. Events expire by themselves after 400 days and the student can delete them all.
const TYPES = [
  "TASK_CREATED", "TASK_STARTED", "TASK_COMPLETED", "TASK_POSTPONED", "TASK_RESCHEDULED", "TASK_ARCHIVED",
  "FOCUS_STARTED", "FOCUS_COMPLETED", "FOCUS_INTERRUPTED", "FOCUS_ABANDONED", "BREAK_STARTED", "BREAK_COMPLETED",
  "FLASHCARD_REVIEWED", "NOTE_CREATED", "NOTE_UPDATED", "GRADE_RECORDED", "EXAM_CREATED",
  "PLAN_ACCEPTED", "PLAN_REJECTED", "RECOMMENDATION_ACCEPTED", "RECOMMENDATION_DISMISSED", "RECOMMENDATION_COMPLETED",
  "ACHIEVEMENT_UNLOCKED", "CHEST_OPENED",
];
const schema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    type: { type: String, enum: TYPES, required: true },
    at: { type: Date, required: true },
    idem: { type: String, required: true, maxlength: 80 },
    entity: { kind: { type: String, maxlength: 20, default: "" }, id: { type: String, maxlength: 40, default: "" } },
    subject: { type: String, maxlength: 100, default: "" },
    meta: { type: mongoose.Schema.Types.Mixed, default: {} },
    v: { type: Number, default: 1 },
  },
  { versionKey: false }
);
schema.index({ student: 1, idem: 1 }, { unique: true });
schema.index({ student: 1, at: -1 });
schema.index({ student: 1, type: 1, at: -1 });
schema.index({ at: 1 }, { expireAfterSeconds: 400 * 24 * 60 * 60 });

module.exports = mongoose.models.LearningEvent || mongoose.model("LearningEvent", schema);
module.exports.TYPES = TYPES;
