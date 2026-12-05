"""Builds registry/ from the training outputs. Everything registered is read from files that the training and evaluation scripts wrote (reports, artifacts, parity, leakage evidence);
the only hand-written text is the fallback map (which existing StudyOS code is used when a model may not be) and general notes."""
import json, os
from studyos_ml.registry import Registry, artifacts_outside_app
from studyos_ml.features import feature_schemas

FALLBACKS = {"duration": "backend/src/services/intel/durations.js", "completion": None, "retention": "backend/src/services/intel/retention.js", "exam_readiness": "backend/src/services/intel/readiness.js",
             "workload_capacity": "backend/src/services/intel/predict.js", "workload_overload": "backend/src/services/intel/priority.js", "recommendation_ranking": "backend/src/services/intel/recommend.js",
             "revision_schedule": "backend/src/utils/srs.js", "study_window": "backend/src/services/intel/planner.js"}
FALLBACK_NOTE = {"completion": "none: StudyOS v234 has no task-completion probability, so without the model the feature stays hidden"}
ORDER = ["retention", "exam_readiness", "duration", "completion", "workload_overload", "revision_schedule", "workload_capacity", "recommendation_ranking", "study_window"]

def caveats_from(name, r):
    out = ["Every number was measured on SYNTHETIC students; real performance is unknown until it is measured on real, consented data.", "The output is an ESTIMATE, never a guarantee, and must be shown with its uncertainty."]
    for scen, v in r.get("robustness", {}).items():
        if "brier" in v and v["brier"] > v["brier_best_baseline"] + 1e-9: out.append(f"When {scen.replace('_', ' ')}, the model is WORSE than its best baseline (Brier {v['brier']:.4f} vs {v['brier_best_baseline']:.4f}); in that situation the caller must use the fallback.")
        if "mae" in v and v["mae"] > v["mae_best_baseline"] + 1e-9: out.append(f"When {scen.replace('_', ' ')}, the model is WORSE than its best baseline (MAE {v['mae']:.2f} vs {v['mae_best_baseline']:.2f}); in that situation the caller must use the fallback.")
    if name == "exam_readiness":
        b = r["baselines"]["constant_mean"]["test"]["mae"]; out.append(f"Small test set ({r['n_rows']['test']} rows); a constant-mean guess scores MAE {b:.2f} against the model's {r['models'][r['selected_by_validation']]['test']['mae']:.2f}, so the practical gain over 'no model' is modest. Never present it as a predicted mark.")
    if name == "workload_overload": out.append(f"Weakest passing model: expected calibration error {r['final_model']['test']['ece']:.3f}; probabilities should be shown as 'likely / unlikely', not as exact percentages.")
    if name == "recommendation_ranking": out.append("Learned from taps, which depend on the order the old engine showed; offline ranking gains cannot prove real usefulness. Requires a consented A/B test. Real deadlines (tier 0) must always stay above estimates.")
    if name == "workload_capacity": out.append("Worse than the baseline for students with little or no recent study (the model predicts activity that does not come).")
    if name == "revision_schedule": out.append("Most of the headline gain comes from shorter intervals (more reviews); at equal workload the gain is about one recall point.")
    if name == "study_window": out.append("Does not beat the v234 rule; the rule stays.")
    return out

def build_registry(ml_dir, manifest_path, project_root, fresh=True):
    root = os.path.join(ml_dir, "registry"); reports = os.path.join(ml_dir, "reports"); arts = os.path.join(ml_dir, "artifacts")
    if fresh:
        for f in ("registry.json", "events.jsonl"):
            p = os.path.join(root, f)
            if os.path.exists(p): os.remove(p)
    reg = Registry(root, arts); man = json.load(open(manifest_path)); npp = os.path.join(ml_dir, "node_scorer", "parity_result.json"); node_parity = json.load(open(npp)) if os.path.exists(npp) else None; dk = reg.register_dataset(man); leak = json.load(open(os.path.join(reports, "leakage_evidence.json")))
    if leak["generator_version"] != man["generator_version"]: raise SystemExit("leakage evidence belongs to a different generator version")
    for name in ORDER:
        r = json.load(open(os.path.join(reports, name + ".json"))); pp = os.path.join(reports, "parity", name + ".json"); par = json.load(open(pp)) if os.path.exists(pp) else None
        fb = FALLBACKS[name]; fbtxt = fb if fb else FALLBACK_NOTE.get(name)
        if fb and not os.path.exists(os.path.join(project_root, fb)): raise SystemExit(f"fallback file does not exist: {fb}")
        e = reg.register(r, r["artifact"], dk, par, leak["leak_ok"], caveats_from(name, r), fbtxt)
        if e["tier"] != "rejected" and node_parity: reg.record_node_parity(name, e["version"], node_parity)
    return reg

def verify_registry(reg, project_root, ml_dir):
    """State checks on the REAL registry. Returns (list of (check, ok, detail))."""
    out = []; ok, probs = reg.verify_chain(); out.append(("event log chain intact", ok, probs))
    bad = reg.verify_all(quarantine=False); out.append(("every artifact file matches its SHA-256", not bad, bad))
    ents = [(n, v, e) for n, m in reg.data["models"].items() for v, e in m["versions"].items()]
    out.append(("no model is in production or shadow", all(e["status"] in ("registered", "rejected") for _, _, e in ents), [(n, e["status"]) for n, _, e in ents if e["status"] not in ("registered", "rejected")]))
    out.append(("every model and dataset is labelled SYNTHETIC", all(e["dataset"]["label"] == "SYNTHETIC" for _, _, e in ents) and all(d["kind"] == "SYNTHETIC" for d in reg.data["datasets"].values()), ""))
    out.append(("every model resolves to its fallback rules (nothing approved)", all(reg.resolve(n)["source"] == "fallback" for n in reg.data["models"]), ""))
    cur = feature_schemas(); comp = {n: reg.check_compatibility(n, v, cur[n])[0] for n, v, e in ents if n in cur}; out.append(("saved feature schemas match today's feature code", all(comp.values()), comp))
    out.append(("artifacts are not inside the app (frontend, android assets, public folders)", artifacts_outside_app(project_root, os.path.join(ml_dir, "artifacts")) == [], artifacts_outside_app(project_root, os.path.join(ml_dir, "artifacts"))))
    out.append(("registered (non-rejected) models all have reproduced their reported test metrics", all(isinstance(e["parity"], dict) and e["parity"]["passed"] for _, _, e in ents if e["tier"] != "rejected"), ""))
    out.append(("every registered (non-rejected) model has a Node-scorer verification for its exact artifact", all(isinstance(e.get("node_scorer"), dict) and e["node_scorer"]["verified"] for _, _, e in ents if e["tier"] != "rejected"), [n for n, _, e in ents if e["tier"] != "rejected" and not e.get("node_scorer")]))
    out.append(("every entry has a fallback, limitations and a 64-hex SHA-256", all(len(e["artifact"]["sha256"]) == 64 and e["limitations"] and (e["fallback"] or e["name"] == "completion") for _, _, e in ents), ""))
    return out
