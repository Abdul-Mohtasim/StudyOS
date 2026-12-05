"""Parity check: take the SAVED artifact, rebuild the untouched test rows from the dataset, score them with scoring.py (JSON only, no training code) and compare the metrics with
what the training report claimed. If they differ, the artifact does not do what the report says and must not be registered."""
import time as _time
from studyos_ml.core import *
from studyos_ml.features import *
from studyos_ml.scoring import predict, is_classifier

TASK_BUILD = {"duration": (build_duration, "y"), "completion": (build_completion, "y"), "retention": (build_retention, "y"), "exam_readiness": (build_exam, "y"),
              "workload_capacity": (build_workload, "y7"), "workload_overload": (lambda c: (lambda d: d[d.est_due3 > 0].reset_index(drop=True))(build_workload(c)), "overloaded"), "recommendation_ranking": (build_rank, "y")}
def parity(task, data_dir, report, artifact, tol=2e-5):
    ctx = load_context(data_dir); build, ycol = TASK_BUILD[task]; df = restrict(build(ctx), ctx["split"]); mk = make_masks(df, ctx["split"]); ite = np.nonzero(mk["test"])[0]; y = df[ycol].values.astype(float)[ite]
    cols = list(dict.fromkeys(artifact["prep"]["cols"])); data = {c: df[c].values[ite] for c in cols}; t0 = _time.time(); out = predict(artifact, data); ms = 1000 * (_time.time() - t0) / max(len(ite) / 1000.0, 1e-9)
    res = {"task": task, "rows_scored": int(len(ite)), "rows_in_report": report["n_rows"]["test"], "score_ms_per_1000_rows": round(ms, 1)}
    if is_classifier(artifact):
        p = out["p"]; ref = report["final_model"]["test"]; got = {"auc": auc(y, p), "brier": brier(y, p), "ece": ece(y, p)}; res["classification"] = True
    else:
        p = out["value"]; ref = report["models"][report["selected_by_validation"]]["test"]; got = {"mae": mae(y, p), "rmse": rmse(y, p)}; res["classification"] = False
        res["range80_coverage_rescored"] = float(np.mean((y >= out["low80"]) & (y <= out["high80"]))); res["range80_coverage_report"] = report["interval80"]["coverage_on_test"]
    res["rescored"] = got; res["report"] = {k: ref[k] for k in got}; res["abs_diff"] = {k: abs(got[k] - ref[k]) for k in got}
    res["rows_match"] = bool(len(ite) == report["n_rows"]["test"]); res["metrics_match"] = bool(all(v <= tol for v in res["abs_diff"].values())); res["passed"] = bool(res["rows_match"] and res["metrics_match"] and np.isfinite(p).all())
    res["finite_predictions"] = bool(np.isfinite(p).all()); res["prediction_range"] = [float(np.min(p)), float(np.max(p))]; return res
