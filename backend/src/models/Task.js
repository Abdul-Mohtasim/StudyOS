
const mongoose = require("mongoose");

const taskSchema = new mongoose.Schema(
  {
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Student",
      required: true,
      index: true,
    },

    title: {
      type: String,
      required: [true, "Task title is required."],
      trim: true,
      maxlength: [200, "Task title cannot exceed 200 characters."],
    },

    subject: {
      type: String,
      trim: true,
      maxlength: [100, "Subject cannot exceed 100 characters."],
      default: "Personal",
    },

    duration: {
      type: Number,
      min: 1,
      max: 1440,
      default: 25,
    },

    completed: {
      type: Boolean,
      default: false,
    },

    // When the task was ticked off (null while it is still to do).
    completedAt: {
      type: Date,
      default: null,
    },

    priority: {
      type: String,
      enum: {
        values: ["low", "medium", "high"],
        message: "Priority must be low, medium or high.",
      },
      default: "medium",
    },

    // "YYYY-MM-DD" (kept as text so the day never shifts with time zones).
    dueDate: {
      type: String,
      default: null,
      match: [/^\d{4}-\d{2}-\d{2}$/, "Due date must be YYYY-MM-DD."],
    },

    // A short note for the task (what to read, which pages ...).
    notes: {
      type: String,
      trim: true,
      maxlength: [500, "Notes cannot exceed 500 characters."],
      default: "",
    },

    // Optional time of day ("HH:MM") and reminder, used for phone notifications. A reminder needs a due date.
    dueTime: {
      type: String,
      default: "",
      match: [/^$|^([01]\d|2[0-3]):[0-5]\d$/, "Due time must be HH:MM."],
    },
    reminder: {
      type: String,
      enum: ["none", "at", "10", "60", "1440"],
      default: "none",
    },

    // Recurring task: when it is finished the next one is created (once; repeatSpawned guards against duplicates).
    repeat: {
      type: String,
      enum: ["none", "daily", "weekdays", "weekly", "monthly"],
      default: "none",
    },
    repeatSpawned: {
      type: Boolean,
      default: false,
    },

    // Set when the student archives the task (hidden from the lists, never deleted). null = not archived.
    archivedAt: {
      type: Date,
      default: null,
    },

    // Supports temporarily deleting and restoring tasks.
    deletedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// The task list asks for: this student, not deleted, newest first.
taskSchema.index({ student: 1, deletedAt: 1, createdAt: -1 });

module.exports = mongoose.model("Task", taskSchema);
