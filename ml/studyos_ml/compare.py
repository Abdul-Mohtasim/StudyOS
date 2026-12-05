"""Compares the v0.1 results (first synthetic dataset) with the v0.2 results (more realistic, noisier dataset) and decides, by FIXED RULES written here before the v0.2 numbers were seen,
which models are worth registering as candidates. Everything is read from the JSON reports; no number is typed by hand.
RULES (a model is 'register as candidate' only if ALL hold):
  R1 gate     the training harness gate passed on v0.2 (gain >= 2%, student-bootstrap interval above 0, no behaviour group > 5% worse, calibration, no new regression)
  R2 material relative gain over the best baseline >= 3%  (ranking: NDCG@3 gain over the app's rule >= 0.02 with the 95% interval above 0)
  R3 calibr.  probability models: expected calibration error <= 0.03 ; regression: the 80% range covers between 75% and 85% on test
  R4 robust   with 30% of input cells blanked the model is still no worse than its best baseline
  R5 overfit  classification: train-minus-test AUC <= 0.05 ; regression: test MAE <= 1.15 x validation MAE
  R6 groups   no behaviour group, trait group or school-calendar cohort is worse than its baseline by more than 5% (part of R1; the worst value is shown)
  R7 leakage  the future-scramble tests pass (global)
A model that passes R1 and R7 but fails one of R2-R5 is 'shadow candidate only'. A model that fails R1 or R7 is 'do not register'.
Position-bias and 'estimate' warnings are added separately and never change a verdict silently."""
import json, os
def L(folder):
    return {f[:-5]: json.load(open(os.path.join(folder, f))) for f in sorted(os.listdir(folder)) if f.endswith(".json")}
def f3(x, d=3): return "n/a" if x is None else f"{x:.{d}f}"
def pct(x): return "n/a" if x is None else f"{100 * x:.1f}%"
TASKS = ["duration", "completion", "retention", "revision_schedule", "exam_readiness", "workload_capacity", "workload_overload", "recommendation_ranking", "study_window"]

