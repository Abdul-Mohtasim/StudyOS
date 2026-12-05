"""Feature engineering. VERSIONED (FEATURE_VERSION): any change to a definition bumps the version.
Rule for every feature: it may only use events from STRICTLY BEFORE the query day (past_stat / past_window / cumgrid at q), and a label is only used
for training once it is known (resolve_day). Columns starting with 'h_' are history features (they need earlier records; missing = cold start)."""
from studyos_ml.core import *
from studyos_ml.generator import PATTERNS, KINDS

FEATURE_VERSION = "f1"
def load_context(folder):
    T = LazyTables(folder)
    with np.load(os.path.join(folder, "_extra.npz")) as z: ex = {k: z[k] for k in z.files}
    with open(os.path.join(folder, "manifest.json")) as f: man = json.load(f)
    z = ex
    return {"T": T, "split": z["split"], "pa": z["daily_pattern"], "cohort": z["cohort"], "N": len(T["students"]), "D": 120, "manifest": man, "cache": {}}
def pattern_at(ctx, student, day): return ctx["pa"][np.asarray(student).astype(int), np.clip(np.asarray(day).astype(int), 0, ctx["D"] - 1)]
def pattern_names(ctx, student, day): return np.array(PATTERNS)[pattern_at(ctx, student, day)]
def _dm(ctx):
    if "dm" not in ctx["cache"]:
        s = ctx["T"]["sessions"]; c = s[s.status == 0]; g = np.zeros((ctx["N"], ctx["D"]), np.float32); np.add.at(g, (c.student.values, c.day.values), c.minutes.values.astype(np.float32))
        ctx["cache"]["dm"] = g; ctx["cache"]["cum_dm"] = cumgrid(g); ctx["cache"]["cum_act"] = cumgrid((g > 0).astype(np.float32))
    return ctx["cache"]["dm"]
def cum_minutes(ctx): _dm(ctx); return ctx["cache"]["cum_dm"]
def cum_active(ctx): _dm(ctx); return ctx["cache"]["cum_act"]
def _hist_bin(n): return np.where(n == 0, "0 past", np.where(n < 5, "1-4 past", np.where(n < 15, "5-14 past", "15+ past")))
def _safe_mean(n, s): return np.where(n > 0, s / np.maximum(n, 1), np.nan)

def activity_features(ctx, s, q, pre="h_"):
    """Study volume of the student in the days before q (never including q)."""
    cm, ca = cum_minutes(ctx), cum_active(ctx); si = (s.astype(int),)
    return {pre + "min7": grid_window(cm, si, q, 7), pre + "min28": grid_window(cm, si, q, 28), pre + "active7": grid_window(ca, si, q, 7), pre + "active28": grid_window(ca, si, q, 28)}

def _finish(df, ctx, s, q, n_hist):
    for k, v in activity_features(ctx, s, q).items(): df[k] = v
    df["pattern"] = pattern_names(ctx, s, q); df["hist"] = _hist_bin(n_hist)
    for c in df.columns:
        if df[c].dtype == np.float64 and c not in ("student",): df[c] = df[c].astype(np.float32)
    ctx["T"].clear(); ctx["cache"].clear(); return df

def build_duration(ctx):
    t = ctx["T"]["tasks"]; g = ctx["T"]["grades"]; m = t[(t.measured == 1) & (t.done == 1) & (t.archived == 0)]
    est_a = m.est_min.fillna(25).values.astype(float); lr_a = np.log(m.true_min.values / est_a); sub_a = (m.subject.values + 1).astype(np.int64); s_a = m.student.values.astype(np.int64); key_a = s_a * 8 + sub_a
    cr_a = m.created_day.values.astype(float); cd_a = m.complete_day.values.astype(float); kp = keep_rows(ctx, s_a, cr_a, cd_a)
    s = s_a[kp]; q = cr_a[kp]; key = key_a[kp]; est = est_a[kp]
    n_s, s_s = past_stat(s, q, s_a, cd_a, lr_a); n2, s2 = past_stat(s, q, s_a, cd_a, lr_a ** 2); n_k, s_k = past_stat(key, q, key_a, cd_a, lr_a)
    gn, gs = past_stat(s, q, g.student.values, g.day.values, g.pct.values)
    df = pd.DataFrame({"student": s, "day": q, "resolve_day": cd_a[kp], "y": m.true_min.values.astype(float)[kp], "est": est, "log_est": np.log(est), "est_missing": m.est_min.isna().values[kp].astype(float), "priority": m.priority.values[kp].astype(float),
                       "offset": (m.due_day - m.created_day).values[kp], "dow": (q + 2) % 7, "h_n_past": n_s, "h_mean_logratio": _safe_mean(n_s, s_s), "h_std_logratio": np.where(n_s >= 3, np.sqrt(np.maximum(s2 / np.maximum(n_s, 1) - (s_s / np.maximum(n_s, 1)) ** 2, 0)), np.nan),
                       "h_n_subject": n_k, "h_mean_logratio_subject": _safe_mean(n_k, s_k), "h_grade_mean": _safe_mean(gn, gs), "h_n_grades": gn})
    return _finish(df, ctx, s, q, n_s)
