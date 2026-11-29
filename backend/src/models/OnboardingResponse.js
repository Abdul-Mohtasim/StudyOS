const mongoose = require("mongoose");

// One row per account: what the user answered in the intro questions. Used only for the developer dashboard.
// No name, no email: just the student id so a repeat upload replaces the old row.
const onboardingSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, unique: true, immutable: true },
    heard: { type: String, default: "", maxlength: 60 },
    studyFor: { type: String, default: "", maxlength: 40 },
    subjects: { type: [String], default: [] },
    wants: { type: [String], default: [] },
    goalMin: { type: Number, default: 0 },
    bestTime: { type: String, default: "", maxlength: 20 },
    hasExamDate: { type: Boolean, default: false },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.models.OnboardingResponse || mongoose.model("OnboardingResponse", onboardingSchema);
