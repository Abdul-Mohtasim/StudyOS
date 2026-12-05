"use strict";
/* Node scorer tests. Run from the ml folder:   node node_scorer/test/run_tests.js
   Needs only Node 18+ (no packages). It checks, for the five registered models: (1) every golden row (real test rows, rows with missing values, edge cases) reproduces the Python reference output;
   (2) strict handling of bad input; (3) refusal of damaged model files; (4) the same answer whatever the batch size or order; (5) the registry-aware loader falls back to the rules
   unless a model is approved, intact and compatible. It writes local_results/node_parity_result.json (or, with --write-evidence, the shipped node_scorer/parity_result.json). It does not start a server or touch the app. */
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { createScorer, compile, ScoringError, MAX_ROWS } = require("../scorer");
const { resolveModel, loadArtifact, sha256File } = require("../loader");

const ML = (typeof globalThis !== "undefined" && globalThis.STUDYOS_ML_DIR) || path.join(__dirname, "..", "..");
const TASKS = ["retention", "exam_readiness", "duration", "completion", "workload_overload"];
const TOL = { raw_rel: 1e-9, value_rel: 1e-9, prob_abs: 1e-9 };   // observed differences are about 1e-16; omitting the 32-bit rounding of the calibration input would show up at about 1e-8
const results = []; const failures = [];
function check(name, cond, detail) { results.push([name, !!cond]); if (!cond) { failures.push(name); console.log("FAIL", name, detail === undefined ? "" : String(JSON.stringify(detail)).slice(0, 300)); } }
function throwsCode(fn, code) { try { fn(); return false; } catch (e) { return e instanceof ScoringError && (!code || e.code === code); } }
const dec = (v) => (v === "Infinity" ? Infinity : v === "-Infinity" ? -Infinity : v);
const toRows = (g) => g.rows.map((r) => { const o = {}; g.columns.forEach((c, j) => { o[c] = dec(r[j]); }); return o; });
const clone = (x) => JSON.parse(JSON.stringify(x));
const sha = (s) => crypto.createHash("sha256").update(s).digest("hex");

const reg = JSON.parse(fs.readFileSync(path.join(ML, "registry", "registry.json"), "utf8"));
const evidence = { format: "studyos-node-parity/1", node_version: typeof process !== "undefined" ? process.version : "unknown (sandbox)", run_at_utc: new Date().toISOString(), tolerances: TOL, models: {} };
const loaded = {};

