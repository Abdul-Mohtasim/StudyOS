
const mongoose = require("mongoose");

const studentSchema = new mongoose.Schema(
  {
    googleId: {
      type: String,
      required: true,
      unique: true,
      immutable: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 100,
    },
    username: {
      type: String,
      trim: true,
      lowercase: true,
      maxlength: 30,
      default: "",
    },
    displayName: {
      type: String,
      trim: true,
      maxlength: 40,
      default: "",
    },
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },
    passwordHash: {
      type: String,
      select: false,
    },
    picture: {
      type: String,
      default: "",
      maxlength: 2048,
    },

    // Gems are only ever changed by the server (services/gems.js).
    gems: {
      type: Number,
      default: 0,
      min: 0,
    },
    gemsDay: { type: String, default: "" }, // YYYY-MM-DD of the daily counter below
    gemsToday: { type: Number, default: 0 }, // gems earned from daily-capped sources today
    onboardingGemsClaimed: { type: Boolean, default: false },

    // Gem Shop purchases (see services/shop.js).
    shopFreezes: { type: Number, default: 0, min: 0 }, // Streak Freezes in stock
    timerBoosts: { type: Number, default: 0, min: 0 }, // Timer Boosts for Word Match (each gives one extra minute)
    wordStats: { type: mongoose.Schema.Types.Mixed, default: {} }, // per word set: { m: pairs matched, w: wrong taps, n: rounds } - used to pick the sets a student needs most
    quizMiss: [{ _id: false, k: String, a: String }],  // Exam Quiz: terms answered wrong (newest first, at most 80): the Weak topics quiz asks them again
    rowBlasters: { type: Number, default: 0, min: 0 }, // Row Blasters for Word Match (each takes one row of tiles off the grid for a whole round)
    wordLevel: { type: Number, default: 1, min: 1, max: 9 }, // Word Match level (goes up when all 20 pairs of a round are matched)
    wordBestCombo: { type: Number, default: 0, min: 0 }, // longest run of correct matches in a row
    doubleGemsUntil: { type: Date, default: null }, // Double Gems boost end time
    protectedDays: { type: [String], default: [] }, // YYYY-MM-DD days a Streak Freeze or Streak Repair covered
    shopOwned: { type: [String], default: [] }, // premium items bought once and kept (keys in services/shop.js)
    // When each Special Offer chest was last opened (Early Bird and Night Owl), see services/shop.js.
    chestAt: {
      early: { type: Date, default: null },
      night: { type: Date, default: null },
    },
    // When each Streak chest (goal of 3, 7, 14, 30 ... days) was last opened, see services/shop.js.
    streakChestAt: {
      d3: { type: Date, default: null }, d7: { type: Date, default: null }, d14: { type: Date, default: null }, d30: { type: Date, default: null },
      d60: { type: Date, default: null }, d100: { type: Date, default: null }, d180: { type: Date, default: null }, d365: { type: Date, default: null },
    },
    // When this student last sent their gem gifts to the gift circle (one batch every 24 hours, see routes/gifts.js).
    giftSentAt: { type: Date, default: null },
    // Mega chests earned in the weekly league and not opened yet (see services/league.js and services/shop.js).
    leagueChests: { type: Number, default: 0, min: 0, max: 50 },
    // XP boosts won in chests: while one is running, focus minutes and finished tasks give mult x XP in the league.
    xpBoosts: [{ _id: false, from: Date, until: Date, mult: Number }],
    // Reward chests (see services/chests.js): collectibles won in chests (Flame items, quote cards ...), and the ids of the chest
    // claims already paid out (a paid claim can never be paid again, even if a request is repeated).
    chestItems: { type: [String], default: [] },
    chestApplied: { type: [String], default: [] },
    // Weekly League: which trophy (0 Bronze ... 9 Diamond) and when the current 7 day round began.
    league: {
      tier: { type: Number, default: 0, min: 0, max: 9 },
      start: { type: Date, default: null },
      last: { type: mongoose.Schema.Types.Mixed, default: null },
    },

    // "Score on LinkedIn": the public score page is off until the student turns it on. The id is a random,
    // unguessable code in the link (resetting it kills old links). scoreTz is the phone's UTC offset in minutes,
    // so "today" and "on time" are counted in the student's own days.
    scoreShareOn: { type: Boolean, default: false },
    scoreShareId: { type: String, trim: true, maxlength: 40 },
    scoreTz: { type: Number, default: 0, min: -840, max: 840 },

    // Email addresses from Google sign-in count as verified (see services/accountEmails.js).
    emailVerified: {
      type: Boolean,
      default: false,
    },
    emailVerifiedAt: {
      type: Date,
      default: null,
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

studentSchema.index({ email: 1 }, { unique: true });
studentSchema.index({ scoreShareId: 1 }, { unique: true, sparse: true });

module.exports =
  mongoose.models.Student ||
  mongoose.model("Student", studentSchema);
