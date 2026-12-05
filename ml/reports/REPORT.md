# StudyOS ML - training and evaluation report (SYNTHETIC DATA ONLY)

All numbers below were measured by the scripts in `studyos_ml/tasks/` on the v0.2 fictional dataset (more diverse and noisier than v0.1; see `COMPARISON.md` for the v0.1 versus v0.2 comparison and the registration verdicts). They show how well each method recovers the relationships built into the generator. **They say nothing about real students.** No model is deployed; every artifact is `candidate_not_deployed`.

Evaluation protocol: students are split 60/20/20 (train/validation/test, whole students); training rows come from days < 80, validation from days 80-99, the untouched test set from day 100 on. Candidates are chosen on validation; the test set is read once for the final numbers. Baselines are simple and real (the StudyOS v234 rules where one exists).

## Summary

| Task | Metric (test) | Best baseline | Selected model | Relative gain | 95% bootstrap (students) | Passes synthetic gate |
|---|---|---|---|---|---|---|
| duration | MAE (minutes) | v234_rule_geometric_mean_variant 20.97 | gbm 18.56 | 0.115 | [1.70, 3.12] MAE reduction | True |
| completion | Brier (AUC) | student_history_rate 0.2300 (0.663) | logistic 0.2254 (0.678) | 0.020 | [0.0031, 0.0062] Brier reduction | True |
| retention | Brier (AUC) | app_formula_0.9^(elapsed/interval) 0.1799 (0.674) | gbm 0.1564 (0.755) | 0.131 | [0.0213, 0.0260] Brier reduction | True |
| revision_schedule | mean gap of true recall to the 90% target | SM-2 0.097 | half-life model 0.058 | 0.399 | [0.0372, 0.0401] gap reduction | False |
| exam_readiness | MAE (pct points) | past_quiz_average 18.55 | gbm 16.58 | 0.106 | [0.98, 2.87] MAE reduction | True |
| workload_capacity | MAE (minutes) | v234_recency_weighted_4_weeks 118.73 | ridge 116.13 | 0.022 | [0.82, 4.74] MAE reduction | False |
| workload_overload | Brier (AUC) | app_rule_ratio_calibrated 0.2192 (0.701) | gbm 0.2118 (0.730) | 0.034 | [0.0044, 0.0110] Brier reduction | True |
| recommendation_ranking | Brier (AUC) | student_x_kind_history 0.1859 (0.667) | gbm 0.1823 (0.683) | 0.019 | [0.0028, 0.0043] Brier reduction | False |
| study_window | share of future minutes inside the window | v234 rule 0.450 | shrunk histogram 0.450 | -0.0004 | [-0.0010, 0.0004] | **False** |

A gate pass means: relative gain >= 2%, the student-level bootstrap interval excludes zero, no behaviour group is more than 5% worse, and (for probabilities) expected calibration error <= 0.05. It is a precondition for a model to be *considered*, never a reason to deploy.

## duration

Rows: {'train': 44254, 'val': 3717, 'test': 3271}. Selected on validation: **gbm**. Features (21): log_est, est_missing, priority, offset, dow, h_n_past, h_mean_logratio, h_std_logratio, h_n_subject, h_mean_logratio_subject, h_grade_mean, h_n_grades, h_min7, h_min28, h_active7, h_active28, offset__missing, h_mean_logratio__missing, h_std_logratio__missing, h_mean_logratio_subject__missing, h_grade_mean__missing.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: as_estimated | 24.87 | 45.88 | 13.00 |
| baseline: estimate_x_global_median_ratio | 25.16 | 45.55 | 14.40 |
| baseline: log_linear_on_estimate_only | 24.44 | 45.44 | 14.13 |
| baseline: v234_rule_geometric_mean_variant | 20.97 | 40.37 | 10.40 |
| baseline: linear_log_with_student_history | 21.80 | 42.31 | 11.92 |
| model: ridge | 18.77 | 37.71 | 9.91 |
| model: gbm | 18.56 | 37.31 | 9.79 |

