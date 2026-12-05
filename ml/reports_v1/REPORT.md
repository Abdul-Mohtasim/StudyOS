# StudyOS ML - training and evaluation report (SYNTHETIC DATA ONLY)

All numbers below were measured by the scripts in `studyos_ml/tasks/` on a fictional dataset. They show how well each method recovers the relationships built into the generator. **They say nothing about real students.** No model is deployed; every artifact is `candidate_not_deployed`.

Evaluation protocol: students are split 60/20/20 (train/validation/test, whole students); training rows come from days < 80, validation from days 80-99, the untouched test set from day 100 on. Candidates are chosen on validation; the test set is read once for the final numbers. Baselines are simple and real (the StudyOS v234 rules where one exists).

## Summary

| Task | Metric (test) | Best baseline | Selected model | Relative gain | 95% bootstrap (students) | Passes synthetic gate |
|---|---|---|---|---|---|---|
| duration | MAE (minutes) | v234_rule_geometric_mean_variant 17.33 | gbm 16.84 | 0.028 | [0.21, 0.76] MAE reduction | True |
| completion | Brier (AUC) | student_history_rate 0.1865 (0.790) | gbm 0.1782 (0.808) | 0.044 | [0.0066, 0.0098] Brier reduction | True |
| retention | Brier (AUC) | app_formula_0.9^(elapsed/interval) 0.1585 (0.687) | gbm 0.1207 (0.816) | 0.238 | [0.0343, 0.0419] Brier reduction | True |
| revision_schedule | mean gap of true recall to the 90% target | SM-2 0.082 | half-life model 0.054 | 0.345 | [0.0267, 0.0303] gap reduction | True |
| exam_readiness | MAE (pct points) | past_quiz_average 14.14 | gbm 9.03 | 0.361 | [4.24, 6.00] MAE reduction | True |
| workload_capacity | MAE (minutes) | v234_recency_weighted_4_weeks 121.86 | ridge 116.62 | 0.043 | [3.72, 7.10] MAE reduction | True |
| workload_overload | Brier (AUC) | app_rule_ratio_calibrated 0.1901 (0.783) | gbm 0.1740 (0.818) | 0.085 | [0.0128, 0.0200] Brier reduction | True |
| recommendation_ranking | Brier (AUC) | student_x_kind_history 0.1964 (0.707) | gbm 0.1908 (0.729) | 0.029 | [0.0047, 0.0065] Brier reduction | True |
| study_window | share of future minutes inside the window | v234 rule 0.453 | shrunk histogram 0.453 | 0.0003 | [-0.0034, 0.0041] | **False** |

A gate pass means: relative gain >= 2%, the student-level bootstrap interval excludes zero, no behaviour group is more than 5% worse, and (for probabilities) expected calibration error <= 0.05. It is a precondition for a model to be *considered*, never a reason to deploy.

## duration

Rows: {'train': 66010, 'val': 4371, 'test': 4556}. Selected on validation: **gbm**. Features (21): log_est, est_missing, priority, offset, dow, h_n_past, h_mean_logratio, h_std_logratio, h_n_subject, h_mean_logratio_subject, h_grade_mean, h_n_grades, h_min7, h_min28, h_active7, h_active28, offset__missing, h_mean_logratio__missing, h_std_logratio__missing, h_mean_logratio_subject__missing, h_grade_mean__missing.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: as_estimated | 26.65 | 49.38 | 13.00 |
| baseline: estimate_x_global_median_ratio | 25.74 | 46.39 | 14.00 |
| baseline: v234_rule_geometric_mean_variant | 17.33 | 33.91 | 8.83 |
| model: ridge | 16.97 | 33.33 | 8.72 |
| model: gbm | 16.84 | 33.02 | 8.56 |

