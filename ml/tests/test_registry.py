"""Registry tests. Run:  python -m studyos_ml test   (runs with the other suites). They use REAL reports and artifacts copied into a temporary registry; anything labelled TEST-ONLY
(fake shadow and approval records) is used only to prove the machinery works and is never written to the real registry."""
import copy, shutil, tempfile
from studyos_ml.core import *
from studyos_ml.registry import *
from studyos_ml.scoring import predict
from studyos_ml.features import feature_schemas

RR = []
def check(name, cond, detail=""):
    RR.append((name, bool(cond)))
    if not cond: print("FAIL", name, str(detail)[:300])
def raises(fn, text=None):
    try: fn(); return False
    except RegistryError as e: return (text is None) or (text.lower() in str(e).lower())

def npe(name, e, **over):
    """TEST-ONLY fake Node parity evidence (shaped like node_scorer/parity_result.json) for the temporary registries in these tests."""
    ev = {"passed": True, "tests": {"total": 100, "passed": 100, "failed": 0}, "tolerances": {"raw_rel": 1e-9, "prob_abs": 1e-9, "value_rel": 1e-9}, "node_version": "TEST-ONLY", "run_at_utc": "2026-12-05T00:00:00Z",
          "models": {name: {"artifact_sha256": e["artifact"]["sha256"], "golden_sha256": "a" * 64, "golden_rows": 250, "max_raw_relative_diff": 0.0, "max_output_diff": 1e-16}}}
    for k, v in over.items():
        if k == "model": ev["models"][name].update(v)
        else: ev[k] = v
    return ev