80% range from validation residuals: real coverage on test 0.826, mean width 60.0.
Overfitting check (selected model MAE): train 21.71, validation 20.56, test 18.56.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=389) 0.091; exam_focused (n=303) 0.071; balanced (n=374) 0.125; improving (n=282) 0.145; inconsistent (n=259) 0.139; overloaded (n=644) 0.133; frequent_revision (n=294) 0.132; fast_learning (n=419) 0.076; consistent (n=307) 0.114
- history_size: 15+ past (n=2480) 0.103; 5-14 past (n=724) 0.153
- estimate_missing: given (n=2946) 0.126; missing (n=325) 0.037
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=1183) 0.108; school calendar A (holiday days 45-52, inside the training period) (n=1161) 0.087; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=927) 0.157

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 21.9372, mae_clean 18.5618, mae_best_baseline 20.9730, mae_first_listed_baseline 24.8734
- history_features_missing: mae 24.4343, mae_clean 18.5618, mae_best_baseline 20.9730, mae_first_listed_baseline 24.8734

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [28.26317, 28.01077, 28.07561], "mean_mae_shuffled": 28.11652, "mae_constant_median_prediction": 28.09752, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_mean_logratio_subject (0.153), log_est (0.152), h_mean_logratio (0.098), h_grade_mean (0.085), h_n_past (0.061), h_std_logratio (0.058)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_improvement": 0.0368, "no_overfit_signal": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = true minutes (measured); intervals are 80% from validation residuals | v234 rule re-implemented with the geometric mean of past ratios instead of the median
Artifact: `artifacts/duration/duration-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## completion

Rows: {'train': 120109, 'val': 10167, 'test': 9215}. Selected on validation: **logistic**. Features (26): log_est, est_missing, priority, offset, log_offset, dow, load_at_due_est, load_next3_est, n_due_next3, overdue_open_est, tasks_created_7d, load_ratio, load_ratio_next3, h_n_resolved, h_rate, h_rate28, h_n_subject, h_rate_subject, h_min7, h_min28, h_active7, h_active28, h_typical_day_min, h_rate28__missing, h_rate_subject__missing, h_typical_day_min__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.2497 | 0.0134 |
| baseline: student_history_rate | 0.663 | 0.2300 | 0.0231 |
| model: logistic (raw) | 0.678 | 0.2254 | 0.0126 |
| model: gbm (raw) | 0.677 | 0.2254 | 0.0146 |
| **final (calibrated: True)** | **0.678** | **0.2254** | **0.0135** |

Threshold chosen on validation (0.30): precision 0.519, recall 0.942, F1 0.669; base rate 0.479.
Overfitting check (selected model AUC): train 0.656, validation 0.681, test 0.678.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=1092) 0.011; exam_focused (n=896) 0.043; balanced (n=1034) 0.017; improving (n=735) 0.022; inconsistent (n=827) 0.026; overloaded (n=1883) 0.004; frequent_revision (n=848) 0.031; fast_learning (n=1093) 0.025; consistent (n=807) 0.020
- history_size: 15+ past (n=9028) 0.020; 5-14 past (n=184) 0.022
- due_distance: due in 6+ days (n=1792) 0.014; due in 0-1 days (n=2916) 0.019; due in 2-5 days (n=4507) 0.023
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=3368) 0.019; school calendar A (holiday days 45-52, inside the training period) (n=3233) 0.027; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=2614) 0.014

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.2306, auc 0.6588, brier_clean 0.2254, brier_best_baseline 0.2300
- history_features_missing: brier 0.2400, auc 0.6150, brier_clean 0.2254, brier_best_baseline 0.2300

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.51459, 0.51741, 0.48306, 0.45048, 0.48463], "mean_auc": 0.49003, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_rate (0.320), load_at_due_est (0.128), priority (0.127), overdue_open_est (0.098), h_active7 (0.098), n_due_next3 (0.086)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.00423, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: label = finished on or before the due date; tasks without a due date are excluded | history uses only tasks whose due date had already passed
Artifact: `artifacts/completion/completion-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## retention