DUR_FEATS = ["log_est", "est_missing", "priority", "offset", "dow", "h_n_past", "h_mean_logratio", "h_std_logratio", "h_n_subject", "h_mean_logratio_subject", "h_grade_mean", "h_n_grades", "h_min7", "h_min28", "h_active7", "h_active28"]

def _task_state_grids(ctx):
    """Tasks with a due date, as arrays used by the incremental 'known workload' builder."""
    t = ctx["T"]["tasks"]; t = t[(t.due_day.notna()) & (t.archived == 0)]
    return {"s": t.student.values.astype(np.int64), "cr": t.created_day.values.astype(int), "due": t.due_day.values.astype(int), "cd": t.complete_day.values, "est": t.est_min.fillna(25).values.astype(float), "tm": t.true_min.values.astype(float)}
def known_workload(ctx, qs, qd, windows):
    """For each query (student qs, day qd) and each window (lo_abs, hi_abs) of ABSOLUTE due days (arrays aligned with the queries): the minutes and number of tasks
    that were CREATED BEFORE qd, were NOT completed before qd, and are due in [lo_abs, hi_abs]. Also returns the TRUE minutes of those tasks (used for labels only).
    Built day by day: a task enters the grid on the day after it was created and leaves the day after it was completed, so no future information is used."""
    A = _task_state_grids(ctx); N, D = ctx["N"], ctx["D"]; W = D + 40
    Gest = np.zeros((N, W)); Gcnt = np.zeros((N, W)); Gtrue = np.zeros((N, W)); qs = np.asarray(qs, np.int64); qd = np.asarray(qd).astype(int)
    byc = pd.Series(np.arange(len(A["s"]))).groupby(A["cr"]).apply(lambda x: x.values).to_dict()
    cdone = np.where(np.isfinite(A["cd"]), A["cd"], -1).astype(int); bycd = pd.Series(np.arange(len(A["s"]))).groupby(cdone).apply(lambda x: x.values).to_dict()
    out = {f"{k}_{i}": np.zeros(len(qs)) for i in range(len(windows)) for k in ("est", "cnt", "true")}
    order = np.argsort(qd, kind="stable"); qd_sorted = qd[order]
    def put(ix, sign):
        col = np.minimum(A["due"][ix], W - 1); np.add.at(Gest, (A["s"][ix], col), sign * A["est"][ix]); np.add.at(Gcnt, (A["s"][ix], col), sign); np.add.at(Gtrue, (A["s"][ix], col), sign * A["tm"][ix])
    for d in range(D):
        if d >= 1:
            ix = byc.get(d - 1, [])
            if len(ix): put(ix, 1.0)
            ix = bycd.get(d - 1, [])
            if len(ix): put(ix, -1.0)
        lo_i, hi_i = np.searchsorted(qd_sorted, d, "left"), np.searchsorted(qd_sorted, d, "right")
        if hi_i == lo_i: continue
        rows = order[lo_i:hi_i]; s = qs[rows]; cums = {"est": np.cumsum(Gest, 1), "cnt": np.cumsum(Gcnt, 1), "true": np.cumsum(Gtrue, 1)}
        for i, (lo, hi) in enumerate(windows):
            lo_r = np.asarray(lo)[rows].astype(int); hi_r = np.asarray(hi)[rows].astype(int)
            for k, C in cums.items():
                up = np.where(hi_r >= 0, C[s, np.clip(hi_r, 0, W - 1)], 0.0); dn = np.where(lo_r >= 1, C[s, np.clip(lo_r - 1, 0, W - 1)], 0.0); out[f"{k}_{i}"][rows] = np.maximum(up - dn, 0.0) if hi_r.size else 0
    return out

