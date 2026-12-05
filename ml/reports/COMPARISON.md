# StudyOS ML - v0.1 vs v0.2 comparison (SYNTHETIC DATA ONLY)

v0.1 = the first synthetic dataset. v0.2 = the same students-and-events idea made more diverse, noisier and less tidy. **Every result below is on fictional students.** Nothing is deployed, nothing is registered yet, and no production code was changed.

## 1. What changed in the data

| property | v0.1 | v0.2 |
|---|---|---|
| focus sessions per student | 167.400 | 139.700 |
| share of sessions completed | 0.706 | 0.659 |
| tasks per student | 102.000 | 82.500 |
| share of tasks finished | 0.857 | 0.855 |
| on-time share (tasks with a due date) | 0.546 | 0.474 |
| median real minutes / estimated minutes | 1.200 | 1.050 |
| flashcard review success | 0.711 | 0.720 |
| mean quiz score % | 58.300 | 49.700 |
| recommendation accept rate | 0.341 | 0.284 |
| tasks with no estimate | 0.050 | 0.099 |
| tasks with no subject | n/a | 0.080 |
| sessions with no subject | n/a | 0.080 |
| students with two preferred study times | none | 0.357 |
| students with a weekday school block | none | 0.552 |
| students whose habit shifts over 1 hour during the term | none | 0.202 |
| students starting over 20% of sessions 'whenever free' | none | 0.327 |
| late joiners (no records before they join) | none | 0.409 |
| students who stop partway | none | 0.078 |

Other v0.2 changes: three school-calendar cohorts with a holiday week (one inside the TEST period = a distribution shift), 2-5 day illness/travel gaps, tasks ticked off 1-2 days late for 20% of finished tasks (label noise), more missing fields, per-student noise levels and reaction strengths, unobserved per-subject difficulty, per-card forgetting-curve shapes (the model assumes an exponential, the truth is a mix of power laws), weaker direct links (grades, completion, acceptance) with more unexplained noise, and session start hours that reflect at the edges of the day instead of piling up.

## 2. Results: v0.1 against v0.2

Gain = how much better the model is than the best simple baseline (chosen on validation). The interval is a 95% bootstrap over whole students, shown as a share of the baseline's error.

| task | baseline (v0.2) | baseline value v0.1 -> v0.2 | model v0.1 -> v0.2 | gain v0.1 -> v0.2 | 95% interval of the v0.2 gain | gate v0.1 -> v0.2 |
|---|---|---|---|---|---|---|
| duration | v234_rule_geometric_mean_variant | 17.33 -> 20.97 | 16.84 -> 18.56 | 2.8% -> **11.5%** | 8.1% to 14.9% | pass -> **pass** |
| completion | student_history_rate | 0.1865 -> 0.2300 | 0.1782 -> 0.2254 | 4.4% -> **2.0%** | 1.3% to 2.7% | pass -> **pass** |
| retention | app_formula_0.9^(elapsed/interval) | 0.1585 -> 0.1799 | 0.1207 -> 0.1564 | 23.8% -> **13.1%** | 11.9% to 14.4% | pass -> **pass** |
| revision_schedule | SM-2 (the app) | 0.0824 -> 0.0969 | 0.0540 -> 0.0583 | 34.5% -> **39.9%** | 38.4% to 41.4% | pass -> **FAIL** |
| exam_readiness | past_quiz_average | 14.14 -> 18.55 | 9.03 -> 16.58 | 36.1% -> **10.6%** | 5.3% to 15.5% | pass -> **pass** |
| workload_capacity | v234_recency_weighted_4_weeks | 121.86 -> 118.73 | 116.62 -> 116.13 | 4.3% -> **2.2%** | 0.7% to 4.0% | pass -> **FAIL** |
| workload_overload | app_rule_ratio_calibrated | 0.1901 -> 0.2192 | 0.1740 -> 0.2118 | 8.5% -> **3.4%** | 2.0% to 5.0% | pass -> **pass** |
| recommendation_ranking | student_x_kind_history | 0.1964 -> 0.1859 | 0.1908 -> 0.1823 | 2.9% -> **1.9%** | 1.5% to 2.3% | pass -> **FAIL** |
| study_window | v234 rule | 0.4531 -> 0.4501 | 0.4532 -> 0.4499 | 0.0% -> **-0.0%** | -0.2% to 0.1% | fail -> **FAIL** |

How to read the shrinking gains: most gains fell once the generator stopped handing models tidy, strongly-linked signals. The gains that stayed large (retention, duration, exam readiness) are discussed in section 5 because some of that is still generator structure.

## 3. Registration rules (fixed before the v0.2 numbers were seen) and the verdict for every model