Rows: {'train': 203877, 'val': 27136, 'test': 24838}. Selected on validation: **gbm**. Features (20): elapsed, log_elapsed, interval, log_interval, ratio, log_ratio, ease, reps, lapses, prev_success, prev_grade, prev2_success, h_n_student, h_rate_student, h_rate_student14, h_rate_subject, h_card_n, prev2_success__missing, h_rate_student14__missing, h_rate_subject__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.1910 | 0.0295 |
| baseline: app_formula_0.9^(elapsed/interval) | 0.674 | 0.1799 | 0.0837 |
| baseline: student_history_rate | 0.573 | 0.1896 | 0.0379 |
| model: logistic (raw) | 0.746 | 0.1589 | 0.0071 |
| model: gbm (raw) | 0.755 | 0.1564 | 0.0083 |
| **final (calibrated: True)** | **0.755** | **0.1564** | **0.0065** |

Threshold chosen on validation (0.43): precision 0.783, recall 0.973, F1 0.867; base rate 0.745.
Overfitting check (selected model AUC): train 0.746, validation 0.756, test 0.755.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=2921) 0.144; exam_focused (n=3212) 0.142; balanced (n=2842) 0.123; improving (n=2028) 0.143; inconsistent (n=2388) 0.122; overloaded (n=2880) 0.159; frequent_revision (n=3221) 0.095; fast_learning (n=2961) 0.121; consistent (n=2385) 0.116
- interval: 1-6 days (n=11427) 0.116; 7-29 days (n=5233) 0.046; <1 day (n=6967) 0.213; 30+ days (n=1211) 0.030
- lateness: on time (1-1.5x) (n=13477) 0.092; very late (3x+) (n=3886) 0.209; late (1.5-3x) (n=5204) 0.138; early (n=2271) 0.132
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=7736) 0.133; school calendar A (holiday days 45-52, inside the training period) (n=8348) 0.132; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=8754) 0.127

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.1755, auc 0.6741, brier_clean 0.1564, brier_best_baseline 0.1799
- history_features_missing: brier 0.1867, auc 0.6582, brier_clean 0.1564, brier_best_baseline 0.1799

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.64195, 0.63529, 0.37718, 0.43601, 0.50069], "mean_auc": 0.51822, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_card_n (0.171), lapses (0.137), elapsed (0.132), ratio (0.092), h_n_student (0.071), h_rate_student (0.064)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.02974, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: rows = reviews after the first one (the first has no elapsed time) | recall probability is an estimate from review history
Artifact: `artifacts/retention/retention-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## revision_schedule

Rows: {'train': 203877, 'val': 27136, 'test': 24838, 'test_scored': 24838}

Recall probability on the test set:

| model | AUC | Brier | ECE |
|---|---|---|---|
| hlr_model | 0.741 | 0.1596 | 0.0103 |
| app_formula_baseline | 0.674 | 0.1799 | 0.0837 |

Schedule quality (scored against the generator's hidden true memory; target recall 90%):

| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) | reviews per 100 card-days |
|---|---|---|---|---|---|
| sm2_app | 0.875 | 0.224 | 0.097 | 1.0 | 592.0 |
| leitner_boxes | 0.707 | 0.630 | 0.212 | 3.0 | 41.1 |
| hlr_model | 0.883 | 0.134 | 0.058 | 1.2 | 129.1 |
| oracle_true_stability | 0.885 | 0.061 | 0.015 | 1.5 | 132.7 |

Only normal reviews (SM-2 interval >= 1 day):

| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) |
|---|---|---|---|---|
| sm2_app | 0.828 | 0.312 | 0.097 | 6.0 |
| leitner_boxes | 0.718 | 0.629 | 0.199 | 7.0 |
| hlr_model | 0.893 | 0.085 | 0.049 | 2.3 |

At EQUAL review workload (normal reviews, SM-2 interval >= 1 day) the model gains 0.99 recall points over SM-2 (95% 0.85 to 1.12). The larger gap reduction above mostly comes from shorter intervals (more reviews).

Without any history features the model's gap is 0.081 versus SM-2 0.097: it needs the student's review history to help.


Gate: `{"relative_gap_improvement_vs_sm2": 0.3987, "bootstrap_excludes_zero": true, "relative_improvement_ok": true, "no_group_much_worse": true, "worst_group_relative_improvement": 0.33012, "prob_model_calibrated": true, "passes_synthetic_gate": false, "claims": "scored against the SYNTHETIC generator's hidden memory process only", "equal_workload_gain_points_all": 9.61245, "equal_workload_ci_lo_all": 9.44816, "equal_workload_gain_points_normal": 0.99084, "equal_workload_ci_lo_normal": 0.8518, "worst_pattern_equal_workload_points": 8.16114, "equal_workload_ok": false, "rule": "must also gain >= 1 recall point at EQUAL review workload (all reviews and normal reviews), 95% interval above 0, no pattern worse than -0.5 points"}`

Notes: intervals are for a 90% recall target | the model sees only review history; the hidden true stability is used only to score | reviews with a 10-minute relearning interval after a lapse are included in 'all'; see the >=1-day block for normal reviews | EQUAL-WORKLOAD NOTE: the 'all reviews' equal-workload figure is dominated by the 10-minute relearning steps (workload = reviews per card-day, which tiny intervals swamp), so its large number must NOT be read as a real gain; the normal-review figure (sm2 interval >= 1 day) is the meaningful one
Artifact: `artifacts/revision_schedule/revision_schedule-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## exam_readiness

