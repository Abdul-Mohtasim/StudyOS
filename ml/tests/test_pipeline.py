"""Pipeline tests: reproducibility, validation, business rules, isolation, and above all LEAKAGE: every feature builder is run on the data twice, the second time with ALL events from day 60
onward scrambled, and the features of every row for a day before 60 must be identical. If any feature peeked at the future, this test fails."""
from studyos_ml.core import *
from studyos_ml.generator import *
from studyos_ml.validate import validate
from studyos_ml.pipeline import make_data
from studyos_ml.features import *

R = []
def check(name, cond, detail=""):
    R.append((name, bool(cond)))
    if not cond: print("FAIL", name, detail)

def _set(df, mask, col, vals): df.loc[mask, col] = np.asarray(vals).astype(df[col].dtype)
def perturb_future(src, dst, cut=60, seed=3):
    rng = np.random.default_rng(seed); os.makedirs(dst, exist_ok=True); T = {}; changed = {}
    for f in os.listdir(src):
        if f.endswith(".npz") and not f.startswith("_"):
            z = np.load(os.path.join(src, f)); T[f[:-4]] = pd.DataFrame({c: z[c] for c in z.files})
    # Scramble ONLY what could not have been known before day `cut`: a task's on-time flag is known on its due day; its real duration on the day it was completed.
    t = T["tasks"]; m = (t.due_day.fillna(-1) >= cut).values; n = int(m.sum()); _set(t, m, "on_time", np.where(t.on_time[m].isna(), np.nan, rng.integers(0, 2, n)))
    m2 = (t.complete_day.fillna(-1) >= cut).values; n2 = int(m2.sum()); _set(t, m2, "true_min", rng.integers(5, 300, n2)); _set(t, m2, "complete_day", rng.integers(cut, 119, n2)); changed["tasks"] = n + n2
    s = T["sessions"]; m = (s.day >= cut).values; n = int(m.sum()); _set(s, m, "minutes", rng.integers(1, 120, n)); _set(s, m, "status", rng.integers(0, 3, n)); _set(s, m, "start_hour", rng.uniform(5, 23, n)); changed["sessions"] = n
    r = T["reviews"]; m = (r.day >= cut).values; n = int(m.sum()); _set(r, m, "success", rng.integers(0, 2, n)); _set(r, m, "grade", rng.integers(0, 4, n)); _set(r, m, "hid_S_before", rng.uniform(.1, 50, n)); changed["reviews"] = n
    g = T["grades"]; m = (g.day >= cut).values; n = int(m.sum()); _set(g, m, "pct", rng.uniform(0, 100, n)); changed["grades"] = n
    i = T["impressions"]; m = (i.day >= cut).values; n = int(m.sum()); _set(i, m, "accepted", rng.integers(0, 2, n)); changed["impressions"] = n
    for k, v in T.items(): np.savez_compressed(os.path.join(dst, k + ".npz"), **{c: v[c].values for c in v.columns})
    for extra in ("_extra.npz", "manifest.json"):
        with open(os.path.join(src, extra), "rb") as a_, open(os.path.join(dst, extra), "wb") as b_: b_.write(a_.read())
    return changed