80% range from validation residuals: real coverage on test 0.804, mean width 51.3.
Overfitting check (selected model MAE): train 19.10, validation 17.06, test 16.84.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=498) -0.010; consistent (n=449) 0.043; fast_learning (n=518) 0.043; improving (n=429) -0.009; frequent_revision (n=358) 0.008; balanced (n=446) 0.054; overloaded (n=1056) 0.017; exam_focused (n=387) 0.064; inconsistent (n=415) 0.052
- history_size: 15+ past (n=4529) 0.028
- estimate_missing: given (n=4319) 0.032; missing (n=237) -0.009

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 22.3407, mae_clean 16.8382, mae_best_baseline 17.3276, mae_first_listed_baseline 26.6539
- history_features_missing: mae 25.7060, mae_clean 16.8382, mae_best_baseline 17.3276, mae_first_listed_baseline 26.6539

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [33.4098, 33.28771, 33.35684], "mean_mae_shuffled": 33.35145, "mae_constant_median_prediction": 33.39728, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_mean_logratio_subject (0.165), log_est (0.119), h_mean_logratio (0.116), h_grade_mean (0.082), h_n_subject (0.068), h_min7 (0.056)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_improvement": -0.01038, "no_overfit_signal": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = true minutes (measured); intervals are 80% from validation residuals | v234 rule re-implemented with the geometric mean of past ratios instead of the median
Artifact: `artifacts/duration/duration-0.1.0+c60287e3.json` (status candidate_not_deployed).

## completion

Rows: {'train': 158411, 'val': 10513, 'test': 11023}. Selected on validation: **gbm**. Features (26): log_est, est_missing, priority, offset, log_offset, dow, load_at_due_est, load_next3_est, n_due_next3, overdue_open_est, tasks_created_7d, load_ratio, load_ratio_next3, h_n_resolved, h_rate, h_rate28, h_n_subject, h_rate_subject, h_min7, h_min28, h_active7, h_active28, h_typical_day_min, h_rate28__missing, h_rate_subject__missing, h_typical_day_min__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.2497 | 0.0201 |
| baseline: student_history_rate | 0.790 | 0.1865 | 0.0111 |
| model: logistic (raw) | 0.809 | 0.1785 | 0.0224 |
| model: gbm (raw) | 0.808 | 0.1784 | 0.0159 |
| **final (calibrated: True)** | **0.808** | **0.1782** | **0.0126** |

Threshold chosen on validation (0.36): precision 0.672, recall 0.880, F1 0.762; base rate 0.526.
Overfitting check (selected model AUC): train 0.772, validation 0.794, test 0.808.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=1309) 0.017; consistent (n=996) 0.066; fast_learning (n=1166) 0.036; improving (n=965) 0.030; frequent_revision (n=802) 0.041; balanced (n=1038) 0.053; overloaded (n=2839) 0.055; exam_focused (n=897) 0.024; inconsistent (n=1011) 0.061
- history_size: 15+ past (n=11023) 0.044
- due_distance: due in 0-1 days (n=3491) 0.057; due in 2-5 days (n=5392) 0.040; due in 6+ days (n=2140) 0.035

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.1933, auc 0.7773, brier_clean 0.1782, brier_best_baseline 0.1865
- history_features_missing: brier 0.2310, auc 0.6576, brier_clean 0.1782, brier_best_baseline 0.1865

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.44664, 0.56639, 0.54915, 0.59499, 0.49781], "mean_auc": 0.531, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_rate (0.113), load_ratio (0.083), h_min7 (0.078), load_at_due_est (0.072), priority (0.069), h_n_resolved (0.061)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.01735, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: label = finished on or before the due date; tasks without a due date are excluded | history uses only tasks whose due date had already passed
Artifact: `artifacts/completion/completion-0.1.0+c60287e3.json` (status candidate_not_deployed).

## retention

Rows: {'train': 274199, 'val': 30652, 'test': 16999}. Selected on validation: **gbm**. Features (20): elapsed, log_elapsed, interval, log_interval, ratio, log_ratio, ease, reps, lapses, prev_success, prev_grade, prev2_success, h_n_student, h_rate_student, h_rate_student14, h_rate_subject, h_card_n, prev2_success__missing, h_rate_student14__missing, h_rate_subject__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.1799 | 0.0797 |
| baseline: app_formula_0.9^(elapsed/interval) | 0.687 | 0.1585 | 0.0595 |
| baseline: student_history_rate | 0.620 | 0.1736 | 0.0746 |
| model: logistic (raw) | 0.811 | 0.1229 | 0.0163 |
| model: gbm (raw) | 0.816 | 0.1208 | 0.0146 |
| **final (calibrated: True)** | **0.816** | **0.1207** | **0.0083** |