Rows: {'train': 18819, 'val': 1437, 'test': 1201}. Selected on validation: **gbm**. Features (28): days_to_exam, h_min7, h_min14, h_min30, h_min60, h_min30_all, h_tasks_created, h_coverage, h_open_est, h_open_n, h_rev30_n, h_rev30_rate, h_cards_n, h_quiz_n, h_quiz_mean, h_quiz_mean21, h_allquiz_n, h_allquiz_mean, h_typical_day_min, h_active28, h_min_share30, h_coverage__missing, h_rev30_rate__missing, h_quiz_mean__missing, h_quiz_mean21__missing, h_allquiz_mean__missing, h_typical_day_min__missing, h_min_share30__missing.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: constant_mean | 18.29 | 21.76 | 17.23 |
| baseline: past_quiz_average | 18.55 | 22.19 | 17.07 |
| baseline: app_rule_raw_percent | 23.00 | 28.78 | 19.08 |
| baseline: app_rule_rescaled_to_percent | 18.26 | 21.69 | 17.00 |
| model: ridge | 16.79 | 20.20 | 15.31 |
| model: gbm | 16.58 | 20.02 | 15.10 |

80% range from validation residuals: real coverage on test 0.802, mean width 54.7.
Overfitting check (selected model MAE): train 17.06, validation 17.12, test 16.58.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=181) 0.070; exam_focused (n=154) 0.212; improving (n=155) 0.129; inconsistent (n=129) 0.053; balanced (n=116) 0.095; overloaded (n=125) 0.110; fast_learning (n=116) 0.027; frequent_revision (n=120) 0.133; consistent (n=105) 0.130
- past_quizzes: 4+ past quizzes (n=1123) 0.110
- time_before_exam: 3 days before (n=583) 0.106; 7 days before (n=435) 0.101; 14 days before (n=183) 0.119
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=415) 0.075; school calendar A (holiday days 45-52, inside the training period) (n=358) 0.102; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=428) 0.136

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 17.0213, mae_clean 16.5787, mae_best_baseline 18.5487, mae_first_listed_baseline 18.2885
- history_features_missing: mae 18.4996, mae_clean 16.5787, mae_best_baseline 18.5487, mae_first_listed_baseline 18.2885

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [18.13802, 18.29313, 18.15057], "mean_mae_shuffled": 18.19391, "mae_constant_median_prediction": 18.20376, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_quiz_mean (0.120), h_allquiz_mean (0.113), h_min30 (0.071), h_allquiz_n (0.071), h_min_share30 (0.061), h_typical_day_min (0.059)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_improvement": 0.02677, "no_overfit_signal": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = exam percentage; shown to students only as an estimate with a range | rows for one exam at 3/7/14 days before share a label; bootstrap resamples whole students
Artifact: `artifacts/exam_readiness/exam_readiness-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## workload_capacity

Rows: {'train': 90000, 'val': 7000, 'test': 7000}. Selected on validation: **ridge**. Features (20): h_min1, h_min3, h_min7, h_min14, h_min28, h_week1, h_week2, h_week3, h_week4, h_active7, h_active14, h_active28, h_typical_day_min, h_cv_weeks, est_due7, n_due7, overdue_est, dow, h_typical_day_min__missing, h_cv_weeks__missing.

| method | test MAE | test RMSE | median abs error |
|---|---|---|---|
| baseline: last_week_total | 134.22 | 185.45 | 101.00 |
| baseline: v234_recency_weighted_4_weeks | 118.73 | 159.85 | 92.22 |
| baseline: four_week_average | 121.33 | 162.24 | 95.75 |
| model: ridge | 116.13 | 150.17 | 96.64 |
| model: gbm | 116.45 | 149.88 | 96.30 |

80% range from validation residuals: real coverage on test 0.785, mean width 365.5.
Overfitting check (selected model MAE): train 104.89, validation 116.76, test 116.13.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=805) 0.040; exam_focused (n=882) 0.061; balanced (n=791) 0.026; improving (n=679) 0.041; inconsistent (n=707) -0.068; consistent (n=735) -0.010; overloaded (n=763) 0.041; fast_learning (n=833) 0.031; frequent_revision (n=805) 0.007
- recent_activity: 8+ study days (n=5874) 0.060; 1-7 study days (n=915) -0.295; no study in 28 days (n=211) -27.957
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=2226) 0.031; school calendar A (holiday days 45-52, inside the training period) (n=2289) 0.018; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=2485) 0.018

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: mae 115.6045, mae_clean 116.1257, mae_best_baseline 118.7302, mae_first_listed_baseline 134.2216
- history_features_missing: mae 142.9380, mae_clean 116.1257, mae_best_baseline 118.7302, mae_first_listed_baseline 134.2216

Shuffled-label smoke test: {"mae_of_3_shuffled_label_models": [133.67952, 133.05751, 133.42791], "mean_mae_shuffled": 133.38831, "mae_constant_median_prediction": 132.32686, "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}

Main features: h_typical_day_min (22.121), h_min3 (14.414), h_typical_day_min__missing (14.074), h_cv_weeks__missing (14.074), h_min28 (12.273), h_min14 (11.550)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": false, "worst_group_relative_improvement": -27.95712, "no_overfit_signal": true, "passes_synthetic_gate": false, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: target = completed focus minutes in the next 7 days | rows are every 2nd day per student; bootstrap resamples whole students
Artifact: `artifacts/workload_capacity/workload_capacity-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## workload_overload

