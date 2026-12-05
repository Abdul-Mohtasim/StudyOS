"""Task 4: ADAPTIVE REVISION SCHEDULING. A separate model from task 3: half-life regression (Settles & Meeder style).
Memory stability S = exp(w . x) in days; P(recall after t days) = exp(-t / S). Fitted on past reviews by Adam on the log-loss. The revision interval for a target
recall of 90% is t = -S ln 0.9. Compared against established schedulers: SM-2 (the app's own intervals, backend/utils/srs.js) and a Leitner box system.
Because real forgetting is unknowable, the schedules are scored against the generator's HIDDEN true memory (columns hid_*: stability and a per-card power-law curve shape), which the model never sees. The model assumes an exponential curve, so the true curve is deliberately mis-specified for it.
So this measures how well the model recovers the SYNTHETIC memory process, not how real students forget."""
from studyos_ml.core import *
from studyos_ml.harness import GATE, _save_artifact
from studyos_ml.features import *

HLR_FEATS = ["log_interval", "ease", "reps", "lapses", "prev_success", "prev_grade", "prev2_success", "h_n_student", "h_rate_student", "h_rate_student14", "h_rate_subject", "h_card_n"]
TARGET = 0.90
class HLR:
    def __init__(self, l2=1e-3, steps=500, lr=0.05, seed=0): self.l2 = l2; self.steps = steps; self.lr = lr; self.seed = seed
    def _S(self, X): return np.exp(np.clip(X @ self.w[1:] + self.w[0], -3.0, 6.5))
    def fit(self, X, t, y, Xv=None, tv=None, yv=None):
        X = np.asarray(X, np.float64); self.mu = X.mean(0); self.sd = X.std(0) + 1e-9; Z = (X - self.mu) / self.sd; t = np.maximum(np.asarray(t, float), 1e-3); y = np.asarray(y, float)
        Zv = (np.asarray(Xv, np.float64) - self.mu) / self.sd if Xv is not None else None; k = Z.shape[1] + 1; self.w = np.zeros(k); self.w[0] = 1.0
        m = np.zeros(k); v = np.zeros(k); best = (1e18, self.w.copy(), 0); self.curve = []
        for it in range(1, self.steps + 1):
            S = self._S(Z); u = t / S; p = np.clip(np.exp(-u), 1e-4, 1 - 1e-4); gz = u * (-y + (1 - y) * p / (1 - p)); g = np.concatenate([[gz.mean()], Z.T @ gz / len(Z)]) + self.l2 * np.concatenate([[0], self.w[1:]])
            m = .9 * m + .1 * g; v = .999 * v + .001 * g * g; self.w -= self.lr * (m / (1 - .9 ** it)) / (np.sqrt(v / (1 - .999 ** it)) + 1e-8)
            if Zv is not None and it % 20 == 0:
                pv = np.exp(-np.maximum(tv, 1e-3) / self._S(Zv)); lv = logloss(yv, pv); self.curve.append((it, lv))
                if lv < best[0]: best = (lv, self.w.copy(), it)
        if Zv is not None: self.w = best[1]; self.best_step = best[2]
        return self
    def stability(self, X): return self._S((np.asarray(X, np.float64) - self.mu) / self.sd)
    def recall(self, X, t): return np.exp(-np.maximum(np.asarray(t, float), 1e-3) / self.stability(X))
    def interval_for(self, X, target=TARGET): return np.clip(-self.stability(X) * np.log(target), 0.25, 365.0)
    def to_dict(self): return {"type": "half_life_regression", "mu": self.mu.tolist(), "sd": self.sd.tolist(), "w": self.w.tolist(), "target_recall": TARGET, "interval_formula": "-S * ln(target)", "stability_formula": "S = exp(clip(w0 + w . z, -3, 6.5))"}
LEITNER = np.array([1, 3, 7, 14, 30, 60, 90], float)
def sched_metrics(R, t, t_star):
    return {"mean_true_recall": float(R.mean()), "share_recall_below_0.8": float((R < 0.8).mean()), "share_recall_above_0.97": float((R > 0.97).mean()), "mean_abs_gap_to_0.9": float(np.abs(R - TARGET).mean()),
            "median_interval_days": float(np.median(t)), "geometric_mean_interval_days": float(np.exp(np.mean(np.log(np.maximum(t, 1e-3))))), "reviews_per_100_card_days": float(100 * np.mean(1.0 / np.maximum(t, 0.05))), "median_abs_log_interval_error_vs_oracle": float(np.median(np.abs(np.log(np.maximum(t, 1e-3) / t_star)))) }
