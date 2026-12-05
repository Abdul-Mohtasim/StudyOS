"""Shared training / evaluation harness. Every task script uses it, so every model is judged the same way:
  split by STUDENT and by TIME (train < day 80, validation days 80-99, untouched test >= day 100)
  -> fit candidates on train, choose on validation -> report the untouched TEST numbers against simple baselines
  -> paired student-level bootstrap -> per-group results -> missing-data / cold-start / shuffled-label checks -> artifact + report.
Nothing here is deployment. The 'gate' block only says whether the model beat its baseline on SYNTHETIC test data."""
from studyos_ml.core import *

GBM_CFG = dict(rounds=300, depth=4, lr=0.06, bins=32, min_child=60.0, l2=10.0, subsample=0.8, early=20)
TRAIN_CAP = 100000
GATE = {"min_relative_improvement": 0.02, "bootstrap_95_interval_must_exclude_zero": True, "max_group_regression": 0.05, "max_ece": 0.05, "synthetic_data_only": True}

def _cap(n, cap, seed):
    ix = np.arange(n)
    return ix if n <= cap else np.sort(np.random.default_rng(seed).choice(n, cap, replace=False))
def _split_idx(df, ctx):
    mk = make_masks(df, ctx["split"]); return mk, {k: np.nonzero(v)[0] for k, v in mk.items()}
def _mask_cells(X, frac, seed, cols=None):
    """Randomly blank cells (simulate missing fields) -> returns a DataFrame copy with NaN."""
    rng = np.random.default_rng(seed); Z = X.copy()
    for c in (cols or list(Z.columns)): Z.loc[rng.random(len(Z)) < frac, c] = np.nan
    return Z
def _save_artifact(art_dir, name, version, payload):
    d = os.path.join(art_dir, name); os.makedirs(d, exist_ok=True)
    with open(os.path.join(d, version + ".json"), "w") as f: json.dump(jraw(payload), f)      # exact numbers: NOT rounded like reports are
    return os.path.join(name, version + ".json")

# ============================================================== regression
def _reg_metrics(y, p): return {"mae": mae(y, p), "rmse": rmse(y, p), "median_ae": medae(y, p), "relative_mae": mae(y, p) / max(float(np.mean(np.abs(y))), 1e-9)}

