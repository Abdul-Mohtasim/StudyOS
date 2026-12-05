"use strict";
/* StudyOS Node scorer. Applies a saved model artifact (JSON) to feature rows. Pure: no file, network or database access, no dependencies.
   It is a PORT of ml/studyos_ml/scoring.py (the Python reference) and must give the same answers: see test/run_tests.js and the golden vectors in golden/.
   Not connected to the app: nothing in backend/ or frontend/ requires this file.

   Rules shared with the Python reference:
   - Inputs are rounded to 32-bit floats (Math.fround) because the models were trained on 32-bit matrices.
   - A value is MISSING when it is null, undefined, NaN, +-Infinity, or too large for a 32-bit float (|x| > 3.4e38). Missing values are replaced by the TRAINING median and, for columns
     that had gaps in training, a 0/1 "missing" flag is added.
   - Trees send a row RIGHT when x >= threshold. Linear models standardise with the training mean and standard deviation.
   - Classification: probability = sigmoid(raw), then the saved Platt calibration (its input is rounded to 32 bits, as in training).
   - Regression: value = raw, or exp(clamp(raw, -30, 30)) for log-target models, with the saved 80% range offsets. */

const FORMAT = "studyos-node-scorer/1";
const MAX_ROWS = 10000;

class ScoringError extends Error {
  constructor(code, message) { super(message); Object.defineProperty(this, "name", { value: "ScoringError", configurable: true }); this.code = code; }      // defineProperty: plain assignment fails where Error.prototype.name is read-only
}
const f32 = Math.fround;
const sigmoid = (z) => 1.0 / (1.0 + Math.exp(-Math.min(35, Math.max(-35, z))));
const isNum = (x) => typeof x === "number";
const numArray = (a, n, what) => {
  if (!Array.isArray(a) || (n !== undefined && a.length !== n)) throw new ScoringError("BAD_ARTIFACT", `${what} must be an array${n !== undefined ? " of length " + n : ""}`);
  for (let i = 0; i < a.length; i++) if (!isNum(a[i]) || !Number.isFinite(a[i])) throw new ScoringError("BAD_ARTIFACT", `${what}[${i}] is not a finite number`);
  return Float64Array.from(a);
};

/* Validates an artifact completely and converts it into typed arrays. Anything unexpected throws BAD_ARTIFACT: a model that cannot be understood exactly is never used. */
function compile(art) {
  if (!art || typeof art !== "object") throw new ScoringError("BAD_ARTIFACT", "artifact must be an object");
  const prep = art.prep; if (!prep || !Array.isArray(prep.cols) || !prep.cols.length || !prep.median || typeof prep.median !== "object" || !Array.isArray(prep.missing_indicators)) throw new ScoringError("BAD_ARTIFACT", "prep is incomplete");
  const cols = prep.cols.map((c) => { if (typeof c !== "string" || !c) throw new ScoringError("BAD_ARTIFACT", "column names must be non-empty strings"); return c; });
  const median = cols.map((c) => { const m = prep.median[c]; if (!isNum(m) || !Number.isFinite(m)) throw new ScoringError("BAD_ARTIFACT", `no training median for ${c}`); return f32(m); });
  const missIdx = prep.missing_indicators.map((c) => { const j = cols.indexOf(c); if (j < 0) throw new ScoringError("BAD_ARTIFACT", `missing-flag column ${c} is not a feature`); return j; });
  const nFeat = cols.length + missIdx.length; const m = art.model; if (!m || typeof m !== "object") throw new ScoringError("BAD_ARTIFACT", "model is missing");
  const classifier = Object.prototype.hasOwnProperty.call(art, "threshold"); const out = { cols, median, missIdx, nFeat, classifier, threshold: classifier ? art.threshold : null, type: m.type };
  if (classifier && !(isNum(art.threshold) && art.threshold > 0 && art.threshold < 1)) throw new ScoringError("BAD_ARTIFACT", "threshold must be between 0 and 1");
  if (m.type === "ridge" || m.type === "logistic") {
    out.mu = numArray(m.mu, nFeat, "model.mu"); out.sd = numArray(m.sd, nFeat, "model.sd"); for (let i = 0; i < nFeat; i++) if (out.sd[i] === 0) throw new ScoringError("BAD_ARTIFACT", "model.sd contains 0");
    if (m.type === "ridge") { out.w = numArray(m.w, nFeat, "model.w"); if (!isNum(m.b) || !Number.isFinite(m.b)) throw new ScoringError("BAD_ARTIFACT", "ridge needs b"); out.b = m.b; if (classifier) throw new ScoringError("BAD_ARTIFACT", "a ridge model cannot be a classifier"); }
    else { const w = numArray(m.w, nFeat + 1, "model.w"); out.w0 = w[0]; out.w = w.subarray(1); if (!classifier) throw new ScoringError("BAD_ARTIFACT", "a logistic model must be a classifier"); }
  } else if (m.type === "gbm") {
    if (!isNum(m.init) || !Number.isFinite(m.init) || !Number.isInteger(m.depth) || m.depth < 1 || m.depth > 12 || !Array.isArray(m.trees) || !m.trees.length || m.trees.length > 5000) throw new ScoringError("BAD_ARTIFACT", "gbm header is invalid");
    if ((m.loss === "logistic") !== classifier) throw new ScoringError("BAD_ARTIFACT", "gbm loss does not match the artifact kind");
    const width = 1 << m.depth; out.init = m.init; out.depth = m.depth;
    out.trees = m.trees.map((t, k) => {
      if (!t || !Array.isArray(t.levels) || t.levels.length !== m.depth) throw new ScoringError("BAD_ARTIFACT", `tree ${k} has the wrong number of levels`);
      const levels = t.levels.map((lv, d) => {
        const w = 1 << d; if (!lv || !Array.isArray(lv.feature) || lv.feature.length !== w) throw new ScoringError("BAD_ARTIFACT", `tree ${k} level ${d} has the wrong width`);
        const feature = Int32Array.from(lv.feature.map((f) => { if (!Number.isInteger(f) || f < 0 || f >= nFeat) throw new ScoringError("BAD_ARTIFACT", `tree ${k} uses feature ${f}, which does not exist`); return f; }));
        return { feature, threshold: numArray(lv.threshold, w, `tree ${k} level ${d} threshold`) };
      });
      return { levels, leaf: numArray(t.leaf, width, `tree ${k} leaf`) };
    });
  } else throw new ScoringError("BAD_ARTIFACT", `unknown model type ${String(m.type).slice(0, 30)}`);
  if (classifier && art.calibration) { const c = art.calibration; out.cal = { mu0: numArray(c.mu, 1, "calibration.mu")[0], sd0: numArray(c.sd, 1, "calibration.sd")[0], w0: numArray(c.w, 2, "calibration.w")[0], w1: c.w[1] }; if (out.cal.sd0 === 0) throw new ScoringError("BAD_ARTIFACT", "calibration.sd is 0"); }
  if (!classifier) {
    out.logTarget = art.log_target === true; const o = numArray(art.interval_log_offsets, 2, "interval_log_offsets"); out.lo = o[0]; out.hi = o[1];
    if (!(out.lo <= out.hi)) throw new ScoringError("BAD_ARTIFACT", "interval offsets are out of order");
  }
  return out;
}