def _round_known(x): return np.maximum(x, 0.0)

def build_completion(ctx):
    t = ctx["T"]["tasks"]; t = t[(t.due_day.notna()) & (t.archived == 0)]
    s_a = t.student.values.astype(np.int64); cr_a = t.created_day.values.astype(float); due_a = t.due_day.values.astype(float); ot_a = t.on_time.values.astype(float); est_a = t.est_min.fillna(25).values.astype(float); key_a = s_a * 8 + (t.subject.values + 1).astype(np.int64)
    kp = keep_rows(ctx, s_a, cr_a, due_a); s = s_a[kp]; q = cr_a[kp]; due = due_a[kp]; est = est_a[kp]; key = key_a[kp]; due_i = due.astype(int); qi = q.astype(int)
    wk = known_workload(ctx, s, q, [(due_i, due_i + 3), (qi, qi + 2), (np.zeros(len(q), int), qi - 1)])     # w0: due within 3 days after THIS task's due day; w1: due in the next 3 days; w2: already overdue and still open
    n_r, s_r = past_stat(s, q, s_a, due_a, ot_a); k_r, ks_r = past_stat(key, q, key_a, due_a, ot_a); w_n, w_s = past_window(s, q, s_a, due_a, ot_a, 28); inflow, _ = past_window(s, q, s_a, cr_a, est_a, 7)
    df = pd.DataFrame({"student": s, "day": q, "resolve_day": due, "y": ot_a[kp], "log_est": np.log(est), "est_missing": t.est_min.isna().values[kp].astype(float), "priority": t.priority.values[kp].astype(float), "offset": due - q, "dow": (q + 2) % 7, "log_offset": np.log1p(due - q),
                       "load_at_due_est": wk["est_0"] + est, "load_next3_est": wk["est_1"], "n_due_next3": wk["cnt_1"], "overdue_open_est": wk["est_2"], "tasks_created_7d": inflow, "h_n_resolved": n_r, "h_rate": (s_r + 2 * .55) / (n_r + 2),
                       "h_rate28": np.where(w_n >= 3, w_s / np.maximum(w_n, 1), np.nan), "h_n_subject": k_r, "h_rate_subject": np.where(k_r >= 3, ks_r / np.maximum(k_r, 1), np.nan)})
    for k, v in activity_features(ctx, s, q).items(): df[k] = v
    cap = np.where(df.h_active28 > 0, df.h_min28 / np.maximum(df.h_active28, 1), np.nan); df["h_typical_day_min"] = cap
    df["load_ratio"] = df.load_at_due_est / np.maximum(3 * np.nan_to_num(cap, nan=60.0), 30.0); df["load_ratio_next3"] = df.load_next3_est / np.maximum(3 * np.nan_to_num(cap, nan=60.0), 30.0)
    df["offset_bin"] = np.where(df.offset < 2, "due in 0-1 days", np.where(df.offset < 6, "due in 2-5 days", "due in 6+ days"))
    return _finish(df, ctx, s, q, n_r)
COMP_FEATS = ["log_est", "est_missing", "priority", "offset", "log_offset", "dow", "load_at_due_est", "load_next3_est", "n_due_next3", "overdue_open_est", "tasks_created_7d", "load_ratio", "load_ratio_next3", "h_n_resolved", "h_rate", "h_rate28", "h_n_subject", "h_rate_subject", "h_min7", "h_min28", "h_active7", "h_active28", "h_typical_day_min"]