def run_regression(name, df, feats, ycol, ctx, base_fn, group_fn, out_dir, art_dir, log_target=True, seed=0, notes=None):
    t0 = time.time(); df = restrict(df, ctx["split"]); mk, ix = _split_idx(df, ctx); itr, iva, ite = ix["train"], ix["val"], ix["test"]
    y = df[ycol].values.astype(float); yt = np.log(y) if log_target else y; inv = np.exp if log_target else (lambda f: f)
    prep = Prep().fit(df.iloc[itr], feats); Xtr, Xva, Xte = (prep.transform(df.iloc[i]) for i in (itr, iva, ite))
    best = None
    for l2 in (0.1, 1, 10, 100):
        r = Ridge(l2).fit(Xtr, yt[itr]); v = mae(y[iva], inv(r.predict(Xva)))
        if best is None or v < best[0]: best = (v, r, l2)
    ridge = best[1]; pos = _cap(len(itr), TRAIN_CAP, seed)
    gbm = GBM("l2", seed=seed, **GBM_CFG).fit(Xtr[pos], yt[itr][pos], Xva, yt[iva])
    models = {"ridge": ridge, "gbm": gbm}; pred = {k: {"train": inv(m.predict(Xtr)), "val": inv(m.predict(Xva)), "test": inv(m.predict(Xte))} for k, m in models.items()}
    B = base_fn(df, mk); base_eval = {}
    for k, arr in B.items():
        a = np.asarray(arr, float); base_eval[k] = {"val": _reg_metrics(y[iva], a[iva]), "test": _reg_metrics(y[ite], a[ite])}
    best_base = min(B, key=lambda k: base_eval[k]["val"]["mae"]); sel = min(models, key=lambda k: mae(y[iva], pred[k]["val"]))
    out = {"task": name, "n_rows": {"train": len(itr), "val": len(iva), "test": len(ite)}, "students": {s: int(df.student.values[i].astype(int).max() >= 0 and len(np.unique(df.student.values[i]))) for s, i in (("train", itr), ("val", iva), ("test", ite))},
           "features": prep.names, "baselines": base_eval, "best_baseline_by_validation": best_base,
           "models": {k: {s: _reg_metrics(y[i], pred[k][s2]) for s, s2, i in (("train", "train", itr), ("val", "val", iva), ("test", "test", ite))} for k in models}, "selected_by_validation": sel,
           "ridge_l2": best[2], "gbm_rounds_used": gbm.best_rounds, "gbm_config": GBM_CFG}
    p_te = pred[sel]["test"]; b_te = np.asarray(B[best_base], float)[ite]; yte = y[ite]
    out["improvement_vs_best_baseline"] = {"baseline": best_base, "mae_baseline": mae(yte, b_te), "mae_model": mae(yte, p_te), "relative": 1 - mae(yte, p_te) / mae(yte, b_te),
        "bootstrap_mae_reduction_minutes": paired_bootstrap(df.student.values[ite], lambda z: mae(yte[z], b_te[z]) - mae(yte[z], p_te[z]), reps=150, seed=seed + 1)}
    # prediction interval (80%) from validation residuals
    ftr = lambda arr: np.log(arr) if log_target else arr
    res = ftr(y[iva]) - ftr(pred[sel]["val"]); q10, q90 = np.percentile(res, 10), np.percentile(res, 90)
    lo = inv(ftr(p_te) + q10); hi = inv(ftr(p_te) + q90); out["interval80"] = {"coverage_on_test": float(np.mean((yte >= lo) & (yte <= hi))), "mean_width": float(np.mean(hi - lo)), "note": "residual quantiles from validation data"}
    # groups
    groups = group_fn(df); groups["school_calendar_cohort"] = np.array(COHORT_NAMES)[ctx["cohort"][df.student.values.astype(int)]]; gt = {}
    for gname, arr in groups.items():
        arr = np.asarray(arr); rows = {}
        for v in pd.unique(arr[ite]):
            m = arr[ite] == v
            if m.sum() >= 100: rows[str(v)] = {"n": int(m.sum()), "mae_model": mae(yte[m], p_te[m]), "mae_baseline": mae(yte[m], b_te[m]), "relative_improvement": 1 - mae(yte[m], p_te[m]) / mae(yte[m], b_te[m])}
        gt[gname] = rows
    out["by_group"] = gt
    worst = min([r["relative_improvement"] for g in gt.values() for r in g.values()] or [0.0])
    # robustness
    Xdf = df.iloc[ite][feats]; rob = {}
    for lab, frac, cols in (("30pct_cells_missing", .3, None), ("history_features_missing", 1.0, [c for c in feats if c.startswith("h_")])):
        if cols is not None and not cols: continue
        Xm = prep.transform(_mask_cells(Xdf, frac, seed + 5, cols)); pm = inv(models[sel].predict(Xm)); rob[lab] = {"mae": mae(yte, pm), "mae_clean": mae(yte, p_te), "mae_best_baseline": mae(yte, b_te), "mae_first_listed_baseline": mae(yte, np.asarray(B[list(B)[0]], float)[ite])}
    out["robustness"] = rob
    shm = [mae(yte, inv(Ridge(1).fit(Xtr, np.random.default_rng(seed + 9 + i).permutation(yt[itr])).predict(Xte))) for i in range(3)]; out["sanity_shuffled_labels"] = {"mae_of_3_shuffled_label_models": shm, "mean_mae_shuffled": float(np.mean(shm)), "mae_constant_median_prediction": mae(yte, np.full(len(yte), np.median(y[itr]))), "expectation": "a model trained on shuffled labels can do no better than a constant guess; if it clearly does, the pipeline leaks"}
    out["feature_importance"] = feature_importance(gbm, prep.names) if sel == "gbm" else sorted([(prep.names[i], float(abs(ridge.w[i]))) for i in range(len(prep.names))], key=lambda x: -x[1])[:12]
    rel = out["improvement_vs_best_baseline"]["relative"]; ci = out["improvement_vs_best_baseline"]["bootstrap_mae_reduction_minutes"]
    gate = {"relative_improvement_ok": rel >= GATE["min_relative_improvement"], "bootstrap_excludes_zero": ci["lo95"] > 0, "no_group_much_worse": worst >= -GATE["max_group_regression"], "worst_group_relative_improvement": worst,
            "no_overfit_signal": out["models"][sel]["val"]["mae"] <= 1.15 * out["models"][sel]["train"]["mae"] + 1e-9 or out["models"][sel]["test"]["mae"] <= 1.15 * out["models"][sel]["val"]["mae"]}
    gate["passes_synthetic_gate"] = bool(all(gate[k] for k in ("relative_improvement_ok", "bootstrap_excludes_zero", "no_group_much_worse"))); gate["claims"] = "beats its baseline on SYNTHETIC test data only; says nothing about real students"
    out["gate"] = gate; out["seconds"] = round(time.time() - t0, 1); out["notes"] = notes or []
    ver = f"{name}-{PKG_VERSION}+{ctx['manifest']['clean_hash'][:8]}"; payload = {"name": name, "version": ver, "algorithm": sel, "target": ycol, "log_target": log_target, "features": prep.names, "prep": prep.to_dict(),
        "model": models[sel].to_dict(), "interval_log_offsets": [float(q10), float(q90)], "training_data": {"label": "SYNTHETIC", "clean_hash": ctx["manifest"]["clean_hash"], "seed": ctx["manifest"]["seed"]}, "metrics_test": out["models"][sel]["test"], "gate": gate,
        "limitations": ["trained on synthetic data only", "metrics measure recovery of the generator's rules, not real student behaviour"], "status": "candidate_not_deployed"}
    out["artifact"] = _save_artifact(art_dir, name, ver, payload); out["version"] = ver
    write_report(out_dir, name, out); return out, {"pred": pred[sel], "idx": ix, "baseline": b_te}