Rows: {'train': 49557, 'val': 4625, 'test': 4436}. Selected on validation: **gbm**. Features (19): est_due3, n_due3, est_due7, n_due7, overdue_est, n_overdue, load_ratio3, load_ratio7, h_min7, h_min28, h_active7, h_active28, h_typical_day_min, h_cv_weeks, h_week1, h_week2, dow, h_typical_day_min__missing, h_cv_weeks__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: base_rate | 0.500 | 0.2505 | 0.0273 |
| baseline: app_rule_flag_empirical_rates | 0.525 | 0.2455 | 0.0286 |
| baseline: app_rule_ratio_calibrated | 0.701 | 0.2192 | 0.0374 |
| model: logistic (raw) | 0.729 | 0.2099 | 0.0200 |
| model: gbm (raw) | 0.730 | 0.2096 | 0.0198 |
| **final (calibrated: True)** | **0.730** | **0.2118** | **0.0462** |

Threshold chosen on validation (0.36): precision 0.633, recall 0.769, F1 0.694; base rate 0.515.
Overfitting check (selected model AUC): train 0.754, validation 0.753, test 0.730.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- pattern: procrastinating (n=578) 0.051; exam_focused (n=482) 0.036; balanced (n=516) 0.043; improving (n=377) 0.028; inconsistent (n=448) 0.056; overloaded (n=663) 0.024; fast_learning (n=530) -0.009; frequent_revision (n=437) 0.035; consistent (n=405) 0.047
- recent_activity: 8+ study days (n=3926) 0.015; 1-7 study days (n=509) 0.180
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=1521) 0.051; school calendar A (holiday days 45-52, inside the training period) (n=1523) 0.044; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=1392) 0.007

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.2209, auc 0.7063, brier_clean 0.2118, brier_best_baseline 0.2192
- history_features_missing: brier 0.2178, auc 0.7076, brier_clean 0.2118, brier_best_baseline 0.2192

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.4565, 0.53552, 0.49533, 0.6534, 0.5828], "mean_auc": 0.54471, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: load_ratio3 (0.163), h_active7 (0.136), h_min7 (0.112), est_due3 (0.086), n_overdue (0.084), n_due3 (0.074)


