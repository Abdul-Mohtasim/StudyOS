"""Task 6b: OVERLOADED SCHEDULE. Target: will the work due in the next 3 days NOT fit in the time the student actually studies? (true minutes the tasks need > focused minutes studied in
those 3 days). Only days with something due are scored. Baselines: the base rate; the app's rule (estimated due minutes > 3 x 1.25 x typical active-day minutes) as a flag and as a ratio.
Models: logistic regression and gradient-boosted trees, calibrated. The warning wording must stay gentle: it is a heads-up about the plan, never a judgement of the student."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    tr = mk["train"]; y = df.overloaded.values; base = float(y[tr].mean()); flag = (df.est_due3.values > 3 * df.rule_capacity.values); out = {"base_rate": np.full(len(df), base)}
    r1 = float(y[tr & flag].mean()) if (tr & flag).any() else base; r0 = float(y[tr & ~flag].mean()) if (tr & ~flag).any() else base; out["app_rule_flag_empirical_rates"] = np.where(flag, r1, r0)
    ratio = (df.est_due3.values / np.maximum(3 * df.rule_capacity.values, 1))[:, None]; lg = Logit(0.1).fit(ratio[tr], y[tr]); out["app_rule_ratio_calibrated"] = lg.predict_proba(ratio); return out
def groups(df): return {"pattern": df["pattern"].values, "recent_activity": df["hist"].values}
def main(data, out, art):
    ctx = load_context(data); df = build_workload(ctx); df = df[df.est_due3 > 0].reset_index(drop=True)
    rep, _ = run_classification("workload_overload", df, OVL_FEATS, "overloaded", ctx, baselines, groups, out, art, notes=["only days with at least one task due in the next 3 days", "label uses the true minutes a task needed (hidden in real life); it is known only in the synthetic data"])
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