Threshold chosen on validation (0.43): precision 0.843, recall 0.976, F1 0.905; base rate 0.776.
Overfitting check (selected model AUC): train 0.783, validation 0.791, test 0.816.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=2388) 0.314; consistent (n=1606) 0.155; fast_learning (n=1844) 0.229; improving (n=1645) 0.203; frequent_revision (n=1589) 0.085; balanced (n=1551) 0.125; overloaded (n=2539) 0.304; exam_focused (n=2047) 0.262; inconsistent (n=1790) 0.267
- interval: 7-29 days (n=5871) 0.045; 1-6 days (n=5545) 0.208; 30+ days (n=1747) 0.025; <1 day (n=3836) 0.513
- lateness: on time (1-1.5x) (n=11190) 0.107; late (1.5-3x) (n=2560) 0.323; very late (3x+) (n=2222) 0.527; early (n=1027) 0.191

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.1567, auc 0.6869, brier_clean 0.1207, brier_best_baseline 0.1585
- history_features_missing: brier 0.1871, auc 0.7136, brier_clean 0.1207, brier_best_baseline 0.1585

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.43618, 0.64531, 0.48337, 0.30322, 0.61416], "mean_auc": 0.49645, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_card_n (0.180), lapses (0.131), elapsed (0.124), ratio (0.102), h_rate_student14 (0.064), ease (0.056)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.02479, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: rows = reviews after the first one (the first has no elapsed time) | recall probability is an estimate from review history
Artifact: `artifacts/retention/retention-0.1.0+c60287e3.json` (status candidate_not_deployed).

## revision_schedule

Rows: {'train': 274199, 'val': 30652, 'test': 16999, 'test_scored': 16999}

Recall probability on the test set:

| model | AUC | Brier | ECE |
|---|---|---|---|
| hlr_model | 0.809 | 0.1234 | 0.0214 |
| app_formula_baseline | 0.687 | 0.1585 | 0.0595 |

Schedule quality (scored against the generator's hidden true memory; target recall 90%):

| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) | reviews per 100 card-days |
|---|---|---|---|---|---|
| sm2_app | 0.891 | 0.150 | 0.082 | 6.0 | 470.6 |
| leitner_boxes | 0.753 | 0.475 | 0.181 | 7.0 | 32.4 |
| hlr_model | 0.899 | 0.089 | 0.054 | 3.6 | 86.6 |
| oracle_true_stability | 0.882 | 0.075 | 0.018 | 6.0 | 77.8 |

Only normal reviews (SM-2 interval >= 1 day):

| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) |
|---|---|---|---|---|
| sm2_app | 0.860 | 0.193 | 0.079 | 8.0 |
| leitner_boxes | 0.784 | 0.467 | 0.146 | 14.0 |
| hlr_model | 0.913 | 0.016 | 0.038 | 5.9 |

Without any history features the model's gap is 0.083 versus SM-2 0.082: it needs the student's review history to help.


Gate: `{"relative_gap_improvement_vs_sm2": 0.34527, "bootstrap_excludes_zero": true, "relative_improvement_ok": true, "no_group_much_worse": true, "worst_group_relative_improvement": 0.23245, "prob_model_calibrated": true, "passes_synthetic_gate": true, "claims": "scored against the SYNTHETIC generator's hidden memory process only"}`

Notes: intervals are for a 90% recall target | the model sees only review history; the hidden true stability is used only to score | reviews with a 10-minute relearning interval after a lapse are included in 'all'; see the >=1-day block for normal reviews
Artifact: `artifacts/revision_schedule/revision_schedule-0.1.0+c60287e3.json` (status candidate_not_deployed).

## exam_readiness

