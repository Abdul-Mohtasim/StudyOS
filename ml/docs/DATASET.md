# Synthetic student dataset v0.2.0 (more realistic than v0.1)

**Label: SYNTHETIC - fictional students - NOT real data.** Every student, task, card and score is invented by `studyos_ml/generator.py`. Ids look like `SYN-000123`, every row is flagged `synthetic = 1`, and no code in this package can read or write the StudyOS database. Data lives only in files.

## Reproducibility
Seed `20260702`, 5,000 students, 120 days from 2026-07-01 (fictional), built in chunks of 500. Dataset hash `cf78b22c217d45e4` (raw `368838ace342c3da`); `python -m studyos_ml make-data <folder> --n 5000` rebuilds it (the v0.2 seed is 20260702 in the experiments; v0.1 used 20260701). The pipeline test rebuilds small datasets twice and checks identical hashes.
Split: students 60/20/20 (seed 7: 3,000 / 1,000 / 1,000); train days < 80, validation 80-99, test >= 100.

## What v0.2 changed and why
| problem in v0.1 | v0.2 |
|---|---|
| one smooth productive hour per student: made the study-window task trivially easy for any histogram | two preferred times for 36% of students; weekday school block for 55%; habit that shifts over 1 hour during the term for 20%; 33% start over 20% of sessions whenever free; weekend shifts; the hour a student is productive is not the hour they start; hours reflect at the edges of the day |
| every student active the whole term | 41% join late, 7.8% drop out, 2-5 day illness/travel gaps, three school calendars with a holiday week (one inside the test period) |
| strong, tidy links (grades, completion, acceptance) | smaller effects and much more unexplained noise; per-student reaction strengths and noise levels; unobserved difficulty per student and subject |
| exponential forgetting for every card (the model's own assumption) | per-card power-law mixture; scored against that truth |
| complete labels | tasks ticked off 1-2 days late (20% of finished tasks); missing estimates 10%; missing subjects 8% (tasks and sessions); estimate-to-real minutes relation is sub-linear with a heavy tail |

## Tables (2,673,558 rows after cleaning)
students 5,000 | sessions 698,699 | tasks 412,447 | cards 116,865 | reviews 712,431 | grades 174,634 | exams 20,076 | impressions 515,873 | planner 17,533. Columns starting `hid_` are hidden ground truth used only for scoring or for grouping results (never model inputs).

## Summary statistics (measured)
v0.1: `{"sessions_per_student": 167.4, "session_completed_share": 0.706, "median_min_active_day": 56.0, "tasks_per_student": 102.0, "task_done_share": 0.857, "on_time_share_with_due_date": 0.546, "median_true_over_estimate": 1.2, "reviews_per_card": 7.0, "review_success": 0.711, "grade_mean_pct": 58.3, "impression_accept_rate": 0.341, "missing_est_min_share": 0.05, "missing_due_share": 0.15, "pattern_switch_share": 0.296}`
v0.2: `{"sessions_per_student": 139.7, "session_completed_share": 0.659, "median_min_active_day": 57.0, "tasks_per_student": 82.5, "task_done_share": 0.855, "on_time_share_with_due_date": 0.474, "median_true_over_estimate": 1.05, "reviews_per_card": 6.1, "review_success": 0.72, "grade_mean_pct": 49.7, "impression_accept_rate": 0.284, "missing_est_min_share": 0.099, "missing_due_share": 0.15, "missing_subject_share_tasks": 0.08, "missing_subject_share_sessions": 0.08, "pattern_switch_share": 0.306, "late_joiner_share": 0.409, "dropout_share": 0.078, "two_preferred_times_share": 0.357, "school_block_share": 0.552, "drifting_habit_share": 0.202, "irregular_start_share": 0.327}`

## Validation
Sessions: 344 invalid and 698 duplicated rows (injected on purpose) removed, 0 remain. Tasks / reviews / grades invalid: 0 / 0 / 0. Business rules: session 1-180 min, task minutes 1-1440, ease 1.3-5, interval <= 3650, grade 0-3.

## Limits
Still my assumptions. Any model result here shows recovery of this generator; v0.2 simply makes that recovery harder and less flattering. 100-student sample: `data/sample/*.csv.gz`.
