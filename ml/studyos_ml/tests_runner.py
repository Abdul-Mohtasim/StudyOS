"""Runs every test file and prints the totals. Usage:  python -m studyos_ml test"""
import os, sys, tempfile
def run_all(ml_dir=None):
    ml = ml_dir or os.path.dirname(os.path.dirname(os.path.abspath(__file__))); bad = 0
    import tests.test_core as tc; bad += tc.run()
    import tests.test_scoring as ts; bad += ts.run()
    import tests.test_verify as tv; bad += tv.run()
    import tests.test_pipeline as tp; bad += tp.run(tempfile.mkdtemp())
    import tests.test_registry as tr; bad += tr.run(os.path.join(ml, "reports"), os.path.join(ml, "artifacts"), tempfile.mkdtemp())
    return 1 if bad else 0
