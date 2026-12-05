"""Task 5: EXAM READINESS. Target: the exam result in percent, estimated 3, 7 or 14 days before the exam from what StudyOS knows then (study minutes in the subject,
task coverage, flashcard recall, earlier quiz scores, open work, time left). The product shows this ONLY as an estimate with a range, never as a promise.
Baselines: the constant mean; the student's earlier quiz average in the subject (or overall); and the app's rule (readiness.js) both raw and linearly rescaled to percent.
Models: ridge and gradient-boosted trees. An 80% range comes from validation residuals; its real coverage on the test set is reported."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    tr = mk["train"]; mean = float(df.y[tr].mean()); qz = np.where(np.isfinite(df.h_quiz_mean.values), df.h_quiz_mean.values, np.where(np.isfinite(df.h_allquiz_mean.values), df.h_allquiz_mean.values, mean))
    r = df.rule_readiness.values.astype(float); ok = tr & np.isfinite(r); A = np.vstack([r[ok], np.ones(ok.sum())]).T; coef = np.linalg.lstsq(A, df.y.values[ok].astype(float), rcond=None)[0]
    return {"constant_mean": np.full(len(df), mean), "past_quiz_average": qz, "app_rule_raw_percent": np.where(np.isfinite(r), r, mean), "app_rule_rescaled_to_percent": np.where(np.isfinite(r), coef[0] * r + coef[1], mean)}
def groups(df): return {"pattern": df["pattern"].values, "past_quizzes": df["quiz_bin"].values, "time_before_exam": df["k_bin"].values}
def main(data, out, art):
    ctx = load_context(data); df = build_exam(ctx)
    rep, _ = run_regression("exam_readiness", df, EXAM_FEATS, "y", ctx, baselines, groups, out, art, log_target=False, notes=["target = exam percentage; shown to students only as an estimate with a range", "rows for one exam at 3/7/14 days before share a label; bootstrap resamples whole students"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
