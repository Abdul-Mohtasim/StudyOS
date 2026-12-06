"use strict";

// In-memory stand-in for MongoDB used by the test scripts (no database needed). It implements only what the services use:
// find / findOne / findById / findOneAndUpdate (upsert) / updateOne / insertMany / create / deleteMany / countDocuments / exists,
// and the query operators $or $ne $gte $lt $exists $in and the update operators $set $setOnInsert $inc $push $addToSet.

const realCrypto = require("crypto");
const clone = (o) => { if (o === null || typeof o !== "object") return o; if (o instanceof Date) return new Date(o.getTime()); if (Array.isArray(o)) return o.map(clone); const r = {}; for (const k of Object.keys(o)) r[k] = clone(o[k]); return r; };
const isOp = (v) => v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some((k) => k[0] === "$");
const same = (a, b) => ((a instanceof Date || b instanceof Date) ? new Date(a).getTime() === new Date(b).getTime() : String(a) === String(b));
function matchOne(doc, k, v) {
  if (k === "$or") return v.some((f) => matchDoc(doc, f));
  const val = k.split(".").reduce((o, p) => (o == null ? undefined : o[p]), doc);
  if (isOp(v)) return Object.keys(v).every((op) => {
    const x = v[op];
    if (op === "$ne") return Array.isArray(val) ? !val.some((e) => same(e, x)) : !(val != null && same(val, x));
    if (op === "$gte") return val != null && new Date(val).getTime() >= new Date(x).getTime();
    if (op === "$lt") return val != null && new Date(val).getTime() < new Date(x).getTime();
    if (op === "$lte") return val != null && new Date(val).getTime() <= new Date(x).getTime();
    if (op === "$gt") return val != null && new Date(val).getTime() > new Date(x).getTime();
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
    if (op === "$set") { for (const k of Object.keys(body)) { const parts = k.split("."); let o = doc; for (let i = 0; i < parts.length - 1; i++) { o = o[parts[i]] || (o[parts[i]] = {}); } o[parts[parts.length - 1]] = clone(body[k]); } }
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
  const proj = (doc, sel) => { if (!doc) return null; if (!sel) return clone(doc); const o = { _id: doc._id }; for (const k of sel.split(/\s+/).filter(Boolean)) if (doc[k] !== undefined) o[k] = clone(doc[k]); return o; };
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
  model.exists = async (f) => (rows.find((r) => matchDoc(r, f)) ? { _id: 1 } : null);
  model.updateOne = async (f, upd) => { const d = rows.find((r) => matchDoc(r, f)); if (!d) return { modifiedCount: 0 }; applyUpdate(d, upd, false); return { modifiedCount: 1 }; };
  model.createIndexes = async () => {};
  model.create = async (o) => clone(insert(o));
  model.deleteMany = async (f) => { let n = 0; for (let i = rows.length - 1; i >= 0; i--) if (matchDoc(rows[i], f || {})) { rows.splice(i, 1); n++; } return { deletedCount: n }; };
  return model;
}

module.exports = { makeModel, clone, matchDoc, applyUpdate };
