"""Validation of generated records against the real StudyOS business rules (the same limits as backend/src/models and routes):
focus session 1-180 minutes; task minutes 1-1440; flashcard ease 1.3-5, interval 0-3650, grade 0-3; grade score 0..100000 with maxScore > 0 and
score <= 10 x maxScore; dates are real calendar days; priorities and statuses are from the allowed sets. Also: fictional ids only, duplicates removed."""
from studyos_ml.core import *
from studyos_ml.generator import sid

def validate(tabs, N):
    rep = {}; clean = dict(tabs)
    s = tabs["sessions"]; before = len(s)
    ok = (s.minutes >= 1) & (s.minutes <= 180) & (s.start_hour >= 0) & (s.start_hour < 24) & (s.day >= 0) & s.status.isin([0, 1, 2])
    rep["sessions_invalid_minutes_or_time"] = int((~ok).sum()); s = s[ok]
    key = ["student", "day", "start_hour", "minutes", "subject"]; dup = s.duplicated(subset=key, keep="first"); rep["sessions_duplicates"] = int(dup.sum()); s = s[~dup]
    if "injected" in s: rep["injected_rows_still_present_after_cleaning"] = int(s["injected"].sum()); s = s.drop(columns="injected")
    clean["sessions"] = s.reset_index(drop=True); rep["sessions_kept"] = f"{len(s)} of {before}"
    t = tabs["tasks"]; bad = ((t.true_min < 1) | (t.true_min > 1440) | (t.est_min.notna() & ((t.est_min < 1) | (t.est_min > 1440))) | (t.due_day.notna() & (t.due_day < t.created_day)) | (t.complete_day.notna() & (t.complete_day < t.created_day)) | ~t.priority.isin([0, 1, 2]))
    rep["tasks_invalid"] = int(bad.sum()); clean["tasks"] = t[~bad].reset_index(drop=True)
    r = tabs["reviews"]; bad = ((r.ease < 1.3) | (r.ease > 5.0) | (r.sched_interval < 0) | (r.sched_interval > 3650) | ~r.grade.isin([0, 1, 2, 3]) | (r.reps < 0) | (r.lapses < 0)); rep["reviews_invalid"] = int(bad.sum()); clean["reviews"] = r[~bad].reset_index(drop=True)
    g = tabs["grades"]; bad = ((g.score < 0) | (g.score > 100000) | (g.max_score <= 0) | (g.score > g.max_score * 10) | (g.day < 0)); rep["grades_invalid"] = int(bad.sum()); clean["grades"] = g[~bad].reset_index(drop=True)
    st = tabs["students"]; ids = [sid(i) for i in st.student.values[:1000]]
    rep["ids_fictional_only"] = bool(all(i.startswith("SYN-") and len(i) == 10 for i in ids)); rep["all_students_flagged_synthetic"] = bool((st.synthetic == 1).all()); rep["student_count"] = int(len(st))
    rep["no_real_id_shape"] = bool(not any(len(i) == 24 and all(c in "0123456789abcdef" for c in i) for i in ids))
    for k, v in clean.items():
        if "student" in v.columns: assert v.student.between(0, N - 1).all(), f"{k}: student index out of range"
    return clean, rep
