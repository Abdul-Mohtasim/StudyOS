"use strict";

// One-time helper: creates the database indexes for the exam dates feature.
//
// In production the API runs with autoIndex turned off (see
// src/config/database.js), so new indexes are not created automatically.
// Run this once after deploying the update:
//
//   npm run sync-indexes
//
// It only ADDS missing indexes. It never drops or changes existing data.

require("dotenv").config();

const { connectDatabase, closeDatabase } = require("../src/config/database");
const Exam = require("../src/models/Exam");
const Flashcard = require("../src/models/Flashcard");
const Grade = require("../src/models/Grade");
const EmailToken = require("../src/models/EmailToken");
const EmailLog = require("../src/models/EmailLog");
const LoginDevice = require("../src/models/LoginDevice");
const EmailPreferences = require("../src/models/EmailPreferences");
const Task = require("../src/models/Task");
const Note = require("../src/models/Note");
const PlannerTask = require("../src/models/PlannerTask");
const FocusSession = require("../src/models/FocusSession");
const Student = require("../src/models/Student");
const ChestClaim = require("../src/models/ChestClaim");
const IntelProfile = require("../src/models/IntelProfile");
const IntelFeedback = require("../src/models/IntelFeedback");

async function main() {
  await connectDatabase();
  await Exam.createCollection().catch(() => {});
  await Exam.createIndexes();
  console.log("Exam indexes are ready.");
  await Flashcard.createCollection().catch(() => {});
  await Flashcard.createIndexes();
  await Grade.createCollection().catch(() => {});
  await Grade.createIndexes();
  console.log("Flashcard and grade indexes are ready.");
  await EmailToken.createCollection().catch(() => {});
  await EmailToken.createIndexes();
  await EmailLog.createCollection().catch(() => {});
  await EmailLog.createIndexes();
  await LoginDevice.createCollection().catch(() => {});
  await LoginDevice.createIndexes();
  await EmailPreferences.createCollection().catch(() => {});
  await EmailPreferences.createIndexes();
  console.log("Email indexes are ready.");
  // Speed indexes for the main lists (tasks, notes, planner, focus history, sign-in).
  for (const model of [Task, Note, PlannerTask, FocusSession, Student]) {
    await model.createCollection().catch(() => {});
    await model.createIndexes();
  }
  console.log("Speed indexes are ready.");
  // Reward chests: the unique claim index makes every chest exactly-once (the API also creates it on first use).
  await ChestClaim.createCollection().catch(() => {});
  await ChestClaim.createIndexes();
  console.log("Reward chest indexes are ready.");
  for (const model of [IntelProfile, IntelFeedback, require("../src/models/LearningEvent"), require("../src/models/AiUsage"), require("../src/models/WordRound")]) {
    await model.createCollection().catch(() => {});
    await model.createIndexes();
  }
  console.log("Intelligence indexes are ready.");
}

main()
  .catch((error) => {
    console.error("Could not create indexes:", error.message);
    process.exitCode = 1;
  })
  .finally(() => closeDatabase().catch(() => {}));
