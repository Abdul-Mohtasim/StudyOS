
const express = require("express");
const mongoose = require("mongoose");
const Task = require("../models/Task");
const requireAuth = require("../middleware/auth");
const { parsePriority, parseOptionalDate } = require("../utils/studyFields");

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

    const task = await Task.create({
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

    return res.status(200).json({
      message: "Task updated successfully.",
      task,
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