Gate: `{"relative_improvement_ok": true, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": -0.00939, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": true, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students"}`

Notes: only days with at least one task due in the next 3 days | label uses the true minutes a task needed (hidden in real life); it is known only in the synthetic data
Artifact: `artifacts/workload_overload/workload_overload-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## recommendation_ranking

Rows: {'train': 187387, 'val': 20719, 'test': 19581}. Selected on validation: **gbm**. Features (30): rule_priority, confidence, tier, list_size, hour, n_overdue, n_cards_due, idle_days, days_to_exam, h_n_shown, h_rate_student, h_n_kind, h_rate_kind, h_rate_kind14, h_mean_accept_hour, h_hour_gap, kind_0, kind_1, kind_2, kind_3, kind_4, kind_5, kind_6, kind_7, kind_8, kind_9, days_to_exam__missing, h_rate_kind14__missing, h_mean_accept_hour__missing, h_hour_gap__missing.

| method | test AUC | test Brier | test ECE |
|---|---|---|---|
| baseline: overall_rate | 0.500 | 0.2001 | 0.0082 |
| baseline: kind_popularity | 0.580 | 0.1961 | 0.0011 |
| baseline: student_history_rate | 0.563 | 0.1994 | 0.0249 |
| baseline: student_x_kind_history | 0.667 | 0.1859 | 0.0264 |
| model: logistic (raw) | 0.680 | 0.1829 | 0.0128 |
| model: gbm (raw) | 0.683 | 0.1823 | 0.0088 |
| **final (calibrated: True)** | **0.683** | **0.1823** | **0.0103** |

Threshold chosen on validation (0.25): precision 0.378, recall 0.701, F1 0.491; base rate 0.276.
Overfitting check (selected model AUC): train 0.660, validation 0.678, test 0.683.

Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):

- kind: focus (n=1853) 0.037; subject_gap (n=899) 0.025; plan_today (n=3184) 0.024; first_task (n=3155) 0.007; overdue (n=3170) 0.001; cards_due (n=3065) 0.022; due_soon (n=1893) 0.014; exam_prep (n=955) 0.051; difficult_cards (n=1221) 0.038; comeback (n=186) 0.022
- history_size: 15+ past (n=19581) 0.019
- pattern: exam_focused (n=2568) 0.023; frequent_revision (n=2214) 0.025; consistent (n=2331) 0.021; overloaded (n=2210) 0.018; balanced (n=2201) 0.007; procrastinating (n=2087) 0.016; improving (n=1922) 0.015; fast_learning (n=2411) 0.017; inconsistent (n=1637) 0.032
- school_calendar_cohort: school calendar B (holiday days 70-77, inside the training period) (n=6368) 0.018; school calendar C (holiday days 102-109, inside the TEST period: distribution shift) (n=6386) 0.019; school calendar A (holiday days 45-52, inside the training period) (n=6827) 0.020

Robustness (selected model on the test set with damaged inputs):

- 30pct_cells_missing: brier 0.1882, auc 0.6481, brier_clean 0.1823, brier_best_baseline 0.1859
- history_features_missing: brier 0.1948, auc 0.6051, brier_clean 0.1823, brier_best_baseline 0.1859

Shuffled-label smoke test: {"auc_of_5_shuffled_label_models": [0.50493, 0.52576, 0.44179, 0.44623, 0.52146], "mean_auc": 0.48803, "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}

Main features: h_rate_kind (0.206), rule_priority (0.141), list_size (0.091), h_rate_student (0.087), h_n_kind (0.072), hour (0.071)

Ranking on lists the student saw (test):

| order | NDCG@3 | precision of top item |
|---|---|---|
| model | 0.731 | 0.440 |
| app_rule_priority | 0.686 | 0.389 |
| kind_popularity | 0.659 | 0.381 |
| student_x_kind_history | 0.716 | 0.430 |
| random_order | 0.567 | 0.285 |

Model minus the app's rule order: NDCG@3 0.0448 (95% 0.0336 to 0.0570).

Gate: `{"relative_improvement_ok": false, "bootstrap_excludes_zero": true, "no_group_much_worse": true, "worst_group_relative_brier": 0.00087, "calibration_ok": true, "auc_not_worse": true, "passes_synthetic_gate": false, "claims": "beats its baseline on SYNTHETIC test data only; says nothing about real students", "ranking_beats_app_rule": true}`

Notes: label = tapped (feedback), not 'helped' | ranking is evaluated on the lists of suggestions the student saw on one day | the shown POSITION is not a feature: in production the ranker decides the position | LIMITATION: logged taps are biased by the order the old engine used (top items get tapped more). Offline NDCG on logged data therefore flatters orders similar to the old one and cannot prove that a new order increases real usefulness; an A/B test with consent is required before any claim
Artifact: `artifacts/recommendation_ranking/recommendation_ranking-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## study_window