def run(reports, artifacts, work):
    shutil.rmtree(work, ignore_errors=True); os.makedirs(work); A = os.path.join(work, "artifacts"); os.makedirs(A)
    rep = {t: json.load(open(os.path.join(reports, t + ".json"))) for t in ("retention", "exam_readiness", "duration", "workload_capacity")}
    par = {t: json.load(open(os.path.join(reports, "parity", t + ".json"))) for t in ("retention", "exam_readiness", "duration")}
    for t, r in rep.items(): os.makedirs(os.path.join(A, t), exist_ok=True); shutil.copy(os.path.join(artifacts, r["artifact"]), os.path.join(A, r["artifact"]))
    man = json.load(open(os.path.join(os.path.dirname(reports), "..", "tmp", "mldata_v2", "manifest.json"))) if False else None
    manifest = {"label": "SYNTHETIC - fictional students - NOT real data", "generator_version": "0.2.0", "seed": 20260702, "n_students": 5000, "days": 120, "raw_hash": "r", "clean_hash": "cf78b22c217d45e4", "rows": {}, "split": {}}
    reg = Registry(os.path.join(work, "reg"), A, now_fn=lambda: "2026-12-05T00:00:00Z"); dk = reg.register_dataset(manifest); fb = {"retention": "backend/src/services/intel/retention.js", "exam_readiness": "backend/src/services/intel/readiness.js", "duration": "backend/src/services/intel/durations.js"}
    # ---- gates decide the tier
    e1 = reg.register(rep["retention"], rep["retention"]["artifact"], dk, par["retention"], True, ["c"], fb["retention"])
    check("retention passes every rule -> tier candidate, status registered", e1["tier"] == "candidate" and e1["status"] == "registered" and e1["verdict"] == "REGISTER AS CANDIDATE", e1["verdict"])
    e2 = reg.register(rep["duration"], rep["duration"]["artifact"], dk, par["duration"], True, [], fb["duration"])
    check("duration is only 'shadow_only' (marginal): it may shadow but never reach production", e2["tier"] == "shadow_only", e2["tier"])
    e3 = reg.register(rep["workload_capacity"], rep["workload_capacity"]["artifact"], dk, None, True, [], "backend/src/services/intel/predict.js")
    check("capacity fails the gate -> rejected, with reasons recorded", e3["tier"] == "rejected" and e3["status"] == "rejected" and len(e3["reasons_not_registered_or_limited"]) >= 1, e3["reasons_not_registered_or_limited"])
    check("a rejected model cannot enter shadow", raises(lambda: reg.start_shadow("workload_capacity", e3["version"])))
    check("every entry records dataset label SYNTHETIC, feature schema, hyperparameters, SHA-256, fallback and limitations", all(e["dataset"]["label"] == "SYNTHETIC" and e["feature_schema"]["n_features"] > 5 and len(e["artifact"]["sha256"]) == 64 and e["hyperparameters"] and e["fallback"] and e["limitations"] for e in (e1, e2)))
    check("registering the same artifact again changes nothing", reg.register(rep["retention"], rep["retention"]["artifact"], dk, par["retention"], True, [], fb["retention"])["artifact"]["sha256"] == e1["artifact"]["sha256"] and len(reg.data["models"]["retention"]["versions"]) == 1)
    # ---- rules cannot be bypassed by missing evidence
    reg2 = Registry(os.path.join(work, "reg2"), A, now_fn=lambda: "t"); dk2 = reg2.register_dataset(manifest)
    check("no parity evidence -> rejected", reg2.register(rep["exam_readiness"], rep["exam_readiness"]["artifact"], dk2, None, True)["tier"] == "rejected")
    reg3 = Registry(os.path.join(work, "reg3"), A, now_fn=lambda: "t"); dk3 = reg3.register_dataset(manifest)
    check("failed parity -> rejected", reg3.register(rep["exam_readiness"], rep["exam_readiness"]["artifact"], dk3, {"passed": False}, True)["tier"] == "rejected")
    reg4 = Registry(os.path.join(work, "reg4"), A, now_fn=lambda: "t"); dk4 = reg4.register_dataset(manifest)
    check("leakage tests not passed -> rejected", reg4.register(rep["retention"], rep["retention"]["artifact"], dk4, par["retention"], False)["tier"] == "rejected")
    # ---- artifact validation
    bad = json.load(open(os.path.join(A, rep["exam_readiness"]["artifact"]))); bad["status"] = "deployed"; ok1 = Registry.validate_artifact(bad, rep["exam_readiness"])
    bad2 = json.load(open(os.path.join(A, rep["exam_readiness"]["artifact"]))); bad2["training_data"]["label"] = "REAL"; ok2 = Registry.validate_artifact(bad2, rep["exam_readiness"])
    bad3 = json.load(open(os.path.join(A, rep["exam_readiness"]["artifact"]))); bad3["metrics_test"]["mae"] += 1.0; ok3 = Registry.validate_artifact(bad3, rep["exam_readiness"])
    check("an artifact that claims to be deployed, not labelled synthetic, or whose metrics disagree with the report is refused", ok1 and ok2 and ok3, (ok1, ok2, ok3))
    reg5 = Registry(os.path.join(work, "reg5"), A, now_fn=lambda: "t"); dk5 = reg5.register_dataset(manifest); reg5.register(rep["retention"], rep["retention"]["artifact"], dk5, par["retention"], True)
    pth = os.path.join(A, rep["retention"]["artifact"]); orig0 = open(pth).read(); alt = json.loads(orig0); alt["model"]["trees"][0]["leaf"][0] += 0.5; open(pth, "w").write(json.dumps(alt))
    check("the same version number with a DIFFERENT artifact is refused (a changed model needs a new version)", raises(lambda: reg5.register(rep["retention"], rep["retention"]["artifact"], dk5, par["retention"], True), "different artifact")); open(pth, "w").write(orig0)
    # ---- integrity: a changed file is detected, quarantined, and the app falls back to rules
    ok, why = reg.verify_artifact("retention", e1["version"]); check("untouched artifact verifies", ok, why)
    ep = reg.artifact_path(e1); orig = open(ep).read(); data = json.loads(orig); data["model"]["trees"][0]["leaf"][0] += 0.001; open(ep, "w").write(json.dumps(data))
    ok, why = reg.verify_artifact("retention", e1["version"]); check("a 0.001 change inside the model file is detected by the hash", (not ok) and "SHA-256" in why, why)
    check("load_artifact refuses a changed file and quarantines it", raises(lambda: reg.load_artifact("retention", e1["version"]), "quarantined") and reg.entry("retention", e1["version"])["status"] == "quarantined")
    open(ep, "w").write(orig); reg.entry("retention", e1["version"])["status"] = "registered"      # restore (test only)
    # ---- the hash-chained event log
    okc, probs = reg.verify_chain(); check("event log chain verifies", okc and len(reg.events()) >= 5, probs)
    lines = open(reg.events_path).read().split("\n"); evp = reg.events_path; saved = open(evp).read()
    edited = json.loads(lines[1]); edited["detail"]["verdict"] = "SOMETHING ELSE"; lines2 = list(lines); lines2[1] = json.dumps(edited, sort_keys=True); open(evp, "w").write("\n".join(lines2)); okc2, p2 = reg.verify_chain()
    check("editing one past event is detected", (not okc2) and any("changed" in x for x in p2), p2)
    lines3 = [l for i, l in enumerate(saved.split("\n")) if i != 1]; open(evp, "w").write("\n".join(lines3)); okc3, p3 = reg.verify_chain(); check("deleting an event is detected", not okc3, p3)
    forged = json.loads(saved.split("\n")[1]); forged["detail"]["verdict"] = "FORGED"; body = {k: v for k, v in forged.items() if k != "hash"}; forged["hash"] = hashlib.sha256(json.dumps(body, sort_keys=True, default=str, separators=(",", ":")).encode()).hexdigest()
    lines4 = saved.split("\n"); lines4[1] = json.dumps(forged, sort_keys=True); open(evp, "w").write("\n".join(lines4)); okc4, p4 = reg.verify_chain()
    check("a forged event whose own hash was recomputed is still detected (the next line's link to the previous hash breaks)", (not okc4) and any("chain broken" in x for x in p4), p4)
    open(evp, "w").write(saved); check("restored log verifies again", reg.verify_chain()[0])
    # ---- lifecycle and the production gate (everything below uses TEST-ONLY evidence in a temporary registry)
    cf = feature_schemas()["retention"]; V = e1["version"]
    check("compatibility: the saved artifact matches today's feature code", reg.check_compatibility("retention", V, cf)[0])
    check("compatibility: a renamed or reordered feature is caught", (not reg.check_compatibility("retention", V, [c + "_x" if i == 0 else c for i, c in enumerate(cf)])[0]) and (not reg.check_compatibility("retention", V, list(reversed(cf)))[0]))
    real = {"dataset_label": "REAL_CONSENTED", "consent_reference": "TEST-ONLY-CONSENT-1", "n_students": 300, "untouched_holdout": True, "passes_gate": True}; appr = {"approved_by": "Person A", "reviewed_by": "Person B", "reference": "TEST-ONLY"}
    r0 = lambda **k: reg.promote("retention", V, k.get("real", real), k.get("appr", appr), cf)
    check("promotion refused: model has not run in shadow mode", raises(lambda: r0(), "shadow"))
    check("start_shadow works from registered and is logged", reg.start_shadow("retention", V)["status"] == "shadow")
    check("promotion refused: no shadow evidence", raises(lambda: r0(), "no shadow-mode evidence"))
    reg.record_shadow_report("retention", V, 3, 200, 0.0, 0.0); check("promotion refused: shadow too short / too few predictions", raises(lambda: r0(), "shadow ran 3 days"))
    reg.record_shadow_report("retention", V, 20, 5000, 0.05, 0.0); check("promotion refused: shadow error rate too high", raises(lambda: r0(), "error rate"))
    reg.record_shadow_report("retention", V, 20, 5000, 0.0, 0.9); check("promotion refused: model fell back to rules almost always", raises(lambda: r0(), "fell back"))
    reg.record_shadow_report("retention", V, 20, 5000, 0.001, 0.05)
    check("promotion refused with SYNTHETIC-only evidence", raises(lambda: r0(real={**real, "dataset_label": "SYNTHETIC"}), "REAL_CONSENTED"))
    check("promotion refused: no consent reference", raises(lambda: r0(real={**real, "consent_reference": " "}), "consent"))
    check("promotion refused: too few real students", raises(lambda: r0(real={**real, "n_students": 50}), "at least"))
    check("promotion refused: not an untouched holdout", raises(lambda: r0(real={**real, "untouched_holdout": False}), "untouched"))
    check("promotion refused: failed the gate on real data", raises(lambda: r0(real={**real, "passes_gate": False}), "real data"))
    check("promotion refused: one person approving twice", raises(lambda: r0(appr={"approved_by": "Same", "reviewed_by": "same", "reference": "x"}), "two different"))
    check("promotion refused: no approval record", raises(lambda: r0(appr={}), "two different"))
    check("promotion refused when the feature schema changed", raises(lambda: reg.promote("retention", V, real, appr, list(reversed(cf))), "feature schema"))
    check("a shadow_only model can never be promoted", (lambda: (reg.start_shadow("duration", e2["version"]), raises(lambda: reg.promote("duration", e2["version"], real, appr, feature_schemas()["duration"]), "only 'candidate'"))[1])())
    check("refusals are written to the event log", sum(1 for e in reg.events() if e["type"] == "promotion_refused") >= 10)
    check("resolve() still returns the fallback rules (nothing is in production)", reg.resolve("retention")["source"] == "fallback" and reg.resolve("retention")["fallback"] == fb["retention"])
    check("promotion refused: the Node scorer has not been verified for this artifact", raises(lambda: r0(), "node scorer"))
    check("Node verification refused when it was made for a different artifact", raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, model={"artifact_sha256": "b" * 64})), "different artifact"))
    check("Node verification refused when the Node tests did not all pass", raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, passed=False)), "did not pass") and raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, tests={"total": 100, "passed": 99, "failed": 1})), "did not pass"))
    check("Node verification refused when the Node answers differ from Python by more than the tolerance", raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, model={"max_output_diff": 1e-6})), "tolerance") and raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, model={"max_raw_relative_diff": 1e-3})), "tolerance"))
    check("Node verification refused with too few golden rows", raises(lambda: reg.record_node_parity("retention", V, npe("retention", e1, model={"golden_rows": 20})), "golden rows"))
    check("Node verification refused for a rejected model", raises(lambda: reg.record_node_parity("workload_capacity", e3["version"], npe("workload_capacity", e3)), "rejected"))
    check("Node verification can be recorded for the right artifact and is logged", reg.record_node_parity("retention", V, npe("retention", e1))["verified"] is True and any(x["type"] == "node_parity_recorded" for x in reg.events()))
    check("TEST-ONLY: with complete evidence the promotion succeeds", reg.promote("retention", V, real, appr, cf)["status"] == "production" and reg.data["models"]["retention"]["production"] == V)
    rs = reg.resolve("retention"); check("TEST-ONLY: resolve() now returns the model, its path and its schema hash", rs["source"] == "model" and rs["version"] == V and rs["feature_schema_hash"] == e1["feature_schema"]["schema_hash"])
    check("a production model cannot be retired without a rollback", raises(lambda: reg.retire("retention", V, "x"), "roll back"))
    # second version for replace + rollback (TEST-ONLY clone with different weights)
    art2 = json.load(open(reg.artifact_path(e1))); art2["version"] = V + "-b"; art2["model"]["trees"][0]["leaf"][0] += 0.01; r2 = copy.deepcopy(rep["retention"]); r2["version"] = V + "-b"; r2["artifact"] = "retention/" + V + "-b.json"; json.dump(art2, open(os.path.join(A, r2["artifact"]), "w"))
    e1b = reg.register(r2, r2["artifact"], dk, par["retention"], True, [], fb["retention"]); reg.start_shadow("retention", V + "-b"); reg.record_shadow_report("retention", V + "-b", 20, 5000, 0.0, 0.0)
    check("a new version needs its OWN Node verification (the old one does not carry over)", raises(lambda: reg.promote("retention", V + "-b", real, appr, cf), "node scorer")); reg.record_node_parity("retention", V + "-b", npe("retention", e1b))
    reg.promote("retention", V + "-b", real, appr, cf); check("TEST-ONLY: a new version replaces production and the old one is retired", reg.data["models"]["retention"]["production"] == V + "-b" and reg.entry("retention", V)["status"] == "retired")
    back = reg.rollback("retention", "test"); check("rollback restores the previous version", back == V and reg.entry("retention", V)["status"] == "production" and reg.entry("retention", V + "-b")["status"] == "retired", back)
    back2 = reg.rollback("retention", "test again"); check("a second rollback returns to the fallback rules", back2 is None and reg.resolve("retention")["source"] == "fallback")
    check("rolling back with nothing in production is refused", raises(lambda: reg.rollback("retention", "x"), "no production"))
    # quarantine in production
    reg.entry("retention", V)["status"] = "shadow"; reg.data["models"]["retention"]["production"] = V; reg.entry("retention", V)["status"] = "production"; ep = reg.artifact_path(reg.entry("retention", V)); orig = open(ep).read(); open(ep, "w").write(orig + " ")
    rq = reg.resolve("retention"); check("TEST-ONLY: a production file that no longer matches its hash is quarantined and the app gets the fallback", rq["source"] == "fallback" and "integrity" in rq["reason"] and reg.entry("retention", V)["status"] == "quarantined" and reg.data["models"]["retention"]["production"] is None)
    open(ep, "w").write(orig)
    check("event log still verifies after all of the above", reg.verify_chain()[0], reg.verify_chain()[1])
    # ---- artifacts must stay out of the app bundles
    root = os.path.join(work, "proj"); os.makedirs(os.path.join(root, "frontend", "public")); os.makedirs(os.path.join(root, "ml", "artifacts"))
    check("artifacts folder outside frontend/backend public folders is fine", artifacts_outside_app(root, os.path.join(root, "ml", "artifacts")) == [])
    open(os.path.join(root, "frontend", "public", "retention-0.2.0+cf78b22c.json"), "w").write("{}"); check("an artifact file inside frontend/public is flagged", len(artifacts_outside_app(root, os.path.join(root, "ml", "artifacts"))) == 1)
    check("an artifacts folder placed inside frontend/ is flagged", len(artifacts_outside_app(root, os.path.join(root, "frontend", "models"))) >= 1)
    bad_n = [n for n, ok in RR if not ok]; print(f"REGISTRY TESTS: {len(RR) - len(bad_n)} pass, {len(bad_n)} fail", bad_n); return len(bad_n)