Rows: {'train': 21444, 'val': 1494, 'test': 1289}. Selected on validation: **gbm**. Features (26): days_to_exam, h_min7, h_min14, h_min30, h_min60, h_min30_all, h_tasks_created, h_coverage, h_open_est, h_open_n, h_rev30_n, h_rev30_rate, h_cards_n, h_quiz_n, h_quiz_mean, h_quiz_mean21, h_allquiz_n, h_allquiz_mean, h_typical_day_min, h_active28, h_min_share30, h_coverage__missing, h_rev30_rate__missing, h_quiz_mean__missing, h_quiz_mean21__missing, h_allquiz_mean__missing.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: constant_mean | 14.95 | 17.71 | 14.62 |
| baseline: past_quiz_average | 14.14 | 17.21 | 12.16 |
| baseline: app_rule_raw_percent | 15.67 | 19.54 | 13.42 |
| baseline: app_rule_rescaled_to_percent | 14.38 | 17.07 | 13.73 |
| model: ridge | 9.44 | 11.96 | 7.75 |
| model: gbm | 9.03 | 11.55 | 7.29 |

80% range from validation residuals: real coverage on test 0.811, mean width 29.4.
Overfitting check (selected model MAE): train 9.56, validation 8.99, test 9.03.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=203) 0.375; improving (n=145) 0.488; balanced (n=118) 0.384; fast_learning (n=131) 0.475; exam_focused (n=125) 0.485; frequent_revision (n=132) 0.222; overloaded (n=174) 0.128; inconsistent (n=127) 0.317; consistent (n=134) 0.406
- past_quizzes: 4+ past quizzes (n=1172) 0.355; 1-3 past quizzes (n=117) 0.425
- time_before_exam: 3 days before (n=611) 0.358; 7 days before (n=470) 0.350; 14 days before (n=208) 0.395

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 10.3066, mae_clean 9.0309, mae_best_baseline 14.1423, mae_first_listed_baseline 14.9511
- history_features_missing: mae 14.6818, mae_clean 9.0309, mae_best_baseline 14.1423, mae_first_listed_baseline 14.9511

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [15.12822, 14.90492, 14.79271], "mean_mae_shuffled": 14.94195, "mae_constant_median_prediction": 14.637, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_allquiz_mean (0.113), h_allquiz_n (0.077), h_quiz_mean (0.076), h_min30 (0.069), h_rev30_rate (0.062), h_tasks_created (0.055)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_improvement": 0.12823, "no_overfit_signal": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = exam percentage; shown to students only as an estimate with a range | rows for one exam at 3/7/14 days before share a label; bootstrap resamples whole students
Artifact: `artifacts/exam_readiness/exam_readiness-0.1.0+c60287e3.json` (status candidate_not_deployed).

## workload_capacity

Rows: {'train': 90000, 'val': 7000, 'test': 7000}. Selected on validation: **ridge**. Features (18): h_min1, h_min3, h_min7, h_min14, h_min28, h_week1, h_week2, h_week3, h_week4, h_active7, h_active14, h_active28, h_typical_day_min, h_cv_weeks, est_due7, n_due7, overdue_est, dow.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: last_week_total | 138.54 | 185.03 | 105.00 |
| baseline: v234_recency_weighted_4_weeks | 121.86 | 161.47 | 94.82 |
| baseline: four_week_average | 123.06 | 162.90 | 95.75 |
| model: ridge | 116.62 | 152.56 | 93.25 |
| model: gbm | 116.81 | 152.33 | 95.18 |

80% range from validation residuals: real coverage on test 0.787, mean width 353.0.
Overfitting check (selected model MAE): train 114.92, validation 112.27, test 116.62.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=896) 0.043; consistent (n=742) 0.056; fast_learning (n=798) 0.009; improving (n=728) 0.056; frequent_revision (n=623) 0.054; balanced (n=700) 0.075; overloaded (n=945) 0.026; exam_focused (n=826) 0.087; inconsistent (n=742) -0.031
- recent_activity: 8+ study days (n=6396) 0.044; 1-7 study days (n=604) 0.033

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 120.6977, mae_clean 116.6191, mae_best_baseline 121.8577, mae_first_listed_baseline 138.5364
- history_features_missing: mae 139.8660, mae_clean 116.6191, mae_best_baseline 121.8577, mae_first_listed_baseline 138.5364

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [143.78013, 144.06564, 144.19495], "mean_mae_shuffled": 144.01358, "mae_constant_median_prediction": 141.43671, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_typical_day_min (26.052), h_min3 (16.497), h_min28 (13.529), h_min14 (11.535), h_active7 (10.494), h_week3 (10.389)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_improvement": -0.03082, "no_overfit_signal": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = completed focus minutes in the next 7 days | rows are every 2nd day per student; bootstrap resamples whole students
Artifact: `artifacts/workload_capacity/workload_capacity-0.1.0+c60287e3.json` (status candidate_not_deployed).

