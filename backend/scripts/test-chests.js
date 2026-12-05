"use strict";

// Reward chest tests. Run:  node scripts/test-chests.js   (from the backend folder)
// No database is needed: an in-memory stand-in for MongoDB is put in place of the models, and the REAL service files run on top of it.
// It checks the odds, bonus drops, duplicates and conversions, exactly-once opening (double clicks, parallel requests, crashes half way),
// task / focus / daily goal chests and the badge NEW tags. It exits with code 1 when anything fails.

const path = require("path");
const SRC = path.join(__dirname, "..", "src");

const clone = (o) => { if (o === null || typeof o !== "object") return o; if (o instanceof Date) return new Date(o.getTime()); if (Array.isArray(o)) return o.map(clone); const r = {}; for (const k of Object.keys(o)) r[k] = clone(o[k]); return r; };
const isOp = (v) => v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some((k) => k[0] === "$");
const same = (a, b) => ((a instanceof Date || b instanceof Date) ? new Date(a).getTime() === new Date(b).getTime() : String(a) === String(b));
function matchOne(doc, k, v) {
  if (k === "$or") return v.some((f) => matchDoc(doc, f));
  const val = doc[k];
  if (isOp(v)) return Object.keys(v).every((op) => {
    const x = v[op];
    if (op === "$ne") return Array.isArray(val) ? !val.some((e) => same(e, x)) : !(val != null && same(val, x));
    if (op === "$gte") return val != null && new Date(val).getTime() >= new Date(x).getTime();
    if (op === "$lt") return val != null && new Date(val).getTime() < new Date(x).getTime();
    if (op === "$exists") return (val !== undefined) === x;
    if (op === "$in") return x.some((e) => same(val, e));
    throw new Error("fake db: unsupported op " + op);
  });
  if (v === null) return val === null || val === undefined;
  if (Array.isArray(val)) return val.some((e) => same(e, v));
  return val !== undefined && val !== null && same(val, v);
}
const matchDoc = (doc, f) => Object.keys(f).every((k) => matchOne(doc, k, f[k]));
function applyUpdate(doc, upd, inserting) {
  for (const op of Object.keys(upd)) {
    const body = upd[op];
    if (op === "$set") Object.assign(doc, clone(body));
    else if (op === "$setOnInsert") { if (inserting) Object.assign(doc, clone(body)); }
    else if (op === "$inc") for (const k of Object.keys(body)) doc[k] = (doc[k] || 0) + body[k];
    else if (op === "$push") for (const k of Object.keys(body)) { const v = body[k]; const arr = doc[k] || (doc[k] = []); if (v && v.$each) { arr.push(...clone(v.$each)); if (v.$slice !== undefined && v.$slice < 0) arr.splice(0, Math.max(0, arr.length + v.$slice)); } else arr.push(clone(v)); }
    else if (op === "$addToSet") for (const k of Object.keys(body)) { const v = body[k]; const arr = doc[k] || (doc[k] = []); for (const e of (v && v.$each ? v.$each : [v])) if (!arr.some((x) => same(x, e))) arr.push(clone(e)); }
    else throw new Error("fake db: unsupported update op " + op);
  }
}
let CNT = 0;
const nid = () => (++CNT).toString(16).padStart(24, "0");
function makeModel(name, defaults, unique) {
  const rows = [];
  const model = { rows, name };
  const proj = (doc, sel) => { if (!sel) return clone(doc); const o = { _id: doc._id }; for (const k of sel.split(/\s+/).filter(Boolean)) if (doc[k] !== undefined) o[k] = clone(doc[k]); return o; };
  class Q {
    constructor(run) { this.run = run; this.sel = null; this.so = null; this.lim = null; }
    select(s) { this.sel = s; return this; } sort(o) { this.so = o; return this; } limit(n) { this.lim = n; return this; } lean() { return this; }
    then(a, b) { return Promise.resolve().then(() => this.run(this)).then(a, b); }
  }
  const fin = (q, list) => {
    if (q.so) { const k = Object.keys(q.so)[0], dir = q.so[k]; list = list.slice().sort((x, y) => { const a = x[k] instanceof Date ? x[k].getTime() : x[k], b = y[k] instanceof Date ? y[k].getTime() : y[k]; return a < b ? -dir : a > b ? dir : 0; }); }
    if (q.lim) list = list.slice(0, q.lim);
    return list.map((d) => proj(d, q.sel));
  };
  const insert = (obj) => {
    const d = Object.assign({}, clone(defaults || {}), clone(obj));
    d._id = d._id || nid(); d.createdAt = d.createdAt || new Date(); d.updatedAt = new Date();
    if (unique && rows.find((r) => unique.every((k) => same(r[k], d[k])))) { const e = new Error("E11000 duplicate key"); e.code = 11000; throw e; }
    rows.push(d); return d;
  };
  model.insert = insert;
  model.find = (f) => new Q((q) => fin(q, rows.filter((d) => matchDoc(d, f || {}))));
  model.findOne = (f) => new Q((q) => { const d = rows.find((r) => matchDoc(r, f || {})); return d ? proj(d, q.sel) : null; });
  model.findById = (id) => model.findOne({ _id: id });
  model.countDocuments = async (f) => rows.filter((d) => matchDoc(d, f || {})).length;
  model.insertMany = async (arr) => { let dups = 0; for (const o of arr) { try { insert(o); } catch (e) { if (e.code === 11000) dups++; else throw e; } } if (dups) { const e = new Error("E11000 bulk"); e.code = 11000; throw e; } return arr; };
  model.findOneAndUpdate = (f, upd, opt) => new Q((q) => {
    let d = rows.find((r) => matchDoc(r, f));
    const before = d ? clone(d) : null;
    if (!d) { if (!opt || !opt.upsert) return null; const seed = {}; for (const k of Object.keys(f)) if (!isOp(f[k]) && k[0] !== "$") seed[k] = f[k]; d = insert(seed); applyUpdate(d, upd, true); }
    else applyUpdate(d, upd, false);
    d.updatedAt = new Date();
    return proj(opt && opt.new ? d : before, q.sel);
  });
  model.updateOne = async (f, upd) => { const d = rows.find((r) => matchDoc(r, f)); if (!d) return { modifiedCount: 0 }; applyUpdate(d, upd, false); return { modifiedCount: 1 }; };
  model.createIndexes = async () => {};
  return model;
}
const M = {
  Student: makeModel("Student", { gems: 0, shopFreezes: 0, shopOwned: [], chestItems: [], chestApplied: [], xpBoosts: [], protectedDays: [], doubleGemsUntil: null }),
  ChestClaim: makeModel("ChestClaim", { status: "pending", drawn: false, reward: null, bonus: null, openingAt: null, openedAt: null }, ["student", "source", "sourceKey"]),
  Task: makeModel("Task", { completed: false, completedAt: null, deletedAt: null, archivedAt: null }),
  FocusSession: makeModel("FocusSession", {}),
  Note: makeModel("Note", {}),
  StudentSettings: makeModel("StudentSettings", { dailyGoalMinutes: 120 }),
  Friendship: {},
};