def feature_leak_test(src, dst, cut=60):
    changed = perturb_future(src, dst, cut); res = {}
    spec = {"duration": (build_duration, DUR_FEATS, ["student", "day", "log_est", "priority", "offset"]), "completion": (build_completion, COMP_FEATS, ["student", "day", "log_est", "priority", "offset"]),
            "retention": (build_retention, RET_FEATS, ["student", "card", "day", "step"]), "exam": (build_exam, EXAM_FEATS + ["rule_readiness"], ["student", "subject", "day", "days_to_exam"]),
            "workload": (build_workload, CAP_FEATS + OVL_FEATS, ["student", "day"]), "ranking": (build_rank, RANK_FEATS, ["student", "day", "kind", "list_id"])}
    for name, (fn, feats, keys) in spec.items():
        a = fn(load_context(src)); b = fn(load_context(dst)); a = a[a.day < cut].copy(); b = b[b.day < cut].copy()
        for d in (a, b): d["_rk"] = d.groupby(keys).cumcount()
        mg = a.merge(b, on=keys + ["_rk"], suffixes=("_a", "_b")); feats = list(dict.fromkeys(feats)); bad = []
        for c in feats:
            if c + "_a" not in mg: continue
            x = mg[c + "_a"].values.astype(float); y = mg[c + "_b"].values.astype(float); same = (np.isnan(x) & np.isnan(y)) | np.isclose(x, y, rtol=1e-4, atol=1e-4, equal_nan=True)
            if not same.all(): bad.append((c, int((~same).sum())))
        late_a = fn(load_context(src)); late_b = fn(load_context(dst)); late_a = late_a[late_a.day >= cut + 10].copy(); late_b = late_b[late_b.day >= cut + 10].copy()
        for d_ in (late_a, late_b): d_["_rk"] = d_.groupby(keys).cumcount()
        mg2 = late_a.merge(late_b, on=keys + ["_rk"], suffixes=("_a", "_b")); moved = np.zeros(len(mg2), bool)
        for c in feats:
            if c + "_a" in mg2:
                x = mg2[c + "_a"].values.astype(float); y_ = mg2[c + "_b"].values.astype(float); moved |= ~((np.isnan(x) & np.isnan(y_)) | np.isclose(x, y_, rtol=1e-4, atol=1e-4, equal_nan=True))
        res[name] = {"rows_compared_before_cut": int(len(mg)), "features_checked": len(feats), "features_that_changed_before_cut": bad, "rows_compared_after_cut": int(len(mg2)), "share_of_later_rows_whose_features_changed": float(moved.mean()) if len(mg2) else float("nan")}
    return res, changed

