"""STUDYOS MODEL REGISTRY (file based, no database, no network).

What it stores (registry/registry.json) for every model version: name, version, algorithm, hyperparameters, training dataset version (label + hash), feature schema, training time,
the measured evaluation, the registration rules it passed or failed (R1-R8), known limitations, the artifact's SHA-256 and size, the fallback used when the model may not be used, and its
lifecycle status. Every change is appended to registry/events.jsonl, a hash-chained log (each line contains the hash of the previous line), so edits to history are detectable.

TIER (what a model may ever become, decided by the fixed rules, never by hand):  candidate | shadow_only | rejected
STATUS (where it is now):  registered -> shadow -> production -> retired ;  quarantined (integrity failure) ;  rejected
A model can reach 'production' ONLY if ALL of: tier = candidate; it has run in shadow mode with enough clean evidence; the Node scorer reproduces the Python scorer on its golden vectors; it was evaluated on REAL, CONSENTED, untouched data and passed the gate
there; two different named people approved; its artifact still matches its SHA-256; and its feature schema matches the code. None of these exist today, so promote() refuses every model.
The registry cannot PROVE consent or approval: it checks that the records are present and well-formed; the human process behind them is outside this code (see docs/REGISTRY.md).

Artifacts are plain JSON files read from a private folder (ml/artifacts) that is never inside frontend/, backend/src/public or an Android asset folder (artifacts_outside_app() checks this)."""
import json, os, hashlib, time, datetime as _dt
from studyos_ml.compare import digest, verdict, COMPARE_DOC
from studyos_ml.core import jclean, jraw

REGISTRY_FORMAT = "studyos-model-registry/1"
POLICY_VERSION = "R1-R8/1"
TIER_OF = {"REGISTER AS CANDIDATE": "candidate", "SHADOW CANDIDATE ONLY (marginal)": "shadow_only", "DO NOT REGISTER": "rejected"}
SHADOW_MIN = {"days": 14, "predictions": 1000, "max_error_rate": 0.01, "max_fallback_rate": 0.5}
REAL_EVAL_MIN_STUDENTS = 200
REQUIRED_KEYS = ["name", "version", "algorithm", "training_data", "gate", "limitations", "status"]
SCORABLE_KEYS = ["features", "prep", "model"]       # a model that may ever be used must be fully described by its JSON (see scoring.py)

def _sha256_file(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""): h.update(chunk)
    return h.hexdigest()
def _canon(o): return json.dumps(o, sort_keys=True, default=str, separators=(",", ":"))
def _now(): return _dt.datetime.utcnow().isoformat(timespec="seconds") + "Z"

class RegistryError(Exception): pass

