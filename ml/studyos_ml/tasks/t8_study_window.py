"""Task 8: PRODUCTIVE STUDY WINDOW. Question: given a student's history up to day q, which 3-hour window will hold most of their COMPLETED focus minutes in the next 14 days?
This is a small statistical model (not a neural network): a recency-weighted histogram of the hours completed sessions START in, shrunk toward the population pattern when the student has
little history. Two settings are tuned on training students (half-life in days, prior strength in minutes). A window is only shown with enough evidence (>= 8 completed sessions in the
last 60 days, the same bar as the app's v234 rule); otherwise StudyOS shows nothing. Baselines: a fixed 17:00-20:00 default; the app's v234 rule (best 3 hours by start-hour minutes over 60 days).
The oracle (best window chosen from the FUTURE) shows the most any method could capture. Evaluated by chronological cut-offs on students not used for tuning."""
from studyos_ml.core import *
from studyos_ml.harness import GATE, _save_artifact
from studyos_ml.features import *

H24 = 24
def hist_matrix(arr, N, q, lo, hi, tau=None):
    """(N,24) completed minutes by start hour for events with day in [q-lo, q) (hi=0) or [q, q+hi); optional exponential half-life weights (only for history)."""
    s, d, h, m = arr; sel = (d >= q - lo) & (d < q + hi) if hi else (d >= q - lo) & (d < q)
    w = m[sel].astype(float) * (0.5 ** ((q - d[sel]) / tau) if tau else 1.0); M = np.zeros((N, H24)); np.add.at(M, (s[sel], h[sel]), w); return M
def window_sums(M): c = np.cumsum(np.hstack([np.zeros((len(M), 1)), M]), 1); return c[:, 3:] - c[:, :-3]          # starts 0..21
def n_sessions(sess, N, q, days=60):
    s, d = sess; sel = (d >= q - days) & (d < q); return np.bincount(s[sel], minlength=N)
def choose_rule(M, n):
    Wm = window_sums(M); idx = np.arange(Wm.shape[1]); ok = (idx >= 5) & (idx <= 20); key = Wm + (M[:, np.minimum(idx + 1, 23)]) / 1000.0; key = np.where(ok[None, :], key, -1); pick = key.argmax(1)
    return np.where((n >= 8) & (Wm.sum(1) > 0), pick, 17)
def choose_model(Mw, prior, kappa, n, min_sessions=8):
    mass = Mw.sum(1, keepdims=True); share = np.where(mass > 0, Mw / np.maximum(mass, 1e-9), 0.0); lam = mass / (mass + kappa + 1e-9); score = lam * share + (1 - lam) * prior[None, :]
    Wm = window_sums(score); idx = np.arange(Wm.shape[1]); pick = np.where((idx >= 5) & (idx <= 20), Wm, -1).argmax(1); return np.where(n >= min_sessions, pick, -1)       # -1 = not enough evidence: show nothing
def capture(Fut, pick, fallback=17):
    Wf = window_sums(Fut); tot = Fut.sum(1); p = np.where(pick < 0, fallback, pick); got = Wf[np.arange(len(Fut)), p]; return np.where(tot > 0, got / np.maximum(tot, 1e-9), np.nan)
