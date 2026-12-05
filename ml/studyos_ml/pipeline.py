"""Data and training pipeline entry points (used by the command line and by the tests)."""
from studyos_ml.core import *
from studyos_ml.generator import generate_chunked, LABEL
from studyos_ml.validate import validate

TASK_MODULES = {"duration": "t1_duration", "completion": "t2_completion", "retention": "t3_retention", "revision_schedule": "t4_revision_schedule", "exam_readiness": "t5_exam_readiness",
                "workload_capacity": "t6a_workload_capacity", "workload_overload": "t6b_workload_overload", "recommendation_ranking": "t7_recommendation_ranking", "study_window": "t8_study_window"}

def make_data(out, N=5000, seed=20260701, chunk=500, D=120, split_seed=7):
    """Generate -> validate -> save. Deterministic: same arguments give the same dataset hash. The folder contains ONLY synthetic data and a manifest that says so."""
    t0 = time.time(); tabs, arr = generate_chunked(N=N, D=D, seed=seed, chunk=chunk); t1 = time.time() - t0; raw_hash = table_hash(tabs); clean, rep = validate(tabs, N); del tabs
    sp = student_split(N, split_seed); save_tables(clean, out); np.savez_compressed(os.path.join(out, "_extra.npz"), daily_pattern=arr["daily_pattern"], cohort=arr["cohort"], split=sp)
    man = {"label": LABEL, "generator_version": PKG_VERSION, "seed": seed, "chunk_size": chunk, "n_students": N, "days": D, "start_date": "2026-07-01 (fictional)", "raw_hash": raw_hash, "clean_hash": table_hash(clean), "rows": {k: int(len(v)) for k, v in clean.items()}, "validation": rep,
           "split": {"train_students": int((sp == 0).sum()), "val_students": int((sp == 1).sum()), "test_students": int((sp == 2).sum()), "seed": split_seed, "periods": {"train_days": f"< {P1_END}", "val_days": f"{P1_END}-{P2_END - 1}", "test_days": f">= {P2_END}"}}, "seconds_to_generate": round(t1, 1)}
    with open(os.path.join(out, "manifest.json"), "w") as f: json.dump(jclean(man), f, indent=1)
    return man

def train(data, out, art, only=None):
    res = {}
    for name, mod in TASK_MODULES.items():
        if only and name not in only: continue
        m = __import__(f"studyos_ml.tasks.{mod}", fromlist=["main"]); res[name] = m.main(data, out, art)
    return res
