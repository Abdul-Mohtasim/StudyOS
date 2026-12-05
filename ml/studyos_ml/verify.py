"""Read-only verification of the research package. It trains nothing, writes nothing inside the package (results go to local_results/) and never touches the StudyOS app or database.

  python -m studyos_ml verify [ml_dir]                    package integrity + registry + safety state (no data needed)
  python -m studyos_ml verify-dataset <data_dir>          recompute the dataset hash and compare it with its manifest
  python -m studyos_ml verify-parity <data_dir> [ml_dir]  rescore every registered artifact on the untouched test rows and compare with the reports (needs the dataset)
  python -m studyos_ml reproduce <data_dir> [ml_dir] [task ...]   retrain into local_results/retrain and compare with the shipped artifacts and metrics (needs the dataset)
  python -m studyos_ml make-manifest [ml_dir]             developer: rewrite MANIFEST.sha256.json (only after an intentional change)
Exit code 0 = every check passed, 1 = something failed."""
import os, sys, json, hashlib, re
from studyos_ml.registry import Registry, _sha256_file

MANIFEST_NAME = "MANIFEST.sha256.json"
TESTED = {"python": "3.12", "numpy": "2.5.5", "pandas": "3.0.2"}
_SKIP_DIRS = ("__pycache__", ".versions", ".tmp_test", ".venv", "local_results", ".git")

def _skip(rel):
    p = rel.replace("\\", "/")
    return p == MANIFEST_NAME or p.startswith("data/full") or p.endswith(".pyc")
def list_files(root):
    out = []
    for dp, dn, fn in os.walk(root):
        dn[:] = sorted(d for d in dn if d not in _SKIP_DIRS)
        for f in sorted(fn):
            rel = os.path.relpath(os.path.join(dp, f), root).replace(os.sep, "/")
            if not _skip(rel): out.append(rel)
    return sorted(out)
def make_manifest(root, note=""):
    files = {rel: {"sha256": _sha256_file(os.path.join(root, rel)), "bytes": os.path.getsize(os.path.join(root, rel))} for rel in list_files(root)}
    m = {"format": "studyos-ml-manifest/1", "count": len(files), "total_bytes": sum(v["bytes"] for v in files.values()), "note": note or "SHA-256 of every file in the package (binary). Edited or re-saved files (including line-ending changes) will not match.", "files": files}
    with open(os.path.join(root, MANIFEST_NAME), "w") as f: json.dump(m, f, indent=1, sort_keys=True)
    return m
def check_manifest(root):
    p = os.path.join(root, MANIFEST_NAME)
    if not os.path.exists(p): return {"error": f"{MANIFEST_NAME} not found", "changed": [], "missing": [], "extra": [], "n": 0}
    with open(p) as f: m = json.load(f)
    want = m["files"]; have = set(list_files(root)); changed = []; missing = []
    for rel, v in want.items():
        fp = os.path.join(root, rel)
        if not os.path.exists(fp): missing.append(rel)
        elif _sha256_file(fp) != v["sha256"]: changed.append(rel)
    return {"error": None, "changed": sorted(changed), "missing": sorted(missing), "extra": sorted(have - set(want)), "n": len(want)}

def dataset_hash(folder):
    """Same value as core.table_hash(load_tables(folder)) but one table at a time (low memory)."""
    import numpy as np
    h = hashlib.sha256()
    for f in sorted(os.listdir(folder)):
        if f.endswith(".npz") and not f.startswith("_"):
            with np.load(os.path.join(folder, f), allow_pickle=False) as z:
                h.update(f[:-4].encode())
                for c in z.files: h.update(c.encode()); h.update(np.ascontiguousarray(z[c]).tobytes())
    return h.hexdigest()[:16]
def verify_dataset(folder):
    mp = os.path.join(folder, "manifest.json")
    if not os.path.exists(mp): return [("dataset manifest present", False, mp)]
    with open(mp) as f: man = json.load(f)
    got = dataset_hash(folder); label_ok = str(man.get("label", "")).upper().startswith("SYNTHETIC")
    return [("dataset is labelled SYNTHETIC", label_ok, man.get("label")), (f"recomputed dataset hash equals the manifest ({man.get('clean_hash')})", got == man.get("clean_hash"), f"recomputed {got}")]

