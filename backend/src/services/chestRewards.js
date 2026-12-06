"use strict";

const crypto = require("crypto");

/* StudyOS reward chests: the rules.
   Everything here is plain data and pure functions (no database), so the odds can be read, changed and tested in one place.
   The server draws every prize with crypto randomness. The app can never choose, change or see a prize before the chest is opened. */

// ---------------- server randomness ----------------
const rint = (lo, hi) => (typeof crypto.randomInt === "function" ? crypto.randomInt(lo, hi + 1) : lo + Math.floor(Math.random() * (hi - lo + 1)));
const RNG = { int: rint, float: () => rint(0, 999999) / 1000000 };

// ---------------- limits ----------------
const FREEZE_MAX = 2;                       // the most Streak Freezes a student can hold (same as the shop: ITEMS.freeze.max)
const BOOST_MAX_MS = 24 * 3600 * 1000;      // Double Gems never runs longer than 24 hours from now, however many chests are opened
const LIMITS = {
  taskMinAgeMs: 45 * 1000,                  // a task must exist for 45 seconds before finishing it can pay a chest (no create-and-tick spam)
  taskPerDay: 10,                           // Common chests from tasks, per day
  focusMinMinutes: 15,                      // a focus session needs 15 minutes to pay a chest
  focusPerDay: 4,                           // Common chests from focus sessions, per day
  wordsPerDay: 3,                           // Common chests from finished Word Match rounds, per day
  goalMaxAgeDays: 1,                        // the daily goal chest is only paid for today or yesterday
  retryWindowMs: 10 * 60 * 1000,            // a lost answer can be asked again for 10 minutes (the saved prize is shown again, never paid twice)
  openingStaleMs: 20 * 1000,                // an opening that never finished is taken over after 20 seconds
};

// ---------------- what a chest holds ----------------
// table: [category, percent]. Every table adds up to 100. bonusChance is the separate extra-drop chance (never replaces the main prize).
const THEMES = ["theme_ocean", "theme_forest", "theme_sunset", "theme_mono"];
const CHESTS = {
  common: { label: "Common", gems: [10, 30], xp: { mult: 1.5, minutes: [10] }, double: { hours: [1] }, bonusChance: 0.05,
    table: [["gems", 45], ["xp", 20], ["double", 10], ["avatar", 10], ["utility", 10], ["card", 5]] },
  rare: { label: "Rare", gems: [40, 100], xp: { mult: 2, minutes: [20, 25, 30] }, double: { hours: [1, 2] }, bonusChance: 0.12,
    table: [["gems", 30], ["xp", 20], ["double", 12], ["freeze", 10], ["theme", 8], ["sound", 8], ["pack", 7], ["avatar", 5]] },
  epic: { label: "Epic", gems: [150, 400], xp: { mult: 3, minutes: [30, 35, 40, 45] }, double: { hours: [3, 4, 5, 6] }, bonusChance: 0.2,
    table: [["gems", 25], ["xp", 15], ["double", 12], ["freeze", 8], ["unlock", 15], ["theme", 10], ["pack", 8], ["legend", 7]] },
};
// What each non-trivial category can give. `unlock` = keys of the shop's one-time unlocks (services/shop.js ITEMS), `cats` + `rarity` = collectibles below.
const POOLS = {
  common: { avatar: { cats: ["avatar", "deco"], rarity: "common" }, utility: { cats: ["planner", "room", "ambient"], rarity: "common" }, card: { cats: ["quote"], rarity: "common" } },
  rare: { theme: { unlock: THEMES }, sound: { unlock: ["sound"] }, pack: { unlock: ["widgets"], cats: ["planner"], rarity: "rare" }, avatar: { cats: ["avatar", "outfit", "frame", "deco"], rarity: "rare" } },
  epic: { unlock: { unlock: ["focusplus", "exam", "widgets", "badges"] }, theme: { unlock: THEMES }, pack: { unlock: ["sound", "report"] }, legend: { cats: ["outfit", "celebration", "frame", "deco"], rarity: "legendary" } },
};
// The extra drop that can come WITH the main prize.
const BONUS = {
  common: { gems: [5, 15], items: [{ w: 3, t: "gems" }, { w: 2, t: "item", cats: ["quote"], rarity: "common" }, { w: 1, t: "item", cats: ["avatar", "deco"], rarity: "common" }, { w: 1, t: "item", cats: ["ambient"], rarity: "common" }] },
  rare: { gems: [20, 50], items: [{ w: 3, t: "gems" }, { w: 2, t: "item", cats: ["avatar", "deco"], rarity: "rare" }, { w: 1, t: "item", cats: ["quote"], rarity: "rare" }, { w: 1, t: "item", cats: ["room", "celebration"], rarity: "rare" }] },
  epic: { gems: [60, 120], items: [{ w: 3, t: "gems" }, { w: 2, t: "item", cats: ["outfit", "avatar"], rarity: "legendary" }, { w: 2, t: "item", cats: ["deco", "frame"], rarity: "rare" }, { w: 2, t: "item", cats: ["celebration", "ambient"], rarity: "rare" }] },
};
// A prize that cannot be given (a 3rd Streak Freeze, something already owned) is kept as gems, and the original is written in the history.
const CONVERT = {
  freeze: 40,
  unlock: { common: 40, rare: 80, epic: 160 },
  item: { common: 15, rare: 40, legendary: 120 },
  bonus: { common: 10, rare: 20, epic: 40 },
};

