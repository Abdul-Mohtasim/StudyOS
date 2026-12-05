"""Command line:  python -m studyos_ml make-data <folder> [--n 5000] [--seed 20260702]  |  train <data> <reports> <artifacts> [task ...]  |  test  |  report <reports> <out.md>  |  compare <reports_old> <reports_new> <out.md>  |  registry-build <ml_dir> <manifest.json> <project_root>  |  registry-verify <ml_dir>  |  verify [ml_dir]  |  verify-dataset <data_dir>  |  verify-parity <data_dir> [ml_dir]  |  reproduce <data_dir> [ml_dir] [task ...]  |  make-manifest [ml_dir]"""
import sys, os
def main(argv):
    if len(argv) < 2: print(__doc__); return 2
    cmd = argv[1]
    if cmd == "make-data":
        from studyos_ml.pipeline import make_data
        n = int(argv[argv.index("--n") + 1]) if "--n" in argv else 5000; seed = int(argv[argv.index("--seed") + 1]) if "--seed" in argv else 20260702; man = make_data(argv[2], N=n, seed=seed); print("dataset", man["clean_hash"], man["rows"]); return 0
    if cmd == "train":
        from studyos_ml.pipeline import train
        train(argv[2], argv[3], argv[4], argv[5:] or None); return 0
    if cmd == "test":
        from studyos_ml.tests_runner import run_all; return run_all()
    if cmd == "report":
        from studyos_ml.report import make_report; make_report(argv[2], argv[3]); return 0
    if cmd == "registry-build":
        from studyos_ml.registry_build import build_registry, verify_registry
        ml, manifest, proj = argv[2], argv[3], argv[4]; reg = build_registry(ml, manifest, proj, True)
        for r in reg.table(): print(r["name"], r["tier"], r["status"], r["sha256"])
        bad = [c for c, ok, d in verify_registry(reg, proj, ml) if not ok]; print("registry checks failed:", bad or "none"); return 1 if bad else 0
    if cmd == "registry-verify":
        from studyos_ml.registry import Registry
        reg = Registry(os.path.join(argv[2], "registry"), os.path.join(argv[2], "artifacts")); ok, p = reg.verify_chain(); bad = reg.verify_all(quarantine=False); print("chain ok:", ok, p, "| artifact problems:", bad); return 0 if ok and not bad else 1
    if cmd in ("verify", "verify-dataset", "verify-parity", "reproduce", "make-manifest"):
        from studyos_ml import verify as V
        if cmd == "make-manifest": m = V.make_manifest(argv[2] if len(argv) > 2 else "."); print("manifest written:", m["count"], "files"); return 0
        if cmd == "verify":
            res = V.run_checks(argv[2] if len(argv) > 2 else "."); bad = 0
            for r in res:
                print(("[ OK ] " if r["status"] == "ok" else "[FAIL] " if r["status"] == "FAIL" else "[warn] " if r["status"] == "warn" else "[info] ") + r["name"] + (" :: " + r["detail"] if r["detail"] and r["status"] != "ok" else "")); bad += r["status"] == "FAIL"
            print(f"PACKAGE VERIFICATION: {sum(r['status'] == 'ok' for r in res)} ok, {bad} failed"); return 1 if bad else 0
        if cmd == "verify-dataset": res = V.verify_dataset(argv[2])
        elif cmd == "verify-parity": res = V.verify_parity(argv[3] if len(argv) > 3 else ".", argv[2])
        else:
            rest = argv[3:]; ml = "."
            if rest and os.path.isdir(rest[0]) and os.path.exists(os.path.join(rest[0], "registry")): ml = rest.pop(0)
            res = V.reproduce(ml, argv[2], rest or None)
        for name, ok, d in res: print(("[ OK ] " if ok else "[FAIL] ") + name + ((" :: " + str(d)) if d and not ok else ""))
        print(f"{cmd.upper()}: {sum(1 for _, ok, _ in res if ok)} ok, {sum(1 for _, ok, _ in res if not ok)} failed"); return 0 if all(ok for _, ok, _ in res) else 1
    if cmd == "compare":
        from studyos_ml.compare import make_comparison; print("run make_comparison(old_dir, new_dir, stats_old, stats_new, out_md) from Python; see studyos_ml/compare.py"); return 0
    print(__doc__); return 2
if __name__ == "__main__": raise SystemExit(main(sys.argv))
