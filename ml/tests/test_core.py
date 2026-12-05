"""Unit tests for studyos_ml.core. Run:  python -m studyos_ml.tests_core   (or  python tests/test_core.py  from the ml folder)."""
from studyos_ml.core import *

RESULTS = []
def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond)))
    if not cond: print("FAIL", name, detail)

def run():
    rng = np.random.default_rng(0)
    # ---- metrics against hand-checked values
    check("mae/rmse", abs(mae([1, 2, 3], [2, 2, 5]) - 1.0) < 1e-12 and abs(rmse([0, 0], [3, 4]) - math.sqrt(12.5)) < 1e-12)
    check("auc perfect/worst/ties", auc([0, 0, 1, 1], [.1, .2, .8, .9]) == 1.0 and auc([0, 0, 1, 1], [.9, .8, .2, .1]) == 0.0 and abs(auc([0, 1], [.5, .5]) - 0.5) < 1e-12)
    check("auc known value", abs(auc([0, 1, 0, 1, 1], [.2, .4, .5, .9, .1]) - 0.5) < 1e-12)       # positives .4,.9,.1 vs negatives .2,.5: .4>.2, .9>.2, .9>.5 = 3 of 6 pairs
    check("brier/logloss", abs(brier([1, 0], [.8, .3]) - ((.2 ** 2 + .3 ** 2) / 2)) < 1e-12 and abs(logloss([1], [.5]) - math.log(2)) < 1e-9)
    check("prf", prf([1, 1, 0, 0], [.9, .4, .6, .1], .5) == {"precision": 0.5, "recall": 0.5, "f1": 0.5})
    check("ece perfect calibration ~0", ece(rng.random(20000) < 0.3, np.full(20000, 0.3)) < 0.02)
    check("ndcg perfect and reversed", abs(ndcg_at_k([1, 0, 0, 0, 1, 0], [.9, .1, .2, .1, .9, .5], [1, 1, 1, 2, 2, 2]) - 1.0) < 1e-12
          and ndcg_at_k([0, 0, 1], [.9, .8, .1], [1, 1, 1], k=3) < 0.6)
    check("hit@1", hit_at_1([1, 0, 0, 1], [.9, .1, .2, .8], [1, 1, 2, 2]) == 1.0)
    # ---- linear models recover known coefficients
    X = rng.normal(size=(5000, 4)); w = np.array([2.0, -1.0, 0.0, 0.5]); y = X @ w + 3 + rng.normal(0, .1, 5000)
    r = Ridge(0.01).fit(X, y); check("ridge recovers weights", np.allclose(r.predict(X[:5]), y[:5], atol=0.5) and rmse(y, r.predict(X)) < 0.15)
    yb = (rng.random(20000) < sigmoid(X[rng.integers(0, 5000, 20000)] @ np.zeros(4) + 0.0)).astype(float)
    Xb = rng.normal(size=(20000, 3)); pb = sigmoid(1.5 * Xb[:, 0] - 1.0 * Xb[:, 1] + 0.2); yb = (rng.random(20000) < pb).astype(float)
    lg = Logit(0.1).fit(Xb, yb); check("logistic AUC close to the true-probability AUC", abs(auc(yb, lg.predict_proba(Xb)) - auc(yb, pb)) < 0.01)
    check("logistic is calibrated", ece(yb, lg.predict_proba(Xb)) < 0.02)
    # ---- GBM learns an interaction a linear model cannot
    Xg = rng.uniform(-1, 1, size=(20000, 4)); yg = ((Xg[:, 0] > 0) ^ (Xg[:, 1] > 0)).astype(float) + 0.05 * rng.normal(size=20000)
    tr, te = slice(0, 15000), slice(15000, None)
    gb = GBM("l2", rounds=80, depth=3, lr=0.2, min_child=20).fit(Xg[tr], yg[tr], Xg[te], yg[te]); rl = Ridge(1).fit(Xg[tr], yg[tr])
    check("GBM beats ridge on an interaction", rmse(yg[te], gb.predict(Xg[te])) < 0.5 * rmse(yg[te], rl.predict(Xg[te])), (rmse(yg[te], gb.predict(Xg[te])), rmse(yg[te], rl.predict(Xg[te]))))
    gc = GBM("logistic", rounds=80, depth=3, lr=0.2, min_child=20).fit(Xg[tr], (yg[tr] > .5).astype(float), Xg[te], (yg[te] > .5).astype(float))
    check("GBM classifier AUC", auc((yg[te] > .5).astype(int), gc.predict_proba(Xg[te])) > 0.95)
    # exported trees must give exactly the same predictions as the in-memory model
    def eval_export(d, x):
        F = d["init"]
        for t in d["trees"]:
            nid = 0
            for lv in t["levels"]:
                f = lv["feature"][nid]; nid = 2 * nid + (1 if x[f] >= lv["threshold"][nid] else 0)
            F += t["leaf"][nid]
        return F
    ex = gb.to_dict(); pm = gb.predict(Xg[te][:300]); pe = np.array([eval_export(ex, x) for x in Xg[te][:300]])
    check("exported GBM == in-memory GBM", np.allclose(pm, pe, atol=1e-9), float(np.max(np.abs(pm - pe))))
    check("GBM deterministic", np.allclose(GBM("l2", rounds=10, depth=3).fit(Xg[tr], yg[tr]).predict(Xg[te][:50]), GBM("l2", rounds=10, depth=3).fit(Xg[tr], yg[tr]).predict(Xg[te][:50])))
    # ---- Platt fixes a deliberately mis-calibrated score
    bad = np.clip(pb ** 3, 0.001, .999); pl = Platt().fit(bad[:10000], yb[:10000]); check("Platt improves calibration", ece(yb[10000:], pl.transform(bad[10000:])) < ece(yb[10000:], bad[10000:]))
    # ---- Prep
    df = pd.DataFrame({"a": [1.0, np.nan, 3.0, 5.0] * 50, "b": [1.0, 2.0, 3.0, 4.0] * 50}); pr = Prep().fit(df, ["a", "b"]); Xp = pr.transform(df)
    check("Prep imputes with train median and flags missing", np.isfinite(Xp).all() and Xp.shape[1] == 3 and Xp[1, 0] == 3.0 and Xp[1, 2] == 1.0)
    # ---- history helpers: brute force and a future-perturbation (leak) test
    n = 3000; es = rng.integers(0, 40, n); ed = rng.integers(0, 120, n); ev = rng.normal(size=n)
    qs = rng.integers(0, 40, 500); qd = rng.integers(0, 120, 500)
    cnt, sm = past_stat(qs, qd, es, ed, ev); ok = True
    for i in range(500):
        m = (es == qs[i]) & (ed < qd[i]); ok &= (cnt[i] == m.sum()) and abs(sm[i] - ev[m].sum()) < 1e-9
    check("past_stat equals brute force", ok)
    wc, ws = past_window(qs, qd, es, ed, ev, 7); ok = True
    for i in range(500):
        m = (es == qs[i]) & (ed < qd[i]) & (ed >= qd[i] - 7); ok &= (wc[i] == m.sum()) and abs(ws[i] - ev[m].sum()) < 1e-9
    check("past_window equals brute force", ok)
    ev2 = ev.copy(); fut = ed >= 60; ev2[fut] = rng.normal(size=fut.sum()) * 100
    q60 = qd <= 60; c2, s2 = past_stat(qs, qd, es, ed, ev2)
    check("LEAK TEST: changing events from day 60 on cannot change features of queries on or before day 60", np.allclose(sm[q60], s2[q60]) and np.allclose(cnt[q60], c2[q60]))
    ed3 = np.where(ed >= 60, ed + 1000 % 90, ed); c3, s3 = past_stat(qs, qd, es, ed, ev)
    check("same-day events are invisible (strictly before)", past_stat([0], [5], [0], [5], [1.0])[0][0] == 0 and past_stat([0], [6], [0], [5], [1.0])[0][0] == 1)
    cg = cumgrid(np.arange(10, dtype=float).reshape(1, 10)); check("cumgrid/grid_window", grid_window(cg, (np.array([0]),), np.array([5]), 3)[0] == 2 + 3 + 4 and grid_window(cg, (np.array([0]),), np.array([2]), 7)[0] == 1)
    # ---- splits
    sp = student_split(1000, 7); check("split sizes and determinism", (sp == 0).sum() == 600 and (sp == 1).sum() == 200 and (sp == 2).sum() == 200 and (student_split(1000, 7) == sp).all())
    d = pd.DataFrame({"student": np.repeat(np.arange(1000), 120), "day": np.tile(np.arange(120), 1000)}); d["resolve_day"] = d["day"] + 3; mk = make_masks(d, sp)
    s_tr, s_va, s_te = [set(d.student[mk[k]]) for k in ("train", "val", "test")]
    check("SPLIT: no student in two sets", not (s_tr & s_va) and not (s_tr & s_te) and not (s_va & s_te))
    check("SPLIT: train labels known before the validation period; test is the latest period", d.day[mk["train"]].max() + 3 < P1_END and d.day[mk["val"]].min() >= P1_END and d.day[mk["test"]].min() >= P2_END and d.resolve_day[mk["test"]].max() <= HORIZON)
    # ---- bootstrap
    g = np.repeat(np.arange(100), 10); v = rng.normal(0.5, 1, 1000); bt = paired_bootstrap(g, lambda ix: v[ix].mean(), 100); check("bootstrap interval contains the mean", bt["lo95"] < v.mean() < bt["hi95"])
    bad = [n for n, ok in RESULTS if not ok]
    print(f"CORE TESTS: {len(RESULTS) - len(bad)} pass, {len(bad)} fail", bad)
    return len(bad)
if __name__ == "__main__": raise SystemExit(run())