// ---------------- collectibles (shown in the Reward collection) ----------------
const CAT_NAMES = { avatar: "Flame accessory", outfit: "Flame outfit", deco: "Profile decoration", frame: "Profile frame", room: "Focus Room", ambient: "Ambient sound", quote: "Quote card", planner: "Planner", celebration: "Celebration effect" };
const ITEM_ROWS = [
  ["zuno_cap", "Flame Study Cap", "avatar", "common"], ["zuno_glasses", "Flame Round Glasses", "avatar", "common"], ["zuno_scarf", "Flame Cozy Scarf", "avatar", "common"], ["zuno_phones", "Flame Headphones", "avatar", "common"],
  ["deco_dots", "Dotted Profile Corner", "deco", "common"], ["deco_leaf", "Leaf Profile Corner", "deco", "common"], ["deco_moon", "Moon Profile Corner", "deco", "common"],
  ["plan_mauve", "Planner Colour: Mauve", "planner", "common"], ["plan_mint", "Planner Colour: Mint", "planner", "common"], ["plan_peach", "Planner Colour: Peach", "planner", "common"], ["plan_sky", "Planner Colour: Sky", "planner", "common"],
  ["room_desk", "Focus Room: Tidy Desk", "room", "common"], ["room_window", "Focus Room: Rainy Window", "room", "common"], ["room_library", "Focus Room: Quiet Library", "room", "common"],
  ["amb_rain", "Soft Rain Ambience", "ambient", "common"], ["amb_cafe", "Coffee Shop Murmur", "ambient", "common"], ["amb_pages", "Turning Pages", "ambient", "common"],
  ["q_start", "Quote: Start Small", "quote", "common", "Start before you feel ready."], ["q_step", "Quote: One Step", "quote", "common", "One page today is better than none."],
  ["q_focus", "Quote: Deep Focus", "quote", "common", "Where your attention goes, your grades grow."], ["q_rest", "Quote: Rest Counts", "quote", "common", "Rest is part of studying."],
  ["q_mistake", "Quote: Mistakes", "quote", "common", "Every mistake you fix is a point you keep."], ["q_habit", "Quote: Habits", "quote", "common", "Small habits build big results."],
  ["q_today", "Quote: Today", "quote", "common", "Do today what tomorrow-you will thank you for."], ["q_slow", "Quote: Slow and Steady", "quote", "common", "Slow progress is still progress."],
  ["zuno_wizard", "Flame Wizard Hat", "avatar", "rare"], ["zuno_astro", "Flame Astronaut Helmet", "avatar", "rare"], ["zuno_crown", "Flame Leaf Crown", "avatar", "rare"],
  ["zuno_scholar", "Flame Scholar Robe", "outfit", "rare"], ["zuno_explorer", "Flame Explorer Jacket", "outfit", "rare"],
  ["deco_aurora", "Aurora Profile Border", "deco", "rare"], ["deco_sparkle", "Sparkle Profile Corner", "deco", "rare"],
  ["frame_gold", "Gold Profile Frame", "frame", "rare"], ["frame_violet", "Violet Profile Frame", "frame", "rare"],
  ["plan_week", "Planner Template: Balanced Week", "planner", "rare"], ["plan_exam", "Planner Template: Exam Week", "planner", "rare"],
  ["room_forest", "Focus Room: Forest Cabin", "room", "rare"], ["room_ocean", "Focus Room: Ocean Deck", "room", "rare"],
  ["cel_confetti", "Confetti Celebration", "celebration", "rare"], ["cel_stars", "Starfall Celebration", "celebration", "rare"],
  ["amb_night", "Night Crickets Ambience", "ambient", "rare"], ["amb_fire", "Fireplace Ambience", "ambient", "rare"],
  ["q_grit", "Quote: Grit", "quote", "rare", "You do not need to be perfect. You need to be consistent."], ["q_ready", "Quote: Ready", "quote", "rare", "Future you is already proud of this session."], ["q_wave", "Quote: Waves", "quote", "rare", "Hard topics are just easy topics you have not met enough times."],
  ["zuno_dragon", "Flame Dragon Costume", "outfit", "legendary"], ["zuno_royal", "Flame Royal Robe", "outfit", "legendary"],
  ["cel_fireworks", "Fireworks Celebration", "celebration", "legendary"], ["cel_aurora", "Aurora Celebration", "celebration", "legendary"],
  ["frame_rainbow", "Animated Rainbow Frame", "frame", "legendary"], ["frame_cosmic", "Cosmic Profile Frame", "frame", "legendary"],
  ["deco_galaxy", "Galaxy Profile Border", "deco", "legendary"],
];
const CATALOG = ITEM_ROWS.map(([id, name, cat, rarity, text]) => ({ id, name, cat, rarity, catName: CAT_NAMES[cat], ...(text ? { text } : {}) }));
const ITEM_BY_ID = new Map(CATALOG.map((i) => [i.id, i]));

