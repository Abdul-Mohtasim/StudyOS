# StudyOS machine-learning research package: final report

**Status: research only. Paused before any integration, as requested.** Nothing is connected to the StudyOS backend or frontend, no model is active for any student, no real student data was processed, and no existing StudyOS production file was changed (checked by comparing every non-`ml/` file against the previous package: 0 differences). Everything below was measured on **SYNTHETIC** (fictional) students.

## 1. What was completed

| phase | result |
|---|---|
| Audit and plan | Existing v234 intelligence engine, data models, security and the ZUNO-to-Flame rename reviewed before any ML work (earlier in this project). |
| A. Synthetic data generator | Seeded generator, v0.2: 5,000 fictional students x 120 days, about 2,673,558 rows; nine changeable behaviour patterns (30% of students switch pattern), late joiners (41%), drop-outs (7.8%), illness gaps, three school calendars (one holiday inside the test period), two preferred study times (36%), weekday school blocks (55%), drifting habits, noisy and missing fields. Validated against StudyOS business rules; injected bad rows were all removed. |
| B. Features | Versioned feature set `f1`, strictly past-only; 12 leakage tests scramble every event from day 60 on and prove earlier rows' features do not change (and that the same scramble does change later rows). |
| C/D. Nine models | duration, completion, retention, revision schedule, exam readiness, weekly capacity, overload, recommendation ranking, study window. Trained with ridge, logistic, gradient-boosted trees (own NumPy implementation, unit-tested) and half-life regression. Evaluated against simple baselines, split by student and by time, with student-level bootstrap intervals, calibration, overfitting, damaged-input and group checks (patterns, habit traits, school-calendar cohorts). |
| v0.1 -> v0.2 re-evaluation | The first dataset was too tidy; v0.2 shrank most gains. Study-window model failed against the v234 rule (kept the rule). |
| E. Registry | File-based, hash-chained, rule-driven registry; promotion to production is impossible without shadow evidence, real consented data, two named approvers and a verified Node scorer. Currently all nine models resolve to their existing v234 rules. |
| Node.js scorer | Pure Node port of the reference scorer with golden vectors; 1,350 rows reproduce the Python output (largest difference 4e-16); not connected to the app. |
| Research package | Read-only verifier, SHA-256 manifest of every file, Windows scripts, dataset archive, instructions (this report, `LOCAL_VERIFICATION.md`). |

## 2. Results (test set; every model against its best baseline; SYNTHETIC data only)
Gain = improvement over the best simple baseline (Brier score for probabilities, error for values, NDCG for ranking is in the comparison). The interval is a 95% bootstrap over whole students, as a share of the baseline's error. First figure: v0.1 gain; second: v0.2.

| model | tier | best baseline | gain v0.1 -> **v0.2** | 95% interval (v0.2) | Node verified | reason / limit |
|---|---|---|---|---|---|---|
| retention | candidate | app_formula_0.9^(elapsed/interval) | 23.8% -> **13.1%** | 11.9% to 14.4% | yes | passes R1-R8 |
| exam_readiness | candidate | past_quiz_average | 36.1% -> **10.6%** | 5.3% to 15.5% | yes | passes R1-R8 |
| duration | shadow_only | v234_rule_geometric_mean_variant | 2.8% -> **11.5%** | 8.1% to 14.9% | yes | worse than its baseline with 30% of inputs blanked |
| completion | shadow_only | student_history_rate | 4.4% -> **2.0%** | 1.3% to 2.7% | yes | relative Brier gain 2.0% (needs >= 3%) (not enough); worse than its baseline with 30% of inputs blanked |
| workload_overload | shadow_only | app_rule_ratio_calibrated | 8.5% -> **3.4%** | 2.0% to 5.0% | yes | calibration / range coverage out of bounds; worse than its baseline with 30% of inputs blanked |
| revision_schedule | rejected | SM-2 (the app) | 34.5% -> **39.9%** | 38.4% to 41.4% | - | failed the evaluation gate; gain at EQUAL review workload on normal reviews: 0.99 recall points (needs >= 2) (not enough) |
| workload_capacity | rejected | v234_recency_weighted_4_weeks | 4.3% -> **2.2%** | 0.7% to 4.0% | - | failed the evaluation gate; relative MAE gain 2.2% (needs >= 3%) (not enough) |
| recommendation_ranking | rejected | student_x_kind_history | 2.9% -> **1.9%** | 1.5% to 2.3% | - | failed the evaluation gate; worse than its baseline with 30% of inputs blanked |
| study_window | rejected | v234 rule | 0.0% -> **-0.0%** | -0.2% to 0.1% | - | failed the evaluation gate; relative gain over the v234 rule -0.0% (needs >= 3% with interval above 0) (not enough) |

Tiers (from fixed rules R1-R8, written before the v0.2 numbers were seen): **candidate** = may in future be considered for production; **shadow_only** = may run silently for evidence, can never be promoted; **rejected** = recorded only. Full detail: `reports/COMPARISON.md` and `reports/REPORT.md`; the artifacts are `artifacts/*/*.json`.

