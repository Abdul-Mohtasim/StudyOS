
const express = require("express");
const mongoose = require("mongoose");
const Task = require("../models/Task");
const requireAuth = require("../middleware/auth");
const { parsePriority, parseOptionalDate } = require("../utils/studyFields");
const { REPEATS, nextDueDate } = require("../utils/recurrence");

const REMINDERS = ["none", "at", "10", "60", "1440"];
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const todayKey = () => new Date(Date.now() - 24 * 3600 * 1000).toISOString().slice(0, 10); // a day of slack for every time zone

// Checks the optional dueTime / reminder / repeat fields. Returns { ok, values } or { ok:false, message }.
function parseSchedule(body, hasDate) {
  const out = {};
  if (body.dueTime !== undefined) {
    if (typeof body.dueTime !== "string" || (body.dueTime !== "" && !TIME_RE.test(body.dueTime))) return { ok: false, message: "Due time must be HH:MM." };
    out.dueTime = body.dueTime;
  }
  if (body.reminder !== undefined) {
    if (!REMINDERS.includes(body.reminder)) return { ok: false, message: "Unknown reminder." };
    out.reminder = body.reminder;
  }
  if (body.repeat !== undefined) {
    if (!REPEATS.includes(body.repeat)) return { ok: false, message: "Unknown repeat." };
    out.repeat = body.repeat;
  }
  if (hasDate === false) {
    if (out.repeat && out.repeat !== "none") return { ok: false, message: "A repeating task needs a due date." };
    if (out.reminder && out.reminder !== "none") return { ok: false, message: "A reminder needs a due date." };
    out.dueTime = "";
  }
  return { ok: true, values: out };
}

const router = express.Router();

// All task routes require authentication.
router.use(requireAuth);