// ---------------- achievement badges -> chests ----------------
// The 16 badges that really exist in the app (same keys as the badge pictures). `kind` says which number unlocks it.
// Rule used (your tables): the highest step at or below the badge's number decides, so 20 hours is Common (10 h) and 50 hours is Rare.
const BADGES = [
  { key: "first-task", title: "First task", kind: "tasks", need: 1, chest: "common" },
  { key: "10-tasks", title: "10 tasks", kind: "tasks", need: 10, chest: "common" },
  { key: "50-tasks", title: "50 tasks", kind: "tasks", need: 50, chest: "rare" },
  { key: "100-tasks", title: "100 tasks", kind: "tasks", need: 100, chest: "rare" },
  { key: "3-day-streak", title: "3 day streak", kind: "streak", need: 3, chest: "common" },
  { key: "7-day-streak", title: "7 day streak", kind: "streak", need: 7, chest: "common" },
  { key: "14-day-streak", title: "14 day streak", kind: "streak", need: 14, chest: "rare" },
  { key: "30-day-streak", title: "30 day streak", kind: "streak", need: 30, chest: "rare" },
  { key: "100-day-streak", title: "100 day streak", kind: "streak", need: 100, chest: "epic" },
  { key: "first-session", title: "First session", kind: "sessions", need: 1, chest: "common" },
  { key: "10-sessions", title: "10 sessions", kind: "sessions", need: 10, chest: "common" },
  { key: "5-hours", title: "5 hours", kind: "hours", need: 5, chest: "common" },
  { key: "20-hours", title: "20 hours", kind: "hours", need: 20, chest: "common" },
  { key: "50-hours", title: "50 hours", kind: "hours", need: 50, chest: "rare" },
  { key: "first-note", title: "First note", kind: "notes", need: 1, chest: "common" },
  { key: "10-notes", title: "10 notes", kind: "notes", need: 10, chest: "common" },
];
const BADGE_BY_KEY = new Map(BADGES.map((b) => [b.key, b]));
// The tables from the brief, for badges added later (rarityFor picks the highest step at or below the number).
const STEPS = {
  streak: [[3, "common"], [7, "common"], [14, "rare"], [30, "rare"], [60, "rare"], [100, "epic"], [200, "epic"], [365, "epic"]],
  hours: [[1, "common"], [5, "common"], [10, "common"], [25, "rare"], [50, "rare"], [100, "epic"], [250, "epic"], [500, "epic"]],
  tasks: [[5, "common"], [10, "common"], [25, "common"], [50, "rare"], [100, "rare"], [250, "epic"], [500, "epic"], [1000, "epic"]],
  sessions: [[3, "common"], [5, "common"], [10, "common"], [25, "rare"], [50, "rare"], [100, "epic"], [250, "epic"]],
};
function rarityFor(kind, need) {
  const list = STEPS[kind];
  if (!list) return "common";
  let out = "common";
  for (const [n, r] of list) if (need >= n) out = r;
  return out;
}
// Which badges the numbers unlock. nums = { tasks, streak, sessions, hours, notes }.
const unlockedKeys = (nums) => BADGES.filter((b) => (Number(nums && nums[b.kind]) || 0) >= b.need).map((b) => b.key);