```
Compares the v0.1 results (first synthetic dataset) with the v0.2 results (more realistic, noisier dataset) and decides, by FIXED RULES written here before the v0.2 numbers were seen,
which models are worth registering as candidates. Everything is read from the JSON reports; no number is typed by hand.
RULES (a model is 'register as candidate' only if ALL hold):
  R1 gate     the training harness gate passed on v0.2 (gain >= 2%, student-bootstrap interval above 0, no behaviour group > 5% worse, calibration, no new regression)
  R2 material relative gain over the best baseline >= 3%  (ranking: NDCG@3 gain over the app's rule >= 0.02 with the 95% interval above 0)
  R3 calibr.  probability models: expected calibration error <= 0.03 ; regression: the 80% range covers between 75% and 85% on test
  R4 robust   with 30% of input cells blanked the model is still no worse than its best baseline
  R5 overfit  classification: train-minus-test AUC <= 0.05 ; regression: test MAE <= 1.15 x validation MAE
  R6 groups   no behaviour group, trait group or school-calendar cohort is worse than its baseline by more than 5% (part of R1; the worst value is shown)
  R7 leakage  the future-scramble tests pass (global)
A model that passes R1 and R7 but fails one of R2-R5 is 'shadow candidate only'. A model that fails R1 or R7 is 'do not register'.
Position-bias and 'estimate' warnings are added separately and never change a verdict silently.
```