def main(data, out, art):
    t0 = time.time(); ctx = load_context(data); N = ctx["N"]; ss = ctx["T"]["sessions"]; c = ss[ss.status == 0]; arr = (c.student.values.astype(np.int64), c.day.values.astype(float), np.minimum(np.floor(c.start_hour.values).astype(int), 23), c.minutes.values.astype(float)); sess = (arr[0], arr[1])
    st = ctx["T"]["students"]; split = ctx["split"]; pref = st.hid_pref_hour.values; pat_ix = ctx["pa"]; res = {}
    ctx["T"].clear()
    # population prior from TRAIN students before day 60 only
    trn = split == 0; Mp = hist_matrix(arr, N, 60, 60, 0)[trn].sum(0); prior = Mp / Mp.sum()
    def evaluate(qs, who, tau, kappa):
        caps = {k: [] for k in ("default", "rule", "model", "oracle")}; meta = []
        for q in qs:
            M = hist_matrix(arr, N, q, 60, 0); Mw = hist_matrix(arr, N, q, 60, 0, tau); Fut = hist_matrix(arr, N, q, 0, 14); n = n_sessions(sess, N, q); tot = Fut.sum(1); m = who & (tot >= 30)
            pk = {"default": np.full(N, 17), "rule": choose_rule(M, n), "model": choose_model(Mw, prior, kappa, n), "oracle": np.where((np.arange(window_sums(Fut).shape[1])[None, :] >= 0), window_sums(Fut), -1).argmax(1)}
            for k in caps: caps[k].append(capture(Fut, pk[k])[m])
            meta.append({"student": np.nonzero(m)[0], "n": n[m], "q": np.full(m.sum(), q), "has_window": (pk["model"][m] >= 0), "pattern": pat_ix[np.nonzero(m)[0], min(q, 119)], "night": pref[m] >= 21})
        return {k: np.concatenate(v) for k, v in caps.items()}, {k: np.concatenate([x[k] for x in meta]) for k in meta[0]}
    grid = [(tau, kap) for tau in (7, 14, 30, 60, None) for kap in (0, 30, 100, 300, 1000)]; tuned = []
    for tau, kap in grid:
        ctr, _ = evaluate([30, 45, 60], split == 0, tau, kap); cva, _ = evaluate([80], split == 1, tau, kap); tuned.append({"half_life_days": tau, "prior_strength_minutes": kap, "train_capture": float(np.nanmean(ctr["model"])), "val_capture": float(np.nanmean(cva["model"]))})
    best = max(tuned, key=lambda r: r["val_capture"]); tau, kap = best["half_life_days"], best["prior_strength_minutes"]
    cte, mte = evaluate([100, 105], split == 2, tau, kap); ok = np.isfinite(cte["model"]); cap = {k: v[ok] for k, v in cte.items()}; mt = {k: v[ok] for k, v in mte.items()}
    summ = {k: {"mean_capture": float(v.mean()), "median_capture": float(np.median(v))} for k, v in cap.items()}; stu = mt["student"]
    boot = {"model_minus_rule": paired_bootstrap(stu, lambda z: (cap["model"][z] - cap["rule"][z]).mean(), 200, 2), "model_minus_default": paired_bootstrap(stu, lambda z: (cap["model"][z] - cap["default"][z]).mean(), 200, 3), "rule_minus_default": paired_bootstrap(stu, lambda z: (cap["rule"][z] - cap["default"][z]).mean(), 200, 4)}
    n = mt["n"]; bins = {"0-7 completed sessions in 60 days": n < 8, "8-29 sessions": (n >= 8) & (n < 30), "30+ sessions": n >= 30}
    by_n = {k: {"n": int(m.sum()), "capture_default": float(cap["default"][m].mean()), "capture_rule": float(cap["rule"][m].mean()), "capture_model": float(cap["model"][m].mean()), "capture_oracle": float(cap["oracle"][m].mean()), "share_shown_a_window": float(mt["has_window"][m].mean())} for k, m in bins.items() if m.sum() >= 30}
    pats = {}
    for p in np.unique(mt["pattern"]):
        m = mt["pattern"] == p
        if m.sum() >= 60: pats[PATTERNS[int(p)]] = {"n": int(m.sum()), "capture_rule": float(cap["rule"][m].mean()), "capture_model": float(cap["model"][m].mean()), "model_minus_rule": float((cap["model"][m] - cap["rule"][m]).mean())}
    traits = {"hour regularity": np.where(st.hid_flat.values[stu] > .2, "irregular (over 20% of sessions start at whatever time is free)", "regular"), "preferred times": np.where(st.hid_bimodal.values[stu] > 0, "two preferred times", "one preferred time"),
              "habit over the term": np.where(np.abs(st.hid_drift.values[stu]) > 1.0, "shifts by over 1 hour during the term", "stable"), "weekday school block": np.where(st.hid_busy.values[stu] > 0, "busy 8:00-15:30 on weekdays", "free all day"),
              "school_calendar_cohort": np.array(COHORT_NAMES)[ctx["cohort"][stu]], "night_owls": np.where(pref[stu] >= 21, "night owls (preferred hour >= 21)", "others")}
    for gname, arrg in traits.items():
        rows_ = {}
        for v in pd.unique(arrg):
            m = arrg == v
            if m.sum() >= 100: rows_[str(v)] = {"n": int(m.sum()), "capture_default": float(cap["default"][m].mean()), "capture_rule": float(cap["rule"][m].mean()), "capture_model": float(cap["model"][m].mean()), "capture_oracle": float(cap["oracle"][m].mean()), "model_minus_rule": float((cap["model"][m] - cap["rule"][m]).mean())}
        pats.update({f"{gname}: {k}": v for k, v in rows_.items()})
    night = {k: v for k, v in pats.items() if k.startswith("night_owls")}
    worst = min([v["model_minus_rule"] for v in pats.values()] or [0.0]); rel = (summ["model"]["mean_capture"] - summ["rule"]["mean_capture"]) / max(summ["rule"]["mean_capture"], 1e-9)
    headroom = (summ["oracle"]["mean_capture"] - summ["model"]["mean_capture"])
    gate = {"relative_improvement_vs_rule": float(rel), "relative_improvement_ok": bool(rel >= GATE["min_relative_improvement"]), "bootstrap_excludes_zero": bool(boot["model_minus_rule"]["lo95"] > 0), "no_group_much_worse": bool(worst >= -0.02), "worst_pattern_difference": float(worst)}
    gate["passes_synthetic_gate"] = bool(gate["relative_improvement_ok"] and gate["bootstrap_excludes_zero"] and gate["no_group_much_worse"]); gate["claims"] = "synthetic data only; habits in the generator (two preferred times, school blocks, drift, irregular starts) are my assumptions, real students may differ"
    rep = {"task": "study_window", "cutoffs": {"tuning_train": [30, 45, 60], "validation": [80], "test": [100, 105], "future_horizon_days": 14}, "students_scored_test": int(len(np.unique(stu))), "rows_test": int(len(stu)), "tuned_settings": best, "grid": tuned, "test_summary": summ, "bootstrap": boot,
           "by_history_size": by_n, "by_pattern": pats, "night_owls_vs_others": night, "headroom_vs_oracle": float(headroom), "gate": gate, "seconds": round(time.time() - t0, 1),
           "notes": ["capture = share of the student's completed focus minutes in the next 14 days that fall inside the suggested 3-hour window", "no window is shown without >= 8 completed sessions in 60 days", "the oracle chooses the window after seeing the future, so it is an upper bound, not a method"]}
    ver = f"study_window-{PKG_VERSION}+{ctx['manifest']['clean_hash'][:8]}"; payload = {"name": "study_window", "version": ver, "algorithm": "recency_weighted_hour_histogram_with_shrinkage", "parameters": {"half_life_days": tau, "prior_strength_minutes": kap, "min_completed_sessions_60d": 8, "window_hours": 3, "start_hours_allowed": [5, 20]},
        "population_prior_by_start_hour": prior.tolist(), "training_data": {"label": "SYNTHETIC", "clean_hash": ctx["manifest"]["clean_hash"]}, "gate": gate, "limitations": ["trained on synthetic data only"], "status": "candidate_not_deployed"}
    rep["artifact"] = _save_artifact(art, "study_window", ver, payload); rep["version"] = ver; write_report(out, "study_window", rep); return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
