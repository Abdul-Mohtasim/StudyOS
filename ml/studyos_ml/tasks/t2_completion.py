"""Task 2: TASK COMPLETION PROBABILITY. Target: will this task be finished by its due date? Predicted when the task is created, from what the app knows then.
Baselines: the overall rate; the student's own shrunk on-time history. Models: logistic regression and gradient-boosted trees, Platt-calibrated on validation."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    tr = mk["train"]; base = float(df.y[tr].mean())
    return {"overall_rate": np.full(len(df), base), "student_history_rate": np.clip(df.h_rate.values, 0.02, 0.98)}
def groups(df): return {"pattern": df["pattern"].values, "history_size": df["hist"].values, "due_distance": df["offset_bin"].values}
def main(data, out, art):
    ctx = load_context(data); df = build_completion(ctx)
    rep, _ = run_classification("completion", df, COMP_FEATS, "y", ctx, baselines, groups, out, art, notes=["label = finished on or before the due date; tasks without a due date are excluded", "history uses only tasks whose due date had already passed"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