// ---------------- inventory and eligibility (one place for every chest) ----------------
function inventory(snap, ctx) {
  const ownU = new Set(Array.isArray(snap.owned) ? snap.owned : []);
  const ownC = new Set(Array.isArray(snap.items) ? snap.items : []);
  const taken = new Set();     // prizes already chosen in THIS opening, so the bonus can never repeat the main prize
  return {
    freezeRoom: () => (snap.freezes || 0) < FREEZE_MAX,
    unlocks: (keys) => keys.filter((k) => ctx.live(k) && !ownU.has(k) && !taken.has("u:" + k)),
    items: (cats, rarity) => CATALOG.filter((i) => cats.includes(i.cat) && i.rarity === rarity && !ownC.has(i.id) && !taken.has("c:" + i.id)),
    allItems: (cats, rarity) => CATALOG.filter((i) => cats.includes(i.cat) && i.rarity === rarity),
    take: (tag) => taken.add(tag),
  };
}

const pickOf = (list, rng) => list[rng.int(0, list.length - 1)];
function pickWeighted(rows, rng) {
  const total = rows.reduce((a, r) => a + r[1], 0);
  let roll = rng.float() * total;
  for (const r of rows) { if (roll < r[1]) return r[0]; roll -= r[1]; }
  return rows[rows.length - 1][0];
}
const itemReward = (it) => ({ kind: "collectible", item: it.id, name: it.name, cat: it.cat, rarity: it.rarity });
const converted = (from, gems, item, name) => ({ kind: "gems", gems, conv: { from, item: item || "", name: name || "" } });

function fromPool(chestKey, pool, inv, ctx, rng) {
  const keys = pool.unlock || [];
  const free = [];
  for (const k of inv.unlocks(keys)) free.push({ u: k });
  if (pool.cats) for (const it of inv.items(pool.cats, pool.rarity)) free.push({ c: it });
  if (free.length) {
    const o = pickOf(free, rng);
    if (o.u) { inv.take("u:" + o.u); return { kind: "unlock", item: o.u }; }
    inv.take("c:" + o.c.id);
    return itemReward(o.c);
  }
  // Everything this prize could be is already owned: it becomes gems, and the original is recorded.
  const all = [];
  for (const k of keys) if (ctx.live(k)) all.push({ u: k });
  if (pool.cats) for (const it of inv.allItems(pool.cats, pool.rarity)) all.push({ c: it });
  const o = all.length ? pickOf(all, rng) : null;
  if (o && o.u) return converted("unlock", CONVERT.unlock[chestKey], o.u, ctx.nameOf ? ctx.nameOf(o.u) : o.u);
  if (o && o.c) return converted("collectible", CONVERT.item[o.c.rarity] || 15, o.c.id, o.c.name);
  return converted("unlock", CONVERT.unlock[chestKey], "", "");
}