/* ---------------------------------------------------------------- 1. golden vectors */
for (const t of TASKS) {
  const g = JSON.parse(fs.readFileSync(path.join(ML, "node_scorer", "golden", t + ".json"), "utf8")); const entry = Object.values(reg.models[t].versions)[0];
  const ap = path.join(ML, "artifacts", entry.artifact.path); const { artifact, sha256 } = loadArtifact(ap, entry.artifact.sha256);
  check(`${t}: golden vectors were made from the registered artifact (same SHA-256)`, g.artifact_sha256 === entry.artifact.sha256 && sha256 === g.artifact_sha256);
  check(`${t}: golden vectors are synthetic and cover real rows, rows with missing values and edge cases`, g.synthetic === true && g.n_real_rows >= 150 && g.n_real_rows_with_missing_values >= 1 && g.n_edge_rows >= 40, { real: g.n_real_rows, miss: g.n_real_rows_with_missing_values, edge: g.n_edge_rows });
  const sc = createScorer(artifact); loaded[t] = { g, artifact, sc, rows: toRows(g) };
  check(`${t}: scorer columns equal the golden columns`, JSON.stringify(sc.columns) === JSON.stringify(g.columns));
  const out = sc.score(loaded[t].rows); const E = g.expected; let mRaw = 0, mOut = 0, worst = null, nBad = 0;
  out.forEach((o, i) => {
    const dr = Math.abs(o.raw - E.raw[i]) / Math.max(1, Math.abs(E.raw[i])); mRaw = Math.max(mRaw, dr); let dv = 0;
    if (E.kind === "probability") dv = Math.abs(o.p - E.p[i]); else dv = Math.max(Math.abs(o.value - E.value[i]) / Math.max(1, Math.abs(E.value[i])), Math.abs(o.low80 - E.low80[i]) / Math.max(1, Math.abs(E.low80[i])), Math.abs(o.high80 - E.high80[i]) / Math.max(1, Math.abs(E.high80[i])));
    mOut = Math.max(mOut, dv); const tol = E.kind === "probability" ? TOL.prob_abs : TOL.value_rel;
    if (dr > TOL.raw_rel || dv > tol) { nBad++; if (!worst) worst = { row: i, source: g.sources[i], raw_rel: dr, out_diff: dv }; }
  });
  check(`${t}: all ${g.n_rows} golden rows reproduce the Python output (raw rel <= ${TOL.raw_rel}, ${E.kind === "probability" ? "probability abs <= " + TOL.prob_abs : "value rel <= " + TOL.value_rel})`, nBad === 0, worst);
  check(`${t}: kind and threshold match`, out[0].kind === E.kind && (E.kind !== "probability" || out[0].threshold === E.threshold));
  evidence.models[t] = { version: g.version, artifact_sha256: g.artifact_sha256, golden_sha256: sha(fs.readFileSync(path.join(ML, "node_scorer", "golden", t + ".json"))), golden_rows: g.n_rows, real_rows: g.n_real_rows, edge_rows: g.n_edge_rows, max_raw_relative_diff: mRaw, max_output_diff: mOut, output_diff_kind: E.kind === "probability" ? "absolute probability" : "relative value/range" };
  const idx = (s) => g.sources.indexOf(s); const same = (a, b) => JSON.stringify(out[idx(a)]) === JSON.stringify(out[idx(b)]);
  check(`${t}: 1e39, +Infinity and -Infinity count as missing (identical to a null)`, same("edge:all_1e39_counts_as_missing", "edge:all_missing") && same("edge:all_infinity_counts_as_missing", "edge:all_missing") && same("edge:all_minus_infinity_counts_as_missing", "edge:all_missing"));
  const nm = g.sources.filter((s) => /_1e39_missing$/.test(s)); check(`${t}: a single column at 1e39 / Infinity equals the same column missing`, nm.length >= 6 && nm.every((s) => same(s, s.replace("1e39_missing", "missing"))) && g.sources.filter((s) => /_infinity_missing$/.test(s)).every((s) => same(s, s.replace("infinity_missing", "missing"))));
  check(`${t}: every output is finite, including the largest 32-bit inputs`, out.every((o) => Number.isFinite(o.raw) && (o.p === undefined || (o.p >= 0 && o.p <= 1)) && (o.value === undefined || (Number.isFinite(o.value) && o.low80 <= o.value && o.value <= o.high80))));
}

/* ---------------------------------------------------------------- 2. input handling (retention: boosted trees + calibration) */
{
  const L = loaded.retention, sc = L.sc, row = L.rows[0], base = sc.score([row])[0];
  check("an empty batch returns an empty list", sc.score([]).length === 0);
  const noKey = clone(row); delete noKey[L.g.columns[3]]; check("a row without a required key is refused (MISSING_KEY); use null for 'not known'", throwsCode(() => sc.score([noKey]), "MISSING_KEY"));
  const str = clone(row); str[L.g.columns[2]] = "5"; check("a string where a number belongs is refused, not silently converted (BAD_VALUE)", throwsCode(() => sc.score([str]), "BAD_VALUE"));
  for (const [lab, bad] of [["boolean", true], ["object", {}], ["array", [1]], ["bigint", 5n]]) { const r = clone(row); r[L.g.columns[1]] = bad; check(`a ${lab} value is refused (BAD_VALUE)`, throwsCode(() => sc.score([r]), "BAD_VALUE")); }
  check("a row that is null, an array or a number is refused (BAD_ROW)", throwsCode(() => sc.score([null]), "BAD_ROW") && throwsCode(() => sc.score([[1, 2]]), "BAD_ROW") && throwsCode(() => sc.score([7]), "BAD_ROW"));
  check("rows that are not an array are refused (BAD_ROWS)", throwsCode(() => sc.score({}), "BAD_ROWS") && throwsCode(() => sc.score("x"), "BAD_ROWS") && throwsCode(() => sc.score(null), "BAD_ROWS"));
  check(`more than ${MAX_ROWS} rows in one call is refused (TOO_MANY_ROWS)`, throwsCode(() => sc.score(new Array(MAX_ROWS + 1).fill(row)), "TOO_MANY_ROWS"));
  const und = clone(row); und[L.g.columns[0]] = undefined; const nul = clone(row); nul[L.g.columns[0]] = null; check("undefined and null both mean 'missing' and give the same result", JSON.stringify(sc.score([und])[0]) === JSON.stringify(sc.score([nul])[0]));
  const nan = clone(row); nan[L.g.columns[0]] = NaN; check("NaN means 'missing'", JSON.stringify(sc.score([nan])[0]) === JSON.stringify(sc.score([nul])[0]));
  const extra = clone(row); extra.unrelated_field = 123; extra.student_id = "should be ignored"; check("unknown extra keys are ignored and have no effect", JSON.stringify(sc.score([extra])[0]) === JSON.stringify(base));
  const polluted = JSON.parse(JSON.stringify(row).slice(0, -1) + ',"__proto__":{"admin":true},"constructor":{"x":1}}'); const r1 = sc.score([polluted])[0];
  check("'__proto__' / 'constructor' keys in the input are ignored and pollute nothing", JSON.stringify(r1) === JSON.stringify(base) && ({}).admin === undefined && Object.prototype.admin === undefined);
  const frozen = Object.freeze(Object.assign({}, row)); check("the input rows are never modified (frozen rows work)", JSON.stringify(sc.score([frozen])[0]) === JSON.stringify(base));
  const first = sc.score(L.rows), second = sc.score(L.rows); check("same input twice gives bit-identical output", JSON.stringify(first) === JSON.stringify(second));
  const rev = sc.score(L.rows.slice().reverse()).reverse(); check("row order and batch composition do not change any row's result", JSON.stringify(rev) === JSON.stringify(first));
  const solo = L.rows.map((r) => sc.score([r])[0]); check("one row at a time equals scoring the whole batch (no leftover state between rows)", JSON.stringify(solo) === JSON.stringify(first));
  const sc2 = createScorer(L.artifact); check("two scorers built from the same file agree", JSON.stringify(sc2.score(L.rows.slice(0, 20))) === JSON.stringify(first.slice(0, 20)));
}