function inject(rel, exports) {
  const file = require.resolve(path.join(SRC, rel));
  require.cache[file] = { id: file, filename: file, loaded: true, exports, children: [], paths: [] };
}
inject("models/Student", M.Student);
inject("models/ChestClaim", M.ChestClaim);
inject("models/Task", M.Task);
inject("models/FocusSession", M.FocusSession);
inject("models/Note", M.Note);
inject("models/StudentSettings", M.StudentSettings);
inject("models/Friendship", M.Friendship);
inject("middleware/auth", { forgetStudent: () => {} });
// The adaptive-reward loader reads the database; here it is switched off so these tests check the plain base odds (the adaptive rules are tested in test-intelligence.js).
inject("services/intel/rewardsSignals", { load: async () => null, preview: async () => ({ personalize: false, tiers: [] }), signals: async () => null });
const req = (name) => require(path.join(SRC, "services", name));
let TOTAL_FAIL = 0;

(function pureRules() {
const R = req("chestRewards");
let pass = 0, fails = 0; const seen = {};
const ok = (n, c, d) => { if (c) pass++; else { fails++; if (!seen[n]) { seen[n] = 1; console.log("FAIL", n, d === undefined ? "" : d); } } };
const ITEMS = req("shop").ITEMS;
const ctx = { live: (k) => !!(ITEMS[k] && ITEMS[k].kind === "unlock" && ITEMS[k].live), nameOf: (k) => k };

// ---- tables add up, config sanity ----
for (const k of Object.keys(R.CHESTS)) ok("table sums to 100 " + k, R.CHESTS[k].table.reduce((a, r) => a + r[1], 0) === 100);
ok("bonus chances 5/12/20", R.CHESTS.common.bonusChance === .05 && R.CHESTS.rare.bonusChance === .12 && R.CHESTS.epic.bonusChance === .2);
ok("catalog ids unique", new Set(R.CATALOG.map((i) => i.id)).size === R.CATALOG.length);
for (const k of Object.keys(R.POOLS)) for (const c of Object.keys(R.POOLS[k])) { const p = R.POOLS[k][c]; if (p.cats) ok(`pool has items ${k}/${c}`, R.CATALOG.filter((i) => p.cats.includes(i.cat) && i.rarity === p.rarity).length >= 2); for (const u of p.unlock || []) ok(`pool unlock key exists ${u}`, !!ITEMS[u]); }
for (const k of Object.keys(R.BONUS)) for (const e of R.BONUS[k].items) if (e.cats) ok(`bonus pool has items ${k}`, R.CATALOG.filter((i) => e.cats.includes(i.cat) && i.rarity === e.rarity).length >= 1);

// ---- badge mapping (the app's 16 badges) ----
const want = { "first-task": "common", "10-tasks": "common", "50-tasks": "rare", "100-tasks": "rare", "3-day-streak": "common", "7-day-streak": "common", "14-day-streak": "rare", "30-day-streak": "rare", "100-day-streak": "epic", "first-session": "common", "10-sessions": "common", "5-hours": "common", "20-hours": "common", "50-hours": "rare", "first-note": "common", "10-notes": "common" };
ok("16 badges", R.BADGES.length === 16);
for (const b of R.BADGES) { ok("badge chest " + b.key, want[b.key] === b.chest, b.chest); if (R.STEPS[b.kind] && b.need >= R.STEPS[b.kind][0][0]) ok("badge follows your table " + b.key, R.rarityFor(b.kind, b.need) === b.chest, R.rarityFor(b.kind, b.need)); }
const tbl = { streak: { 3: "common", 7: "common", 14: "rare", 30: "rare", 60: "rare", 100: "epic", 200: "epic", 365: "epic" }, hours: { 1: "common", 5: "common", 10: "common", 25: "rare", 50: "rare", 100: "epic", 250: "epic", 500: "epic" }, tasks: { 5: "common", 10: "common", 25: "common", 50: "rare", 100: "rare", 250: "epic", 500: "epic", 1000: "epic" }, sessions: { 3: "common", 5: "common", 10: "common", 25: "rare", 50: "rare", 100: "epic", 250: "epic" } };
for (const kind of Object.keys(tbl)) for (const n of Object.keys(tbl[kind])) ok(`your table ${kind} ${n}`, R.rarityFor(kind, +n) === tbl[kind][n]);
ok("unlockedKeys", JSON.stringify(R.unlockedKeys({ tasks: 12, streak: 3, sessions: 0, hours: 0, notes: 1 })) === JSON.stringify(["first-task", "10-tasks", "3-day-streak", "first-note"]));

// ---- the draws: 120,000 openings per chest, nothing owned ----
const N = 120000, empty = { freezes: 0, owned: [], items: [] };
const cls = (chest, r) => {
  if (r.kind === "gems") return "gems"; if (r.kind === "xp") return "xp"; if (r.kind === "double") return "double"; if (r.kind === "freeze") return "freeze";
  if (r.kind === "unlock") { if (/^theme_/.test(r.item)) return "theme"; if (r.item === "sound") return chest === "epic" ? "pack" : "sound"; if (r.item === "report") return "pack"; if (r.item === "widgets") return chest === "rare" ? "pack" : "unlock"; return "unlock"; }
  const it = R.ITEM_BY_ID.get(r.item); if (chest === "common") return it.cat === "quote" ? "card" : (it.cat === "avatar" || it.cat === "deco") ? "avatar" : "utility";
  if (chest === "rare") return it.cat === "planner" ? "pack" : "avatar"; return "legend";
};
const expect = { common: { gems: 45, xp: 20, double: 10, avatar: 10, utility: 10, card: 5 }, rare: { gems: 30, xp: 20, double: 12, freeze: 10, theme: 8, sound: 8, pack: 7, avatar: 5 }, epic: { gems: 25, xp: 15, double: 12, freeze: 8, unlock: 15, theme: 10, pack: 8, legend: 7 } };
for (const chest of ["common", "rare", "epic"]) {
  const cnt = {}; let bonusN = 0, bonusBad = 0, sameItem = 0; const def = R.CHESTS[chest];
  let gmin = 1e9, gmax = 0, xpOk = true, dblOk = true, kindsBonus = {};
  for (let i = 0; i < N; i++) {
    const { reward, bonus } = R.planReward(chest, empty, ctx);
    const c = cls(chest, reward); cnt[c] = (cnt[c] || 0) + 1;
    if (reward.conv) ok("no conversion when nothing is owned", false, JSON.stringify(reward));
    if (reward.kind === "gems") { gmin = Math.min(gmin, reward.gems); gmax = Math.max(gmax, reward.gems); }
    if (reward.kind === "xp") xpOk = xpOk && reward.mult === def.xp.mult && def.xp.minutes.includes(reward.minutes);
    if (reward.kind === "double") dblOk = dblOk && def.double.hours.includes(reward.doubleMin / 60);
    if (bonus) { bonusN++; kindsBonus[bonus.kind] = (kindsBonus[bonus.kind] || 0) + 1; if (bonus.kind !== "gems" && bonus.kind !== "collectible") bonusBad++; if (reward.kind === "collectible" && bonus.kind === "collectible" && reward.item === bonus.item) sameItem++; }
  }
  for (const k of Object.keys(expect[chest])) { const got = (cnt[k] || 0) / N * 100; ok(`${chest} ${k} about ${expect[chest][k]}%`, Math.abs(got - expect[chest][k]) < 0.8, got.toFixed(2)); }
  for (const k of Object.keys(cnt)) ok(`${chest} unexpected category ${k}`, expect[chest][k] !== undefined, k);
  ok(`${chest} gems range`, gmin >= def.gems[0] && gmax <= def.gems[1], gmin + "-" + gmax);
  ok(`${chest} gems reach both ends`, gmin === def.gems[0] && gmax === def.gems[1], gmin + "-" + gmax);
  ok(`${chest} xp rule`, xpOk); ok(`${chest} double rule`, dblOk);
  const br = bonusN / N * 100; ok(`${chest} bonus rate about ${def.bonusChance * 100}%`, Math.abs(br - def.bonusChance * 100) < .6, br.toFixed(2));
  ok(`${chest} bonus only gems or items`, bonusBad === 0); ok(`${chest} bonus never repeats the main item`, sameItem === 0, sameItem);
  console.log(chest.padEnd(6), Object.keys(expect[chest]).map((k) => k + " " + ((cnt[k] || 0) / N * 100).toFixed(1)).join(" | "), "| bonus", br.toFixed(1) + "%", "| gems", gmin + "-" + gmax);
}
// Common never holds a Streak Freeze or a premium unlock (ever); normal activity never gives Rare/Epic prizes
for (let i = 0; i < 60000; i++) { const { reward, bonus } = R.planReward("common", empty, ctx); ok("common has no freeze/unlock", reward.kind !== "freeze" && reward.kind !== "unlock"); ok("common bonus has no freeze/unlock/xp", !bonus || bonus.kind === "gems" || bonus.kind === "collectible"); if (reward.kind === "collectible") ok("common items are common", reward.rarity === "common"); }

// ---- duplicates and limits turn into gems, and the original is recorded ----
const allThemes = R.THEMES.slice(), ownAll = Object.keys(ITEMS).filter((k) => ITEMS[k].kind === "unlock");
const full = { freezes: 2, owned: ownAll, items: R.CATALOG.map((i) => i.id) };
for (const chest of ["common", "rare", "epic"]) {
  let conv = 0, bad = 0, noGems = 0;
  for (let i = 0; i < 20000; i++) { const { reward, bonus } = R.planReward(chest, full, ctx); for (const r of [reward, bonus]) { if (!r) continue; if (r.kind === "freeze" || r.kind === "unlock" || r.kind === "collectible") bad++; if (r.conv) { conv++; if (r.kind !== "gems" || !(r.gems > 0)) noGems++; } } }
  ok(`${chest}: owning everything never hands out an owned item or a 3rd freeze`, bad === 0, bad); ok(`${chest}: conversions are gems`, noGems === 0);
  console.log(chest.padEnd(6), "own everything: conversions seen", conv);
}
const { reward: fr } = (() => { for (let i = 0; i < 100000; i++) { const p = R.planReward("rare", { freezes: 2, owned: [], items: [] }, ctx); if (p.reward.conv && p.reward.conv.from === "freeze") return p; } return {}; })();
ok("freeze at the cap becomes gems with the freeze recorded", fr && fr.kind === "gems" && fr.gems === R.CONVERT.freeze && fr.conv.item === "freeze", JSON.stringify(fr));
const { reward: tu } = (() => { for (let i = 0; i < 100000; i++) { const p = R.planReward("rare", { freezes: 0, owned: R.THEMES, items: [] }, ctx); if (p.reward.conv && p.reward.conv.from === "unlock") return p; } return {}; })();
ok("owned theme becomes gems with the theme recorded", tu && tu.kind === "gems" && R.THEMES.includes(tu.conv.item), JSON.stringify(tu));
// a frame unlock that is not live is never given
for (let i = 0; i < 20000; i++) { const p = R.planReward("epic", empty, ctx); ok("never gives a not-live unlock", !(p.reward.kind === "unlock" && p.reward.item === "frames")); }

// ---- buildUpdate: one atomic update, no double counting ----
const now = 1.8e12;
let b = R.buildUpdate({ kind: "gems", gems: 40 }, { kind: "gems", gems: 10 }, { freezes: 0 }, now, "rare");
ok("gems main+bonus summed once", b.update.$inc.gems === 50 && !b.update.$set && !b.update.$addToSet, JSON.stringify(b.update));
b = R.buildUpdate({ kind: "unlock", item: "exam" }, { kind: "collectible", item: "zuno_wizard", rarity: "rare" }, { freezes: 0, owned: [], items: [] }, now, "epic");
ok("unlock and item go to their own lists", JSON.stringify(b.update.$addToSet) === JSON.stringify({ shopOwned: { $each: ["exam"] }, chestItems: { $each: ["zuno_wizard"] } }), JSON.stringify(b.update));
b = R.buildUpdate({ kind: "freeze", freeze: 1 }, null, { freezes: 2, owned: [], items: [] }, now, "rare");
ok("a freeze at the cap is paid as gems at payment time", b.reward.kind === "gems" && b.reward.conv.from === "freeze" && b.update.$inc.gems === R.CONVERT.freeze && !b.update.$inc.shopFreezes, JSON.stringify(b));
b = R.buildUpdate({ kind: "freeze", freeze: 1 }, null, { freezes: 1, owned: [], items: [] }, now, "rare");
ok("a freeze with room is paid", b.update.$inc.shopFreezes === 1 && b.reward.kind === "freeze");
b = R.buildUpdate({ kind: "unlock", item: "exam" }, null, { freezes: 0, owned: ["exam"], items: [] }, now, "epic");
ok("an unlock owned at payment time is paid as gems", b.reward.kind === "gems" && b.reward.conv.item === "exam" && b.update.$inc.gems === R.CONVERT.unlock.epic && !b.update.$addToSet);
b = R.buildUpdate({ kind: "collectible", item: "zuno_cap", rarity: "common", name: "Flame Study Cap" }, { kind: "collectible", item: "zuno_cap", rarity: "common", name: "Flame Study Cap" }, { freezes: 0, owned: [], items: [] }, now, "common");
ok("the same item twice in one opening is paid once", b.update.$addToSet.chestItems.$each.length === 1 && b.bonus.kind === "gems");
// double gems: extends, never beyond 24 h from now
const d1 = R.extendDouble(null, 60, now); ok("double from nothing = now + 1h", d1.getTime() === now + 3600000);
const d2 = R.extendDouble(new Date(now + 3 * 3600000), 120, now); ok("double extends a running one", d2.getTime() === now + 5 * 3600000);
const d3 = R.extendDouble(new Date(now + 23 * 3600000), 360, now); ok("double is capped at 24 h from now", d3.getTime() === now + 24 * 3600000);
const d4 = R.extendDouble(new Date(now + 30 * 3600000), 60, now); ok("a longer running one is never shortened", d4.getTime() === now + 30 * 3600000);
const d5 = R.extendDouble(new Date(now - 5000), 60, now); ok("an expired one restarts from now", d5.getTime() === now + 3600000);
// xp: stronger replaces, weaker extends (one boost at a time)
let x = R.buildUpdate({ kind: "xp", mult: 1.5, minutes: 10 }, null, { xpBoosts: [{ from: new Date(now - 60000), until: new Date(now + 20 * 60000), mult: 2 }] }, now, "common");
ok("a weaker XP boost does not stack: the stronger one is kept", x.reward.mult === 2 && x.update.$set.xpBoosts.filter((q) => q.until.getTime() > now).length === 1, JSON.stringify(x.reward));
x = R.buildUpdate({ kind: "xp", mult: 3, minutes: 30 }, null, { xpBoosts: [{ from: new Date(now - 60000), until: new Date(now + 20 * 60000), mult: 2 }] }, now, "epic");
const live = x.update.$set.xpBoosts.filter((q) => q.until.getTime() > now); ok("a stronger XP boost replaces the running one (only one is live)", x.reward.mult === 3 && live.length === 1 && live[0].mult === 3, JSON.stringify(live));
// odds
const od = R.odds(); ok("odds list", od.length === 3 && od.every((o) => o.rows.reduce((a, r) => a + r.pct, 0) === 100) && od[0].bonusPct === 5 && od[1].bonusPct === 12 && od[2].bonusPct === 20);
console.log("PURE RULES: pass", pass, "fail", fails);

  TOTAL_FAIL += fails;
})();