## workload_overload

Rows: {'train': 61923, 'val': 4755, 'test': 4804}. Selected on validation: **gbm**. Features (17): est_due3, n_due3, est_due7, n_due7, overdue_est, n_overdue, load_ratio3, load_ratio7, h_min7, h_min28, h_active7, h_active28, h_typical_day_min, h_cv_weeks, h_week1, h_week2, dow.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: base_rate | 0.500 | 0.2504 | 0.0223 |
| baseline: app_rule_flag_empirical_rates | 0.544 | 0.2388 | 0.0204 |
| baseline: app_rule_ratio_calibrated | 0.783 | 0.1901 | 0.0346 |
| model: logistic (raw) | 0.816 | 0.1757 | 0.0292 |
| model: gbm (raw) | 0.818 | 0.1739 | 0.0195 |
| **final (calibrated: True)** | **0.818** | **0.1740** | **0.0230** |

Threshold chosen on validation (0.34): precision 0.653, recall 0.857, F1 0.741; base rate 0.488.
Overfitting check (selected model AUC): train 0.804, validation 0.794, test 0.818.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=653) 0.129; consistent (n=452) 0.096; fast_learning (n=539) 0.079; improving (n=454) 0.023; frequent_revision (n=377) 0.115; balanced (n=455) 0.033; overloaded (n=885) 0.056; exam_focused (n=499) 0.083; inconsistent (n=490) 0.136
- recent_activity: 8+ study days (n=4364) 0.072; 1-7 study days (n=440) 0.193

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.1897, auc 0.7917, brier_clean 0.1740, brier_best_baseline 0.1901
- history_features_missing: brier 0.1862, auc 0.7908, brier_clean 0.1740, brier_best_baseline 0.1901

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.6036, 0.63935, 0.49709, 0.40327, 0.45292], "mean_auc": 0.51925, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: load_ratio3 (0.169), est_due3 (0.128), h_active7 (0.119), n_overdue (0.104), h_min7 (0.093), h_active28 (0.063)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.02339, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: only days with at least one task due in the next 3 days | label uses the true minutes a task needed (hidden in real life); it is known only in the synthetic data
Artifact: `artifacts/workload_overload/workload_overload-0.1.0+c60287e3.json` (status candidate_not_deployed).

## recommendation_ranking

Rows: {'train': 229852, 'val': 22142, 'test': 22130}. Selected on validation: **gbm**. Features (30): rule_priority, confidence, tier, list_size, hour, n_overdue, n_cards_due, idle_days, days_to_exam, h_n_shown, h_rate_student, h_n_kind, h_rate_kind, h_rate_kind14, h_mean_accept_hour, h_hour_gap, kind_0, kind_1, kind_2, kind_3, kind_4, kind_5, kind_6, kind_7, kind_8, kind_9, days_to_exam__missing, h_rate_kind14__missing, h_mean_accept_hour__missing, h_hour_gap__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.2242 | 0.0050 |
| baseline: kind_popularity | 0.624 | 0.2127 | 0.0059 |
| baseline: student_history_rate | 0.583 | 0.2201 | 0.0149 |
| baseline: student_x_kind_history | 0.707 | 0.1964 | 0.0116 |
| model: logistic (raw) | 0.727 | 0.1916 | 0.0185 |
| model: gbm (raw) | 0.729 | 0.1907 | 0.0091 |
| **final (calibrated: True)** | **0.729** | **0.1908** | **0.0115** |

