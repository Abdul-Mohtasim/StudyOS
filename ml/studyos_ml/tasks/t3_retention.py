"""Task 3: KNOWLEDGE RETENTION. Target: did the student recall the card when it was reviewed? Features: how long since the last review, the scheduled interval, the card's
SM-2 state (ease, repetitions, lapses), its last outcomes, and the student's own earlier recall rate. Baselines: the overall rate; the app's own formula
0.9^(elapsed/interval) from retention.js; the student's shrunk past recall rate. Models: logistic regression and gradient-boosted trees, Platt-calibrated.
The model's probability is an ESTIMATE of recall, never a measurement of what the student knows."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    base = float(df.y[mk["train"]].mean()); iv = np.maximum(df.interval.values.astype(float), 0.5)
    return {"overall_rate": np.full(len(df), base), "app_formula_0.9^(elapsed/interval)": np.clip(0.9 ** (df.elapsed.values / iv), 0.01, 0.99), "student_history_rate": np.clip(df.h_rate_student.values, 0.02, 0.98)}
def groups(df): return {"pattern": df["pattern"].values, "interval": df["interval_bin"].values, "lateness": df["late_bin"].values}
def main(data, out, art):
    ctx = load_context(data); df = build_retention(ctx)
    rep, _ = run_classification("retention", df, RET_FEATS, "y", ctx, baselines, groups, out, art, notes=["rows = reviews after the first one (the first has no elapsed time)", "recall probability is an estimate from review history"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