// Adaptive weights (see intel/rewardsAdapt.js). The base table stays the source of truth; an adjustment can move a category by at most
// +-30% (ADAPT_MAX), pity (bad-luck protection) can raise a high-value category up to 2x, only for prizes that can really be given, and the
// table is renormalised to 100. Returns the table to draw from and the list of adjustments that were really applied.
const ADAPT_MAX = 0.3, PITY_MAX = 2;
const HIGH_CATS = { common: ["avatar", "utility", "card"], rare: ["freeze", "theme", "sound", "pack", "avatar"], epic: ["freeze", "unlock", "theme", "pack", "legend"] };
function applyAdapt(chestKey, table, adapt, isAvail) {
  if (!adapt || !table.length) return { table, applied: [] };
  const raw = table.map(([cat, w]) => {
    let f = 1;
    const notes = (adapt.mult && adapt.mult[cat]) || [];
    for (const n of notes) f *= Number(n.f) || 1;
    f = Math.max(1 - ADAPT_MAX, Math.min(1 + ADAPT_MAX, f));
    let p = 1;
    if (adapt.pity && HIGH_CATS[chestKey].includes(cat)) p = Math.max(1, Math.min(PITY_MAX, Number(adapt.pity.f) || 1));
    if (!isAvail(cat)) { f = 1; p = 1; }                      // a prize that cannot be given is never boosted (and never promised)
    return { cat, w, f, p, notes: f !== 1 || p !== 1 ? notes.map((n) => n.why) : [] };
  });
  const total = raw.reduce((a, r) => a + r.w * r.f * r.p, 0), base = raw.reduce((a, r) => a + r.w, 0);
  const out = raw.map((r) => [r.cat, (r.w * r.f * r.p * base) / total]);
  const applied = raw.filter((r) => r.f !== 1 || r.p !== 1).map((r) => {
    const after = out.find((o) => o[0] === r.cat)[1];
    return { cat: r.cat, factor: Math.round(r.f * 100) / 100, pity: r.p !== 1 ? Math.round(r.p * 100) / 100 : undefined, from: Math.round(r.w * 10) / 10, to: Math.round(after * 10) / 10, why: [...r.notes, ...(r.p !== 1 && adapt.pity ? [adapt.pity.why] : [])] };
  });
  return { table: out, applied };
}

function drawMainRaw(chestKey, inv, ctx, rng, table) {
  const def = CHESTS[chestKey];
  const cat = pickWeighted(table || def.table, rng);
  if (cat === "gems") return { kind: "gems", gems: rng.int(def.gems[0], def.gems[1]) };
  if (cat === "xp") return { kind: "xp", mult: def.xp.mult, minutes: pickOf(def.xp.minutes, rng) };
  if (cat === "double") return { kind: "double", doubleMin: pickOf(def.double.hours, rng) * 60 };
  if (cat === "freeze") return inv.freezeRoom() ? { kind: "freeze", freeze: 1 } : converted("freeze", CONVERT.freeze, "freeze", "Streak Freeze");
  return fromPool(chestKey, POOLS[chestKey][cat], inv, ctx, rng);
}
const catOf = (chestKey, inv, ctx) => (cat) => {
  if (cat === "gems" || cat === "xp" || cat === "double") return true;
  if (cat === "freeze") return inv.freezeRoom();
  const p = POOLS[chestKey][cat];
  return !!p && ((p.unlock && inv.unlocks(p.unlock).length > 0) || (p.cats && inv.items(p.cats, p.rarity).length > 0));
};