Test: 930 students, 1833 (student, cut-off) rows; tuned settings: None-day half-life, prior strength 30 min.

| method | mean capture | median capture |
|---|---|---|
| default | 0.269 | 0.256 |
| rule | 0.450 | 0.437 |
| model | 0.450 | 0.437 |
| oracle | 0.607 | 0.571 |

Model minus v234 rule: -0.0002 (95% interval -0.0010 to 0.0004). **The model does not beat the existing rule, so the gate fails and the app should keep the rule.**


Gate: `{"relative_improvement_vs_rule": -0.0004, "relative_improvement_ok": false, "bootstrap_excludes_zero": false, "no_group_much_worse": true, "worst_pattern_difference": -0.00415, "passes_synthetic_gate": false, "claims": "synthetic data only; habits in the generator (two preferred times, school blocks, drift, irregular starts) are my assumptions, real students may differ"}`

Notes: capture = share of the student's completed focus minutes in the next 14 days that fall inside the suggested 3-hour window | no window is shown without >= 8 completed sessions in 60 days | the oracle chooses the window after seeing the future, so it is an upper bound, not a method
Artifact: `artifacts/study_window/study_window-0.2.0+cf78b22c.json` (status candidate_not_deployed).

## Limitations that apply to every result

1. The data is synthetic. Gains show recovery of rules written into the generator; real students may behave differently, and real gains may be smaller or absent.
2. Some baselines (e.g. the exam rule) were not designed for this generator, which inflates gains; the duration, capacity and study-window results (small gains or none) are probably the most realistic.
3. Offline ranking on logged taps is biased by the old order; only a consented A/B test can show real usefulness.
4. Only NumPy was available: models are ridge, logistic, gradient-boosted trees (own implementation, unit-tested), half-life regression and a shrunk histogram. No scikit-learn, LightGBM or neural network was run.
5. The test set is small for some tasks (exam readiness ~1,300 rows; study window ~1,000 students); intervals show the uncertainty.