;(function serviceTests() {
const C = req("chests"); const R = req("chestRewards");
let pass = 0, fails = 0; const seen = {};
const ok = (n, c, d) => { if (c) pass++; else { fails++; if (!seen[n]) { seen[n] = 1; console.log("FAIL", n, d === undefined ? "" : d); } } };
const S = M.Student, CL = M.ChestClaim;
const mkStudent = (extra) => S.insert(Object.assign({}, extra || {}))._id;
const mins = (n) => new Date(Date.now() - n * 60000);
const mkTask = (sid, o) => M.Task.insert(Object.assign({ student: sid, completed: true, completedAt: new Date(), createdAt: mins(5) }, o || {}));
const stu = (id) => S.rows.find((r) => String(r._id) === String(id));
const claimOf = (id) => CL.rows.find((r) => String(r._id) === String(id));
const snap = (id) => JSON.stringify(stu(id));
(async () => {
  // ================= 1. TASK CHESTS =================
  let sid = mkStudent();
  const t1 = mkTask(sid);
  let g = await C.grantTaskChest(sid, t1);
  ok("1 a finished task pays one Common chest", g && g.chest === "common" && g.source === "task" && g.key === String(t1._id), JSON.stringify(g));
  const again = await C.grantTaskChest(sid, t1);
  ok("2 finishing the same task again returns the SAME chest, not a new one", again && again.id === g.id && CL.rows.filter((c) => c.source === "task").length === 1);
  ok("3 a task younger than 45 s pays nothing", (await C.grantTaskChest(sid, mkTask(sid, { createdAt: new Date() }))) === null);
  ok("4 an unfinished task pays nothing", (await C.grantTaskChest(sid, mkTask(sid, { completed: false }))) === null);
  ok("5 a deleted task pays nothing", (await C.grantTaskChest(sid, mkTask(sid, { deletedAt: new Date() }))) === null);
  ok("6 an archived task pays nothing", (await C.grantTaskChest(sid, mkTask(sid, { archivedAt: new Date() }))) === null);
  // the same task from two phones at the same moment
  const t2 = mkTask(sid); const both = await Promise.all([C.grantTaskChest(sid, t2), C.grantTaskChest(sid, t2)]);
  ok("7 two phones finishing one task at once make ONE claim", CL.rows.filter((c) => c.sourceKey === String(t2._id)).length === 1 && both[0] && both[1] && both[0].id === both[1].id);
  // daily cap: 10 task chests a day
  let sid2 = mkStudent(); let made = 0, over = 0;
  for (let i = 0; i < 14; i++) { const r = await C.grantTaskChest(sid2, mkTask(sid2)); if (r) made++; else over++; }
  ok("8 at most 10 task chests a day", made === 10 && over === 4, made + "/" + over);
  ok("9 normal activity only ever pays COMMON chests", CL.rows.filter((c) => c.source !== "badge").every((c) => c.chest === "common"));

  // ================= 2. OPENING: exactly once =================
  const stBefore = snap(sid);
  const first = await C.open(sid, { id: g.id });
  ok("10 opening works", first.ok === true && first.chest === "common" && first.reward && first.reward.kind, JSON.stringify(first).slice(0, 200));
  const paid = JSON.parse(snap(sid));
  ok("11 the claim is marked opened with the prize saved", claimOf(g.id).status === "opened" && claimOf(g.id).reward.kind === first.reward.kind && claimOf(g.id).drawn === true);
  ok("12 the paid claim id is recorded once on the student", paid.chestApplied.length === 1 && paid.chestApplied[0] === g.id);
  const rep = await C.open(sid, { id: g.id });
  ok("13 asking again (lost answer) shows the SAME prize and pays nothing more", rep.ok && rep.replay === true && JSON.stringify(rep.reward) === JSON.stringify(first.reward) && snap(sid) === JSON.stringify(paid));
  claimOf(g.id).openedAt = new Date(Date.now() - 11 * 60000);
  const late = await C.open(sid, { id: g.id });
  ok("14 after 10 minutes the same request is refused", late.ok === false && late.status === 409 && late.code === "claimed");
  ok("15 someone else's chest cannot be opened", (await C.open(mkStudent(), { id: g.id })).status === 404);
  ok("16 a made-up id is refused", (await C.open(sid, { id: "zz" })).status === 400 && (await C.open(sid, {})).status === 400);
  // double click: both requests at the same time
  const sid3 = mkStudent(); const tt = mkTask(sid3); const gg = await C.grantTaskChest(sid3, tt);
  const [a, b] = await Promise.all([C.open(sid3, { id: gg.id }), C.open(sid3, { id: gg.id })]);
  ok("17 a double click pays exactly once", stu(sid3).chestApplied.length === 1 && [a, b].filter((r) => r.ok && !r.replay).length === 1, JSON.stringify([a.ok, a.replay, a.code, b.ok, b.replay, b.code]));
  const sum = (r) => (r.reward.kind === "gems" ? r.reward.gems : 0) + (r.bonus && r.bonus.kind === "gems" ? r.bonus.gems : 0);
  const winner = [a, b].find((r) => r.ok && !r.replay);
  ok("18 the gems paid equal the prize shown", (stu(sid3).gems || 0) === sum(winner), stu(sid3).gems + " vs " + sum(winner));
  // five requests at once
  const sid4 = mkStudent(); const g4 = await C.grantTaskChest(sid4, mkTask(sid4));
  const many = await Promise.all([1, 2, 3, 4, 5].map(() => C.open(sid4, { id: g4.id })));
  ok("19 five parallel requests pay exactly once", stu(sid4).chestApplied.length === 1 && many.filter((r) => r.ok && !r.replay).length === 1);

  // ================= 3. CRASH SAFETY =================
  // (a) the prizes were drawn and saved, then the server stopped before paying
  const sid5 = mkStudent(); const g5 = await C.grantTaskChest(sid5, mkTask(sid5));
  Object.assign(claimOf(g5.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "gems", gems: 70 }, bonus: { kind: "gems", gems: 10 } });
  const fin = await C.open(sid5, { id: g5.id });
  ok("20 a half-finished opening is finished with the SAVED prize (not a new draw)", fin.ok && fin.reward.gems === 70 && fin.bonus.gems === 10 && stu(sid5).gems === 80 && stu(sid5).chestApplied.length === 1, JSON.stringify(fin).slice(0, 160) + " gems " + stu(sid5).gems);
  const fin2 = await C.open(sid5, { id: g5.id });
  ok("21 …and never paid twice", stu(sid5).gems === 80 && fin2.replay === true);
  // (b) paid, but the server stopped before writing "opened"
  const sid6 = mkStudent(); const g6 = await C.grantTaskChest(sid6, mkTask(sid6));
  Object.assign(claimOf(g6.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "gems", gems: 25 }, bonus: null });
  Object.assign(stu(sid6), { gems: 25, chestApplied: [g6.id] });
  const fin3 = await C.open(sid6, { id: g6.id });
  ok("22 already paid before the stop: nothing is paid again, the claim is closed", fin3.ok && stu(sid6).gems === 25 && claimOf(g6.id).status === "opened", "gems " + stu(sid6).gems);
  // (c) opening that never drew: put back and drawn fresh
  const sid7 = mkStudent(); const g7 = await C.grantTaskChest(sid7, mkTask(sid7));
  Object.assign(claimOf(g7.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: false });
  const fin4 = await C.open(sid7, { id: g7.id });
  ok("23 an opening that never drew is taken over and works", fin4.ok && stu(sid7).chestApplied.length === 1);
  // (d) a fresh opening in progress is not hijacked
  const sid8 = mkStudent(); const g8 = await C.grantTaskChest(sid8, mkTask(sid8));
  Object.assign(claimOf(g8.id), { status: "opening", openingAt: new Date(), drawn: false });
  const busy = await C.open(sid8, { id: g8.id });
  ok("24 an opening that just started answers 'busy' and pays nothing", busy.ok === false && busy.code === "busy" && !stu(sid8).chestApplied.length);
  // (e) the database fails while paying: nothing lost, retry works at once
  const sid9 = mkStudent(); const g9 = await C.grantTaskChest(sid9, mkTask(sid9));
  const realFOAU = S.findOneAndUpdate; let boom = 1;
  S.findOneAndUpdate = (f, u, o) => { if (boom-- > 0) throw new Error("network down"); return realFOAU(f, u, o); };
  let threw = false; try { await C.open(sid9, { id: g9.id }); } catch (e) { threw = /network down/.test(e.message); }
  S.findOneAndUpdate = realFOAU;
  ok("25 a database failure surfaces as an error", threw);
  ok("26 …the claim is NOT lost (still opening, draw saved, nothing paid)", claimOf(g9.id).status === "opening" && claimOf(g9.id).drawn === true && !(stu(sid9).chestApplied || []).length);
  const retry = await C.open(sid9, { id: g9.id });
  ok("27 …and the very next try finishes it with the saved prize", retry.ok && stu(sid9).chestApplied.length === 1 && JSON.stringify(retry.reward) === JSON.stringify(claimOf(g9.id).reward));

  // ================= 4. BADGES =================
  const sb = mkStudent();
  for (let i = 0; i < 3; i++) mkTask(sb);
  let st0 = await C.state(sb);
  ok("28 on first contact the badges already earned are NOT new (no free chests)", st0.newBadges.length === 0 && CL.rows.filter((c) => c.student === sb && c.status === "seeded" && c.sourceKey !== "__seed__").length === 1, JSON.stringify(st0.newBadges));
  ok("29 asking again does not change that", (await C.state(sb)).newBadges.length === 0);
  for (let i = 0; i < 7; i++) mkTask(sb);       // 10 tasks now
  const st1 = await C.state(sb);
  ok("30 a newly unlocked badge is NEW with the right chest", st1.newBadges.length === 1 && st1.newBadges[0].key === "10-tasks" && st1.newBadges[0].chest === "common", JSON.stringify(st1.newBadges));
  ok("31 a locked badge cannot be opened", (await C.open(sb, { source: "badge", key: "50-tasks" })).code === "locked");
  ok("32 a seeded (already seen) badge cannot be opened", (await C.open(sb, { source: "badge", key: "first-task" })).code === "claimed");
  ok("33 an unknown badge is refused", (await C.open(sb, { source: "badge", key: "nope" })).status === 400);
  const ob = await C.open(sb, { source: "badge", key: "10-tasks" });
  ok("34 tapping the NEW badge opens its chest and pays", ob.ok && ob.chest === "common" && ob.source === "badge" && stu(sb).chestApplied.length === 1, JSON.stringify(ob).slice(0, 140));
  ok("35 the NEW tag is gone only after it was paid", (await C.state(sb)).newBadges.length === 0);
  const obRep = await C.open(sb, { source: "badge", key: "10-tasks" });
  ok("36 tapping again within the retry window shows the same prize, pays nothing", obRep.replay === true && stu(sb).chestApplied.length === 1);
  const cl = CL.rows.find((c) => c.student === sb && c.sourceKey === "10-tasks"); cl.openedAt = new Date(Date.now() - 30 * 60000);
  ok("37 later the badge can never pay again", (await C.open(sb, { source: "badge", key: "10-tasks" })).code === "claimed");
  // two taps at once on a NEW badge
  const sc = mkStudent(); for (let i = 0; i < 3; i++) mkTask(sc); await C.state(sc); for (let i = 0; i < 7; i++) mkTask(sc);
  const dbl = await Promise.all([C.open(sc, { source: "badge", key: "10-tasks" }), C.open(sc, { source: "badge", key: "10-tasks" })]);
  ok("38 a double tap on a NEW badge pays once", stu(sc).chestApplied.length === 1 && CL.rows.filter((c) => c.student === sc && c.sourceKey === "10-tasks").length === 1);
  // a failed request keeps the NEW tag
  const sd = mkStudent(); for (let i = 0; i < 3; i++) mkTask(sd); await C.state(sd); for (let i = 0; i < 7; i++) mkTask(sd);
  S.findOneAndUpdate = (f, u, o) => { throw new Error("offline"); };
  try { await C.open(sd, { source: "badge", key: "10-tasks" }); } catch (e) { /* expected */ }
  S.findOneAndUpdate = realFOAU;
  ok("39 after a failed request the badge is STILL new", (await C.state(sd)).newBadges.some((n) => n.key === "10-tasks"));
  const okAgain = await C.open(sd, { source: "badge", key: "10-tasks" });
  ok("40 …and the safe retry pays it", okAgain.ok && stu(sd).chestApplied.length === 1 && !(await C.state(sd)).newBadges.length);
  // streaks and big chests: build real study days
  const se = mkStudent(); await C.state(se);
  const dayAgo = (n) => new Date(Date.now() - n * 86400000);
  for (let i = 0; i < 14; i++) M.FocusSession.insert({ student: se, durationMinutes: 30, completedAt: dayAgo(i) });
  const ste = await C.state(se); const k14 = ste.newBadges.find((n) => n.key === "14-day-streak");
  ok("41 a 14 day streak unlocks the RARE badge chest (and the lower streak badges)", k14 && k14.chest === "rare" && ste.newBadges.some((n) => n.key === "7-day-streak" && n.chest === "common") && ste.newBadges.some((n) => n.key === "3-day-streak"), JSON.stringify(ste.newBadges));
  const pr = await C.open(se, { source: "badge", key: "14-day-streak" });
  ok("42 the Rare badge opens a RARE chest", pr.ok && pr.chest === "rare", pr.chest);
  const sf = mkStudent(); await C.state(sf);
  for (let i = 0; i < 100; i++) M.FocusSession.insert({ student: sf, durationMinutes: 30, completedAt: dayAgo(i) });
  const stf = await C.state(sf); const k100 = stf.newBadges.find((n) => n.key === "100-day-streak");
  ok("43 a 100 day streak unlocks the EPIC badge chest", k100 && k100.chest === "epic", JSON.stringify(stf.newBadges.map((n) => n.key + ":" + n.chest)));
  const pe = await C.open(sf, { source: "badge", key: "100-day-streak" });
  ok("44 the Epic badge opens an EPIC chest", pe.ok && pe.chest === "epic");
  // a streak freeze protects the number (protectedDays count as study days)
  const sg = mkStudent(); await C.state(sg); S.rows.find((r) => String(r._id) === String(sg)).protectedDays = [0, 1, 2, 3].map((n) => dayAgo(n).toISOString().slice(0, 10));
  ok("45 protected days count toward a streak badge", (await C.state(sg)).newBadges.some((n) => n.key === "3-day-streak"));
  // the chest rarity is FIXED by the badge, not random
  for (const [k, want] of [["50-tasks", "rare"], ["30-day-streak", "rare"], ["5-hours", "common"], ["50-hours", "rare"]]) ok("46 fixed rarity " + k, R.BADGE_BY_KEY.get(k).chest === want);

  // ================= 5. FOCUS SESSIONS AND THE DAILY GOAL =================
  const sh = mkStudent(); M.StudentSettings.insert({ student: sh, dailyGoalMinutes: 60 });
  const s10 = M.FocusSession.insert({ student: sh, durationMinutes: 10, completedAt: new Date() });
  ok("47 a 10 minute session pays no chest", (await C.grantFocusChests(sh, s10)).length === 0);
  const s30 = M.FocusSession.insert({ student: sh, durationMinutes: 30, completedAt: new Date() });
  let fc = await C.grantFocusChests(sh, s30);
  ok("48 a 30 minute session pays ONE Common chest (goal not reached yet: 40 of 60)", fc.length === 1 && fc[0].chest === "common" && fc[0].source === "focus", JSON.stringify(fc));
  const s30b = M.FocusSession.insert({ student: sh, durationMinutes: 30, completedAt: new Date() });
  fc = await C.grantFocusChests(sh, s30b);
  ok("49 reaching the daily goal pays one extra Common chest", fc.length === 2 && fc.some((c) => c.source === "goal") && fc.every((c) => c.chest === "common"), JSON.stringify(fc));
  const s30c = M.FocusSession.insert({ student: sh, durationMinutes: 30, completedAt: new Date() });
  fc = await C.grantFocusChests(sh, s30c);
  ok("50 the daily goal chest is only paid once a day", fc.filter((c) => c.source === "goal").length === 0 && fc.length === 1);
  const replayFocus = await C.grantFocusChests(sh, s30);
  ok("51 saving the same session again pays nothing new", CL.rows.filter((c) => c.student === sh && c.source === "focus").length === 3 && replayFocus.every((c) => c.source === "focus"));
  let n5 = 0; const si = mkStudent(); for (let i = 0; i < 7; i++) { const s = M.FocusSession.insert({ student: si, durationMinutes: 20, completedAt: new Date() }); n5 += (await C.grantFocusChests(si, s)).filter((c) => c.source === "focus").length; }
  ok("52 at most 4 focus chests a day", n5 === 4, n5);

  // ================= 6. THE COLLECTION =================
  const col = await C.collection(sid3);
  ok("53 collection has items, odds, history and boost fields", col.items.length === R.CATALOG.length && col.odds.length === 3 && col.history.length === 1 && col.freezeMax === 2 && "xpBoost" in col && "doubleUntil" in col && col.unlocks.length === 10, JSON.stringify(Object.keys(col)));
  ok("54 history rows carry the chest, the reason and the prize", col.history[0].chest === "common" && col.history[0].label === "Finished a task" && col.history[0].reward && col.history[0].reward.kind);
  const colB = await C.collection(sb);
  ok("55 badge history is labelled with the badge", colB.history.some((h) => h.label === "Badge: 10 tasks"));
  const waiting = await C.collection(sid2);
  ok("56 waiting chests are listed with their reason", waiting.pending.length === 10 && waiting.pending[0].label === "Finished a task", waiting.pending.length);
  // items won are shown as owned
  const sj = mkStudent(); Object.assign(stu(sj), { chestItems: ["zuno_cap"] }); const cj = await C.collection(sj);
  ok("57 an owned collectible is marked owned, the rest stay locked", cj.items.find((i) => i.id === "zuno_cap").owned === true && cj.items.filter((i) => i.owned).length === 1);
  // prizes that really change the account
  const sk = mkStudent(); Object.assign(stu(sk), { shopFreezes: 1 }); const gk = await C.grantTaskChest(sk, mkTask(sk));
  Object.assign(claimOf(gk.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "freeze", freeze: 1 }, bonus: { kind: "collectible", item: "q_start", name: "Quote: Start Small", rarity: "common" } });
  const frz = await C.open(sk, { id: gk.id });
  ok("58 a Streak Freeze is added, a bonus item is added", frz.ok && stu(sk).shopFreezes === 2 && stu(sk).chestItems.includes("q_start") && frz.state.freezes === 2, JSON.stringify(stu(sk)));
  const sl = mkStudent(); Object.assign(stu(sl), { shopFreezes: 2 }); const gl = await C.grantTaskChest(sl, mkTask(sl));
  Object.assign(claimOf(gl.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "freeze", freeze: 1 }, bonus: null });
  const frz2 = await C.open(sl, { id: gl.id });
  ok("59 a 3rd Streak Freeze is paid as gems and the freeze is recorded", frz2.ok && frz2.reward.kind === "gems" && frz2.reward.conv.from === "freeze" && stu(sl).shopFreezes === 2 && stu(sl).gems === R.CONVERT.freeze, JSON.stringify(frz2.reward));
  ok("60 …and the history keeps it", claimOf(gl.id).reward.conv.from === "freeze");
  const sm = mkStudent(); Object.assign(stu(sm), { shopOwned: ["theme_ocean"] }); const gm = await C.grantTaskChest(sm, mkTask(sm));
  Object.assign(claimOf(gm.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "unlock", item: "theme_ocean" }, bonus: null });
  const dupU = await C.open(sm, { id: gm.id });
  ok("61 a theme the student already owns is paid as gems, not granted twice", dupU.reward.kind === "gems" && dupU.reward.conv.item === "theme_ocean" && stu(sm).shopOwned.filter((x) => x === "theme_ocean").length === 1);
  const sn = mkStudent(); const gn = await C.grantTaskChest(sn, mkTask(sn));
  Object.assign(claimOf(gn.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "unlock", item: "exam" }, bonus: null });
  const upr = await C.open(sn, { id: gn.id });
  ok("62 a new premium unlock is added to the shop's owned list (the existing entitlement)", upr.ok && stu(sn).shopOwned.includes("exam") && upr.state.owned.includes("exam"), JSON.stringify(upr.state));
  const so = mkStudent(); const go2 = await C.grantTaskChest(so, mkTask(so));
  Object.assign(claimOf(go2.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "xp", mult: 2, minutes: 20 }, bonus: null });
  const xpr = await C.open(so, { id: go2.id });
  ok("63 an XP boost is saved on the account with a server end time (what the league reads)", xpr.ok && stu(so).xpBoosts.length === 1 && stu(so).xpBoosts[0].mult === 2 && stu(so).xpBoosts[0].until.getTime() > Date.now() + 19 * 60000 && xpr.state.xpBoost && xpr.state.xpBoost.mult === 2, JSON.stringify(stu(so).xpBoosts));
  const sp = mkStudent(); const gp = await C.grantTaskChest(sp, mkTask(sp));
  Object.assign(claimOf(gp.id), { status: "opening", openingAt: new Date(Date.now() - 60000), drawn: true, reward: { kind: "double", doubleMin: 60 }, bonus: null });
  const dbr = await C.open(sp, { id: gp.id });
  ok("64 Double Gems is saved with a server end time and shows in the shop state", dbr.ok && stu(sp).doubleGemsUntil.getTime() > Date.now() + 59 * 60000 && dbr.state.doubleUntil > Date.now(), JSON.stringify(dbr.state));
  console.log("SERVICE TESTS: pass", pass, "fail", fails); TOTAL_FAIL += fails; process.exitCode = TOTAL_FAIL ? 1 : 0;
})().catch((e) => { console.log("CRASH", e && e.stack || e); });

})();