/* ---------------------------------------------------------------- 3. damaged model files must be refused */
{
  const A = (t) => clone(loaded[t].artifact); const bad = (name, art) => check(`damaged artifact refused: ${name}`, throwsCode(() => compile(art), "BAD_ARTIFACT") && throwsCode(() => createScorer(art), "BAD_ARTIFACT"));
  check("an undamaged artifact compiles", !throwsCode(() => compile(A("retention"))) && !throwsCode(() => compile(A("completion"))) && !throwsCode(() => compile(A("duration"))));
  let a;
  bad("null artifact", null); bad("empty object", {});
  a = A("retention"); a.model.type = "xgboost"; bad("unknown model type", a);
  a = A("retention"); delete a.prep.median[a.prep.cols[0]]; bad("a training median is missing", a);
  a = A("retention"); a.prep.median[a.prep.cols[0]] = null; bad("a training median is null", a);
  a = A("retention"); a.prep.missing_indicators.push("not_a_feature"); bad("missing-flag column that is not a feature", a);
  a = A("retention"); a.model.trees[0].leaf.pop(); bad("a tree has too few leaves", a);
  a = A("retention"); a.model.trees[3].levels[1].feature[0] = 9999; bad("a tree splits on a feature that does not exist", a);
  a = A("retention"); a.model.trees[3].levels[1].feature[0] = -1; bad("a tree splits on feature -1", a);
  a = A("retention"); a.model.trees[2].levels[0].threshold[0] = null; bad("a threshold is null", a);
  a = A("retention"); a.model.trees[2].levels.pop(); bad("a tree has fewer levels than the depth", a);
  a = A("retention"); a.model.trees = []; bad("no trees", a);
  a = A("retention"); a.model.init = "0.1"; bad("the starting value is a string", a);
  a = A("retention"); a.calibration.w = [1]; bad("calibration has only one weight", a);
  a = A("retention"); a.calibration.sd = [0]; bad("calibration standard deviation is zero", a);
  a = A("retention"); a.threshold = 1.5; bad("threshold outside 0-1", a);
  a = A("retention"); a.model.loss = "l2"; bad("a classifier whose trees were trained for regression", a);
  a = A("completion"); a.model.sd[2] = 0; bad("a standard deviation is zero", a);
  a = A("completion"); a.model.w.pop(); bad("logistic weights are too short", a);
  a = A("completion"); a.model.mu[0] = Infinity === 1 ? 0 : "x"; bad("a mean is not a number", a);
  a = A("completion"); a.model.type = "ridge"; bad("a ridge model marked as classifier", a);
  a = A("duration"); a.interval_log_offsets = [0.5, -0.5]; bad("80% range offsets in the wrong order", a);
  a = A("duration"); a.interval_log_offsets = [0.5]; bad("80% range offsets incomplete", a);
  a = A("exam_readiness"); a.model.trees[0].leaf[1] = "NaN"; bad("a leaf value is a string", a);
  const huge = A("retention"); huge.model.depth = 40; bad("an absurd tree depth", huge);
}

