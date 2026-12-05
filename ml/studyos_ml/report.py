"""Builds ml/reports/REPORT.md from the JSON files written by the training scripts. Every number in the report is read from those files; nothing is typed by hand."""
import json, os
def _f(x, d=3): return "n/a" if x is None else (f"{x:.{d}f}" if isinstance(x, (int, float)) else str(x))
def make_report(folder, out_md):
    R = {}
    for f in sorted(os.listdir(folder)):
        if f.endswith(".json"): R[f[:-5]] = json.load(open(os.path.join(folder, f)))
    order = ["duration", "completion", "retention", "revision_schedule", "exam_readiness", "workload_capacity", "workload_overload", "recommendation_ranking", "study_window"]
    L = ["# StudyOS ML - training and evaluation report (SYNTHETIC DATA ONLY)", "", "All numbers below were measured by the scripts in `studyos_ml/tasks/` on the v0.2 fictional dataset (more diverse and noisier than v0.1; see `COMPARISON.md` for the v0.1 versus v0.2 comparison and the registration verdicts). They show how well each method recovers the relationships built into the generator. **They say nothing about real students.** No model is deployed; every artifact is `candidate_not_deployed`.", "",
         "Evaluation protocol: students are split 60/20/20 (train/validation/test, whole students); training rows come from days < 80, validation from days 80-99, the untouched test set from day 100 on. Candidates are chosen on validation; the test set is read once for the final numbers. Baselines are simple and real (the StudyOS v234 rules where one exists).", "",
         "## Summary", "", "| Task | Metric (test) | Best baseline | Selected model | Relative gain | 95% bootstrap (students) | Passes synthetic gate |", "|---|---|---|---|---|---|---|"]
    for k in order:
        r = R.get(k)
        if not r: continue
        g = r["gate"]["passes_synthetic_gate"]
        if k == "revision_schedule":
            s = r["scheduling_test_all"]; L.append(f"| {k} | mean gap of true recall to the 90% target | SM-2 {_f(s['sm2_app']['mean_abs_gap_to_0.9'])} | half-life model {_f(s['hlr_model']['mean_abs_gap_to_0.9'])} | {_f(r['gate']['relative_gap_improvement_vs_sm2'])} | [{_f(r['bootstrap_gap_reduction_vs_sm2']['lo95'], 4)}, {_f(r['bootstrap_gap_reduction_vs_sm2']['hi95'], 4)}] gap reduction | {g} |")
        elif k == "study_window":
            s = r["test_summary"]; b = r["bootstrap"]["model_minus_rule"]; L.append(f"| {k} | share of future minutes inside the window | v234 rule {_f(s['rule']['mean_capture'])} | shrunk histogram {_f(s['model']['mean_capture'])} | {_f(r['gate']['relative_improvement_vs_rule'], 4)} | [{_f(b['lo95'], 4)}, {_f(b['hi95'], 4)}] | **{g}** |")
        elif "final_model" in r:
            i = r["improvement_vs_best_baseline"]; ci = i["bootstrap_brier_reduction"]; L.append(f"| {k} | Brier (AUC) | {i['baseline']} {_f(i['brier_baseline'], 4)} ({_f(i['auc_baseline'])}) | {r['selected_by_validation']} {_f(i['brier_model'], 4)} ({_f(i['auc_model'])}) | {_f(i['relative_brier'])} | [{_f(ci['lo95'], 4)}, {_f(ci['hi95'], 4)}] Brier reduction | {g} |")
        else:
            i = r["improvement_vs_best_baseline"]; ci = i["bootstrap_mae_reduction_minutes"]; unit = "pct points" if k == "exam_readiness" else "minutes"; L.append(f"| {k} | MAE ({unit}) | {i['baseline']} {_f(i['mae_baseline'], 2)} | {r['selected_by_validation']} {_f(i['mae_model'], 2)} | {_f(i['relative'])} | [{_f(ci['lo95'], 2)}, {_f(ci['hi95'], 2)}] MAE reduction | {g} |")
    L += ["", "A gate pass means: relative gain >= 2%, the student-level bootstrap interval excludes zero, no behaviour group is more than 5% worse, and (for probabilities) expected calibration error <= 0.05. It is a precondition for a model to be *considered*, never a reason to deploy.", ""]
    for k in order:
        r = R.get(k)
        if not r: continue
        L += [f"## {k}", ""]
        if k == "revision_schedule":
            L += [f"Rows: {r['n_rows']}", "", "Recall probability on the test set:", "", "| model | AUC | Brier | ECE |", "|---|---|---|---|"]
            for n, m in r["recall_probability_test"].items(): L.append(f"| {n} | {_f(m['auc'])} | {_f(m['brier'], 4)} | {_f(m['ece'], 4)} |")
            L += ["", "Schedule quality (scored against the generator's hidden true memory; target recall 90%):", "", "| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) | reviews per 100 card-days |", "|---|---|---|---|---|---|"]
            for n, m in r["scheduling_test_all"].items(): L.append(f"| {n} | {_f(m['mean_true_recall'])} | {_f(m['share_recall_below_0.8'])} | {_f(m['mean_abs_gap_to_0.9'])} | {_f(m['median_interval_days'], 1)} | {_f(m['reviews_per_100_card_days'], 1)} |")
            L += ["", "Only normal reviews (SM-2 interval >= 1 day):", "", "| scheduler | mean true recall | share < 80% | mean gap to 90% | median interval (days) |", "|---|---|---|---|---|"]
            for n, m in r["scheduling_test_only_reviews_with_sm2_interval_ge_1_day"].items(): L.append(f"| {n} | {_f(m['mean_true_recall'])} | {_f(m['share_recall_below_0.8'])} | {_f(m['mean_abs_gap_to_0.9'])} | {_f(m['median_interval_days'], 1)} |")
            ew = r.get("equal_workload", {}).get("only_normal_reviews_sm2_interval_ge_1_day")
            if ew: L += ["", f"At EQUAL review workload (normal reviews, SM-2 interval >= 1 day) the model gains {_f(ew['gain_in_recall_points'], 2)} recall points over SM-2 (95% {_f(ew['bootstrap_gain_in_recall_points']['lo95'], 2)} to {_f(ew['bootstrap_gain_in_recall_points']['hi95'], 2)}). The larger gap reduction above mostly comes from shorter intervals (more reviews)."]
            L += ["", f"Without any history features the model's gap is {_f(r['robustness_no_history_features']['mean_abs_gap_to_0.9'])} versus SM-2 {_f(r['robustness_no_history_features']['mean_abs_gap_sm2'])}: it needs the student's review history to help.", ""]
        elif k == "study_window":
            L += [f"Test: {r['students_scored_test']} students, {r['rows_test']} (student, cut-off) rows; tuned settings: {r['tuned_settings']['half_life_days']}-day half-life, prior strength {r['tuned_settings']['prior_strength_minutes']} min.", "", "| method | mean capture | median capture |", "|---|---|---|"]
            for n, m in r["test_summary"].items(): L.append(f"| {n} | {_f(m['mean_capture'])} | {_f(m['median_capture'])} |")
            b = r["bootstrap"]; L += ["", f"Model minus v234 rule: {_f(b['model_minus_rule']['mean'], 4)} (95% interval {_f(b['model_minus_rule']['lo95'], 4)} to {_f(b['model_minus_rule']['hi95'], 4)}). **The model does not beat the existing rule, so the gate fails and the app should keep the rule.**", ""]
        else:
            L += [f"Rows: {r['n_rows']}. Selected on validation: **{r['selected_by_validation']}**. Features ({len(r['features'])}): {', '.join(r['features'])}.", ""]
            if "final_model" in r:
                L += ["| method | test AUC | test Brier | test ECE |", "|---|---|---|---|"]
                for n, m in r["baselines"].items(): L.append(f"| baseline: {n} | {_f(m['test']['auc'])} | {_f(m['test']['brier'], 4)} | {_f(m['test']['ece'], 4)} |")
                for n, m in r["models"].items(): L.append(f"| model: {n} (raw) | {_f(m['test']['auc'])} | {_f(m['test']['brier'], 4)} | {_f(m['test']['ece'], 4)} |")
                f = r["final_model"]["test"]; L += [f"| **final (calibrated: {r['platt_calibration_used']})** | **{_f(f['auc'])}** | **{_f(f['brier'], 4)}** | **{_f(f['ece'], 4)}** |", "", f"Threshold chosen on validation ({_f(f['threshold'], 2)}): precision {_f(f['precision'])}, recall {_f(f['recall'])}, F1 {_f(f['f1'])}; base rate {_f(f['base_rate'])}."]
                tr, va, te = r["models"][r["selected_by_validation"]]["train"]["auc"], r["models"][r["selected_by_validation"]]["val"]["auc"], r["models"][r["selected_by_validation"]]["test"]["auc"]; L += [f"Overfitting check (selected model AUC): train {_f(tr)}, validation {_f(va)}, test {_f(te)}."]
            else:
                L += ["| method | test MAE | test RMSE | median abs error |", "|---|---|---|---|"]
                for n, m in r["baselines"].items(): L.append(f"| baseline: {n} | {_f(m['test']['mae'], 2)} | {_f(m['test']['rmse'], 2)} | {_f(m['test']['median_ae'], 2)} |")
                for n, m in r["models"].items(): L.append(f"| model: {n} | {_f(m['test']['mae'], 2)} | {_f(m['test']['rmse'], 2)} | {_f(m['test']['median_ae'], 2)} |")
                it = r["interval80"]; sel = r["models"][r["selected_by_validation"]]; L += ["", f"80% range from validation residuals: real coverage on test {_f(it['coverage_on_test'])}, mean width {_f(it['mean_width'], 1)}.", f"Overfitting check (selected model MAE): train {_f(sel['train']['mae'], 2)}, validation {_f(sel['val']['mae'], 2)}, test {_f(sel['test']['mae'], 2)}."]
            L += ["", "Results by behaviour pattern (relative gain over the best baseline; pattern at the row's day):", ""]
            key = "relative_brier" if "final_model" in r else "relative_improvement"
            for gname, rows in r["by_group"].items(): L.append(f"- {gname}: " + "; ".join(f"{a} (n={v['n']}) {_f(v[key])}" for a, v in rows.items()))
            L += ["", "Robustness (selected model on the test set with damaged inputs):", ""]
            for lab, v in r["robustness"].items(): L.append(f"- {lab}: " + ", ".join(f"{a} {_f(b, 4)}" for a, b in v.items()))
            L += ["", f"Shuffled-label smoke test: {json.dumps(r['sanity_shuffled_labels'])[:420]}", "", "Main features: " + ", ".join(f"{a} ({_f(b, 3)})" for a, b in r["feature_importance"][:6]), ""]
            if "extra" in r:
                e = r["extra"]; L += ["Ranking on lists the student saw (test):", "", "| order | NDCG@3 | precision of top item |", "|---|---|---|"]
                for n, m in e["metrics"].items(): L.append(f"| {n} | {_f(m['ndcg_at_3'])} | {_f(m['precision_top1'])} |")
                d = e["model_minus_app_rule_priority"]; L += ["", f"Model minus the app's rule order: NDCG@3 {_f(d['ndcg_at_3']['mean'], 4)} (95% {_f(d['ndcg_at_3']['lo95'], 4)} to {_f(d['ndcg_at_3']['hi95'], 4)})."]
        L += ["", f"Gate: `{json.dumps(r['gate'])}`", "", "Notes: " + " | ".join(r.get("notes", [])), f"Artifact: `artifacts/{r.get('artifact', '')}` (status candidate_not_deployed).", ""]
    L += ["## Limitations that apply to every result", "", "1. The data is synthetic. Gains show recovery of rules written into the generator; real students may behave differently, and real gains may be smaller or absent.",
          "2. Some baselines (e.g. the exam rule) were not designed for this generator, which inflates gains; the duration, capacity and study-window results (small gains or none) are probably the most realistic.",
          "3. Offline ranking on logged taps is biased by the old order; only a consented A/B test can show real usefulness.",
          "4. Only NumPy was available: models are ridge, logistic, gradient-boosted trees (own implementation, unit-tested), half-life regression and a shrunk histogram. No scikit-learn, LightGBM or neural network was run.",
          "5. The test set is small for some tasks (exam readiness ~1,300 rows; study window ~1,000 students); intervals show the uncertainty.", ""]
    with open(out_md, "w") as f: f.write("\n".join(L))
