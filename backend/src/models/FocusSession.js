
const mongoose = require("mongoose");

const focusSessionSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },

    durationMinutes: {
      type: Number,
      required: true,
      min: 1,
      max: 180,
    },

    completedAt: {
      type: Date,
      required: true,
    },

    // The task this session was for (optional). Lets StudyOS learn how long a task REALLY takes (see services/intel/durations.js).
    task: { type: mongoose.Schema.Types.ObjectId, ref: "Task", default: null },

    // The subject the student was studying (optional).
    subject: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

focusSessionSchema.index({
  student: 1,
  completedAt: -1,
});

module.exports = mongoose.model("FocusSession", focusSessionSchema);