def main(data, out, art):
    t0 = time.time(); ctx = load_context(data); df = restrict(build_retention(ctx), ctx["split"]); mk = make_masks(df, ctx["split"]); itr, iva, ite = [np.nonzero(mk[k])[0] for k in ("train", "val", "test")]
    prep = Prep().fit(df.iloc[itr], HLR_FEATS); X = lambda ix: prep.transform(df.iloc[ix]).astype(np.float64); y = df.y.values.astype(float); el = df.elapsed.values.astype(float)
    pos = np.sort(np.random.default_rng(0).choice(len(itr), min(len(itr), 150000), replace=False)); m = HLR().fit(X(itr[pos]), el[itr[pos]], y[itr[pos]], X(iva), el[iva], y[iva])
    Xte = X(ite); p_te = m.recall(Xte, el[ite]); yte = y[ite]; iv = np.maximum(df.interval.values[ite].astype(float), 0.5); app = np.clip(0.9 ** (el[ite] / iv), 0.01, 0.99)
    prob = {"hlr_model": {"auc": auc(yte, p_te), "brier": brier(yte, p_te), "logloss": logloss(yte, p_te), "ece": ece(yte, p_te)}, "app_formula_baseline": {"auc": auc(yte, app), "brier": brier(yte, app), "logloss": logloss(yte, app), "ece": ece(yte, app)}}
    # ---- scheduling evaluation against hidden true stability
    S_true = df.hid_S.values[ite].astype(float); ok = np.isfinite(S_true) & (S_true > 0); Xs = Xte[ok]; S_t = S_true[ok]; cc_t = df.hid_cc.values[ite][ok].astype(float); t_star = cc_t * S_t * (TARGET ** (-1.0 / cc_t) - 1.0)       # the TRUE curve is a per-card power law, the model assumes an exponential
    sm2 = np.maximum(df.interval.values[ite][ok].astype(float), 10 / 1440.0); reps = df.reps.values[ite][ok].astype(int); leit = LEITNER[np.minimum(reps, 6)]; mod = m.interval_for(Xs)
    cand = {"sm2_app": sm2, "leitner_boxes": leit, "hlr_model": mod, "oracle_true_stability": np.clip(t_star, 0.25, 365)}
    R = {k: (1.0 + v / (cc_t * S_t)) ** (-cc_t) for k, v in cand.items()}; sched = {k: sched_metrics(R[k], cand[k], t_star) for k in cand}
    stu = df.student.values[ite][ok]; gap = lambda k: np.abs(R[k] - TARGET)
    boot_sm2 = paired_bootstrap(stu, lambda z: gap("sm2_app")[z].mean() - gap("hlr_model")[z].mean(), 150, 3); boot_leit = paired_bootstrap(stu, lambda z: gap("leitner_boxes")[z].mean() - gap("hlr_model")[z].mean(), 150, 4)
    long_enough = sm2 >= 1.0; sub = {k: sched_metrics(R[k][long_enough], cand[k][long_enough], t_star[long_enough]) for k in ("sm2_app", "leitner_boxes", "hlr_model")}
    grp = {}; pat = df["pattern"].values[ite][ok]
    for v in pd.unique(pat):
        mm = pat == v
        if mm.sum() >= 100: grp[str(v)] = {"n": int(mm.sum()), "gap_sm2": float(gap("sm2_app")[mm].mean()), "gap_model": float(gap("hlr_model")[mm].mean()), "relative_improvement": 1 - float(gap("hlr_model")[mm].mean() / gap("sm2_app")[mm].mean())}
    imp = 1 - gap("hlr_model").mean() / gap("sm2_app").mean(); worst = min([g["relative_improvement"] for g in grp.values()] or [0])
    # robustness: no history features
    hcols = [c for c in HLR_FEATS if c.startswith("h_")]; Xm = prep.transform(_mask_cells(df.iloc[ite][ok][HLR_FEATS], 1.0, 5, hcols)).astype(np.float64); Rm = (1.0 + m.interval_for(Xm) / (cc_t * S_t)) ** (-cc_t)
    gate = {"relative_gap_improvement_vs_sm2": float(imp), "bootstrap_excludes_zero": boot_sm2["lo95"] > 0, "relative_improvement_ok": bool(imp >= GATE["min_relative_improvement"]), "no_group_much_worse": worst >= -GATE["max_group_regression"], "worst_group_relative_improvement": worst, "prob_model_calibrated": prob["hlr_model"]["ece"] <= GATE["max_ece"]}
    gate["passes_synthetic_gate"] = bool(gate["relative_improvement_ok"] and gate["bootstrap_excludes_zero"] and gate["no_group_much_worse"] and gate["prob_model_calibrated"]); gate["claims"] = "scored against the SYNTHETIC generator's hidden memory process only"
    # ---- EQUAL-WORKLOAD comparison: a scheduler that simply reviews more often will remember more. Rescale the model's intervals so it does exactly as many reviews per card-day as SM-2, then compare real recall.
    def wl(x): return float(np.mean(1.0 / np.maximum(x, 0.05)))
    def eqw(mask):
        ts, th0 = cand["sm2_app"][mask], cand["hlr_model"][mask]; k = wl(th0) / wl(ts); th = th0 * k; cc_, S_ = cc_t[mask], S_t[mask]
        Rs = (1.0 + ts / (cc_ * S_)) ** (-cc_); Rh = (1.0 + th / (cc_ * S_)) ** (-cc_); return k, Rs, Rh
    EW = {}
    for lab, mask in (("all_reviews", np.ones(len(S_t), bool)), ("only_normal_reviews_sm2_interval_ge_1_day", long_enough)):
        k, Rs, Rh = eqw(mask); sts = stu[mask]; d = Rh - Rs
        EW[lab] = {"model_interval_multiplier_to_match_sm2_workload": float(k), "recall_sm2": float(Rs.mean()), "recall_model_equal_workload": float(Rh.mean()), "gain_in_recall_points": float(100 * d.mean()), "share_below_0.8_sm2": float((Rs < .8).mean()), "share_below_0.8_model": float((Rh < .8).mean()),
                   "bootstrap_gain_in_recall_points": {a: 100 * b for a, b in paired_bootstrap(sts, lambda z: d[z].mean(), 150, 21).items()}}
    k_all, Rs_all, Rh_all = eqw(np.ones(len(S_t), bool)); pat_ew = {}
    for v in pd.unique(pat):
        mm = pat == v
        if mm.sum() >= 100: pat_ew[str(v)] = {"n": int(mm.sum()), "gain_in_recall_points": float(100 * (Rh_all[mm] - Rs_all[mm]).mean())}
    EW["by_pattern_all_reviews"] = pat_ew; worst_ew = min([g["gain_in_recall_points"] for g in pat_ew.values()] or [0.0])
    gate["equal_workload_gain_points_all"] = EW["all_reviews"]["gain_in_recall_points"]; gate["equal_workload_ci_lo_all"] = EW["all_reviews"]["bootstrap_gain_in_recall_points"]["lo95"]; gate["equal_workload_gain_points_normal"] = EW["only_normal_reviews_sm2_interval_ge_1_day"]["gain_in_recall_points"]
    gate["equal_workload_ci_lo_normal"] = EW["only_normal_reviews_sm2_interval_ge_1_day"]["bootstrap_gain_in_recall_points"]["lo95"]; gate["worst_pattern_equal_workload_points"] = worst_ew
    gate["equal_workload_ok"] = bool(gate["equal_workload_gain_points_all"] >= 1.0 and gate["equal_workload_ci_lo_all"] > 0 and gate["equal_workload_gain_points_normal"] >= 1.0 and gate["equal_workload_ci_lo_normal"] > 0 and worst_ew >= -0.5)
    gate["passes_synthetic_gate"] = bool(gate["passes_synthetic_gate"] and gate["equal_workload_ok"]); gate["rule"] = "must also gain >= 1 recall point at EQUAL review workload (all reviews and normal reviews), 95% interval above 0, no pattern worse than -0.5 points"
    rep = {"task": "revision_schedule", "n_rows": {"train": len(itr), "val": len(iva), "test": len(ite), "test_scored": int(ok.sum())}, "features": prep.names, "recall_probability_test": prob, "scheduling_test_all": sched, "scheduling_test_only_reviews_with_sm2_interval_ge_1_day": sub,
           "bootstrap_gap_reduction_vs_sm2": boot_sm2, "bootstrap_gap_reduction_vs_leitner": boot_leit, "by_pattern": grp, "robustness_no_history_features": {"mean_abs_gap_to_0.9": float(np.abs(Rm - TARGET).mean()), "mean_abs_gap_sm2": float(gap("sm2_app").mean())},
           "learned_weights": sorted([(prep.names[i], float(m.w[i + 1])) for i in range(len(prep.names))], key=lambda x: -abs(x[1]))[:10], "best_step": m.best_step, "gate": gate, "target_recall": TARGET,
           "notes": ["intervals are for a 90% recall target", "the model sees only review history; the hidden true stability is used only to score", "reviews with a 10-minute relearning interval after a lapse are included in 'all'; see the >=1-day block for normal reviews", "EQUAL-WORKLOAD NOTE: the 'all reviews' equal-workload figure is dominated by the 10-minute relearning steps (workload = reviews per card-day, which tiny intervals swamp), so its large number must NOT be read as a real gain; the normal-review figure (sm2 interval >= 1 day) is the meaningful one"]}
    ver = f"revision_schedule-{PKG_VERSION}+{ctx['manifest']['clean_hash'][:8]}"; payload = {"name": "revision_schedule", "version": ver, "algorithm": "half_life_regression", "features": prep.names, "prep": prep.to_dict(), "model": m.to_dict(), "training_data": {"label": "SYNTHETIC", "clean_hash": ctx["manifest"]["clean_hash"]},
        "gate": gate, "limitations": ["trained on synthetic data only", "intervals are suggestions; the app's SM-2 remains the default scheduler"], "status": "candidate_not_deployed"}
    rep["equal_workload"] = EW; rep["artifact"] = _save_artifact(art, "revision_schedule", ver, payload); rep["version"] = ver; rep["seconds"] = round(time.time() - t0, 1); write_report(out, "revision_schedule", rep); return rep
from studyos_ml.harness import _mask_cells
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