# ============================================================== classification
def _clf_metrics(y, p, thr):
    d = {"auc": auc(y, p), "brier": brier(y, p), "logloss": logloss(y, p), "ece": ece(y, p), "base_rate": float(np.mean(y))}; d.update(prf(y, p, thr)); d["threshold"] = thr; return d

def run_classification(name, df, feats, ycol, ctx, base_fn, group_fn, out_dir, art_dir, seed=0, notes=None, extra_eval=None):
    t0 = time.time(); df = restrict(df, ctx["split"]); mk, ix = _split_idx(df, ctx); itr, iva, ite = ix["train"], ix["val"], ix["test"]; y = df[ycol].values.astype(float)
    prep = Prep().fit(df.iloc[itr], feats); Xtr, Xva, Xte = (prep.transform(df.iloc[i]) for i in (itr, iva, ite)); best = None
    for l2 in (0.1, 1, 10):
        m = Logit(l2).fit(Xtr, y[itr]); v = brier(y[iva], m.predict_proba(Xva))
        if best is None or v < best[0]: best = (v, m, l2)
    lg = best[1]; pos = _cap(len(itr), TRAIN_CAP, seed)
    gb = GBM("logistic", seed=seed, **GBM_CFG).fit(Xtr[pos], y[itr][pos], Xva, y[iva]); models = {"logistic": lg, "gbm": gb}
    raw = {k: {"train": m.predict_proba(Xtr), "val": m.predict_proba(Xva), "test": m.predict_proba(Xte)} for k, m in models.items()}
    sel = min(models, key=lambda k: brier(y[iva], raw[k]["val"]))
    plat = Platt().fit(raw[sel]["val"], y[iva]); cal = {s: plat.transform(raw[sel][s]) for s in ("train", "val", "test")}
    use_cal = brier(y[iva], cal["val"]) < brier(y[iva], raw[sel]["val"]) - 1e-6; final = cal if use_cal else raw[sel]
    thr = best_f1_threshold(y[iva], final["val"]); B = base_fn(df, mk); best_base = None; bm = {}
    for k, arr in B.items():
        a = np.clip(np.asarray(arr, float), 1e-4, 1 - 1e-4); t_b = best_f1_threshold(y[iva], a[iva]); bm[k] = {"val": _clf_metrics(y[iva], a[iva], t_b), "test": _clf_metrics(y[ite], a[ite], t_b)}
    best_base = min(bm, key=lambda k: bm[k]["val"]["brier"]); b_te = np.clip(np.asarray(B[best_base], float), 1e-4, 1 - 1e-4)[ite]; yte = y[ite]; p_te = final["test"]
    out = {"task": name, "n_rows": {"train": len(itr), "val": len(iva), "test": len(ite)}, "features": prep.names, "baselines": bm, "best_baseline_by_validation": best_base,
           "models": {k: {s: _clf_metrics(y[i], raw[k][s], 0.5) for s, i in (("train", itr), ("val", iva), ("test", ite))} for k in models}, "selected_by_validation": sel, "platt_calibration_used": bool(use_cal),
           "final_model": {s: _clf_metrics(y[i], final[s], thr) for s, i in (("train", itr), ("val", iva), ("test", ite))}, "calibration_table_test": calibration_table(yte, p_te), "gbm_rounds_used": gb.best_rounds, "logistic_l2": best[2], "gbm_config": GBM_CFG}
    out["improvement_vs_best_baseline"] = {"baseline": best_base, "brier_baseline": brier(yte, b_te), "brier_model": brier(yte, p_te), "relative_brier": 1 - brier(yte, p_te) / brier(yte, b_te), "auc_baseline": auc(yte, b_te), "auc_model": auc(yte, p_te),
        "bootstrap_brier_reduction": paired_bootstrap(df.student.values[ite], lambda z: brier(yte[z], b_te[z]) - brier(yte[z], p_te[z]), reps=150, seed=seed + 1), "bootstrap_auc_gain": paired_bootstrap(df.student.values[ite], lambda z: auc(yte[z], p_te[z]) - auc(yte[z], b_te[z]), reps=100, seed=seed + 2)}
    groups = group_fn(df); groups["school_calendar_cohort"] = np.array(COHORT_NAMES)[ctx["cohort"][df.student.values.astype(int)]]; gt = {}
    for gname, arr in groups.items():
        arr = np.asarray(arr); rows = {}
        for v in pd.unique(arr[ite]):
            m = arr[ite] == v
            if m.sum() >= 100: rows[str(v)] = {"n": int(m.sum()), "brier_model": brier(yte[m], p_te[m]), "brier_baseline": brier(yte[m], b_te[m]), "auc_model": auc(yte[m], p_te[m]), "auc_baseline": auc(yte[m], b_te[m]), "relative_brier": 1 - brier(yte[m], p_te[m]) / brier(yte[m], b_te[m])}
        gt[gname] = rows
    out["by_group"] = gt; worst = min([r["relative_brier"] for g in gt.values() for r in g.values()] or [0.0])
    Xdf = df.iloc[ite][feats]; rob = {}
    def _score(Xm):
        pr = models[sel].predict_proba(Xm); return plat.transform(pr) if use_cal else pr
    for lab, frac, cols in (("30pct_cells_missing", .3, None), ("history_features_missing", 1.0, [c for c in feats if c.startswith("h_")])):
        if cols is not None and not cols: continue
        pm = _score(prep.transform(_mask_cells(Xdf, frac, seed + 5, cols))); rob[lab] = {"brier": brier(yte, pm), "auc": auc(yte, pm), "brier_clean": brier(yte, p_te), "brier_best_baseline": brier(yte, b_te)}
    out["robustness"] = rob
    aucs = [auc(yte, Logit(1).fit(Xtr, np.random.default_rng(seed + 9 + i).permutation(y[itr])).predict_proba(Xte)) for i in range(5)]
    out["sanity_shuffled_labels"] = {"auc_of_5_shuffled_label_models": aucs, "mean_auc": float(np.mean(aucs)), "expectation": "averages to about 0.5 (one random fit can land either side of 0.5 when features are strongly predictive); a mean clearly above 0.5 would mean leakage. This is a smoke test: the real leak protection is the strict past-only feature code, tested separately"}
    out["feature_importance"] = feature_importance(gb, prep.names) if sel == "gbm" else sorted([(prep.names[i], float(abs(lg.w[i + 1]))) for i in range(len(prep.names))], key=lambda x: -x[1])[:12]
    imp = out["improvement_vs_best_baseline"]; ci = imp["bootstrap_brier_reduction"]
    gate = {"relative_improvement_ok": imp["relative_brier"] >= GATE["min_relative_improvement"], "bootstrap_excludes_zero": ci["lo95"] > 0, "no_group_much_worse": worst >= -GATE["max_group_regression"], "worst_group_relative_brier": worst,
            "calibration_ok": out["final_model"]["test"]["ece"] <= GATE["max_ece"], "auc_not_worse": imp["auc_model"] >= imp["auc_baseline"] - 0.005}
    gate["passes_synthetic_gate"] = bool(all(gate[k] for k in ("relative_improvement_ok", "bootstrap_excludes_zero", "no_group_much_worse", "calibration_ok", "auc_not_worse"))); gate["claims"] = "beats its baseline on SYNTHETIC test data only; says nothing about real students"
    out["gate"] = gate; out["notes"] = notes or []
    if extra_eval: out["extra"] = extra_eval(df, ix, final, y)
    ver = f"{name}-{PKG_VERSION}+{ctx['manifest']['clean_hash'][:8]}"; payload = {"name": name, "version": ver, "algorithm": sel, "target": ycol, "features": prep.names, "prep": prep.to_dict(), "model": models[sel].to_dict(),
        "calibration": plat.to_dict() if use_cal else None, "threshold": thr, "training_data": {"label": "SYNTHETIC", "clean_hash": ctx["manifest"]["clean_hash"], "seed": ctx["manifest"]["seed"]}, "metrics_test": out["final_model"]["test"], "gate": gate,
        "limitations": ["trained on synthetic data only", "metrics measure recovery of the generator's rules, not real student behaviour"], "status": "candidate_not_deployed"}
    out["artifact"] = _save_artifact(art_dir, name, ver, payload); out["version"] = ver; out["seconds"] = round(time.time() - t0, 1)
    write_report(out_dir, name, out); return out, {"final": final, "raw": raw, "idx": ix, "baseline": b_te, "models": models, "prep": prep, "plat": plat if use_cal else None, "sel": sel}
