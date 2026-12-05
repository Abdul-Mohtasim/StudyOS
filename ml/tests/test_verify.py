"""Tests of the package verifier itself: it must notice changed, missing and extra files, edited registry history, a wrong dataset hash, and must not be fooled by line-ending changes."""
import tempfile, shutil
from studyos_ml.core import *
from studyos_ml.verify import *

R = []
def check(name, cond, detail=""):
    R.append((name, bool(cond)))
    if not cond: print("FAIL", name, str(detail)[:300])
def run():
    w = tempfile.mkdtemp(); root = os.path.join(w, "pkg"); os.makedirs(os.path.join(root, "a")); os.makedirs(os.path.join(root, "local_results")); os.makedirs(os.path.join(root, "__pycache__"))
    open(os.path.join(root, "a", "one.json"), "w").write('{"x":1}'); open(os.path.join(root, "two.txt"), "wb").write(b"line1\nline2\n"); open(os.path.join(root, "local_results", "mine.txt"), "w").write("my own run"); open(os.path.join(root, "__pycache__", "x.pyc"), "wb").write(b"\0")
    m = make_manifest(root); check("manifest lists only package files (not local_results, __pycache__, itself)", sorted(m["files"]) == ["a/one.json", "two.txt"], sorted(m["files"]))
    c = check_manifest(root); check("an untouched package verifies", not c["changed"] and not c["missing"] and not c["extra"] and c["n"] == 2, c)
    open(os.path.join(root, "a", "one.json"), "w").write('{"x":2}'); c = check_manifest(root); check("a changed file is detected", c["changed"] == ["a/one.json"], c)
    open(os.path.join(root, "a", "one.json"), "w").write('{"x":1}'); open(os.path.join(root, "two.txt"), "wb").write(b"line1\r\nline2\r\n"); c = check_manifest(root); check("a Windows line-ending change (CRLF) is detected too", c["changed"] == ["two.txt"], c)
    open(os.path.join(root, "two.txt"), "wb").write(b"line1\nline2\n"); os.remove(os.path.join(root, "two.txt")); c = check_manifest(root); check("a missing file is detected", c["missing"] == ["two.txt"], c)
    open(os.path.join(root, "two.txt"), "wb").write(b"line1\nline2\n"); open(os.path.join(root, "extra.txt"), "w").write("new"); c = check_manifest(root); check("an extra file is reported (and is not a failure of the others)", c["extra"] == ["extra.txt"] and not c["changed"] and not c["missing"], c)
    os.remove(os.path.join(root, MANIFEST_NAME)); c = check_manifest(root); check("a missing manifest is reported", c["error"] is not None)
    # dataset hash == table_hash, and a one-value change is detected
    d = os.path.join(w, "data"); tabs = {"alpha": pd.DataFrame({"s": np.arange(10, dtype=np.int32), "v": np.linspace(0, 1, 10, dtype=np.float32)}), "beta": pd.DataFrame({"s": np.arange(5, dtype=np.int32)})}
    save_tables(tabs, d); np.savez_compressed(os.path.join(d, "_extra.npz"), x=np.zeros((3, 3))); h = table_hash(tabs)
    check("dataset_hash (one table at a time) equals table_hash (all tables)", dataset_hash(d) == h, (dataset_hash(d), h))
    json.dump({"label": "SYNTHETIC - test", "clean_hash": h}, open(os.path.join(d, "manifest.json"), "w")); r = verify_dataset(d); check("a correct dataset passes", all(ok for _, ok, _ in r), r)
    tabs["alpha"].loc[3, "v"] = 0.5; save_tables(tabs, d); r = verify_dataset(d); check("a dataset with one changed value fails", not all(ok for _, ok, _ in r), r)
    json.dump({"label": "REAL students", "clean_hash": dataset_hash(d)}, open(os.path.join(d, "manifest.json"), "w")); r = verify_dataset(d); check("a dataset that is not labelled SYNTHETIC fails", not all(ok for _, ok, _ in r), r)
    shutil.rmtree(w, ignore_errors=True)
    bad = [n for n, ok in R if not ok]; print(f"VERIFY TESTS: {len(R) - len(bad)} pass, {len(bad)} fail", bad); return len(bad)