def build_retention(ctx):
    r = ctx["T"]["reviews"]; o = np.lexsort((r.step.values, r.card.values)); card = r.card.values[o]; step = r.step.values[o]; succ = r.success.values[o].astype(float); grade = r.grade.values[o].astype(float)
    same1 = np.concatenate([[False], card[1:] == card[:-1]]); same2 = np.concatenate([[False, False], card[2:] == card[:-2]])
    prev1 = np.where(same1, np.concatenate([[np.nan], succ[:-1]]), np.nan); prevg = np.where(same1, np.concatenate([[np.nan], grade[:-1]]), np.nan); prev2 = np.where(same2, np.concatenate([[np.nan, np.nan], succ[:-2]]), np.nan)
    stu = r.student.values[o].astype(np.int64); dayf = r.day.values[o].astype(float); subj = r.subject.values[o].astype(np.int64); dayi = np.floor(dayf)
    ev_key = stu * 8 + subj; kp = (step >= 1) & keep_rows(ctx, stu, dayi, dayi)
    s = stu[kp]; day = dayi[kp]; key = ev_key[kp]
    n_s, s_s = past_stat(s, day, stu, dayf, succ); k_n, k_s = past_stat(key, day, ev_key, dayf, succ); w_n, w_s = past_window(s, day, stu, dayf, succ, 14)
    ela = r.elapsed.values[o][kp].astype(float); ivl = r.sched_interval.values[o][kp].astype(float); iv = np.maximum(ivl, 0.5); ratio = ela / iv
    df = pd.DataFrame({"student": s, "card": card[kp], "day": day, "resolve_day": day, "step": step[kp], "y": succ[kp], "elapsed": ela, "interval": ivl, "ease": r.ease.values[o][kp].astype(float), "reps": r.reps.values[o][kp].astype(float), "lapses": r.lapses.values[o][kp].astype(float),
                       "prev_success": prev1[kp], "prev_grade": prevg[kp], "prev2_success": prev2[kp], "hid_S": r.hid_S_before.values[o][kp].astype(float), "hid_recall": r.hid_recall.values[o][kp].astype(float), "hid_cc": r.hid_cc.values[o][kp].astype(float), "subject": subj[kp]})
    df["log_elapsed"] = np.log(np.maximum(ela, 1e-3)); df["log_interval"] = np.log(np.maximum(ivl, 0.01)); df["ratio"] = ratio; df["log_ratio"] = np.log(np.maximum(ratio, 1e-3))
    df["h_n_student"] = n_s; df["h_rate_student"] = (s_s + 2 * .7) / (n_s + 2); df["h_rate_student14"] = np.where(w_n >= 3, w_s / np.maximum(w_n, 1), np.nan); df["h_rate_subject"] = np.where(k_n >= 5, k_s / np.maximum(k_n, 1), np.nan); df["h_card_n"] = df.step.values.astype(float)
    df["pattern"] = pattern_names(ctx, s, day); df["hist"] = _hist_bin(n_s)
    df["interval_bin"] = np.where(df.interval < 1, "<1 day", np.where(df.interval < 7, "1-6 days", np.where(df.interval < 30, "7-29 days", "30+ days")))
    df["late_bin"] = np.where(df.ratio < 1.0, "early", np.where(df.ratio < 1.5, "on time (1-1.5x)", np.where(df.ratio < 3, "late (1.5-3x)", "very late (3x+)")))
    for c in df.columns:
        if df[c].dtype == np.float64: df[c] = df[c].astype(np.float32)
    ctx["T"].clear(); ctx["cache"].clear(); return df
RET_FEATS = ["elapsed", "log_elapsed", "interval", "log_interval", "ratio", "log_ratio", "ease", "reps", "lapses", "prev_success", "prev_grade", "prev2_success", "h_n_student", "h_rate_student", "h_rate_student14", "h_rate_subject", "h_card_n"]