// GET /api/tasks — get the logged-in student's active tasks.
router.get("/", async (req, res, next) => {
  try {
    // ?archived=1 returns only the archive; the normal list never includes archived tasks.
    const wantArchive = req.query.archived === "1";
    const tasks = await Task.find({
      student: req.student._id,
      deletedAt: null,
      archivedAt: wantArchive ? { $ne: null } : null,
    })
      .sort({ createdAt: -1 })
      .limit(2000)
      .lean();

    return res.status(200).json({ tasks });
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks — create a task.
router.post("/", async (req, res, next) => {
  try {
    const { title, subject, duration, priority, dueDate, notes } = req.body;

    if (typeof title !== "string" || !title.trim()) {
      return res.status(400).json({
        message: "A task title is required.",
      });
    }

    const cleanTitle = title.trim();

    if (cleanTitle.length > 200) {
      return res.status(400).json({
        message: "Task title cannot exceed 200 characters.",
      });
    }

    if (
      subject !== undefined &&
      (typeof subject !== "string" || subject.trim().length > 100)
    ) {
      return res.status(400).json({
        message: "Subject must be a string of up to 100 characters.",
      });
    }

    let cleanDuration = 25;

    if (duration !== undefined) {
      cleanDuration = Number(duration);

      if (
        !Number.isInteger(cleanDuration) ||
        cleanDuration < 1 ||
        cleanDuration > 1440
      ) {
        return res.status(400).json({
          message: "Duration must be an integer between 1 and 1440 minutes.",
        });
      }
    }

    let cleanPriority = "medium";

    if (priority !== undefined) {
      const parsedPriority = parsePriority(priority);

      if (!parsedPriority.ok) {
        return res.status(400).json({ message: parsedPriority.message });
      }

      cleanPriority = parsedPriority.value;
    }

    let cleanDueDate = null;

    if (dueDate !== undefined) {
      const parsedDate = parseOptionalDate(dueDate, "Due date");

      if (!parsedDate.ok) {
        return res.status(400).json({ message: parsedDate.message });
      }

      cleanDueDate = parsedDate.value;
    }

    let cleanNotes = "";
    if (notes !== undefined && notes !== null) {
      if (typeof notes !== "string" || notes.trim().length > 500) {
        return res.status(400).json({ message: "Notes can have up to 500 characters." });
      }
      cleanNotes = notes.trim();
    }

    const sched = parseSchedule(req.body, Boolean(cleanDueDate));
    if (!sched.ok) return res.status(400).json({ message: sched.message });

    const task = await Task.create({
      ...sched.values,
      student: req.student._id,
      notes: cleanNotes,
      title: cleanTitle,
      subject:
        subject === undefined ? "Personal" : subject.trim() || "Personal",
      duration: cleanDuration,
      priority: cleanPriority,
      dueDate: cleanDueDate,
    });

    return res.status(201).json({
      message: "Task created successfully.",
      task,
    });
  } catch (error) {
    next(error);
  }
});

// PATCH /api/tasks/:id — update an active task.
router.patch("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid task ID.",
      });
    }

    const allowedFields = [
      "title",
      "subject",
      "duration",
      "completed",
      "priority",
      "dueDate",
      "notes",
      "archived",
      "dueTime",
      "reminder",
      "repeat",
    ];
    const updates = {};
    const suppliedFields = Object.keys(req.body);

    if (
      suppliedFields.length === 0 ||
      suppliedFields.some((field) => !allowedFields.includes(field))
    ) {
      return res.status(400).json({
        message: "Provide valid task fields to update.",
      });
    }

    for (const field of suppliedFields) {
      const value = req.body[field];

      if (field === "title") {
        if (
          typeof value !== "string" ||
          !value.trim() ||
          value.trim().length > 200
        ) {
          return res.status(400).json({
            message: "Title must contain 1–200 characters.",
          });
        }

        updates.title = value.trim();
      }

      if (field === "subject") {
        if (typeof value !== "string" || value.trim().length > 100) {
          return res.status(400).json({
            message: "Subject must be a string of up to 100 characters.",
          });
        }

        updates.subject = value.trim() || "Personal";
      }

      if (field === "duration") {
        if (
          !Number.isInteger(value) ||
          value < 1 ||
          value > 1440
        ) {
          return res.status(400).json({
            message: "Duration must be an integer between 1 and 1440 minutes.",
          });
        }

        updates.duration = value;
      }

      if (field === "completed") {
        if (typeof value !== "boolean") {
          return res.status(400).json({
            message: "Completed must be true or false.",
          });
        }

        updates.completed = value;
        // Remember when the task was finished (used by the weekly summary).
        updates.completedAt = value ? new Date() : null;
      }

      if (field === "dueTime" || field === "reminder" || field === "repeat") {
        const one = parseSchedule({ [field]: value });
        if (!one.ok) return res.status(400).json({ message: one.message });
        updates[field] = one.values[field];
      }

      if (field === "archived") {
        if (typeof value !== "boolean") {
          return res.status(400).json({ message: "Archived must be true or false." });
        }
        updates.archivedAt = value ? new Date() : null;
      }

      if (field === "priority") {
        const parsedPriority = parsePriority(value);

        if (!parsedPriority.ok) {
          return res.status(400).json({ message: parsedPriority.message });
        }

        updates.priority = parsedPriority.value;
      }

      if (field === "notes") {
        if (typeof value !== "string" || value.trim().length > 500) {
          return res.status(400).json({ message: "Notes can have up to 500 characters." });
        }
        updates.notes = value.trim();
      }

      if (field === "dueDate") {
        // null or "" removes the due date.
        const parsedDate = parseOptionalDate(value, "Due date");

        if (!parsedDate.ok) {
          return res.status(400).json({ message: parsedDate.message });
        }

        updates.dueDate = parsedDate.value;
      }
    }

    // A task with no due date cannot repeat or remind: clear those fields so the data stays consistent.
    if (updates.dueDate === null) Object.assign(updates, { dueTime: "", reminder: "none", repeat: "none" });
    if ((updates.repeat && updates.repeat !== "none") || (updates.reminder && updates.reminder !== "none")) {
      const now = await Task.findOne({ _id: id, student: req.student._id, deletedAt: null }).select("dueDate").lean();
      const willHaveDate = updates.dueDate !== undefined ? Boolean(updates.dueDate) : Boolean(now && now.dueDate);
      if (!willHaveDate) return res.status(400).json({ message: "A repeating task or reminder needs a due date." });
    }

    let oldDue;                                                                  // only looked up when the due date is being changed (to log a move)
    if (updates.dueDate !== undefined) { try { const o = await Task.findOne({ _id: id, student: req.student._id, deletedAt: null }).select("dueDate").lean(); oldDue = o ? o.dueDate : undefined; } catch { /* optional */ } }

    const task = await Task.findOneAndUpdate(
      {
        _id: id,
        student: req.student._id,
        deletedAt: null,
      },
      { $set: updates },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!task) {
      return res.status(404).json({
        message: "Task not found.",
      });
    }

    if (updates.completed === true) {
      try { await require("../services/feedAlerts").friendActivity(req.student._id, req.student); } catch { /* never blocks saving */ }
    }

    try { require("../services/intelligence").invalidate(req.student._id); } catch { /* the insight cache is only an optimisation */ }
    try {                                                                         // learning events (best effort, see services/events.js)
      const ev = require("../services/events"), sid = req.student._id, base = { entityKind: "task", entityId: String(task._id), subject: task.subject };
      if (updates.completed === true) await ev.safe(sid, { ...base, type: "TASK_COMPLETED", idem: String(task._id) });
      if (updates.archivedAt) await ev.safe(sid, { ...base, type: "TASK_ARCHIVED", idem: String(task._id) });
      if (oldDue && updates.dueDate && updates.dueDate !== oldDue) {
        const days = Math.round((Date.parse(`${updates.dueDate}T00:00:00Z`) - Date.parse(`${oldDue}T00:00:00Z`)) / 864e5);
        await ev.safe(sid, { ...base, type: days > 0 ? "TASK_POSTPONED" : "TASK_RESCHEDULED", idem: `${task._id}:${updates.dueDate}`, meta: { days } });
      }
    } catch { /* never blocks saving */ }
    // Finishing a task pays ONE Common chest (once per task id; see services/chests.js). It is only earned here and opened by the student later.
    let chest = null;
    if (updates.completed === true) {
      try { chest = await require("../services/chests").grantTaskChest(req.student._id, task); } catch (chestError) { req.log?.error?.(chestError); }
    }

    // A repeating task that was just finished creates the next one, once. repeatSpawned is claimed atomically,
    // so two taps (or two phones) can never create two copies.
    let next = null;
    if (updates.completed === true && task.repeat && task.repeat !== "none" && task.dueDate && !task.repeatSpawned) {
      const claimed = await Task.findOneAndUpdate({ _id: task._id, repeatSpawned: false }, { $set: { repeatSpawned: true } });
      const due = claimed ? nextDueDate(task.dueDate, task.repeat, todayKey()) : null;
      if (due) {
        try {
          next = await Task.create({
            student: task.student,
            title: task.title,
            subject: task.subject,
            duration: task.duration,
            priority: task.priority,
            notes: task.notes,
            dueDate: due,
            dueTime: task.dueTime,
            reminder: task.reminder,
            repeat: task.repeat,
          });
        } catch (e) {
          await Task.updateOne({ _id: task._id }, { $set: { repeatSpawned: false } });
        }
      }
    }

    return res.status(200).json({
      message: "Task updated successfully.",
      task,
      ...(next ? { next } : {}),
      ...(chest ? { chest } : {}),
    });
  } catch (error) {
    next(error);
  }
});