/* ---------------------------------------------------------------- 3b. the log-target clamp (no registered model is a linear log-target model, so test it with a tiny made-up one) */
{
  const art = { prep: { cols: ["a"], median: { a: 0 }, missing_indicators: [] }, model: { type: "ridge", mu: [0], sd: [1], w: [1], b: 0 }, log_target: true, interval_log_offsets: [-0.2, 0.3] };
  const o = createScorer(art).score([{ a: 1e30 }, { a: -1e30 }, { a: null }, { a: 0 }, { a: 3e38 }]); const rel = (x, y) => Math.abs(x - y) / Math.abs(y);
  check("TEST-ONLY linear log-target model: an absurd input is clamped to exp(30) = 10686474581524.463 (same as Python), stays finite and keeps low80 <= value <= high80", rel(o[0].value, 10686474581524.463) < 1e-12 && rel(o[0].low80, 8749345381880.24) < 1e-12 && rel(o[0].high80, 14425231835807.887) < 1e-12 && rel(o[1].value, 9.357622968840175e-14) < 1e-12 && o.every((r) => Number.isFinite(r.value) && r.low80 <= r.value && r.value <= r.high80) && o[2].value === 1 && o[3].value === 1 && o[4].value === o[0].value, o);
}

/* ---------------------------------------------------------------- 4. registry-aware loader */
{
  const regPath = path.join(ML, "registry", "registry.json"), artDir = path.join(ML, "artifacts");
  const names = Object.keys(reg.models); const real = names.map((n) => resolveModel(regPath, artDir, n));
  check("with the REAL registry every one of the 9 models resolves to its fallback (nothing is approved for production)", real.every((r) => r.source === "fallback" && /no model is approved/.test(r.reason)), real.map((r) => r.reason));
  check("the fallback names the existing StudyOS code (all but 'completion', which has none)", real.every((r, i) => names[i] === "completion" ? /none/.test(r.fallback || "none") : /^backend\//.test(r.fallback)), real.map((r) => r.fallback));
  check("an unknown model name resolves to fallback", resolveModel(regPath, artDir, "no_such_model").source === "fallback");
  const tmp = path.join(ML, "node_scorer", ".tmp_test"); fs.mkdirSync(tmp, { recursive: true });
  const write = (r) => { const p = path.join(tmp, "registry.json"); fs.writeFileSync(p, JSON.stringify(r)); return p; };
  const approved = () => { const r = clone(reg); const m = r.models.retention; const v = Object.keys(m.versions)[0]; m.production = v; m.versions[v].status = "production"; return { r, m, v, e: m.versions[v] }; };
  try {
    { const { r } = approved(); const res = resolveModel(write(r), artDir, "retention"); check("TEST-ONLY registry marking retention as production: the loader returns the verified model", res.source === "model" && res.scorer && res.featureSchemaHash === reg.models.retention.versions[Object.keys(reg.models.retention.versions)[0]].feature_schema.schema_hash);
      const out = res.source === "model" ? res.scorer.score(loaded.retention.rows.slice(0, 5)) : []; check("TEST-ONLY: the loaded model gives the golden answers", out.length === 5 && out.every((o, i) => Math.abs(o.p - loaded.retention.g.expected.p[i]) <= TOL.prob_abs)); }
    { const { r, e } = approved(); e.artifact.sha256 = "0".repeat(64); const res = resolveModel(write(r), artDir, "retention"); check("a SHA-256 that does not match the file -> fallback", res.source === "fallback" && /SHA-256/.test(res.reason), res); }
    { const { r, e } = approved(); e.artifact.path = "retention/does-not-exist.json"; const res = resolveModel(write(r), artDir, "retention"); check("a missing artifact file -> fallback", res.source === "fallback" && /missing/.test(res.reason), res); }
    { const { r, e } = approved(); e.feature_schema.features = e.feature_schema.features.slice().reverse(); const res = resolveModel(write(r), artDir, "retention"); check("a feature schema that differs from the artifact -> fallback", res.source === "fallback" && /feature schema/.test(res.reason), res); }
    { const { r, e } = approved(); e.tier = "shadow_only"; const res = resolveModel(write(r), artDir, "retention"); check("a shadow_only model can never be returned, even if marked production -> fallback", res.source === "fallback" && /approved candidate/.test(res.reason), res); }
    { const { r, e } = approved(); e.status = "retired"; const res = resolveModel(write(r), artDir, "retention"); check("a production pointer to a version that is not 'production' -> fallback", res.source === "fallback", res); }
    { const { r, m } = approved(); m.production = "0.0.0-nope"; const res = resolveModel(write(r), artDir, "retention"); check("a production pointer to a version that does not exist -> fallback", res.source === "fallback", res); }
    { fs.writeFileSync(path.join(tmp, "registry.json"), "{not json"); const res = resolveModel(path.join(tmp, "registry.json"), artDir, "retention"); check("an unreadable registry -> fallback", res.source === "fallback" && /registry could not be read/.test(res.reason), res); }
    { const res = resolveModel(path.join(tmp, "nope.json"), artDir, "retention"); check("a missing registry file -> fallback", res.source === "fallback", res); }
    { const { r, e } = approved(); const copyDir = path.join(tmp, "arts"); fs.mkdirSync(path.join(copyDir, "retention"), { recursive: true }); const src = fs.readFileSync(path.join(artDir, e.artifact.path), "utf8"); const altered = src.replace(/"init":\s*(-?[0-9.eE+-]+)/, (m0, g1) => `"init":${Number(g1) + 0.001}`); fs.writeFileSync(path.join(copyDir, e.artifact.path), altered);
      check("TEST-ONLY: the altered copy really differs", altered !== src); const res = resolveModel(write(r), copyDir, "retention"); check("a model file changed by 0.001 -> fallback (the hash catches it)", res.source === "fallback" && /SHA-256/.test(res.reason), res); }
    { let thrown = null; try { loadArtifact(path.join(artDir, Object.values(reg.models.retention.versions)[0].artifact.path), "f".repeat(64)); } catch (e) { thrown = e; } check("loadArtifact refuses a wrong expected hash", thrown && thrown.code === "HASH_MISMATCH"); }
  } finally { try { fs.rmSync(tmp, { recursive: true, force: true }); } catch (_) { /* cleanup is best effort */ } }
}

/* ---------------------------------------------------------------- 5. speed (information, not a pass/fail target) */
{
  const L = loaded.duration, rows = []; for (let i = 0; i < 1000; i++) rows.push(L.rows[i % L.rows.length]); const t0 = Date.now(); const reps = 20; for (let k = 0; k < reps; k++) L.sc.score(rows); const ms = (Date.now() - t0) / reps;
  const Lr = loaded.retention, rr = []; for (let i = 0; i < 1000; i++) rr.push(Lr.rows[i % Lr.rows.length]); const t1 = Date.now(); for (let k = 0; k < reps; k++) Lr.sc.score(rr); const ms2 = (Date.now() - t1) / reps;
  evidence.speed_ms_per_1000_rows = { duration_gbm_log: ms, retention_gbm_calibrated: ms2, note: "wall-clock, includes input checking; machine dependent" };
  check("scoring 1,000 rows takes well under a second", ms < 1000 && ms2 < 1000, { ms, ms2 });
}

const total = results.length, bad = failures.length; evidence.tests = { total, passed: total - bad, failed: bad, failed_names: failures };
evidence.passed = bad === 0 && TASKS.every((t) => evidence.models[t].max_raw_relative_diff <= TOL.raw_rel);
/* By default the evidence goes to local_results/ so that running the tests never changes a shipped file (the package manifest would then no longer match).
   Use  node node_scorer/test/run_tests.js --write-evidence  only when you intentionally refresh node_scorer/parity_result.json (a developer step; the registry then needs rebuilding). */
const WRITE_SHIPPED = typeof process !== "undefined" && Array.isArray(process.argv) && process.argv.includes("--write-evidence");
try {
  const outDir = WRITE_SHIPPED ? path.join(ML, "node_scorer") : path.join(ML, "local_results"); fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, WRITE_SHIPPED ? "parity_result.json" : "node_parity_result.json"); fs.writeFileSync(outFile, JSON.stringify(evidence, null, 1)); console.log("evidence written to " + path.relative(ML, outFile));
} catch (e) { console.log("(could not write the evidence file:", e.message.slice(0, 80) + ")"); }
console.log(`NODE SCORER TESTS: ${total - bad} pass, ${bad} fail`);
for (const t of TASKS) { const m = evidence.models[t]; console.log(`  ${t.padEnd(18)} rows ${m.golden_rows} | max raw rel diff ${m.max_raw_relative_diff.toExponential(2)} | max output diff ${m.max_output_diff.toExponential(2)} (${m.output_diff_kind})`); }
console.log("  speed ms/1000 rows:", JSON.stringify(evidence.speed_ms_per_1000_rows));
if (typeof process !== "undefined") process.exitCode = bad ? 1 : 0;
