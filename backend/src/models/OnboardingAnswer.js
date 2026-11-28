const mongoose = require("mongoose");

// What a new student picked in the first-time questions. One row per phone (deviceId); it is linked to the
// account once they sign in. The developer reads it on /admin/onboarding.
const onboardingAnswerSchema = new mongoose.Schema(
  {
    deviceId: { type: String, required: true, unique: true, maxlength: 80 },
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", default: null, index: true },
    heard: { type: String, default: "", maxlength: 80 },
    why: { type: String, default: "", maxlength: 80 },
    mode: { type: String, enum: ["exam", "general", ""], default: "" },
    subjects: { type: [String], default: [] },
    wants: { type: [String], default: [] },
    goalMin: { type: Number, default: 0 },
    bestTime: { type: String, default: "", maxlength: 20 },
    examIso: { type: String, default: "", maxlength: 12 },
    focus: { type: String, default: "", maxlength: 80 },
  },
  { timestamps: true, versionKey: false }
);

module.exports = mongoose.models.OnboardingAnswer || mongoose.model("OnboardingAnswer", onboardingAnswerSchema);
