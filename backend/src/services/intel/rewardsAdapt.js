"use strict";

/* Adaptive chest rewards: which helpful PRIZE CATEGORY is a little more or less likely. Rules, in plain words:
   - The chest rarity is fixed by the badge or activity. This module never changes it and never creates a chest.
   - A category weight is multiplied by a factor between 0.7 and 1.3 (the +-30% limit, enforced again in chestRewards.applyAdapt), then the
     table is renormalised to 100%. The base table is documented in chestRewards.js.
   - Nothing depends on grades or on the Study Score: a low score or a quiet week never lowers a reward. The signals only make a prize
     MORE useful (a Freeze when a streak is at risk, a comeback boost, study tools before an exam, variety).
   - Bad-luck protection is separate and visible: after 5 openings of the same chest in a row without a high-value prize, high-value
     categories are 1.5x as likely, after 8 in a row 2x. It only touches prizes that exist and can be given, and it never guarantees one.
   Every factor that was used is returned with its reason, saved on the claim, and shown in the reward history. */
const ADAPT_MAX = 0.3;
const PITY = { after: 5, strong: 8, f1: 1.5, f2: 2 };
const LOW = new Set(["gems", "xp", "double"]);
const HIGH = { common: ["avatar", "utility", "card"], rare: ["freeze", "theme", "sound", "pack", "avatar"], epic: ["freeze", "unlock", "theme", "pack", "legend"] };
const TOOLS = ["sound", "focusplus", "report", "exam", "widgets", "badges"];
const EXAM_CATS = { common: ["utility"], rare: ["sound", "pack"], epic: ["unlock", "pack"] };
const TOOL_CATS = { common: ["utility"], rare: ["sound", "pack"], epic: ["unlock", "pack", "theme"] };
const COSMETIC_CATS = { common: ["avatar", "card"], rare: ["avatar"], epic: ["legend"] };

// Is this opened claim a low-value prize? A prize that was converted into gems counts as low.
const isLow = (reward) => !reward || reward.kind === "gems" && !!reward.conv || LOW.has(reward.cat || reward.kind);

function pityStreak(chestKey, openedClaims) {
  let n = 0;
  for (const c of openedClaims) { if (c.chest !== chestKey) continue; if (isLow(c.reward)) n += 1; else break; }
  return n;
}

// sig: { streak, idleDays, hadHistory, freezes, freezeMax, examDays: [days...], toolsOwned, cosmeticsOwned, recentCats: [cat, ...newest first], xpActive, doubleActive, lowStreak }
function adaptFrom(chestKey, sig) {
  const mult = {};
  const add = (cat, f, why) => { (mult[cat] = mult[cat] || []).push({ f, why }); };
  if (chestKey !== "common" && sig.streak >= 3 && sig.freezes < (sig.freezeMax || 2) && sig.freezes === 0) add("freeze", 1.3, `Your streak is ${sig.streak} days and you have no Streak Freeze.`);
  if (sig.hadHistory && sig.idleDays !== null && sig.idleDays >= 3) {
    if (!sig.xpActive) add("xp", 1.3, `Welcome back after ${sig.idleDays} days: an XP boost is more likely.`);
    if (!sig.doubleActive) add("double", 1.3, `Welcome back after ${sig.idleDays} days: Double Gems is more likely.`);
  }
  const ex = (sig.examDays || []).filter((d) => d >= 0 && d <= 14);
  if (ex.length) for (const c of EXAM_CATS[chestKey] || []) add(c, 1.3, `You have an exam in ${Math.min(...ex)} day${Math.min(...ex) === 1 ? "" : "s"}, so study tools are more likely.`);
  if (sig.cosmeticsOwned >= 8 && sig.toolsOwned <= 2) {
    for (const c of TOOL_CATS[chestKey] || []) add(c, 1.2, "You have many cosmetics and few study tools, so a study tool is more likely.");
    for (const c of COSMETIC_CATS[chestKey] || []) add(c, 0.8, "You already own many cosmetics, so more variety is offered.");
  }
  const rc = (sig.recentCats || []).slice(0, 3);
  if (rc.length === 3 && rc.every((c) => c === rc[0])) add(rc[0], 0.7, `Your last 3 chests all held ${rc[0] === "gems" ? "gems" : "the same kind of prize"}, so variety is offered.`);
  if (sig.xpActive) add("xp", 0.7, "An XP boost is already running, so a different prize is more likely.");
  if (sig.doubleActive) add("double", 0.7, "Double Gems is already running, so a different prize is more likely.");
  const pity = sig.lowStreak >= PITY.after ? { streak: sig.lowStreak, f: sig.lowStreak >= PITY.strong ? PITY.f2 : PITY.f1, why: `${sig.lowStreak} ${chestKey} chests in a row without a high-value prize: high-value prizes are ${sig.lowStreak >= PITY.strong ? "2x" : "1.5x"} as likely.` } : null;
  return { mult, pity };
}

module.exports = { ADAPT_MAX, PITY, HIGH, LOW, TOOLS, isLow, pityStreak, adaptFrom };