function drawBonus(chestKey, inv, rng) {
  const b = BONUS[chestKey];
  const e = b.items[pickWeighted(b.items.map((x, i) => [i, x.w]), rng)];
  if (e.t === "gems") return { kind: "gems", gems: rng.int(b.gems[0], b.gems[1]) };
  const left = inv.items(e.cats, e.rarity);
  if (!left.length) {
    const all = inv.allItems(e.cats, e.rarity);
    const it = all.length ? pickOf(all, rng) : null;
    return converted("collectible", CONVERT.bonus[chestKey], it ? it.id : "", it ? it.name : "");
  }
  const it = pickOf(left, rng);
  inv.take("c:" + it.id);
  return itemReward(it);
}

/* The draw. snap = { freezes, owned: [shop unlock keys], items: [collectible ids] }, ctx = { live(key), nameOf(key) }.
   Returns { reward, bonus } (bonus is null most of the time). Nothing is written here. */
function planReward(chestKey, snap, ctx, rng, adapt) {
  if (!CHESTS[chestKey]) throw new Error("Unknown chest.");
  const r = rng || RNG;
  const inv = inventory(snap || {}, ctx);
  const { table, applied } = applyAdapt(chestKey, CHESTS[chestKey].table, adapt || null, catOf(chestKey, inv, ctx));
  const cat = pickWeighted(table, r);
  const reward = drawMainRaw(chestKey, inv, ctx, r, [[cat, 1]]);
  reward.cat = cat;
  const bonus = r.float() < CHESTS[chestKey].bonusChance ? drawBonus(chestKey, inv, r) : null;
  return { reward, bonus, applied };
}

// ---------------- boosts ----------------
/* One XP boost runs at a time. A stronger one replaces the running one (which ends now); an equal or weaker one only extends the
   running one to whichever end is later. Returns { boosts, mult } where mult is the multiplier the student really gets.
   This is the exact rule the shop chests always used (services/shop.js openChest now calls this too). */
function mergeXpBoost(xpBoosts, mult, minutes, now) {
  const list = Array.isArray(xpBoosts) ? xpBoosts : [];
  const until = new Date(now + minutes * 60000);
  const live = list.filter((b) => b && b.until && new Date(b.until).getTime() > now);
  const keep = list.filter((b) => b && b.until && new Date(b.until).getTime() > now - 8 * 86400000);
  if (live.length) {
    const cur = live.sort((a, b) => (b.mult || 1) - (a.mult || 1))[0];
    const curUntil = new Date(cur.until).getTime();
    if (mult > (cur.mult || 1)) {
      const next = keep.map((b) => (b === cur || String(b.until) === String(cur.until) ? { from: b.from, until: new Date(now), mult: b.mult } : b));
      next.push({ from: new Date(now), until: new Date(Math.max(curUntil, until.getTime())), mult });
      return { boosts: next.slice(-12), mult };
    }
    const next = keep.map((b) => (String(b.until) === String(cur.until) ? { from: b.from, until: new Date(Math.max(curUntil, until.getTime())), mult: b.mult } : b));
    return { boosts: next.slice(-12), mult: cur.mult || 2 };
  }
  return { boosts: keep.concat([{ from: new Date(now), until, mult }]).slice(-12), mult };
}
// Double Gems: a new one is added after the running one, but never past 24 hours from now.
function extendDouble(current, minutes, now) {
  const cur = current ? new Date(current).getTime() : 0;
  const end = Math.min(Math.max(now, cur) + minutes * 60000, now + BOOST_MAX_MS);
  return new Date(Math.max(end, cur > now ? cur : 0, now));
}

// A prize that stopped being possible between the draw and the payment (a Streak Freeze when the student now holds two, an item they now own)
// is paid as gems instead, and the original is written in the history. The original name and id are kept.
function toGems(r, from, gems) {
  const item = r.item || (from === "freeze" ? "freeze" : "");
  const name = r.name || (from === "freeze" ? "Streak Freeze" : "");
  for (const k of Object.keys(r)) delete r[k];
  Object.assign(r, converted(from, gems, item, name));
}