def _versions():
    out = {"python": sys.version.split()[0]}
    try:
        import numpy, pandas; out["numpy"] = getattr(numpy, "__version__", "?"); out["pandas"] = getattr(pandas, "__version__", "?")
    except Exception as e: out["error"] = str(e)[:80]
    return out

def run_checks(ml):
    ml = os.path.abspath(ml); res = []
    def add(name, ok, detail="", level=None): res.append({"name": name, "status": level or ("ok" if ok else "FAIL"), "detail": detail})
    v = _versions(); add("environment", True, f"python {v.get('python')} | numpy {v.get('numpy')} | pandas {v.get('pandas')} (tested with python {TESTED['python']}, numpy {TESTED['numpy']}, pandas {TESTED['pandas']})", "info")
    if v.get("numpy") != TESTED["numpy"] or v.get("pandas") != TESTED["pandas"] or not str(v.get("python", "")).startswith(TESTED["python"]):
        add("library versions differ from the tested ones", True, "Verification of shipped files is unaffected. Re-generating data or re-training may differ in the last digits (see LOCAL_VERIFICATION.md).", "warn")
    mp = os.path.join(ml, MANIFEST_NAME)
    if os.path.exists(mp): add("manifest fingerprint (SHA-256 of MANIFEST.sha256.json): compare it with the value I gave you in the chat", True, _sha256_file(mp), "info")
    mc = check_manifest(ml)
    if mc["error"]: add("package manifest present", False, mc["error"])
    else:
        add(f"all {mc['n']} files match their SHA-256 in {MANIFEST_NAME}", not mc["changed"] and not mc["missing"], ("changed: " + ", ".join(mc["changed"][:8]) if mc["changed"] else "") + (" missing: " + ", ".join(mc["missing"][:8]) if mc["missing"] else ""))
        if mc["extra"]: add("files that are not part of the package", True, ", ".join(mc["extra"][:8]) + (" ..." if len(mc["extra"]) > 8 else "") + " (ignored: results of your own runs)", "warn")
    reg = Registry(os.path.join(ml, "registry"), os.path.join(ml, "artifacts"))
    try:
        from studyos_ml.registry_build import verify_registry
        for c, ok, d in verify_registry(reg, os.path.dirname(ml), ml): add("registry: " + c, ok, "" if ok else str(d)[:300])
    except Exception as e: add("registry state checks ran", False, f"{type(e).__name__}: {str(e)[:200]}")
    ents = [(n, ver, e) for n, m in reg.data["models"].items() for ver, e in m["versions"].items()]
    add("no model has real-data evaluation, an approval record or shadow evidence (nothing was activated)", all(e.get("real_world_evaluation") is None and e.get("approval") is None and e.get("shadow") is None for _, _, e in ents))
    add("registry lists 9 models: 2 candidate, 3 shadow_only, 4 rejected (as in the final report)", sorted(e["tier"] for _, _, e in ents) == sorted(["candidate"] * 2 + ["shadow_only"] * 3 + ["rejected"] * 4), str(sorted((n, e["tier"]) for n, _, e in ents)))
    gold = []
    for n, ver, e in ents:
        if e["tier"] == "rejected": continue
        gp = os.path.join(ml, "node_scorer", "golden", n + ".json"); ns = e.get("node_scorer") or {}
        if not os.path.exists(gp): gold.append(f"{n}: golden file missing"); continue
        if _sha256_file(gp) != ns.get("golden_sha256"): gold.append(f"{n}: golden file does not match the registry")
        else:
            with open(gp) as f: g = json.load(f)
            if g.get("artifact_sha256") != e["artifact"]["sha256"] or g.get("synthetic") is not True: gold.append(f"{n}: golden vectors belong to a different artifact")
    add("golden vectors exist for every registered model, belong to the registered artifact and are labelled synthetic", not gold, "; ".join(gold))
    bad_ids = []; found = 0
    sd = os.path.join(ml, "data", "sample")
    if os.path.isdir(sd):
        import pandas as pd
        for fn in sorted(os.listdir(sd)):
            if fn.endswith(".csv.gz"):
                df = pd.read_csv(os.path.join(sd, fn), usecols=["student_id", "synthetic"]); found += 1
                if not df.student_id.astype(str).str.fullmatch(r"SYN-\d{6}").all() or not (df.synthetic == 1).all(): bad_ids.append(fn)
    add(f"sample data ({found} tables): every student id is SYN-000000 style and flagged synthetic", found > 0 and not bad_ids, ", ".join(bad_ids))
    root = os.path.dirname(ml); hits = []; scanned = 0
    for sub in ("backend/src", "frontend/src"):
        for dp, dn, fn in os.walk(os.path.join(root, sub)):
            dn[:] = [d for d in dn if d not in ("node_modules", "assets")]
            for f in fn:
                if f.endswith((".js", ".jsx", ".ts", ".tsx", ".json")):
                    scanned += 1
                    try: t = open(os.path.join(dp, f), encoding="utf-8", errors="ignore").read()
                    except OSError: continue
                    if re.search(r"node_scorer|studyos_ml|studyos-node-scorer|ml[/\\]artifacts|ml[/\\]registry", t): hits.append(os.path.relpath(os.path.join(dp, f), root))
    if scanned: add(f"the StudyOS app ({scanned} backend/frontend source files) does not reference the scorer, registry or artifacts", not hits, ", ".join(hits[:6]))
    else: add("the StudyOS app is not next to this package (stand-alone copy), so the app-isolation scan was skipped", True, "", "info")
    return res