// DELETE /api/tasks/:id — temporarily delete the student's task.
router.delete("/:id", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid task ID.",
      });
    }

    // ?permanent=1 removes a task for good, but only one that is already archived (the app asks the student to confirm first).
    if (req.query.permanent === "1") {
      const gone = await Task.findOneAndDelete({
        _id: id,
        student: req.student._id,
        archivedAt: { $ne: null },
      });
      if (!gone) {
        return res.status(404).json({ message: "Archived task not found." });
      }
      return res.status(200).json({ message: "Task deleted permanently.", id });
    }

    const task = await Task.findOneAndUpdate(
      {
        _id: id,
        student: req.student._id,
        deletedAt: null,
      },
      {
        $set: { deletedAt: new Date() },
      },
      { new: true }
    );

    if (!task) {
      return res.status(404).json({
        message: "Task not found.",
      });
    }

    return res.status(200).json({
      message: "Task deleted successfully. You can undo this action.",
      task,
    });
  } catch (error) {
    next(error);
  }
});

// POST /api/tasks/:id/restore — undo a task deletion.
router.post("/:id/restore", async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        message: "Invalid task ID.",
      });
    }

    const task = await Task.findOneAndUpdate(
      {
        _id: id,
        student: req.student._id,
        deletedAt: { $ne: null },
      },
      {
        $set: { deletedAt: null },
      },
      {
        new: true,
        runValidators: true,
      }
    );

    if (!task) {
      return res.status(404).json({
        message: "Deleted task not found or it has already been restored.",
      });
    }

    return res.status(200).json({
      message: "Task restored successfully.",
      task,
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;
