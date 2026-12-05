"use strict";

const mongoose = require("mongoose");

// Personalisation settings of one student (one row each), plus the reminders already sent (so none is repeated).
// Optional: with no row, every default applies (personalisation on, reminders off).
const schema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, unique: true, immutable: true },
    personalize: { type: Boolean, default: true },        // optional personalisation (suggestions and reward relevance)
    ai: { type: Boolean, default: false },                // optional Flame assistant (an outside AI provider sees small excerpts of the student's notes): off until the student turns it on
    notify: {
      enabled: { type: Boolean, default: false },         // smart reminders are opt-in
      deadline: { type: Boolean, default: true },
      exam: { type: Boolean, default: true },
      study: { type: Boolean, default: false },
      weekly: { type: Boolean, default: true },
      cards: { type: Boolean, default: false },
      comeback: { type: Boolean, default: false },
      quietStart: { type: Number, default: 22 * 60, min: 0, max: 1439 },
      quietEnd: { type: Number, default: 7 * 60, min: 0, max: 1439 },
    },
    sent: { type: [{ _id: false, key: { type: String, maxlength: 120 }, at: Date }], default: [] },
    lastRunAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);
schema.index({ "notify.enabled": 1, lastRunAt: 1 });

module.exports = mongoose.models.IntelProfile || mongoose.model("IntelProfile", schema);
