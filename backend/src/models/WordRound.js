"use strict";

const mongoose = require("mongoose");

// One Word Match round. The server picks the pairs and keeps them here, so the phone can not invent its own words or its own score:
// when the round ends, the phone only says WHICH pairs it matched and the server checks that against these pairs, the clock and a human pace.
//   idem   : a random id the phone makes for each START tap. Asking again with the same id gives back the same round and costs no second Timer Boost.
//   status : live (playing) -> done (finished, paid once) | expired (finished too late, pays nothing)
const wordRoundSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: "Student", required: true, index: true },
    idem: { type: String, required: true, maxlength: 60 },
    mode: { type: String, enum: ["en", "ur", "sub", "game", "daily", "quiz", "practice"], required: true },
    subject: { type: String, default: "", maxlength: 16 },   // for mode "sub": which subject the pairs come from
    kind: { type: String, required: true, maxlength: 12 },
    level: { type: Number, min: 1, max: 9, required: true },
    pairs: [{ _id: false, i: Number, a: String, b: String, k: String }],   // k = question type for the word games (u / m / t)
    startedAt: { type: Date, required: true },
    durationMs: { type: Number, required: true },
    info: { type: mongoose.Schema.Types.Mixed, default: null },   // card practice: how many cards were skipped and why (so a repeated claim shows the same result)
    diff: { type: String, default: "", maxlength: 8 },    // Exam Quiz level: easy | normal | hard (kind holds the quiz type)
    answers: [{ _id: false, q: Number, c: Number }],       // Exam Quiz: the option chosen for each answered question
    blaster: { type: Boolean, default: false },            // a Row Blaster was used: the first row of tiles is already matched when the round begins
    extendIdems: [{ type: String, maxlength: 60 }],        // one entry per extra minute taken with a Timer Boost (asking twice with the same id costs nothing more)
    status: { type: String, enum: ["live", "done", "expired"], default: "live" },
    // the result, filled in once when the round is finished
    matches: { type: Number, default: 0 },
    wrong: { type: Number, default: 0 },
    maxCombo: { type: Number, default: 0 },
    xp: { type: Number, default: 0 },        // what the matches are worth
    xpPaid: { type: Number, default: 0 },    // what was counted after the daily limit (this is what the League adds up)
    complete: { type: Boolean, default: false },
    levelUp: { type: Boolean, default: false },
    newRecord: { type: Boolean, default: false },
    finishedAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false }
);

wordRoundSchema.index({ student: 1, idem: 1 }, { unique: true });
wordRoundSchema.index({ student: 1, status: 1, finishedAt: 1 });
// rounds are only needed for the weekly League, so they are cleaned up after 30 days
wordRoundSchema.index({ startedAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 30 });

module.exports = mongoose.models.WordRound || mongoose.model("WordRound", wordRoundSchema);
