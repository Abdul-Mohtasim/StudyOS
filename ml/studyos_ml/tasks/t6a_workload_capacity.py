"""Task 6a: WORKLOAD / STUDY CAPACITY. Target: total focused minutes the student will really study in the next 7 days. Baselines: last week's total; the app's v234 forecast
(recency-weighted mean of the last 4 weekly totals, weights 0.6^k); the 4-week average. Models: ridge and gradient-boosted trees. Used for capacity, never as a target for the student."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    w = np.array([1, .6, .36, .216]); wk = np.vstack([df.h_week1, df.h_week2, df.h_week3, df.h_week4]).T.astype(float); have = (df.day.values[:, None] >= 7 * (np.arange(4)[None, :] + 1))
    v234 = np.where(have.all(1), (wk * w).sum(1) / w.sum(), df.h_week1.values)
    return {"last_week_total": df.h_week1.values.astype(float), "v234_recency_weighted_4_weeks": v234, "four_week_average": df.h_min28.values.astype(float) / 4.0}
def groups(df): return {"pattern": df["pattern"].values, "recent_activity": df["hist"].values}
def main(data, out, art):
    ctx = load_context(data); df = build_workload(ctx)
    rep, _ = run_regression("workload_capacity", df, CAP_FEATS, "y7", ctx, baselines, groups, out, art, log_target=False, notes=["target = completed focus minutes in the next 7 days", "rows are every 2nd day per student; bootstrap resamples whole students"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
