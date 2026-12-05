"use strict";

const mongoose = require("mongoose");

// How much the Flame assistant was used per student per day (requests and an estimate of tokens), for cost control. No text is stored.
const schema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true },
    day: { type: String, required: true, maxlength: 10 },
    requests: { type: Number, default: 0, min: 0 },
    tokens: { type: Number, default: 0, min: 0 },
    failures: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false }
);
schema.index({ student: 1, day: 1 }, { unique: true });

module.exports = mongoose.models.AiUsage || mongoose.model("AiUsage", schema);