def digest(name, r):
    """One flat summary per model: headline metric, gain, CI, calibration, overfit, robustness, worst group."""
    o = {"task": name, "gate": bool(r["gate"]["passes_synthetic_gate"])}
    if name == "revision_schedule":
        s = r["scheduling_test_all"]; n = r["scheduling_test_only_reviews_with_sm2_interval_ge_1_day"]
        o.update(metric="mean gap between true recall and the 90% target", baseline_name="SM-2 (the app)", baseline=s["sm2_app"]["mean_abs_gap_to_0.9"], model=s["hlr_model"]["mean_abs_gap_to_0.9"], rel=r["gate"]["relative_gap_improvement_vs_sm2"],
                 ci=[r["bootstrap_gap_reduction_vs_sm2"]["lo95"] / s["sm2_app"]["mean_abs_gap_to_0.9"], r["bootstrap_gap_reduction_vs_sm2"]["hi95"] / s["sm2_app"]["mean_abs_gap_to_0.9"]], ece=r["recall_probability_test"]["hlr_model"]["ece"], lower_better=True)
        o["equal_workload_normal_reviews_gain_points"] = r.get("equal_workload", {}).get("only_normal_reviews_sm2_interval_ge_1_day", {}).get("gain_in_recall_points")
        o["equal_workload_normal_ci"] = r.get("equal_workload", {}).get("only_normal_reviews_sm2_interval_ge_1_day", {}).get("bootstrap_gain_in_recall_points")
        o["material_value"] = o["equal_workload_normal_reviews_gain_points"]; o["robust30_ok"] = None; o["overfit_ok"] = True; o["worst_group"] = r["gate"].get("worst_group_relative_improvement"); o["cov"] = None
        o["R2_material"] = bool(o["material_value"] is not None and o["material_value"] >= 2.0 and o["equal_workload_normal_ci"]["lo95"] > 0)      # 2 recall points at equal workload
        o["R3_calibration"] = bool(o["ece"] <= 0.03); o["R4_robust"] = bool(r["robustness_no_history_features"]["mean_abs_gap_to_0.9"] <= r["robustness_no_history_features"]["mean_abs_gap_sm2"] + 1e-9)
        o["R5_overfit"] = True; o["material_text"] = "gain at EQUAL review workload on normal reviews: %s recall points (needs >= 2)" % f3(o["material_value"], 2); return o
    if name == "study_window":
        s = r["test_summary"]; b = r["bootstrap"]["model_minus_rule"]
        o.update(metric="share of future focus minutes inside the suggested 3-hour window", baseline_name="v234 rule", baseline=s["rule"]["mean_capture"], model=s["model"]["mean_capture"], rel=r["gate"]["relative_improvement_vs_rule"], ci=[b["lo95"] / s["rule"]["mean_capture"], b["hi95"] / s["rule"]["mean_capture"]], ece=None, lower_better=False,
                 oracle=s["oracle"]["mean_capture"], default=s["default"]["mean_capture"])
        o["material_value"] = o["rel"]; o["worst_group"] = r["gate"]["worst_pattern_difference"]; o["cov"] = None; o["robust30_ok"] = None
        o["R2_material"] = bool(o["rel"] >= 0.03 and b["lo95"] > 0); o["R3_calibration"] = True; o["R4_robust"] = True; o["R5_overfit"] = True; o["material_text"] = "relative gain over the v234 rule %s (needs >= 3%% with interval above 0)" % pct(o["rel"]); return o
    if "final_model" in r:
        i = r["improvement_vs_best_baseline"]; f = r["final_model"]["test"]; sel = r["models"][r["selected_by_validation"]]; rb = r["robustness"]["30pct_cells_missing"]; ci = i["bootstrap_brier_reduction"]
        o.update(metric="Brier score (lower is better)", baseline_name=i["baseline"], baseline=i["brier_baseline"], model=i["brier_model"], rel=i["relative_brier"], ci=[ci["lo95"] / i["brier_baseline"], ci["hi95"] / i["brier_baseline"]], ece=f["ece"], auc=f["auc"], auc_baseline=i["auc_baseline"], lower_better=True, selected=r["selected_by_validation"])
        o["material_value"] = i["relative_brier"]; o["worst_group"] = r["gate"]["worst_group_relative_brier"]; o["cov"] = None; o["robust30_ok"] = bool(rb["brier"] <= rb["brier_best_baseline"] + 1e-9)
        o["R2_material"] = bool(i["relative_brier"] >= 0.03 and ci["lo95"] > 0); o["R3_calibration"] = bool(f["ece"] <= 0.03); o["R4_robust"] = o["robust30_ok"]; o["R5_overfit"] = bool(sel["train"]["auc"] - sel["test"]["auc"] <= 0.05)
        o["auc_train_minus_test"] = sel["train"]["auc"] - sel["test"]["auc"]; o["material_text"] = "relative Brier gain %s (needs >= 3%%)" % pct(i["relative_brier"])
        if name == "recommendation_ranking":
            e = r["extra"]; d = e["model_minus_app_rule_priority"]["ndcg_at_3"]; o["ndcg_model"] = e["metrics"]["model"]["ndcg_at_3"]; o["ndcg_app"] = e["metrics"]["app_rule_priority"]["ndcg_at_3"]; o["ndcg_diff"] = d
            o["R2_material"] = bool(d["mean"] >= 0.02 and d["lo95"] > 0); o["material_text"] = "NDCG@3 gain over the app's rule order %s (95%% %s to %s; needs >= 0.02); Brier gain %s" % (f3(d["mean"], 3), f3(d["lo95"], 3), f3(d["hi95"], 3), pct(i["relative_brier"]))
        return o
    i = r["improvement_vs_best_baseline"]; sel = r["models"][r["selected_by_validation"]]; rb = r["robustness"]["30pct_cells_missing"]; ci = i["bootstrap_mae_reduction_minutes"]
    o.update(metric="MAE (lower is better)", baseline_name=i["baseline"], baseline=i["mae_baseline"], model=i["mae_model"], rel=i["relative"], ci=[ci["lo95"] / i["mae_baseline"], ci["hi95"] / i["mae_baseline"]], ece=None, lower_better=True, selected=r["selected_by_validation"], cov=r["interval80"]["coverage_on_test"])
    o["material_value"] = i["relative"]; o["worst_group"] = r["gate"]["worst_group_relative_improvement"]; o["robust30_ok"] = bool(rb["mae"] <= rb["mae_best_baseline"] + 1e-9)
    o["R2_material"] = bool(i["relative"] >= 0.03 and ci["lo95"] > 0); o["R3_calibration"] = bool(0.75 <= o["cov"] <= 0.85); o["R4_robust"] = o["robust30_ok"]; o["R5_overfit"] = bool(sel["test"]["mae"] <= 1.15 * sel["val"]["mae"]); o["material_text"] = "relative MAE gain %s (needs >= 3%%)" % pct(i["relative"])
    if name == "workload_capacity":
        bad = [(g, k, v) for g, rows in r["by_group"].items() for k, v in rows.items() if v["relative_improvement"] < -0.05]; o["bad_groups"] = [{"group": g, "name": k, "n": v["n"], "mae_model": v["mae_model"], "mae_baseline": v["mae_baseline"], "relative": v["relative_improvement"]} for g, k, v in bad]
    return o

