"""Scores a saved model artifact from its JSON alone (NumPy only). This is the REFERENCE implementation of how an artifact is applied: same median imputation and missing
flags, same standardisation, same tree walk (a row goes RIGHT when x >= threshold), same Platt calibration. A later Node.js port must reproduce this file's outputs exactly,
and the registry refuses to register an artifact whose scored test metrics differ from the training report (see parity.py)."""
import numpy as np

ARTIFACT_FORMAT = "studyos-model-artifact/1"
def _sig(z): return 1.0 / (1.0 + np.exp(-np.clip(z, -35, 35)))

def prep_apply(prep, data):
    """data: {column: array}. Returns the float32 matrix the model was trained on (medians from TRAINING rows; one 0/1 flag per column that had gaps in training)."""
    cols, miss = prep["cols"], prep["missing_indicators"]; n = len(np.asarray(data[cols[0]]))
    X = np.empty((n, len(cols) + len(miss)), dtype=np.float32)
    def as32(c):
        # A value counts as MISSING when it is NaN/None, +-infinity, or too large to be a 32-bit float (the model works in 32 bits; 1e39 would silently become infinity).
        with np.errstate(over="ignore"): return np.asarray(data[c], dtype=float).astype(np.float32)
    for j, c in enumerate(cols):
        v = as32(c); X[:, j] = np.where(np.isfinite(v), v, np.float32(prep["median"][c]))
    for k, c in enumerate(miss): X[:, len(cols) + k] = (~np.isfinite(as32(c))).astype(float)
    return X

def _linear(m, X):
    X = np.asarray(X, np.float32).astype(np.float64); Z = (X - np.asarray(m["mu"])) / np.asarray(m["sd"]); w = np.asarray(m["w"])
    return Z @ w + m["b"] if m["type"] == "ridge" else Z @ w[1:] + w[0]

def _gbm(m, X):
    X = np.asarray(X, np.float32).astype(np.float64); n = len(X); F = np.full(n, float(m["init"])); idx = np.arange(n)
    for t in m["trees"]:
        nid = np.zeros(n, dtype=np.int64)
        for lv in t["levels"]:
            f = np.asarray(lv["feature"], dtype=np.int64)[nid]; th = np.asarray(lv["threshold"], dtype=np.float64)[nid]; nid = 2 * nid + (X[idx, f] >= th).astype(np.int64)
        F += np.asarray(t["leaf"], dtype=np.float64)[nid]
    return F

def raw_score(model, X):
    """Regression: the predicted value (log-minutes for log-target models). Classification: the decision value (log-odds)."""
    return _gbm(model, X) if model["type"] == "gbm" else _linear(model, X)

def is_classifier(art): return "threshold" in art

def predict(art, data):
    """Returns a dict. Regression: value (+ 80% range). Classification: probability (calibrated if the artifact has a calibrator)."""
    X = prep_apply(art["prep"], data); raw = raw_score(art["model"], X)
    if is_classifier(art):
        p = _sig(raw)
        if art.get("calibration"):
            c = art["calibration"]      # (the calibrator input is rounded to 32-bit, as in training)
            z = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6))); zs = (z.astype(np.float32).astype(np.float64) - c["mu"][0]) / c["sd"][0]; p = _sig(c["w"][0] + c["w"][1] * zs)
        return {"kind": "probability", "p": p, "threshold": art["threshold"], "raw": raw}
    if art.get("log_target"):
        lo, hi = art["interval_log_offsets"]; r = np.clip(raw, -30.0, 30.0)         # exp(30) = 1e13 minutes: far beyond anything real; stops absurd inputs from overflowing to infinity
        return {"kind": "value", "value": np.exp(r), "low80": np.exp(r + lo), "high80": np.exp(r + hi), "raw": raw}
    lo, hi = art["interval_log_offsets"]; return {"kind": "value", "value": raw, "low80": raw + lo, "high80": raw + hi, "raw": raw}