def run(workdir):
    base = os.path.join(workdir, "pipeline_test"); a = os.path.join(base, "a"); b = os.path.join(base, "b"); c = os.path.join(base, "c"); d = os.path.join(base, "perturbed")
    m1 = make_data(a, N=400, seed=5, chunk=200); m2 = make_data(b, N=400, seed=5, chunk=200); m3 = make_data(c, N=400, seed=6, chunk=200)
    check("generator is reproducible (same seed -> same dataset hash)", m1["clean_hash"] == m2["clean_hash"] and m1["raw_hash"] == m2["raw_hash"], (m1["clean_hash"], m2["clean_hash"]))
    check("a different seed gives different data", m1["clean_hash"] != m3["clean_hash"])
    v = m1["validation"]
    check("validator removed the injected duplicates and impossible minutes", v["sessions_duplicates"] > 0 and v["sessions_invalid_minutes_or_time"] > 0 and v["injected_rows_still_present_after_cleaning"] == 0, v)
    check("no invalid tasks, reviews or grades", v["tasks_invalid"] == 0 and v["reviews_invalid"] == 0 and v["grades_invalid"] == 0, v)
    check("every student is fictional and flagged synthetic; no real-id shape", v["ids_fictional_only"] and v["all_students_flagged_synthetic"] and v["no_real_id_shape"] and m1["label"].startswith("SYNTHETIC"))
    T = load_tables(a); sp = np.load(os.path.join(a, "_extra.npz"))["split"]
    s_ = T["sessions"]; r_ = T["reviews"]
    check("business rules hold in the clean data (sessions 1-180 min, ease 1.3-5, interval <= 3650, grades 0-3)", s_.minutes.between(1, 180).all() and r_.ease.between(1.3, 5.0).all() and (r_.sched_interval <= 3650).all() and r_.grade.isin([0, 1, 2, 3]).all() and T["tasks"].true_min.between(1, 1440).all())
    check("no study session is dated outside the 120 days", s_.day.between(0, 119).all() and T["tasks"].created_day.between(0, 119).all())
    check("cards, reviews and tasks all belong to existing students", r_.student.between(0, 399).all() and T["tasks"].student.between(0, 399).all() and T["cards"].student.between(0, 399).all())
    ids = np.arange(5); check("fictional id format", all(sid(i).startswith("SYN-") and len(sid(i)) == 10 for i in ids))
    check("missing fields really exist (edge cases)", T["tasks"].est_min.isna().mean() > 0.02 and T["tasks"].due_day.isna().mean() > 0.05)
    check("pattern switching exists (patterns are changeable, not permanent labels)", (T["students"].switch_day >= 0).mean() > 0.15)
    check("all 9 patterns occur", len(np.unique(T["students"].pattern_start)) == 9)
    check("a card's reviews are in time order", bool(r_.sort_values(["card", "step"]).groupby("card").day.apply(lambda x: (np.diff(x.values) >= 0).all()).all()))

    # ---- v0.2 realism checks (the generator really contains the messy behaviour it claims to)
    z = np.load(os.path.join(a, "_extra.npz")); coh = z["cohort"]; st = T["students"]; ss = T["sessions"]; N = len(st); dow = (ss.day.values + 2) % 7
    j = st.hid_join.values[ss.student.values]; ch = st.hid_churn.values[ss.student.values]
    check("no session before a student joined or after they dropped out", int(((ss.day.values < j) | (ss.day.values >= ch)).sum()) == 0)
    busy = st.hid_busy.values[ss.student.values] == 1; blk = busy & (dow < 5) & (ss.start_hour.values >= 8) & (ss.start_hour.values < 15.5)
    check("students with a school block do not start weekday sessions inside it (the only tolerated cases are hours that were 7.996-7.999 and round to exactly 8.0)", bool((ss.start_hour.values[blk] <= 8.0).all()), (int(blk.sum()), float(ss.start_hour.values[blk].max()) if blk.any() else None))
    check("diverse habits exist: two preferred times, drifting habit, irregular starts", 0.25 < st.hid_bimodal.mean() < 0.45 and (st.hid_drift.abs() > 1).mean() > 0.1 and (st.hid_flat > .2).mean() > 0.15)
    check("late joiners and drop-outs exist", (st.hid_join > 0).mean() > 0.3 and 0.03 < (st.hid_churn < 999).mean() < 0.15)
    check("no pile-up of session starts at the end of the day (hours are reflected, not clipped)", float((ss.start_hour.values >= 23.4).mean()) < 0.03, float((ss.start_hour.values >= 23.4).mean()))
    act = np.zeros((N, 120)); c_ = ss[ss.status == 0]; np.add.at(act, (c_.student.values, c_.day.values), 1); dips = []
    for k, (lo, hi) in enumerate([(45, 52), (70, 77), (102, 109)]):
        m = coh == k; inside = (act[m][:, lo:hi + 1] > 0).mean(); outside = (act[m][:, [d for d in range(120) if not lo <= d <= hi]] > 0).mean(); dips.append(inside / outside)
    check("school holidays cut activity for that calendar's cohort (distribution shift exists)", max(dips) < 0.8, dips)
    tk = T["tasks"]; ontime = tk[tk.on_time == 1]
    check("an on-time task is a finished task whose LOGGED completion day is on or before the due day", bool((ontime.done == 1).all() and (ontime.complete_day <= ontime.due_day).all()))
    check("data are noisier: missing estimates ~10%, missing session subjects ~8%", 0.07 < tk.est_min.isna().mean() < 0.14 and 0.05 < (ss.subject < 0).mean() < 0.12)
    check("ordinary cards have per-card forgetting shapes (power-law mix) available to the scorer", all(bool(np.isclose(T["reviews"].hid_cc.values, v, atol=1e-3).any()) for v in (1.2, 2.0, 4.0)))
    # LEAKAGE
    res, changed = feature_leak_test(a, d, 60)
    for name, r in res.items():
        check(f"LEAK TEST {name}: features of rows before day 60 are identical after scrambling every later event", r["rows_compared_before_cut"] > 100 and not r["features_that_changed_before_cut"], r)
        check(f"LEAK TEST {name}: NOT VACUOUS - the same scramble does change the features of rows after day 70 (so the test can detect dependence)", r["share_of_later_rows_whose_features_changed"] > 0.02, r)
    check("the scramble changed many later records", all(v > 100 for v in changed.values()), changed)
    bad = [n for n, ok in R if not ok]; print(f"PIPELINE TESTS: {len(R) - len(bad)} pass, {len(bad)} fail", bad); print("per builder:", {k: (v["rows_compared_before_cut"], v["features_that_changed_before_cut"], round(v["share_of_later_rows_whose_features_changed"], 3)) for k, v in res.items()}); return len(bad)