class Registry:
    def __init__(self, root, artifacts_dir, now_fn=None):
        self.root = root; self.artifacts_dir = artifacts_dir; self.now = now_fn or _now; os.makedirs(root, exist_ok=True)
        self.path = os.path.join(root, "registry.json"); self.events_path = os.path.join(root, "events.jsonl")
        if os.path.exists(self.path):
            with open(self.path) as f: self.data = json.load(f)
        else: self.data = {"format": REGISTRY_FORMAT, "policy": {"version": POLICY_VERSION, "rules": COMPARE_DOC, "shadow_minimum": SHADOW_MIN, "real_evaluation_minimum_students": REAL_EVAL_MIN_STUDENTS}, "datasets": {}, "models": {}}
    # ---------------------------------------------------------------- storage
    def save(self):
        with open(self.path, "w") as f: json.dump(jraw(self.data), f, indent=1, sort_keys=True)
    def events(self):
        if not os.path.exists(self.events_path): return []
        with open(self.events_path) as f: return [json.loads(l) for l in f if l.strip()]
    def _event(self, type_, name=None, version=None, **detail):
        ev = self.events(); prev = ev[-1]["hash"] if ev else "0" * 64
        rec = {"seq": len(ev), "time": self.now(), "type": type_, "name": name, "version": version, "detail": jraw(detail), "prev": prev}; rec["hash"] = hashlib.sha256(_canon(rec).encode()).hexdigest()
        with open(self.events_path, "a") as f: f.write(json.dumps(rec, sort_keys=True) + "\n")
        return rec
    def verify_chain(self):
        prev = "0" * 64; problems = []
        for i, rec in enumerate(self.events()):
            body = {k: v for k, v in rec.items() if k != "hash"}
            if rec.get("seq") != i: problems.append(f"line {i}: sequence number {rec.get('seq')}")
            if rec.get("prev") != prev: problems.append(f"line {i}: chain broken (previous hash does not match)")
            if hashlib.sha256(_canon(body).encode()).hexdigest() != rec.get("hash"): problems.append(f"line {i}: content was changed")
            prev = rec.get("hash", "")
        return (not problems), problems
    # ---------------------------------------------------------------- lookups
    def _model(self, name):
        if name not in self.data["models"]: raise RegistryError(f"unknown model: {name}")
        return self.data["models"][name]
    def entry(self, name, version):
        m = self._model(name)
        if version not in m["versions"]: raise RegistryError(f"unknown version: {name} {version}")
        return m["versions"][version]
    def artifact_path(self, entry): return os.path.join(self.artifacts_dir, entry["artifact"]["path"])
    # ---------------------------------------------------------------- datasets
    def register_dataset(self, manifest):
        key = manifest["clean_hash"]
        if key not in self.data["datasets"]:
            self.data["datasets"][key] = {"label": manifest["label"], "generator_version": manifest["generator_version"], "seed": manifest["seed"], "n_students": manifest["n_students"], "days": manifest["days"], "rows": manifest["rows"], "split": manifest["split"], "raw_hash": manifest["raw_hash"], "kind": "SYNTHETIC" if str(manifest["label"]).upper().startswith("SYNTHETIC") else "UNKNOWN"}
            self._event("dataset_registered", detail_hash=key, label=manifest["label"]); self.save()
        return key
    # ---------------------------------------------------------------- artifact checks
    @staticmethod
    def validate_artifact(art, report):
        p = [f"missing key: {k}" for k in REQUIRED_KEYS if k not in art]
        if p: return p
        if art["status"] != "candidate_not_deployed": p.append(f"artifact status is {art['status']!r}, expected 'candidate_not_deployed'")
        if str(art["training_data"].get("label", "")).upper() != "SYNTHETIC": p.append("artifact is not labelled SYNTHETIC")
        if art["version"] != report.get("version"): p.append(f"artifact version {art['version']} != report version {report.get('version')}")
        if not art["limitations"]: p.append("artifact lists no limitations")
        m = art.get("metrics_test") or {}
        ref = report.get("final_model", {}).get("test") if "final_model" in report else report.get("models", {}).get(report.get("selected_by_validation"), {}).get("test")
        if ref:
            for k in ("auc", "brier", "mae"):
                if k in m and k in ref and abs(m[k] - ref[k]) > 2e-5: p.append(f"artifact metric {k} {m[k]} differs from report {ref[k]}")
        return p
    # ---------------------------------------------------------------- register
    def register(self, report, artifact_rel, dataset_key, parity=None, leak_ok=False, caveats=None, fallback=None, feature_version="f1"):
        name = report["task"]; ap = os.path.join(self.artifacts_dir, artifact_rel)
        if not os.path.exists(ap): raise RegistryError(f"artifact file not found: {artifact_rel}")
        sha = _sha256_file(ap)
        with open(ap) as f: art = json.load(f)
        problems = self.validate_artifact(art, report)
        if problems: raise RegistryError("artifact is not acceptable: " + "; ".join(problems))
        version = art["version"]; m = self.data["models"].setdefault(name, {"fallback": fallback, "production": None, "production_history": [], "versions": {}})
        if fallback is not None: m["fallback"] = fallback
        if version in m["versions"]:
            if m["versions"][version]["artifact"]["sha256"] != sha: raise RegistryError(f"{name} {version} is already registered with a DIFFERENT artifact; a changed model needs a new version")
            return m["versions"][version]
        d = digest(name, report); parity_ok = (parity or {}).get("passed") if parity is not None else None
        raw_verdict = verdict(d, leak_ok); reasons = []
        rules = {"R1_gate": d["gate"], "R2_material_gain": d["R2_material"], "R3_calibration": d["R3_calibration"], "R4_robust_30pct_blank": d["R4_robust"], "R5_no_overfit": d["R5_overfit"], "R6_worst_group_relative": d["worst_group"], "R7_no_leakage": bool(leak_ok), "R8_artifact_reproduces_report": parity_ok}
        for k, lab in (("R1_gate", "failed the evaluation gate"), ("R2_material_gain", d["material_text"] + " (not enough)"), ("R3_calibration", "calibration / range coverage out of bounds"), ("R4_robust_30pct_blank", "worse than its baseline with 30% of inputs blanked"), ("R5_no_overfit", "overfitting signal")):
            if rules[k] is False: reasons.append(lab)
        if not leak_ok: reasons.append("leakage tests did not pass")
        final = raw_verdict
        missing = [k for k in SCORABLE_KEYS if k not in art]
        if final != "DO NOT REGISTER" and missing: final = "DO NOT REGISTER"; reasons.append(f"artifact is not scorable from JSON (missing {', '.join(missing)})")
        if final != "DO NOT REGISTER" and parity_ok is not True:
            final = "DO NOT REGISTER"; reasons.append("artifact did not reproduce the reported test metrics" if parity_ok is False else "artifact parity was not checked")
        tier = TIER_OF[final]; status = "rejected" if tier == "rejected" else "registered"
        ds = self.data["datasets"].get(dataset_key, {})
        hp = {k: report[k] for k in ("gbm_config", "gbm_rounds_used", "ridge_l2", "logistic_l2", "platt_calibration_used") if k in report}; hp["selected_algorithm"] = art["algorithm"]
        if name == "revision_schedule": hp.update({"algorithm": "half_life_regression", "target_recall": report.get("target_recall")})
        entry = {"name": name, "version": version, "tier": tier, "status": status, "verdict": final, "verdict_rules_only": raw_verdict, "reasons_not_registered_or_limited": reasons,
                 "algorithm": art["algorithm"], "hyperparameters": hp, "task_target": art.get("target"), "dataset": {"hash": dataset_key, "label": ds.get("kind", "UNKNOWN"), "generator_version": ds.get("generator_version"), "seed": ds.get("seed")},
                 "feature_schema": {"feature_version": feature_version, "features": art.get("features", []), "n_features": len(art.get("features", [])), "schema_hash": hashlib.sha256(_canon(art.get("features", [])).encode()).hexdigest()[:16]},
                 "trained_at_utc": _dt.datetime.utcfromtimestamp(os.path.getmtime(ap)).isoformat(timespec="seconds") + "Z", "registered_at_utc": self.now(),
                 "evaluation": jclean(d), "rules": jclean(rules), "parity": jclean(parity) if parity is not None else "not run (model rejected before parity)", "leakage_evidence": bool(leak_ok),
                 "limitations": list(art["limitations"]) + list(caveats or []), "artifact": {"path": artifact_rel, "sha256": sha, "bytes": os.path.getsize(ap)}, "fallback": m["fallback"],
                 "shadow": None, "node_scorer": None, "real_world_evaluation": None, "approval": None, "retired": None}
        m["versions"][version] = jraw(entry); self._event("registered" if tier != "rejected" else "rejected", name, version, tier=tier, verdict=final, reasons=reasons, sha256=sha); self.save(); return m["versions"][version]
    # ---------------------------------------------------------------- lifecycle
    def _need(self, name, version, statuses):
        e = self.entry(name, version)
        if e["status"] not in statuses: raise RegistryError(f"{name} {version} is {e['status']}; this needs {statuses}")
        return e
    def start_shadow(self, name, version):
        e = self._need(name, version, ("registered",))
        if e["tier"] not in ("candidate", "shadow_only"): raise RegistryError("only candidate or shadow_only models can shadow")
        self._integrity_or_quarantine(name, version); e["status"] = "shadow"; self._event("shadow_started", name, version); self.save(); return e
    def stop_shadow(self, name, version):
        e = self._need(name, version, ("shadow",)); e["status"] = "registered"; self._event("shadow_stopped", name, version); self.save(); return e
    def record_shadow_report(self, name, version, days, predictions, error_rate, fallback_rate, notes=""):
        e = self._need(name, version, ("shadow",)); e["shadow"] = {"days": days, "predictions": predictions, "error_rate": error_rate, "fallback_rate": fallback_rate, "notes": notes, "recorded_at_utc": self.now()}
        self._event("shadow_report", name, version, days=days, predictions=predictions, error_rate=error_rate, fallback_rate=fallback_rate); self.save(); return e
    def retire(self, name, version, reason):
        e = self.entry(name, version)
        if e["status"] == "production": raise RegistryError("roll back before retiring a production model")
        e["status"] = "retired"; e["retired"] = {"reason": reason, "at_utc": self.now()}; self._event("retired", name, version, reason=reason); self.save(); return e
    # ---------------------------------------------------------------- integrity and compatibility
    def verify_artifact(self, name, version):
        e = self.entry(name, version); p = self.artifact_path(e)
        if not os.path.exists(p): return False, "artifact file is missing"
        if _sha256_file(p) != e["artifact"]["sha256"]: return False, "artifact content does not match its registered SHA-256"
        return True, ""
    def _integrity_or_quarantine(self, name, version):
        ok, why = self.verify_artifact(name, version)
        if not ok:
            e = self.entry(name, version); e["status"] = "quarantined"; self._event("integrity_failure", name, version, problem=why); m = self._model(name)
            if m["production"] == version: m["production"] = None
            self.save(); raise RegistryError(f"{name} {version}: {why}; the version is quarantined")
    def verify_all(self, quarantine=True):
        bad = []
        for name, m in self.data["models"].items():
            for v, e in m["versions"].items():
                ok, why = self.verify_artifact(name, v)
                if not ok:
                    bad.append((name, v, why))
                    if quarantine and e["status"] != "quarantined":
                        e["status"] = "quarantined"; self._event("integrity_failure", name, v, problem=why)
                        if m["production"] == v: m["production"] = None
        if bad: self.save()
        return bad
    def check_compatibility(self, name, version, current_features):
        """The saved artifact must expect exactly the feature columns today's feature code produces (in the same order)."""
        e = self.entry(name, version); saved = e["feature_schema"]["features"]; cur = list(current_features); problems = []
        n = len(cur)
        if saved[:n] != cur: problems.append({"missing_or_changed": [c for c in cur if c not in saved], "unexpected": [c for c in saved[:n] if c not in cur], "order_differs": set(saved[:n]) == set(cur) and saved[:n] != cur})
        return (not problems), problems
    # ---------------------------------------------------------------- Node scorer verification
    def record_node_parity(self, name, version, parity_result):
        """parity_result: the JSON written by node_scorer/test/run_tests.js. It must have passed overall AND for this exact artifact (same SHA-256), at the tolerances the tests enforce."""
        e = self.entry(name, version)
        if e["tier"] == "rejected": raise RegistryError("a rejected model does not need (and cannot get) a Node verification")
        mdl = (parity_result.get("models") or {}).get(name)
        if not mdl: raise RegistryError(f"the Node parity result has no entry for {name}")
        if mdl.get("artifact_sha256") != e["artifact"]["sha256"]: raise RegistryError("the Node parity result was made for a different artifact (SHA-256 differs)")
        if parity_result.get("passed") is not True or parity_result.get("tests", {}).get("failed") != 0: raise RegistryError("the Node scorer tests did not pass")
        tol = parity_result.get("tolerances", {})
        if not (mdl.get("max_raw_relative_diff", 1) <= tol.get("raw_rel", 0) and mdl.get("max_output_diff", 1) <= min(tol.get("prob_abs", 0), tol.get("value_rel", 0))): raise RegistryError("the Node scorer differs from the Python scorer by more than the allowed tolerance")
        if mdl.get("golden_rows", 0) < 150: raise RegistryError("too few golden rows")
        e["node_scorer"] = {"verified": True, "node_version": parity_result.get("node_version"), "run_at_utc": parity_result.get("run_at_utc"), "golden_sha256": mdl["golden_sha256"], "golden_rows": mdl["golden_rows"], "max_raw_relative_diff": mdl["max_raw_relative_diff"], "max_output_diff": mdl["max_output_diff"], "tests_passed": parity_result["tests"]["passed"], "tolerances": tol}
        self._event("node_parity_recorded", name, version, golden_sha256=mdl["golden_sha256"], golden_rows=mdl["golden_rows"], max_raw_relative_diff=mdl["max_raw_relative_diff"], max_output_diff=mdl["max_output_diff"], tests_passed=parity_result["tests"]["passed"]); self.save(); return e["node_scorer"]
    # ---------------------------------------------------------------- production gate
    def promote(self, name, version, real_world_evaluation, approval, current_features):
        e = self.entry(name, version); refusals = []
        def refuse(msg): refusals.append(msg)
        if e["tier"] != "candidate": refuse(f"tier is {e['tier']}; only 'candidate' models can ever reach production")
        if e["status"] != "shadow": refuse(f"status is {e['status']}; the model must first run in shadow mode")
        sh = e.get("shadow")
        if not sh: refuse("no shadow-mode evidence recorded")
        else:
            if sh["days"] < SHADOW_MIN["days"]: refuse(f"shadow ran {sh['days']} days; needs {SHADOW_MIN['days']}")
            if sh["predictions"] < SHADOW_MIN["predictions"]: refuse(f"shadow made {sh['predictions']} predictions; needs {SHADOW_MIN['predictions']}")
            if sh["error_rate"] > SHADOW_MIN["max_error_rate"]: refuse(f"shadow error rate {sh['error_rate']} above {SHADOW_MIN['max_error_rate']}")
            if sh["fallback_rate"] > SHADOW_MIN["max_fallback_rate"]: refuse(f"shadow fell back to rules {sh['fallback_rate']} of the time (limit {SHADOW_MIN['max_fallback_rate']})")
        rw = real_world_evaluation or {}
        if rw.get("dataset_label") != "REAL_CONSENTED": refuse("no evaluation on REAL_CONSENTED data (synthetic results cannot justify production)")
        if not (isinstance(rw.get("consent_reference"), str) and rw.get("consent_reference", "").strip()): refuse("real-data evaluation has no consent reference")
        if not (isinstance(rw.get("n_students"), int) and rw["n_students"] >= REAL_EVAL_MIN_STUDENTS): refuse(f"real-data evaluation needs at least {REAL_EVAL_MIN_STUDENTS} students")
        if rw.get("untouched_holdout") is not True: refuse("real-data evaluation was not on an untouched holdout")
        if rw.get("passes_gate") is not True: refuse("model did not pass the gate on real data")
        ap = approval or {}; a, b = str(ap.get("approved_by", "")).strip(), str(ap.get("reviewed_by", "")).strip()
        if not a or not b or a.lower() == b.lower(): refuse("needs two different named people (approved_by and reviewed_by)")
        if not str(ap.get("reference", "")).strip(): refuse("approval has no reference")
        ns = e.get("node_scorer")
        if not ns or ns.get("verified") is not True: refuse("the Node scorer has not been verified against this exact artifact (golden vectors)")
        ok, why = self.verify_artifact(name, version)
        if not ok: refuse(why)
        comp, prob = self.check_compatibility(name, version, current_features)
        if not comp: refuse(f"feature schema no longer matches the code: {prob}")
        if refusals:
            self._event("promotion_refused", name, version, refusals=refusals); self.save(); raise RegistryError("promotion refused: " + " | ".join(refusals))
        m = self._model(name); prev = m["production"]
        if prev: m["production_history"].append(prev); self.entry(name, prev)["status"] = "retired"; self.entry(name, prev)["retired"] = {"reason": f"replaced by {version}", "at_utc": self.now()}
        m["production"] = version; e["status"] = "production"; e["real_world_evaluation"] = jraw(rw); e["approval"] = jraw({**ap, "recorded_at_utc": self.now()})
        self._event("promoted", name, version, replaced=prev, approved_by=a, reviewed_by=b, reference=ap.get("reference")); self.save(); return e
    def rollback(self, name, reason):
        m = self._model(name); cur = m["production"]
        if not cur: raise RegistryError(f"{name} has no production version; the fallback rules are already in use")
        self.entry(name, cur)["status"] = "retired"; self.entry(name, cur)["retired"] = {"reason": "rolled back: " + reason, "at_utc": self.now()}; target = None
        while m["production_history"]:
            cand = m["production_history"].pop()
            if self.verify_artifact(name, cand)[0]: target = cand; break
        m["production"] = target
        if target: self.entry(name, target)["status"] = "production"; self.entry(name, target)["retired"] = None
        self._event("rolled_back", name, cur, to=target or "FALLBACK_RULES", reason=reason); self.save(); return target
    # ---------------------------------------------------------------- what the app may use
    def resolve(self, name):
        """Which implementation to use RIGHT NOW. Never returns a model unless it is the registered production version and its file still matches its hash; otherwise the rules."""
        m = self._model(name); v = m["production"]
        if not v: return {"source": "fallback", "fallback": m["fallback"], "reason": "no model is approved for production"}
        ok, why = self.verify_artifact(name, v)
        if not ok:
            e = self.entry(name, v); e["status"] = "quarantined"; m["production"] = None; self._event("integrity_failure", name, v, problem=why); self.save()
            return {"source": "fallback", "fallback": m["fallback"], "reason": f"integrity failure ({why}); production model quarantined"}
        e = self.entry(name, v); return {"source": "model", "version": v, "artifact": self.artifact_path(e), "feature_schema_hash": e["feature_schema"]["schema_hash"], "fallback": m["fallback"]}
    def load_artifact(self, name, version):
        self._integrity_or_quarantine(name, version)
        with open(self.artifact_path(self.entry(name, version))) as f: return json.load(f)
    # ---------------------------------------------------------------- reporting
    def table(self):
        rows = []
        for name, m in sorted(self.data["models"].items()):
            for v, e in m["versions"].items(): rows.append({"name": name, "version": v, "tier": e["tier"], "status": e["status"], "algorithm": e["algorithm"], "verdict": e["verdict"], "reasons": e["reasons_not_registered_or_limited"], "sha256": e["artifact"]["sha256"][:12], "fallback": e["fallback"]})
        return rows

def artifacts_outside_app(project_root, artifacts_dir):
    """Artifacts and the registry must not be inside the app bundles (frontend, Android assets, public web folders)."""
    problems = []; ad = os.path.abspath(artifacts_dir)
    for forbidden in ("frontend", os.path.join("backend", "src", "public"), os.path.join("backend", "public")):
        fp = os.path.abspath(os.path.join(project_root, forbidden))
        if ad == fp or ad.startswith(fp + os.sep): problems.append(f"artifacts folder is inside {forbidden}")
    import re as _re; pat = _re.compile(r"-\d+\.\d+\.\d+\+[0-9a-f]{8}\.json$")
    for sub in ("frontend/public", "frontend/dist", "frontend/android/app/src/main/assets", "backend/src/public"):
        d = os.path.join(project_root, sub)
        if not os.path.isdir(d): continue
        for dp, dn, fn in os.walk(d):
            for f in fn:
                if pat.search(f) or f in ("registry.json", "events.jsonl", "gates.json"): problems.append(os.path.join(sub, os.path.relpath(os.path.join(dp, f), d)))
    return problems
