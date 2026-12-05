"""Task 1: STUDY DURATION. Target: the minutes a task really takes (measured from linked focus sessions). Baselines: the student's own estimate; a log-log fit on the estimate alone (the strongest model that ignores history);
estimate x the global median ratio; and a re-implementation of the app's v234 rule (history ratio per subject, else overall, ignored when under 15% different).
Models: ridge and gradient-boosted trees on log-minutes. Only measured, finished tasks are used (the app can only learn from linked sessions)."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    tr = mk["train"]; med = float(np.median((df.y / df.est)[tr])); est = df.est.values
    n_k, m_k, n_s, m_s = df.h_n_subject.values, df.h_mean_logratio_subject.values, df.h_n_past.values, df.h_mean_logratio.values
    r = np.where(n_k >= 3, np.exp(np.nan_to_num(m_k)), np.where(n_s >= 3, np.exp(np.nan_to_num(m_s)), 1.0)); r = np.where(np.abs(r - 1) < .15, 1.0, r)
    ok = tr & np.isfinite(np.log(df.est.values)); b, a = np.polyfit(np.log(df.est.values[ok]), np.log(df.y.values[ok]), 1)      # log(minutes) = a + b log(estimate), fitted on training rows only
    hm = df.h_mean_logratio.values.astype(float); hmu = float(np.nanmean(hm[tr])); hf = np.where(np.isfinite(hm), hm - hmu, 0.0); ls = np.log(est)
    A = np.vstack([np.ones(tr.sum()), ls[tr], hf[tr]]).T; coef = np.linalg.lstsq(A, np.log(df.y.values[tr]), rcond=None)[0]                 # 3-parameter fit on training rows: log(minutes) ~ log(estimate) + the student's own past log-ratio
    return {"as_estimated": est, "estimate_x_global_median_ratio": est * med, "log_linear_on_estimate_only": np.exp(a + b * np.log(est)), "v234_rule_geometric_mean_variant": est * r, "linear_log_with_student_history": np.exp(coef[0] + coef[1] * ls + coef[2] * hf)}
def groups(df): return {"pattern": df["pattern"].values, "history_size": df["hist"].values, "estimate_missing": np.where(df.est_missing.values > 0, "missing", "given")}
def main(data, out, art):
    ctx = load_context(data); df = build_duration(ctx)
    rep, _ = run_regression("duration", df, DUR_FEATS, "y", ctx, baselines, groups, out, art, log_target=True, notes=["target = true minutes (measured); intervals are 80% from validation residuals", "v234 rule re-implemented with the geometric mean of past ratios instead of the median"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
