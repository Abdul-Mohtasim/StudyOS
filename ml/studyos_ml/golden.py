"""Golden test vectors for porting the scorer to another language. For each registered model: real untouched-test-set rows (random ones, rows with missing values) plus hand-made edge rows
(all missing, zeros, one column missing, +-1e6, 0.1 and 1/3 that round differently in 32 bits, 1e39 / infinity that count as missing, 3e38 the largest 32-bit values), each with the
output of the Python reference scorer. A port is correct only if it reproduces every row (see node_scorer/test/run_tests.js). Inputs: null = missing; the strings "Infinity" and "-Infinity"
stand for the non-finite numbers JSON cannot hold."""
import hashlib
from studyos_ml.core import *
from studyos_ml.features import *
from studyos_ml.parity import TASK_BUILD
from studyos_ml.scoring import predict, prep_apply, raw_score, is_classifier

def _enc(x):
    x = float(x)
    if np.isnan(x): return None
    if np.isinf(x): return "Infinity" if x > 0 else "-Infinity"
    return x
def make_golden(task, data_dir, report, artifact, artifact_rel, artifact_sha, out_path, n_random=150, n_missing=100, seed=13):
    ctx = load_context(data_dir); build, ycol = TASK_BUILD[task]; df = restrict(build(ctx), ctx["split"]); mk = make_masks(df, ctx["split"]); ite = np.nonzero(mk["test"])[0]
    cols = list(dict.fromkeys(artifact["prep"]["cols"])); M = df.iloc[ite][cols].values.astype(np.float64); rng = np.random.default_rng(seed)
    has_nan = np.isnan(M).any(1); idx = np.arange(len(M)); pick_r = rng.choice(idx, min(n_random, len(idx)), replace=False)
    pick_n = rng.choice(idx[has_nan], min(n_missing, int(has_nan.sum())), replace=False) if has_nan.any() else np.array([], int); pick = np.unique(np.concatenate([pick_r, pick_n]))
    rows = [("real_test_row", M[i].copy()) for i in pick]; r0 = M[pick[0]].copy(); nc = len(cols)
    def edge(name, v): rows.append(("edge:" + name, np.asarray(v, dtype=np.float64)))
    edge("all_missing", np.full(nc, np.nan)); edge("all_zero", np.zeros(nc)); edge("all_plus_1e6", np.full(nc, 1e6)); edge("all_minus_1e6", np.full(nc, -1e6)); edge("all_3e38_largest_32bit", np.full(nc, 3e38)); edge("all_minus_3e38", np.full(nc, -3e38))
    edge("all_1e39_counts_as_missing", np.full(nc, 1e39)); edge("all_infinity_counts_as_missing", np.full(nc, np.inf)); edge("all_minus_infinity_counts_as_missing", np.full(nc, -np.inf)); edge("all_tiny_1e-45", np.full(nc, 1e-45))
    edge("real_row_alternating_missing", np.where(np.arange(nc) % 2 == 0, np.nan, r0)); edge("real_row_values_0.1", np.full(nc, 0.1)); edge("real_row_values_one_third", np.full(nc, 1.0 / 3.0)); edge("real_row_values_2_over_3", np.full(nc, 2.0 / 3.0))
    for j in range(min(nc, 6)):
        for lab, val in (("missing", np.nan), ("plus_1e6", 1e6), ("minus_1e6", -1e6), ("1e39_missing", 1e39), ("infinity_missing", np.inf)):
            v = r0.copy(); v[j] = val; edge(f"real_row_{cols[j]}_{lab}", v)
    A = np.vstack([r for _, r in rows]); data = {c: A[:, j] for j, c in enumerate(cols)}; out = predict(artifact, data); raw = out["raw"]
    exp = {"raw": [float(x) for x in raw]}
    if is_classifier(artifact): exp.update({"kind": "probability", "p": [float(x) for x in out["p"]], "threshold": artifact["threshold"]})
    else: exp.update({"kind": "value", "value": [float(x) for x in out["value"]], "low80": [float(x) for x in out["low80"]], "high80": [float(x) for x in out["high80"]]})
    g = {"format": "studyos-golden/1", "task": task, "version": artifact["version"], "artifact_path": artifact_rel, "artifact_sha256": artifact_sha, "columns": cols, "n_rows": len(rows), "n_real_rows": int(len(pick)), "n_edge_rows": len(rows) - int(len(pick)),
         "n_real_rows_with_missing_values": int(has_nan[pick].sum()), "sources": [s for s, _ in rows], "rows": [[_enc(x) for x in r] for _, r in rows], "expected": exp, "generated_from": "ml/studyos_ml/scoring.py (Python reference scorer)", "synthetic": True,
         "scoring_py_sha256": hashlib.sha256(open(os.path.join(os.path.dirname(os.path.abspath(__file__)) if "__file__" in globals() else ".", "scoring.py"), "rb").read()).hexdigest() if False else None}
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w") as f: json.dump(g, f, separators=(",", ":"), allow_nan=False)
    return {"task": task, "rows": g["n_rows"], "real": g["n_real_rows"], "with_missing": g["n_real_rows_with_missing_values"], "edge": g["n_edge_rows"], "bytes": os.path.getsize(out_path), "finite": bool(np.isfinite(raw).all())}