/* One input value -> a 32-bit float, or NaN when it counts as missing. Strings, booleans, objects and bigints are programming errors, not missing data. */
function cell(v, col, rowNo) {
  if (v === null || v === undefined) return NaN;
  if (!isNum(v)) throw new ScoringError("BAD_VALUE", `row ${rowNo}, "${col}": expected a number or null, got ${typeof v}`);
  const x = f32(v); return Number.isFinite(x) ? x : NaN;
}
function buildRow(c, row, rowNo, X) {
  if (row === null || typeof row !== "object" || Array.isArray(row)) throw new ScoringError("BAD_ROW", `row ${rowNo} must be an object`);
  for (let j = 0; j < c.cols.length; j++) {
    const col = c.cols[j]; if (!Object.prototype.hasOwnProperty.call(row, col)) throw new ScoringError("MISSING_KEY", `row ${rowNo} has no "${col}" (use null when the value is not known)`);
    const x = cell(row[col], col, rowNo); const miss = Number.isNaN(x); X[j] = miss ? c.median[j] : x;
  }
  for (let k = 0; k < c.missIdx.length; k++) X[c.cols.length + k] = Number.isNaN(cell(row[c.cols[c.missIdx[k]]], c.cols[c.missIdx[k]], rowNo)) ? 1 : 0;
}
function rawScore(c, X) {
  if (c.type === "gbm") {
    let F = c.init;
    for (const t of c.trees) { let nid = 0; for (let d = 0; d < c.depth; d++) { const lv = t.levels[d]; nid = 2 * nid + (X[lv.feature[nid]] >= lv.threshold[nid] ? 1 : 0); } F += t.leaf[nid]; }
    return F;
  }
  let s = 0; for (let j = 0; j < c.nFeat; j++) s += ((X[j] - c.mu[j]) / c.sd[j]) * c.w[j];
  return c.type === "ridge" ? s + c.b : s + c.w0;
}
function finish(c, raw) {
  if (c.classifier) {
    let p = sigmoid(raw);
    if (c.cal) { const pc = Math.min(1 - 1e-6, Math.max(1e-6, p)); const z = f32(Math.log(pc / (1 - pc))); p = sigmoid(c.cal.w0 + c.cal.w1 * ((z - c.cal.mu0) / c.cal.sd0)); }
    return { kind: "probability", p, threshold: c.threshold, raw };
  }
  if (c.logTarget) { const r = Math.min(30, Math.max(-30, raw)); return { kind: "value", value: Math.exp(r), low80: Math.exp(r + c.lo), high80: Math.exp(r + c.hi), raw }; }
  return { kind: "value", value: raw, low80: raw + c.lo, high80: raw + c.hi, raw };
}

/* scorer(artifact) -> { columns, score(rows) }. score() takes an array of {column: number|null} objects and returns one result per row, in order. */
function createScorer(artifact) {
  const c = compile(artifact); const X = new Float64Array(c.nFeat);
  return {
    format: FORMAT, columns: c.cols.slice(), kind: c.classifier ? "probability" : "value", nFeatures: c.nFeat,
    score(rows) {
      if (!Array.isArray(rows)) throw new ScoringError("BAD_ROWS", "rows must be an array");
      if (rows.length > MAX_ROWS) throw new ScoringError("TOO_MANY_ROWS", `at most ${MAX_ROWS} rows per call`);
      const res = new Array(rows.length);
      for (let i = 0; i < rows.length; i++) {
        buildRow(c, rows[i], i, X); const r = finish(c, rawScore(c, X));
        for (const k of ["raw", "p", "value", "low80", "high80"]) if (k in r && !Number.isFinite(r[k])) throw new ScoringError("OUTPUT_NOT_FINITE", `row ${i}: ${k} is not finite`);
        res[i] = r;
      }
      return res;
    },
  };
}
module.exports = { createScorer, compile, ScoringError, FORMAT, MAX_ROWS };
