# StudyOS machine-learning research package

**START HERE:** `LOCAL_VERIFICATION.md` (exact Windows steps) then `FINAL_REPORT.md` (what was done, limits, next steps).
Research only: everything is trained on SYNTHETIC students; no model is active; nothing is connected to the StudyOS backend or frontend.


**Everything here is trained and evaluated on SYNTHETIC students.** Nothing is connected to the app or the database; no model is deployed or active (candidates are only recorded in the registry). Start with `reports/COMPARISON.md` (v0.1 vs v0.2, pass/fail, which models deserve a registry entry), then `reports/REPORT.md` (per-model details).

| folder | content |
|---|---|
| `studyos_ml/generator.py`, `validate.py` | seeded generator (v0.2: diverse habits, noise, holidays, drop-outs) and the validator against StudyOS rules |
| `studyos_ml/features.py` | versioned (`f1`), past-only feature builders |
| `studyos_ml/core.py`, `harness.py` | metrics, ridge / logistic / gradient-boosted trees (NumPy only), splits, bootstrap, the shared evaluation protocol and gate |
| `studyos_ml/tasks/t1..t8` | one script per prediction task (9 models) |
| `studyos_ml/compare.py` | fixed registration rules R1-R7 and the v0.1 vs v0.2 comparison |
| `reports/`, `reports_v1/`, `artifacts/`, `artifacts_v1/` | v0.2 results and candidate models (JSON); the v0.1 results kept for comparison |
| `studyos_ml/scoring.py`, `parity.py`, `registry.py`, `registry_build.py` | JSON-only reference scorer, artifact parity check, the registry and its builder |
| `node_scorer/` | Node.js port of the scorer + golden vectors + tests (verified against Python; not connected to the app) |
| `registry/` | `registry.json` and the hash-chained `events.jsonl` |
| `windows/` | `.bat` scripts for local verification (see LOCAL_VERIFICATION.md) |
| `MANIFEST.sha256.json` | SHA-256 of every file; checked by `python -m studyos_ml verify` |
| `tests/` | unit, scorer, pipeline, leakage and registry tests |
| `docs/` | dataset documentation, feedback / consent design |

## Commands (Python 3.12 with numpy and pandas; from this folder)
```
python -m studyos_ml make-data  ./data/full --n 5000 --seed 20260702
python -m studyos_ml train      ./data/full ./reports ./artifacts            # all nine models
python -m studyos_ml train      ./data/full ./reports ./artifacts duration retention
python -m studyos_ml report     ./reports ./reports/REPORT.md
python -m studyos_ml test
python -m studyos_ml verify .                         # read-only package check
python -m studyos_ml verify-dataset <data_dir>        # needs the dataset archive
python -m studyos_ml verify-parity <data_dir> .       # rescoring of the registered model files
python -m studyos_ml reproduce <data_dir> . <task>    # retrain one model and compare with the shipped file
```
Built for a 4-CPU, under-1-GB machine; the experiments were run in chunks of 500 students.

## Registry (phase E): built; no model is approved for production. See `docs/REGISTRY.md`. Node scorer: built and verified, not connected. See `node_scorer/README.md`.

## Not done (needs your go-ahead)
Backend inference and shadow mode (F), product integration (G), monitoring (I), real-data evaluation.