/* Turns the prizes into ONE database update. Returns { update, reward, bonus } with what the student really got. */
function buildUpdate(reward, bonus, snap, now, chestKey) {
  const main = { ...reward };
  const extra = bonus ? { ...bonus } : null;
  const ownU = new Set(Array.isArray(snap.owned) ? snap.owned : []);
  const ownC = new Set(Array.isArray(snap.items) ? snap.items : []);
  let gems = 0, freeze = 0;
  const owned = [], items = [], set = {};
  for (const r of [main, extra]) {
    if (!r) continue;
    if (r.kind === "gems") gems += Math.max(0, Math.floor(r.gems) || 0);
    else if (r.kind === "freeze") {
      if ((snap.freezes || 0) + freeze >= FREEZE_MAX) { toGems(r, "freeze", CONVERT.freeze); gems += r.gems; } else freeze += 1;
    } else if (r.kind === "double") set.doubleGemsUntil = extendDouble(snap.doubleGemsUntil, r.doubleMin, now);
    else if (r.kind === "xp") { const m = mergeXpBoost(snap.xpBoosts, r.mult, r.minutes, now); set.xpBoosts = m.boosts; r.mult = m.mult; }
    else if (r.kind === "unlock") {
      if (ownU.has(r.item) || owned.includes(r.item)) { toGems(r, "unlock", CONVERT.unlock[chestKey] || 40); gems += r.gems; } else owned.push(r.item);
    } else if (r.kind === "collectible") {
      if (ownC.has(r.item) || items.includes(r.item)) { toGems(r, "collectible", CONVERT.item[r.rarity] || 15); gems += r.gems; } else items.push(r.item);
    }
  }
  const update = {};
  const inc = {};
  if (gems) inc.gems = gems;
  if (freeze) inc.shopFreezes = freeze;
  if (Object.keys(inc).length) update.$inc = inc;
  if (Object.keys(set).length) update.$set = set;
  const add = {};
  if (owned.length) add.shopOwned = { $each: owned };
  if (items.length) add.chestItems = { $each: items };
  if (Object.keys(add).length) update.$addToSet = add;
  return { update, reward: main, bonus: extra };
}

// ---------------- what the app shows about the odds ----------------
const ODDS_TEXT = {
  common: { gems: "Study Gems (10 to 30)", xp: "XP Boost x1.5 for 10 minutes", double: "Double Gems for 1 hour", avatar: "Flame accessory or profile decoration", utility: "Planner colour, Focus Room background or ambient sound", card: "Motivational quote card" },
  rare: { gems: "Study Gems (40 to 100)", xp: "XP Boost x2 for 20 to 30 minutes", double: "Double Gems for 1 to 2 hours", freeze: "1 Streak Freeze", theme: "Premium theme", sound: "Focus Soundscapes", pack: "Widget Pack or planner template", avatar: "Rare Flame item, outfit, frame or decoration" },
  epic: { gems: "Study Gems (150 to 400)", xp: "XP Boost x3 for 30 to 45 minutes", double: "Double Gems for 3 to 6 hours", freeze: "1 Streak Freeze", unlock: "Premium unlock: Focus Plus, Exam Mode Pro, Widget Pack or Badge Showcase", theme: "Exclusive theme", pack: "Focus Soundscapes or Weekly Report Plus", legend: "Legendary Flame outfit, celebration, frame or border" },
};
function odds() {
  return Object.keys(CHESTS).map((k) => ({
    chest: k,
    label: CHESTS[k].label,
    rows: CHESTS[k].table.map(([c, pct]) => ({ pct, name: ODDS_TEXT[k][c] || c })),
    bonusPct: Math.round(CHESTS[k].bonusChance * 100),
  }));
}

module.exports = {
  applyAdapt, ADAPT_MAX, PITY_MAX,
  RNG, FREEZE_MAX, BOOST_MAX_MS, LIMITS, CHESTS, POOLS, BONUS, CONVERT, THEMES,
  CATALOG, ITEM_BY_ID, CAT_NAMES, BADGES, BADGE_BY_KEY, STEPS, rarityFor, unlockedKeys,
  inventory, planReward, mergeXpBoost, extendDouble, buildUpdate, odds,
};
