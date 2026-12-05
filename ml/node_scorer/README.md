# StudyOS Node scorer (phase F preparation)

Applies a saved model artifact (JSON) to feature rows, in plain Node.js with no dependencies. It is a **port of the Python reference scorer** (`studyos_ml/scoring.py`) and is proven against it with golden test vectors. **It is not connected to the app**: nothing in `backend/` or `frontend/` requires it, there is no endpoint, no model is approved for production, and every artifact it can load was trained on SYNTHETIC data.

| file | what it is |
|---|---|
| `scorer.js` | `createScorer(artifact)`: validates the whole artifact, then `score(rows)`. Pure: no files, network, database, `eval` or `Function`. |
| `loader.js` | read-only: `resolveModel(registry.json, artifactsDir, name)` returns the verified model **only** for the registry's production version of a `candidate` whose file still matches its SHA-256 and feature schema; in every other case `{source: "fallback", fallback: <existing StudyOS code>, reason}`. `loadArtifact(path, expectedSha)`. |
| `golden/*.json` | per model: 195-292 rows (real untouched test rows, rows with missing values, 44 edge cases) with the Python reference output. Synthetic. |
| `test/run_tests.js` | 103 checks; writes `parity_result.json` (the evidence the registry records). |

## Input contract
`score(rows)` takes an array (at most 10,000) of plain objects `{ featureName: number | null }` and returns one result per row, in order.
- every feature the model needs must be a key; use `null` when a value is not known (a missing key is an error, so a typo cannot silently become "missing");
- `null`, `undefined`, `NaN`, `+-Infinity` and numbers too large for a 32-bit float (above about 3.4e38) all mean **missing**: replaced by the training median, plus a 0/1 flag for columns that had gaps in training;
- strings, booleans, objects, arrays and bigints are refused (`BAD_VALUE`), never converted; extra keys are ignored; inputs are never modified;
- numbers are rounded to 32-bit floats first (`Math.fround`), because the models were trained on 32-bit data.

Output, classification: `{kind: "probability", p, threshold, raw}` (`p` is calibrated where the artifact has a calibrator). Regression: `{kind: "value", value, low80, high80, raw}` (80% range from validation residuals; for log-target models the value is `exp(clamp(raw, -30, 30))`).
Errors are `ScoringError` with a `code`: `BAD_ARTIFACT`, `BAD_ROWS`, `BAD_ROW`, `MISSING_KEY`, `BAD_VALUE`, `TOO_MANY_ROWS`, `OUTPUT_NOT_FINITE`. A model file that cannot be understood completely (wrong lengths, unknown type, a tree that splits on a feature that does not exist, zero standard deviation, ...) is refused at load time.

## What was verified (measured; see `parity_result.json`)
- All 1,350 golden rows of the five registered models reproduce the Python output: largest difference between the two languages **4e-16** (raw scores bit-identical for four of five models); tolerances enforced: raw 1e-9 relative, probabilities 1e-9 absolute, values and ranges 1e-9 relative.
- 103 of 103 checks pass: golden rows, equivalence of 1e39 / infinity to a missing value, strict input handling, 25 kinds of damaged artifact, identical results for any batch size or row order, loader fallbacks (no approval, wrong hash, missing file, schema mismatch, shadow-only tier, unreadable registry), and a made-up linear log-target model for the clamp.
- Speed (information only, machine dependent): about 40 ms per 1,000 rows in the test sandbox.
- **Mutation checks:** 9 deliberately broken versions (inputs not rounded to 32 bits, `>` instead of `>=` in trees, missing flags never set, calibration input not rounded, no hash check, tier ignored, strings converted to numbers, infinity not missing, no clamp) were run against the tests. All nine are caught (two by an exception rather than a failed check). Two were NOT caught at first (calibration rounding, clamp) because the tolerance was too loose and no test exercised the clamp; the tolerance was tightened from 1e-6 to 1e-9 and a clamp test added.

## What was NOT verified
- The tests were run inside the AWS Quick JavaScript sandbox (a Node.js VM whose `process` object is hidden, so the Node version is unknown). Please run `node node_scorer/test/run_tests.js` on your own machine (Node 18 or newer) before relying on it; it needs no packages and rewrites `parity_result.json`.
- The golden rows are a sample, not every test row; they prove the two scorers agree on 1,350 rows including the hard cases, and the Python scorer separately reproduces the full test-set metrics (`reports/parity/`).
- Different CPUs or Node versions could differ in the last bit of `exp` or `log`; the tolerances allow 1e-9. A 32-bit rounding flip in the calibration step (about 1e-8) would be flagged, but is expected only about once in a billion rows.
- Whether a model should be *used* is not decided here: the loader only returns the registry's approved production model, and none exists.

## Commands
```
node node_scorer/test/run_tests.js          # from the ml folder; exit code 1 on any failure
# golden files are produced from the Python scorer by studyos_ml/golden.py (make_golden)
```