def verify_parity(ml, data_dir):
    ml = os.path.abspath(ml); res = []; reg = Registry(os.path.join(ml, "registry"), os.path.join(ml, "artifacts"))
    with open(os.path.join(data_dir, "manifest.json")) as f: man = json.load(f)
    if man["clean_hash"] not in reg.data["datasets"]: return [("the dataset is the one the models were trained on", False, f"dataset {man['clean_hash']} is not in the registry")]
    from studyos_ml.parity import parity
    out = os.path.join(ml, "local_results", "parity"); os.makedirs(out, exist_ok=True)
    for n, m in sorted(reg.data["models"].items()):
        for ver, e in m["versions"].items():
            if e["tier"] == "rejected": continue
            ok, why = reg.verify_artifact(n, ver)
            if not ok: res.append((f"{n}: artifact intact", False, why)); continue
            with open(os.path.join(ml, "reports", n + ".json")) as f: report = json.load(f)
            with open(reg.artifact_path(e)) as f: art = json.load(f)
            r = parity(n, data_dir, report, art); json.dump(r, open(os.path.join(out, n + ".json"), "w"), indent=1, default=float)
            res.append((f"{n}: saved artifact reproduces the reported test metrics on {r['rows_scored']} untouched test rows", r["passed"], "differences " + ", ".join(f"{k} {v:.1e}" for k, v in r["abs_diff"].items())))
    return res

def reproduce(ml, data_dir, tasks=None):
    ml = os.path.abspath(ml); res = []
    with open(os.path.join(data_dir, "manifest.json")) as f: man = json.load(f)
    reg = Registry(os.path.join(ml, "registry"), os.path.join(ml, "artifacts"))
    if man["clean_hash"] not in reg.data["datasets"]: return [("the dataset is the one the models were trained on", False, f"dataset {man['clean_hash']} is not in the registry")]
    from studyos_ml.pipeline import train, TASK_MODULES
    from studyos_ml.compare import digest
    rout = os.path.join(ml, "local_results", "retrain", "reports"); aout = os.path.join(ml, "local_results", "retrain", "artifacts"); os.makedirs(rout, exist_ok=True); os.makedirs(aout, exist_ok=True)
    only = list(tasks) if tasks else None; train(data_dir, rout, aout, only)
    for name in (only or list(TASK_MODULES)):
        with open(os.path.join(ml, "reports", name + ".json")) as f: old = json.load(f)
        with open(os.path.join(rout, name + ".json")) as f: new = json.load(f)
        a_old = os.path.join(ml, "artifacts", old["artifact"]); a_new = os.path.join(aout, new["artifact"])
        if os.path.exists(a_old) and os.path.exists(a_new) and _sha256_file(a_old) == _sha256_file(a_new): res.append((f"{name}: retrained artifact is byte-identical to the shipped one", True, "")); continue
        do, dn = digest(name, old), digest(name, new); delta = max(abs(do["model"] - dn["model"]), abs(do["baseline"] - dn["baseline"])) if do["model"] is not None else 0.0
        res.append((f"{name}: retrained model is not byte-identical", delta <= 1e-6, f"headline metrics differ by {delta:.2e}" + (" (acceptable: below 1e-6; usually a different numpy/pandas version)" if delta <= 1e-6 else " (NOT reproducible on this machine)")))
    return res