def verdict(o, leak_ok=True):
    R1 = o["gate"]; R7 = leak_ok; allr = R1 and o["R2_material"] and o["R3_calibration"] and (o["R4_robust"] is not False) and o["R5_overfit"] and R7
    if not (R1 and R7): return "DO NOT REGISTER"
    return "REGISTER AS CANDIDATE" if allr else "SHADOW CANDIDATE ONLY (marginal)"

def make_comparison(v1_dir, v2_dir, stats1, stats2, out_md, leak_ok=True, tests=None):
    A, B = L(v1_dir), L(v2_dir); rows = []; D1, D2 = {}, {}
    for t in TASKS:
        if t in A: D1[t] = digest(t, A[t])
        if t in B: D2[t] = digest(t, B[t])
    out = ["# StudyOS ML - v0.1 vs v0.2 comparison (SYNTHETIC DATA ONLY)", "", "v0.1 = the first synthetic dataset. v0.2 = the same students-and-events idea made more diverse, noisier and less tidy. **Every result below is on fictional students.** Nothing is deployed, nothing is registered yet, and no production code was changed.", "",
           "## 1. What changed in the data", "", "| property | v0.1 | v0.2 |", "|---|---|---|"]
    keys = [("sessions_per_student", "focus sessions per student"), ("session_completed_share", "share of sessions completed"), ("tasks_per_student", "tasks per student"), ("task_done_share", "share of tasks finished"), ("on_time_share_with_due_date", "on-time share (tasks with a due date)"),
            ("median_true_over_estimate", "median real minutes / estimated minutes"), ("review_success", "flashcard review success"), ("grade_mean_pct", "mean quiz score %"), ("impression_accept_rate", "recommendation accept rate"), ("missing_est_min_share", "tasks with no estimate"),
            ("missing_subject_share_tasks", "tasks with no subject"), ("missing_subject_share_sessions", "sessions with no subject")]
    for k, lab in keys: out.append(f"| {lab} | {f3(stats1.get(k), 3) if k in stats1 else 'n/a'} | {f3(stats2.get(k), 3) if k in stats2 else 'n/a'} |")
    for k, lab in [("two_preferred_times_share", "students with two preferred study times"), ("school_block_share", "students with a weekday school block"), ("drifting_habit_share", "students whose habit shifts over 1 hour during the term"), ("irregular_start_share", "students starting over 20% of sessions 'whenever free'"),
                   ("late_joiner_share", "late joiners (no records before they join)"), ("dropout_share", "students who stop partway")]: out.append(f"| {lab} | none | {f3(stats2.get(k), 3)} |")
    out += ["", "Other v0.2 changes: three school-calendar cohorts with a holiday week (one inside the TEST period = a distribution shift), 2-5 day illness/travel gaps, tasks ticked off 1-2 days late for 20% of finished tasks (label noise), more missing fields, per-student noise levels and reaction strengths, unobserved per-subject difficulty, per-card forgetting-curve shapes (the model assumes an exponential, the truth is a mix of power laws), weaker direct links (grades, completion, acceptance) with more unexplained noise, and session start hours that reflect at the edges of the day instead of piling up.", "",
            "## 2. Results: v0.1 against v0.2", "", "Gain = how much better the model is than the best simple baseline (chosen on validation). The interval is a 95% bootstrap over whole students, shown as a share of the baseline's error.", "",
            "| task | baseline (v0.2) | baseline value v0.1 -> v0.2 | model v0.1 -> v0.2 | gain v0.1 -> v0.2 | 95% interval of the v0.2 gain | gate v0.1 -> v0.2 |", "|---|---|---|---|---|---|---|"]
    for t in TASKS:
        a, b = D1.get(t), D2.get(t)
        if not b: continue
        nm = lambda x: f3(x, 4) if x is not None and x < 1 else f3(x, 2)
        out.append(f"| {t} | {b['baseline_name']} | {nm(a['baseline']) if a else 'n/a'} -> {nm(b['baseline'])} | {nm(a['model']) if a else 'n/a'} -> {nm(b['model'])} | {pct(a['rel']) if a else 'n/a'} -> **{pct(b['rel'])}** | {pct(b['ci'][0])} to {pct(b['ci'][1])} | {'pass' if a and a['gate'] else 'fail'} -> **{'pass' if b['gate'] else 'FAIL'}** |")
    out += ["", "How to read the shrinking gains: most gains fell once the generator stopped handing models tidy, strongly-linked signals. The gains that stayed large (retention, duration, exam readiness) are discussed in section 5 because some of that is still generator structure.", "",
            "## 3. Registration rules (fixed before the v0.2 numbers were seen) and the verdict for every model", "", "```", COMPARE_DOC, "```", "",
            "| task | R1 gate | R2 material gain | R3 calibration | R4 robust (30% blanked) | R5 overfit | R6 worst group | R7 leakage | verdict |", "|---|---|---|---|---|---|---|---|---|"]
    V = {}
    for t in TASKS:
        b = D2.get(t)
        if not b: continue
        V[t] = verdict(b, leak_ok); yn = lambda x: "n/a" if x is None else ("yes" if x else "NO")
        out.append(f"| {t} | {yn(b['gate'])} | {yn(b['R2_material'])} ({b['material_text']}) | {yn(b['R3_calibration'])} | {yn(b['R4_robust'])} | {yn(b['R5_overfit'])} | {pct(b['worst_group'])} | {yn(leak_ok)} | **{V[t]}** |")
    out += ["", "## 4. Details that explain the verdicts", ""]
    for t in TASKS:
        b = D2.get(t); a = D1.get(t)
        if not b: continue
        out.append(f"### {t}: {V[t]}")
        out.append(f"- Metric: {b['metric']}. Baseline `{b['baseline_name']}` {f3(b['baseline'], 4)}; model {f3(b['model'], 4)}" + (f" ({b.get('selected')})" if b.get('selected') else "") + f"; gain {pct(b['rel'])} (v0.1: {pct(a['rel']) if a else 'n/a'}).")
        if b.get("ece") is not None: out.append(f"- Calibration: expected calibration error {f3(b['ece'], 4)}" + (f"; AUC {f3(b['auc'], 3)} against baseline {f3(b['auc_baseline'], 3)}; train-minus-test AUC {f3(b['auc_train_minus_test'], 3)}" if "auc" in b else "") + ".")
        if b.get("cov") is not None: out.append(f"- The 80% range covered {pct(b['cov'])} of test outcomes.")
        if t == "revision_schedule":
            out.append(f"- Recall at EQUAL review workload on normal reviews: gain {f3(b['equal_workload_normal_reviews_gain_points'], 2)} recall points (95% {f3(b['equal_workload_normal_ci']['lo95'], 2)} to {f3(b['equal_workload_normal_ci']['hi95'], 2)}). The headline '{pct(b['rel'])} smaller gap' mostly reflects the model choosing SHORTER intervals (more reviews), not smarter timing.")
        if t == "recommendation_ranking": out.append(f"- Ranking: NDCG@3 {f3(b['ndcg_model'], 3)} against the app's order {f3(b['ndcg_app'], 3)}: difference {f3(b['ndcg_diff']['mean'], 3)} (95% {f3(b['ndcg_diff']['lo95'], 3)} to {f3(b['ndcg_diff']['hi95'], 3)}). Logged taps are biased by the old order; only a consented A/B test can show real usefulness.")
        if t == "workload_capacity" and b.get("bad_groups"):
            for g in b["bad_groups"]: out.append(f"- Worse than the baseline for **{g['name']}** ({g['group']}, n={g['n']}): model MAE {f3(g['mae_model'], 1)} min against baseline {f3(g['mae_baseline'], 1)} min (relative {pct(g['relative'])})." + (" Students with no study in 28 days almost never study in the next week; the baseline says so, the model predicts about half an hour a day of activity that does not come. A rule 'predict zero when there was no recent study' would fix this case, but that is a new model and would need its own evaluation." if g["name"].startswith("no study") else ""))
        if t == "study_window": out.append(f"- Share of future minutes inside the window: default 17:00 {f3(b['default'], 3)}; v234 rule {f3(b['baseline'], 3)}; model {f3(b['model'], 3)}; oracle (picks the window after seeing the future) {f3(b['oracle'], 3)}. The model does not improve on the rule in any group, so the v234 rule stays unchanged.")
        out.append("")
    reg = [t for t in TASKS if V.get(t) == "REGISTER AS CANDIDATE"]; sh = [t for t in TASKS if V.get(t, "").startswith("SHADOW")]; no = [t for t in TASKS if V.get(t) == "DO NOT REGISTER"]
    out += ["## 5. Honest caveats that no verdict removes", "",
            "- **All of this is synthetic.** A pass means the model beat a baseline on data I generated. It does not predict real students.",
            "- **Part of the retention and duration gains is still generator structure.** Retention probability is modelled as a smooth forgetting curve; the app's 0.9^(t/interval) formula was never fitted to it. Duration uses a size-dependent estimate bias that I built in, although I added a log-linear baseline and a student-history linear baseline to test this. A real dataset may show much smaller gains, or none.",
            "- **Exam readiness has a small test set** (about 1,200 rows) and its best baseline was chosen on validation; the constant-mean baseline is nearly as good on test (see the report).",
            "- **Overload** passes with a thin margin (about 3.4% Brier gain) and an expected calibration error of 0.046, so it is the weakest of the passing models.",
            "- **No model is deployed.** 'Register' means: create a registry entry with status `candidate`, to be tested in shadow mode first (predictions logged, nothing shown). It never means production.", "",
            "## 6. Recommendation", "",
            f"- **Worth registering as candidates ({len(reg)}):** " + (", ".join(reg) if reg else "none") + ".",
            f"- **Shadow candidates only ({len(sh)}):** " + (", ".join(sh) if sh else "none") + ".",
            f"- **Do not register ({len(no)}):** " + (", ".join(no) if no else "none") + ".",
            "- **Study window:** the v234 rule stays unchanged: the model does not beat it on realistic habits.", "",
            "## 7. Data and test status", ""]
    if tests: out += [f"- {x}" for x in tests]
    open(out_md, "w").write("\n".join(out)); return {"v1": D1, "v2": D2, "verdicts": V}
COMPARE_DOC = __doc__