## 3. Evidence that was produced
| check | pass |
|---|---|
| Core unit tests (metrics, models, history helpers, splits, bootstrap) | 26 |
| Scorer tests (saved JSON reproduces the trained models exactly) | 10 |
| Package-verifier tests | 11 |
| Pipeline and leakage tests (12 leakage checks) | 35 |
| Registry tests | 58 |
| Node.js scorer tests | 103 |
Further measured facts:
- **Retraining is reproducible:** all nine models were retrained with the packaged `reproduce` command; every artifact came out **byte-identical** to the shipped file (same machine and library versions).
- **Artifacts reproduce their reports:** the five registered artifacts, rescored from their JSON alone on the untouched test rows, match the training reports to within 5e-6.
- **Dataset:** its recomputed hash equals its manifest (`cf78b22c217d45e4`); a second full-size build earlier gave identical hashes.
- **Safety state of the registry:** event log chain intact (head hash `86abe20d0c7bae3ebca772c1246d9e5e6d4e5594bb4a52ebecf071b088a76231`, 15 events), every file hash matches, nothing in shadow or production, no real-data, approval or shadow records, everything labelled SYNTHETIC.
- **Mutation checks:** the registry and the Node scorer were deliberately broken in more than ten ways (for example removing the hash check, the real-data requirement, the 32-bit rounding); the tests caught each one, after two initially slipped through and were fixed.
- **Packaging check:** all 30 package modules and 3 packages were loaded from their real files with import statements emulated (one rewrite bug of the emulation itself was fixed on the way), and the five Python suites were run that way.

## 4. Remaining limitations (important)
1. **Everything is synthetic.** A pass means a model beat a baseline on data I generated. It says nothing about real students. Gains for retention and exam readiness are partly generator structure; the small gains (duration, overload, completion) are the more realistic indication.
2. **Not run on Windows or on a standalone Python / Node.** I could not run `python -m studyos_ml ...`, the `.bat` files or Node outside the AWS Quick sandbox (which hides the Node version and blocks subprocesses). The same code was run through an emulated package loader. You are the first to run it for real; `LOCAL_VERIFICATION.md` says exactly how and what to send back if something fails.
3. **Library versions.** Built with Python 3.12, numpy 2.5.5, pandas 3.0.2. Other versions may change the last digits when regenerating data or retraining (the shipped artifacts, golden vectors and hashes are fixed files and are unaffected). `reproduce` reports "not byte-identical but within 1e-6" as a warning, not a failure.
4. **Only NumPy and pandas:** no scikit-learn, LightGBM, XGBoost, PyTorch or TensorFlow were available; no neural network was tried (no evidence it would help). Results from those libraries are not included and would count as unverified until measured.
5. **Small test sets** for some tasks (exam readiness about 1,200 rows; study window about 900 students), so their intervals are wide.
6. **Recommendation ranking** learned from taps, which depend on the old engine's order; offline gains cannot prove usefulness. It needs a consented A/B test and is currently rejected anyway.
7. **Weekly capacity** is worse than its baseline for students with no recent study; a "predict zero when inactive" rule was suggested but not built or evaluated.
8. **Revision schedule:** most of the headline gain came from shorter intervals (more reviews); at equal workload the gain is about one recall point, below the 2-point rule.
9. **Registry limits:** the event log is tamper-evident, not tamper-proof (keep the head hash somewhere else). The registry can check that consent and approval records exist and are well formed, but cannot prove the human process.
10. **No shadow-mode runner, no inference endpoint, no monitoring or drift checks, no real-data evaluation, no consent flow** exist yet. The feedback and consent design is written down only (`docs/FEEDBACK_AND_CONSENT.md`).
11. **The package verifier cannot detect someone who edits a file and its manifest entry together.** `verify` prints a fingerprint (SHA-256) of `MANIFEST.sha256.json`; compare it with the value I gave you in the chat when I delivered the package (it cannot be written inside the package itself).

## 5. Future steps (in this order; each needs your explicit go-ahead)
1. **Run the local verification on your Windows machine** and send back any `[FAIL]` lines (this is the only step I cannot do).
2. **Optional model work on synthetic data:** repair the capacity model (zero when inactive) and re-evaluate it as a new model; rerun the scripts with scikit-learn / LightGBM on your machine and compare against the NumPy models (results count only once measured and registered).
3. **Real-data readiness, no code in the app:** write and approve the consent and privacy design (`docs/FEEDBACK_AND_CONSENT.md` is the starting point): opt-in, separate from personalisation and AI assistant, minimal fields, retention and deletion, who may approve.
4. **Shadow mode design:** a runner that scores real requests in the background and only logs numbers (no text, no student names), plus latency, error, fallback and drift monitoring; it requires a backend change and therefore your approval, a security review and tests of data isolation.
5. **Real-data evaluation** on an untouched, consented holdout (at least 200 students) with the same gate; only then can a `candidate` be promoted, with two named approvers, per the registry rules.
6. **Product integration** (Tasks, Intelligence Center, Planner, Flashcards, Exams, Flame explanations, notifications) one feature at a time behind switches, always with the v234 rules as fallback, estimates labelled as estimates, and no shaming wording.
7. **Ranking:** a consented A/B test before any re-ordering of suggestions; real deadlines stay above estimates.

## 6. Files
`ml/` contains: `studyos_ml/` (code), `tests/`, `reports/` (v0.2 results, comparison, parity, leakage evidence), `reports_v1/` and `artifacts_v1/` (first dataset results, kept for comparison), `artifacts/` (nine candidate model files), `registry/` (registry and event log), `node_scorer/` (scorer, loader, golden vectors, tests), `docs/`, `data/sample/` (100 fictional students), `windows/` (scripts), `MANIFEST.sha256.json`, `LOCAL_VERIFICATION.md`, this report. The full dataset is a separate archive (`StudyOS_ML_dataset_v0.2_SYNTHETIC.zip`, 27 MB) so the package stays small.
