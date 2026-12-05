# Model registry (phase E)

**Status: built and tested; no model is approved for production, and none may be until the conditions below are met.** Everything registered was trained on SYNTHETIC data. The registry is files only (`ml/registry/registry.json`, `ml/registry/events.jsonl`); it does not touch the app, the backend or the database.

## What it stores per model version
name, version, algorithm, hyperparameters, training dataset (label + hash + generator version + seed), feature schema (versioned `f1`, column list, schema hash), training time (the artifact file time), the measured evaluation, the result of every registration rule R1-R8, known limitations (some generated from the measurements: for example "worse than its baseline when history is missing"), the artifact path with its SHA-256 and size, the fallback code to use when the model may not be used, the shadow-mode evidence, the real-data evaluation, the approval record and the lifecycle status.

## Tiers and statuses
```
tier (decided by the rules, never by hand):  candidate | shadow_only | rejected
status (where it is now):   registered -> shadow -> production -> retired        quarantined (file changed)      rejected
```
- `candidate` may eventually reach production. `shadow_only` can run in shadow (predictions logged, nothing shown) but can never be promoted. `rejected` does nothing; it is kept so the decision is auditable.
- **Rules (R1-R8)** are the fixed rules from `COMPARISON.md` plus R8: the saved artifact, scored from its JSON alone, must reproduce the report's test metrics (parity). A model whose artifact is missing parts, was not checked, or does not reproduce is rejected.

## What it takes to reach production (promote() refuses until ALL are true)
1. tier is `candidate`, status is `shadow`;
2. shadow evidence: at least 14 days, 1,000 predictions, error rate at most 0.01, fallback rate at most 0.5;
3. an evaluation on **REAL_CONSENTED** data: at least 200 students, an untouched holdout, gate passed, with a consent reference;
4. two different named people (`approved_by`, `reviewed_by`) and a reference;
5. the Node scorer reproduces the Python scorer on the golden vectors **for this exact artifact** (`record_node_parity`);
6. the artifact still matches its SHA-256 and the feature columns still match today's code.
The registry only checks that these records are present and well-formed; it cannot prove that consent or approval really happened. That is a human process (see `FEEDBACK_AND_CONSENT.md`). Today items 2-4 do not exist (item 5 exists for the five registered models), so every `promote()` call is refused and logged.

## What the app would call (phase F, not built)
`resolve(name)` returns either `{source: "model", version, artifact path, schema hash}` or `{source: "fallback", fallback: <existing StudyOS code>}`. It returns a model only for the registered production version whose file still matches its hash; otherwise (nothing approved, file changed, missing) the existing v234 rules are used and an integrity failure quarantines the version. `rollback(name)` returns to the previous production version, or to the rules. Today `resolve` returns the rules for every model.

## Current registry (generated from registry.json)
| model | tier | status | algorithm | sha-256 | fallback when not used | why (reasons / limits) |
|---|---|---|---|---|---|---|
| completion | shadow_only | registered | logistic | `14891fc2bf38` | none: StudyOS v234 has no task-completion probability, so without the model the feature stays hidden | relative Brier gain 2.0% (needs >= 3%) (not enough); worse than its baseline with 30% of inputs blanked |
| duration | shadow_only | registered | gbm | `b9a4c7744e7f` | backend/src/services/intel/durations.js | worse than its baseline with 30% of inputs blanked |
| exam_readiness | candidate | registered | gbm | `f0d261cbe271` | backend/src/services/intel/readiness.js | passes R1-R8 |
| recommendation_ranking | rejected | rejected | gbm | `b126f138ea56` | backend/src/services/intel/recommend.js | failed the evaluation gate; worse than its baseline with 30% of inputs blanked |
| retention | candidate | registered | gbm | `049fdea07922` | backend/src/services/intel/retention.js | passes R1-R8 |
| revision_schedule | rejected | rejected | half_life_regression | `b7a64794be64` | backend/src/utils/srs.js | failed the evaluation gate; gain at EQUAL review workload on normal reviews: 0.99 recall points (needs >= 2) (not enough) |
| study_window | rejected | rejected | recency_weighted_hour_histogram_with_shrinkage | `179d5e49a196` | backend/src/services/intel/planner.js | failed the evaluation gate; relative gain over the v234 rule -0.0% (needs >= 3% with interval above 0) (not enough) |
| workload_capacity | rejected | rejected | ridge | `263521725aa0` | backend/src/services/intel/predict.js | failed the evaluation gate; relative MAE gain 2.2% (needs >= 3%) (not enough) |
| workload_overload | shadow_only | registered | gbm | `9a590442ec04` | backend/src/services/intel/priority.js | calibration / range coverage out of bounds; worse than its baseline with 30% of inputs blanked |

Dataset: `cf78b22c217d45e4` (SYNTHETIC, generator 0.2.0, seed 20260702).
Event log: 15 events; head hash `86abe20d0c7bae3ebca772c1246d9e5e6d4e5594bb4a52ebecf071b088a76231`. **Keep a copy of the head hash somewhere the registry's writer cannot edit**: the chain detects edits and deletions of history, but someone who can rewrite both files completely can also rewrite the chain.

## Artifact parity (R8): saved JSON vs the training report, untouched test rows
| model | rows rescored | largest absolute difference | ms per 1,000 rows (NumPy) |
|---|---|---|---|
| retention | 24,838 | auc 0.0e+00, brier 0.0e+00, ece 0.0e+00 | 9.3 |
| exam_readiness | 1,201 | mae 0.0e+00, rmse 0.0e+00 | 5.9 |
| duration | 3,271 | mae 0.0e+00, rmse 0.0e+00 | 9.5 |
| completion | 9,215 | auc 0.0e+00, brier 0.0e+00, ece 0.0e+00 | 0.2 |
| workload_overload | 4,436 | auc 0.0e+00, brier 0.0e+00, ece 0.0e+00 | 3.2 |
The differences are at the 5-decimal rounding of the reports. The first attempt did NOT pass: artifacts had been written with the reports' 5-decimal rounding (weights, tree thresholds and leaf values), which changed predictions by up to 2e-3 in calibration error. Artifacts are now stored exactly, all models were retrained (headline metrics identical), and the check caught nothing further.

## Secure storage and separation
- Artifacts live in `ml/artifacts/` and the registry in `ml/registry/`, outside `frontend/`, the Android asset folders and any public backend folder; `artifacts_outside_app()` checks this (and it passes). Artifacts contain only numbers (weights, thresholds, medians, feature names); no student record is inside them.
- On the server, mount the folder read-only to the web process, writable only by the deployment job, and load through `load_artifact()` so the hash is checked every time.
- The frontend never receives model files or training data; predictions will come from an authenticated backend endpoint (phase F).

## Commands
```
python -m studyos_ml registry-build  .  ./data/full/manifest.json  ..     # (re)build from reports, artifacts, parity and leakage evidence
python -m studyos_ml registry-verify .                                       # chain + every file hash
python -m studyos_ml test                                                    # includes 50 registry tests
```
Python API: `Registry(root, artifacts_dir)`: `register`, `start_shadow`, `record_shadow_report`, `promote`, `rollback`, `resolve`, `verify_artifact`, `verify_all`, `check_compatibility`, `load_artifact`, `retire`, `verify_chain`.

## Node scorer
Built and verified in `ml/node_scorer/` (see its README): the five registered models reproduce the Python scorer on 1,350 golden rows (largest difference 4e-16) and the verification is recorded per artifact in the registry (`node_parity_recorded` events). It is not connected to the app.

## Not built yet
Shadow-mode runner, inference endpoints (phase F), monitoring and drift (phase I), and any real-data evaluation.