def build_exam(ctx):
    """One row per (exam, days before the exam in {3, 7, 14}). Label = the exam percentage. Everything else is known at q = exam day - k."""
    T = ctx["T"]; ex = T["exams"]; gr = T["grades"]; lab = gr[gr.type == 1][["student", "subject", "pct"]]
    ex = ex.merge(lab, on=["student", "subject"], how="inner")
    rows = pd.concat([pd.DataFrame({"student": ex.student.values.astype(np.int64), "subject": ex.subject.values.astype(np.int64), "exam_day": ex.exam_day.values.astype(float), "pct": ex.pct.values.astype(float), "k": k, "day": ex.exam_day.values.astype(float) - k}) for k in (3, 7, 14)], ignore_index=True)
    rows = rows[rows.day >= 0].reset_index(drop=True); kp = keep_rows(ctx, rows.student.values, rows.day.values, rows.exam_day.values); rows = rows[kp].reset_index(drop=True)
    s = rows.student.values; q = rows.day.values; key = s * 8 + rows.subject.values + 1
    ss = T["sessions"]; c = ss[ss.status == 0]; sk = c.student.values.astype(np.int64) * 8 + c.subject.values + 1; sd = c.day.values.astype(float); sm = c.minutes.values.astype(float)
    f = {}
    for w in (7, 14, 30, 60): f[f"h_min{w}"] = past_window(key, q, sk, sd, sm, w)[1]
    all_s = c.student.values.astype(np.int64); f["h_min30_all"] = past_window(s, q, all_s, sd, sm, 30)[1]; _, act = past_window(s, q, all_s, sd, np.ones(len(sd)), 28)
    t = T["tasks"]; t = t[t.archived == 0]; tk = t.student.values.astype(np.int64) * 8 + t.subject.values + 1; te = t.est_min.fillna(25).values.astype(float); td = t.done.values == 1
    cn, ce = past_stat(key, q, tk, t.created_day.values, te); dn, de = past_stat(key, q, tk[td], t.complete_day.values[td], te[td])
    f["h_tasks_created"] = cn; f["h_coverage"] = np.where(cn > 0, dn / np.maximum(cn, 1), np.nan); f["h_open_est"] = np.maximum(ce - de, 0); f["h_open_n"] = np.maximum(cn - dn, 0)
    rv = T["reviews"]; rk = rv.student.values.astype(np.int64) * 8 + rv.subject.values + 1; rd = np.floor(rv.day.values.astype(float)); rn, rs = past_window(key, q, rk, rd, rv.success.values.astype(float), 30)
    f["h_rev30_n"] = rn; f["h_rev30_rate"] = np.where(rn >= 3, rs / np.maximum(rn, 1), np.nan); cd = T["cards"]; ck = cd.student.values.astype(np.int64) * 8 + cd.subject.values + 1; f["h_cards_n"] = past_stat(key, q, ck, cd.created_day.values.astype(float), np.ones(len(ck)))[0]
    qz = gr[gr.type == 0]; qk = qz.student.values.astype(np.int64) * 8 + qz.subject.values + 1; qn, qs_ = past_stat(key, q, qk, qz.day.values.astype(float), qz.pct.values.astype(float)); qn14, qs14 = past_window(key, q, qk, qz.day.values.astype(float), qz.pct.values.astype(float), 21)
    an, as_ = past_stat(s, q, qz.student.values.astype(np.int64), qz.day.values.astype(float), qz.pct.values.astype(float))
    f["h_quiz_n"] = qn; f["h_quiz_mean"] = _safe_mean(qn, qs_); f["h_quiz_mean21"] = np.where(qn14 >= 1, qs14 / np.maximum(qn14, 1), np.nan); f["h_allquiz_n"] = an; f["h_allquiz_mean"] = _safe_mean(an, as_)
    df = pd.DataFrame({"student": s, "subject": rows.subject.values, "day": q, "resolve_day": rows.exam_day.values, "y": rows.pct.values, "days_to_exam": rows.k.values.astype(float), **f}); df["h_typical_day_min"] = np.where(act > 0, f["h_min30_all"] / np.maximum(act, 1), np.nan)
    df["h_active28"] = act; df["h_min_share30"] = np.where(df.h_min30_all > 0, df.h_min30 / np.maximum(df.h_min30_all, 1), np.nan)
    # the re-implemented readiness rule of backend/src/services/intel/readiness.js (weights .45 / .25 / .15 / .15, missing parts re-weighted)
    rem = df.h_open_est.values; wl = np.where(df.h_min30 + rem > 0, df.h_min30 / np.maximum(df.h_min30 + rem, 1), np.nan); mem = np.where(df.h_rev30_n >= 5, df.h_rev30_rate, np.nan); asm = np.where(df.h_quiz_n >= 2, df.h_quiz_mean / 100.0, np.nan)
    perday = np.maximum(10, 0.5 * np.nan_to_num(df.h_typical_day_min.values, nan=60.0)); tm = np.where(rem > 0, np.minimum(1, df.days_to_exam.values * perday / np.maximum(rem, 1)), 1.0)
    comps = [(0.45, wl), (0.25, mem), (0.15, asm), (0.15, tm)]; num = sum(np.where(np.isfinite(v), w * v, 0) for w, v in comps); den = sum(np.where(np.isfinite(v), w, 0) for w, v in comps); df["rule_readiness"] = np.where(den > 0, 100 * num / np.maximum(den, 1e-9), np.nan)
    df["pattern"] = pattern_names(ctx, s, q); df["quiz_bin"] = np.where(qn == 0, "0 past quizzes", np.where(qn < 4, "1-3 past quizzes", "4+ past quizzes")); df["k_bin"] = np.array([f"{int(k)} days before" for k in df.days_to_exam.values])
    for c_ in df.columns:
        if df[c_].dtype == np.float64: df[c_] = df[c_].astype(np.float32)
    ctx["T"].clear(); ctx["cache"].clear(); return df