| task | R1 gate | R2 material gain | R3 calibration | R4 robust (30% blanked) | R5 overfit | R6 worst group | R7 leakage | verdict |
|---|---|---|---|---|---|---|---|---|
| duration | yes | yes (relative MAE gain 11.5% (needs >= 3%)) | yes | NO | yes | 3.7% | yes | **SHADOW CANDIDATE ONLY (marginal)** |
| completion | yes | NO (relative Brier gain 2.0% (needs >= 3%)) | yes | NO | yes | 0.4% | yes | **SHADOW CANDIDATE ONLY (marginal)** |
| retention | yes | yes (relative Brier gain 13.1% (needs >= 3%)) | yes | yes | yes | 3.0% | yes | **REGISTER AS CANDIDATE** |
| revision_schedule | NO | NO (gain at EQUAL review workload on normal reviews: 0.99 recall points (needs >= 2)) | yes | yes | yes | 33.0% | yes | **DO NOT REGISTER** |
| exam_readiness | yes | yes (relative MAE gain 10.6% (needs >= 3%)) | yes | yes | yes | 2.7% | yes | **REGISTER AS CANDIDATE** |
| workload_capacity | NO | NO (relative MAE gain 2.2% (needs >= 3%)) | yes | yes | yes | -2795.7% | yes | **DO NOT REGISTER** |
| workload_overload | yes | yes (relative Brier gain 3.4% (needs >= 3%)) | NO | NO | yes | -0.9% | yes | **SHADOW CANDIDATE ONLY (marginal)** |
| recommendation_ranking | NO | yes (NDCG@3 gain over the app's rule order 0.045 (95% 0.034 to 0.057; needs >= 0.02); Brier gain 1.9%) | yes | NO | yes | 0.1% | yes | **DO NOT REGISTER** |
| study_window | NO | NO (relative gain over the v234 rule -0.0% (needs >= 3% with interval above 0)) | yes | yes | yes | -0.4% | yes | **DO NOT REGISTER** |

## 4. Details that explain the verdicts

### duration: SHADOW CANDIDATE ONLY (marginal)
- Metric: MAE (lower is better). Baseline `v234_rule_geometric_mean_variant` 20.9730; model 18.5618 (gbm); gain 11.5% (v0.1: 2.8%).
- The 80% range covered 82.6% of test outcomes.

### completion: SHADOW CANDIDATE ONLY (marginal)
- Metric: Brier score (lower is better). Baseline `student_history_rate` 0.2300; model 0.2254 (logistic); gain 2.0% (v0.1: 4.4%).
- Calibration: expected calibration error 0.0135; AUC 0.678 against baseline 0.663; train-minus-test AUC -0.022.

### retention: REGISTER AS CANDIDATE
- Metric: Brier score (lower is better). Baseline `app_formula_0.9^(elapsed/interval)` 0.1799; model 0.1564 (gbm); gain 13.1% (v0.1: 23.8%).
- Calibration: expected calibration error 0.0065; AUC 0.755 against baseline 0.674; train-minus-test AUC -0.008.

### revision_schedule: DO NOT REGISTER
- Metric: mean gap between true recall and the 90% target. Baseline `SM-2 (the app)` 0.0969; model 0.0583; gain 39.9% (v0.1: 34.5%).
- Calibration: expected calibration error 0.0103.
- Recall at EQUAL review workload on normal reviews: gain 0.99 recall points (95% 0.85 to 1.12). The headline '39.9% smaller gap' mostly reflects the model choosing SHORTER intervals (more reviews), not smarter timing.

### exam_readiness: REGISTER AS CANDIDATE
- Metric: MAE (lower is better). Baseline `past_quiz_average` 18.5487; model 16.5787 (gbm); gain 10.6% (v0.1: 36.1%).
- The 80% range covered 80.2% of test outcomes.

### workload_capacity: DO NOT REGISTER
- Metric: MAE (lower is better). Baseline `v234_recency_weighted_4_weeks` 118.7302; model 116.1257 (ridge); gain 2.2% (v0.1: 4.3%).
- The 80% range covered 78.5% of test outcomes.
- Worse than the baseline for **inconsistent** (pattern, n=707): model MAE 116.0 min against baseline 108.6 min (relative -6.8%).
- Worse than the baseline for **1-7 study days** (recent_activity, n=915): model MAE 102.8 min against baseline 79.4 min (relative -29.5%).
- Worse than the baseline for **no study in 28 days** (recent_activity, n=211): model MAE 29.6 min against baseline 1.0 min (relative -2795.7%). Students with no study in 28 days almost never study in the next week; the baseline says so, the model predicts about half an hour a day of activity that does not come. A rule 'predict zero when there was no recent study' would fix this case, but that is a new model and would need its own evaluation.

### workload_overload: SHADOW CANDIDATE ONLY (marginal)
- Metric: Brier score (lower is better). Baseline `app_rule_ratio_calibrated` 0.2192; model 0.2118 (gbm); gain 3.4% (v0.1: 8.5%).
- Calibration: expected calibration error 0.0462; AUC 0.730 against baseline 0.701; train-minus-test AUC 0.025.

### recommendation_ranking: DO NOT REGISTER
- Metric: Brier score (lower is better). Baseline `student_x_kind_history` 0.1859; model 0.1823 (gbm); gain 1.9% (v0.1: 2.9%).
- Calibration: expected calibration error 0.0103; AUC 0.683 against baseline 0.667; train-minus-test AUC -0.023.
- Ranking: NDCG@3 0.731 against the app's order 0.686: difference 0.045 (95% 0.034 to 0.057). Logged taps are biased by the old order; only a consented A/B test can show real usefulness.

### study_window: DO NOT REGISTER
- Metric: share of future focus minutes inside the suggested 3-hour window. Baseline `v234 rule` 0.4501; model 0.4499; gain -0.0% (v0.1: 0.0%).
- Share of future minutes inside the window: default 17:00 0.269; v234 rule 0.450; model 0.450; oracle (picks the window after seeing the future) 0.607. The model does not improve on the rule in any group, so the v234 rule stays unchanged.

## 5. Honest caveats that no verdict removes

- **All of this is synthetic.** A pass means the model beat a baseline on data I generated. It does not predict real students.
- **Part of the retention and duration gains is still generator structure.** Retention probability is modelled as a smooth forgetting curve; the app's 0.9^(t/interval) formula was never fitted to it. Duration uses a size-dependent estimate bias that I built in, although I added a log-linear baseline and a student-history linear baseline to test this. A real dataset may show much smaller gains, or none.
- **Exam readiness has a small test set** (about 1,200 rows) and its best baseline was chosen on validation; the constant-mean baseline is nearly as good on test (see the report).
- **Overload** passes with a thin margin (about 3.4% Brier gain) and an expected calibration error of 0.046, so it is the weakest of the passing models.
- **No model is deployed.** 'Register' means: create a registry entry with status `candidate`, to be tested in shadow mode first (predictions logged, nothing shown). It never means production.

## 6. Recommendation

- **Worth registering as candidates (2):** retention, exam_readiness.
- **Shadow candidates only (3):** duration, completion, workload_overload.
- **Do not register (4):** revision_schedule, workload_capacity, recommendation_ranking, study_window.
- **Study window:** the v234 rule stays unchanged: the model does not beat it on realistic habits.

## 7. Data and test status

- Core unit tests: 26 pass, 0 fail.
- Scorer tests (Python reference scorer reproduces the trained models exactly; 1e39 and infinity count as missing; log-target output stays finite): 10 pass, 0 fail.
- Pipeline and leakage tests: 35 pass, 0 fail (12 leakage checks over six feature builders, each also shown to be able to detect dependence).
- Registry tests: 58 pass, 0 fail (rules decide the tier; tampered artifacts and edited, deleted or forged log events are detected; 15 separate reasons make production promotion refuse, including a missing Node-scorer verification; rollback; fallback). The registry was broken on purpose several ways; the tests failed each time.
- Node scorer tests: 103 pass, 0 fail, run inside the AWS Quick JavaScript sandbox: 1,350 golden rows over the five registered models reproduce the Python scorer (largest difference 4e-16); 25 damaged-artifact cases refused; loader falls back unless a model is approved, intact and compatible; 9 deliberate breakages of the scorer and loader were caught (two initially slipped through; tolerance tightened and a clamp test added). Run `node node_scorer/test/run_tests.js` yourself to confirm on your Node version.
- Artifact parity: all five registered models reproduce their reported test metrics from the saved JSON alone (largest difference 5e-6).
- Registry state checks on the real registry: 10 of 10 pass (chain intact, hashes match, nothing in shadow or production, everything labelled SYNTHETIC, everything resolves to its fallback rules, feature schemas match the code, artifacts outside the app, Node verification present for every registered model).
- Not run: the packaged Python command-line interface itself (the same code was executed from concatenated copies); the Node tests on a standalone Node installation; nothing touches production code or the database.