Threshold chosen on validation (0.30): precision 0.493, recall 0.707, F1 0.581; base rate 0.339.
Overfitting check (selected model AUC): train 0.705, validation 0.736, test 0.729.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- kind: overdue (n=3586) 0.017; first_task (n=3601) 0.025; cards_due (n=3533) 0.017; difficult_cards (n=1404) 0.052; focus (n=2026) 0.035; due_soon (n=2356) 0.022; plan_today (n=3615) 0.027; subject_gap (n=977) 0.064; exam_prep (n=963) 0.078
- history_size: 15+ past (n=22130) 0.029
- pattern: consistent (n=2713) 0.043; fast_learning (n=2439) 0.020; procrastinating (n=2631) 0.025; improving (n=2183) 0.029; exam_focused (n=2679) 0.023; frequent_revision (n=1931) 0.038; overloaded (n=3109) 0.025; inconsistent (n=1917) 0.031; balanced (n=2528) 0.025

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.2009, auc 0.6901, brier_clean 0.1908, brier_best_baseline 0.1964
- history_features_missing: brier 0.2114, auc 0.6487, brier_clean 0.1908, brier_best_baseline 0.1964

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.56171, 0.55863, 0.52448, 0.47178, 0.44566], "mean_auc": 0.51245, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_rate_kind (0.131), rule_priority (0.110), h_hour_gap (0.088), h_rate_student (0.080), days_to_exam (0.075), h_n_kind (0.068)

Ranking on lists the student saw (test):

| order | NDCG@3 | precision of top item |
|---|---|---|
| model | 0.780 | 0.570 |
| app_rule_priority | 0.750 | 0.530 |
| kind_popularity | 0.721 | 0.517 |
| student_x_kind_history | 0.762 | 0.558 |
| random_order | 0.591 | 0.350 |

Model minus the app's rule order: NDCG@3 0.0291 (95% 0.0209 to 0.0370).

Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.01662, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students", "ranking_beats_app_rule": true}`

Notes: label = tapped (feedback), not 'helped' | ranking is evaluated on the lists of suggestions the student saw on one day | the shown POSITION is not a feature: in production the ranker decides the position | LIMITATION: logged taps are biased by the order the old engine used (top items get tapped more). Offline NDCG on logged data therefore flatters orders similar to the old one and cannot prove that a new order increases real usefulness; an A/B test with consent is required before any claim
Artifact: `artifacts/recommendation_ranking/recommendation_ranking-0.1.0+c60287e3.json` (status candidate_not_deployed).

## study_window

Test: 999 students, 1983 (student, cut-off) rows; tuned settings: 30-day half-life, prior strength 300 min.

| method | mean capture | median capture |
|---|---|---|
| default | 0.196 | 0.139 |
| rule | 0.453 | 0.435 |
| model | 0.453 | 0.432 |
| oracle | 0.624 | 0.608 |

Model minus v234 rule: 0.0001 (95% interval -0.0034 to 0.0041). **The model does not beat the existing rule, so the gate fails and the app should keep the rule.**


Gate: `{"relative_improvement_vs_rule": 0.00035, "relative_improvement_ok": false, "bootstrap_excludes_zero": false, "no_group_much_worse": true, "worst_pattern_difference": -0.00844, "passes_synthetic_gate": false, "claims": "synthetic data only; the 'productive hour' in the generator is a single smooth peak per student, which real students may not have"}`

Notes: capture = share of the student's completed focus minutes in the next 14 days that fall inside the suggested 3-hour window | no window is shown without >= 8 completed sessions in 60 days | the oracle chooses the window after seeing the future, so it is an upper bound, not a method
Artifact: `artifacts/study_window/study_window-0.1.0+c60287e3.json` (status candidate_not_deployed).

## Limitations that apply to every result

1. The data is synthetic. Gains show recovery of rules written into the generator; real students may behave differently, and real gains may be smaller or absent.
2. Some baselines (e.g. the exam rule) were not designed for this generator, which inflates gains; the duration, capacity and study-window results (small gains or none) are probably the most realistic.
3. Offline ranking on logged taps is biased by the old order; only a consented A/B test can show real usefulness.
4. Only NumPy was available: models are ridge, logistic, gradient-boosted trees (own implementation, unit-tested), half-life regression and a shrunk histogram. No scikit-learn, LightGBM or neural network was run.
5. The test set is small for some tasks (exam readiness ~1,300 rows; study window ~1,000 students); intervals show the uncertainty.