EXAM_FEATS = ["days_to_exam", "h_min7", "h_min14", "h_min30", "h_min60", "h_min30_all", "h_tasks_created", "h_coverage", "h_open_est", "h_open_n", "h_rev30_n", "h_rev30_rate", "h_cards_n", "h_quiz_n", "h_quiz_mean", "h_quiz_mean21", "h_allquiz_n", "h_allquiz_mean", "h_typical_day_min", "h_active28", "h_min_share30"]

def build_workload(ctx, step=2):
    """One row per (student, day q) every 'step' days (q = 14..112). Features: study volume before q and the workload KNOWN at q. Labels (future): minutes studied in
    [q, q+7) and 'could the work due in [q, q+2] be finished' (true minutes needed > minutes actually studied in those 3 days)."""
    N, D = ctx["N"], ctx["D"]; qs = np.arange(14, 113, step); s = np.repeat(np.arange(N), len(qs)).astype(np.int64); q = np.tile(qs, N).astype(float); res = q + 7
    kp = keep_rows(ctx, s, q, res); s = s[kp]; q = q[kp]; cm = cum_minutes(ctx); ca = cum_active(ctx); si = (s,); qi = q.astype(int)
    f = {"student": s, "day": q, "resolve_day": q + 7}
    for w in (1, 3, 7, 14, 28): f[f"h_min{w}"] = grid_window(cm, si, q, w)
    for k in range(4): f[f"h_week{k + 1}"] = grid_window(cm, si, q - 7 * k, 7)
    for w in (7, 14, 28): f[f"h_active{w}"] = grid_window(ca, si, q, w)
    f["y7"] = cm[s, np.minimum(qi + 7, D)] - cm[s, qi]; f["achieved3"] = cm[s, np.minimum(qi + 3, D)] - cm[s, qi]
    wk = known_workload(ctx, s, q, [(qi, qi + 2), (qi, qi + 6), (np.zeros(len(qi), int), qi - 1)])
    f.update({"est_due3": wk["est_0"], "n_due3": wk["cnt_0"], "est_due7": wk["est_1"], "n_due7": wk["cnt_1"], "overdue_est": wk["est_2"], "n_overdue": wk["cnt_2"], "true_due3": wk["true_0"]})
    df = pd.DataFrame(f); df["dow"] = (q + 2) % 7; df["h_typical_day_min"] = np.where(df.h_active28 > 0, df.h_min28 / np.maximum(df.h_active28, 1), np.nan)
    df["h_cv_weeks"] = np.where(df.h_min28 > 0, np.std(np.vstack([df.h_week1, df.h_week2, df.h_week3, df.h_week4]), 0) / np.maximum(df.h_min28 / 4, 1), np.nan)
    cap = 1.25 * np.nan_to_num(df.h_typical_day_min.values, nan=60.0); df["rule_capacity"] = cap; df["load_ratio3"] = df.est_due3 / np.maximum(3 * cap, 1); df["load_ratio7"] = df.est_due7 / np.maximum(7 * cap * 0.7, 1)
    df["overloaded"] = (df.true_due3 > df.achieved3).astype(np.float32)
    df["pattern"] = pattern_names(ctx, s, q); df["hist"] = np.where(df.h_active28 == 0, "no study in 28 days", np.where(df.h_active28 < 8, "1-7 study days", "8+ study days"))
    df["q_period"] = np.where(df.day < 40, "early (before day 40)", "later")
    for c in df.columns:
        if df[c].dtype == np.float64: df[c] = df[c].astype(np.float32)
    ctx["T"].clear(); ctx["cache"].clear(); return df
CAP_FEATS = ["h_min1", "h_min3", "h_min7", "h_min14", "h_min28", "h_week1", "h_week2", "h_week3", "h_week4", "h_active7", "h_active14", "h_active28", "h_typical_day_min", "h_cv_weeks", "est_due7", "n_due7", "overdue_est", "dow"]
OVL_FEATS = ["est_due3", "n_due3", "est_due7", "n_due7", "overdue_est", "n_overdue", "load_ratio3", "load_ratio7", "h_min7", "h_min28", "h_active7", "h_active28", "h_typical_day_min", "h_cv_weeks", "h_week1", "h_week2", "dow"]

def build_rank(ctx):
    """One row per recommendation that was SHOWN. Label = the student accepted it. Features: the app's own signals at that moment (tier, rule priority, confidence, position, what was due)
    plus the student's OWN earlier reactions (strictly before today): overall and per kind. Feedback is not ground truth: an accept means 'tapped', not 'it helped'."""
    im = ctx["T"]["impressions"]; s_a = im.student.values.astype(np.int64); d_a = im.day.values.astype(float); acc = im.accepted.values.astype(float); kind_a = im.kind.values.astype(np.int64); key_a = s_a * 16 + kind_a; hour_a = im.hour.values.astype(float)
    lsize = np.bincount(im.list_id.values.astype(np.int64))[im.list_id.values.astype(np.int64)]; kp = keep_rows(ctx, s_a, d_a, d_a); s = s_a[kp]; q = d_a[kp]; kind = kind_a[kp]; key = key_a[kp]
    n_s, a_s = past_stat(s, q, s_a, d_a, acc); n_k, a_k = past_stat(key, q, key_a, d_a, acc); n_k14, a_k14 = past_window(key, q, key_a, d_a, acc, 14); acc_idx = acc > 0; n_h, h_sum = past_stat(s, q, s_a[acc_idx], d_a[acc_idx], hour_a[acc_idx])
    rate_s = (a_s + 5 * 0.34) / (n_s + 5); rate_k = (a_k + 5 * rate_s) / (n_k + 5); mean_h = np.where(n_h >= 3, h_sum / np.maximum(n_h, 1), np.nan)
    f = {"student": s, "day": q, "resolve_day": q, "y": acc[kp], "list_id": im.list_id.values[kp], "rule_priority": im.rule_priority.values[kp].astype(float), "confidence": im.confidence.values[kp].astype(float), "tier": im.tier.values[kp].astype(float), "pos": im.pos.values[kp].astype(float), "list_size": lsize[kp].astype(float),
         "hour": im.hour.values[kp].astype(float), "n_overdue": im.n_overdue.values[kp].astype(float), "n_cards_due": im.n_cards_due.values[kp].astype(float), "idle_days": im.idle_days.values[kp].astype(float), "days_to_exam": im.days_to_exam.values[kp].astype(float), "kind": kind,
         "h_n_shown": n_s, "h_rate_student": rate_s, "h_n_kind": n_k, "h_rate_kind": rate_k, "h_rate_kind14": np.where(n_k14 >= 3, a_k14 / np.maximum(n_k14, 1), np.nan), "h_mean_accept_hour": mean_h}
    for k in range(10): f[f"kind_{k}"] = (kind == k).astype(np.float32)
    df = pd.DataFrame(f); df["h_hour_gap"] = np.abs(df.hour - df.h_mean_accept_hour); df["pattern"] = pattern_names(ctx, s, q); df["hist"] = _hist_bin(n_s); df["kind_name"] = np.array(KINDS)[kind]
    for c in df.columns:
        if df[c].dtype == np.float64: df[c] = df[c].astype(np.float32)
    ctx["T"].clear(); ctx["cache"].clear(); return df
RANK_FEATS = ["rule_priority", "confidence", "tier", "list_size", "hour", "n_overdue", "n_cards_due", "idle_days", "days_to_exam", "h_n_shown", "h_rate_student", "h_n_kind", "h_rate_kind", "h_rate_kind14", "h_mean_accept_hour", "h_hour_gap"] + [f"kind_{k}" for k in range(10)]

def feature_schemas():
    """The CURRENT feature columns each task expects (the registry compares a saved artifact against these before it may be used)."""
    return {"duration": DUR_FEATS, "completion": COMP_FEATS, "retention": RET_FEATS, "exam_readiness": EXAM_FEATS, "workload_capacity": CAP_FEATS, "workload_overload": OVL_FEATS, "recommendation_ranking": RANK_FEATS}
