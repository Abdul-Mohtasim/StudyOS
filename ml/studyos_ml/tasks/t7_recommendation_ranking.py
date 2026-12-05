"""Task 7: PERSONALIZED RECOMMENDATION RANKING. Target: did the student accept (tap) the recommendation that was shown? Each row is one shown suggestion. The model scores every eligible
suggestion and the app would show the highest scores first. IMPORTANT: acceptance is FEEDBACK, not ground truth. It says the student tapped, not that it helped; feedback is kept separate
from outcome labels (see docs/FEEDBACK_AND_CONSENT.md). Baselines: the app's rule priority (the existing engine), overall kind popularity, the student's own history, random order.
Ranking metrics: NDCG@3, precision of the top item, hit@1, on lists the student saw on one day. Deadlines (tier 0) are never re-ordered below estimates in production; this model would
only order within the allowed set."""
from studyos_ml.core import *
from studyos_ml.harness import *
from studyos_ml.features import *

def baselines(df, mk):
    tr = mk["train"]; y = df.y.values; base = float(y[tr].mean()); kr = pd.Series(y[tr]).groupby(df.kind.values[tr]).mean(); kind_rate = df.kind.map(kr).fillna(base).values
    return {"overall_rate": np.full(len(df), base), "kind_popularity": kind_rate, "student_history_rate": df.h_rate_student.values.astype(float), "student_x_kind_history": df.h_rate_kind.values.astype(float)}
def groups(df): return {"kind": df["kind_name"].values, "history_size": df["hist"].values, "pattern": df["pattern"].values}
def _per_list(list_id, rel, score, student, k=3, seed=0):
    d = pd.DataFrame({"g": list_id, "r": rel, "s": score + np.random.default_rng(seed).random(len(score)) * 1e-9, "st": student}); d = d.sort_values(["g", "s"], ascending=[True, False], kind="mergesort"); d["rank"] = d.groupby("g").cumcount()
    d["dcg"] = np.where(d["rank"] < k, d.r / np.log2(d["rank"] + 2.0), 0.0); ideal = d.sort_values(["g", "r"], ascending=[True, False], kind="mergesort").copy(); ideal["rank"] = ideal.groupby("g").cumcount(); ideal["idcg"] = np.where(ideal["rank"] < k, ideal.r / np.log2(ideal["rank"] + 2.0), 0.0)
    L = pd.DataFrame({"dcg": d.groupby("g").dcg.sum(), "idcg": ideal.groupby("g").idcg.sum(), "top1": d.groupby("g").r.first(), "st": d.groupby("g").st.first(), "size": d.groupby("g").size()}); L["ndcg"] = np.where(L.idcg > 0, L.dcg / L.idcg.replace(0, 1), np.nan); return L
def extra(df, ix, final, y):
    te = ix["test"]; d = df.iloc[te]; yt = y[te]; sc = {"model": final["test"], "app_rule_priority": d.rule_priority.values.astype(float), "kind_popularity": baselines(df, make_masks(df, CTX_SPLIT[0]))["kind_popularity"][te], "student_x_kind_history": d.h_rate_kind.values.astype(float), "random_order": np.random.default_rng(5).random(len(d))}
    # lists with 3 or more items so that NDCG@3 is meaningful
    lm = {k: _per_list(d.list_id.values, yt, v, d.student.values) for k, v in sc.items()}; base = lm["model"]; ok = (base["idcg"] > 0) & (base["size"] >= 2)
    out = {"lists_test": int(len(base)), "lists_with_an_accepted_item": int((base["idcg"] > 0).sum()), "metrics": {k: {"ndcg_at_3": float(L.ndcg[ok].mean()), "precision_top1": float(L.top1.mean()), "hit_at_1_among_lists_with_accept": float(L.top1[ok].mean())} for k, L in lm.items()}}
    for other in ("app_rule_priority", "student_x_kind_history"):
        a = lm["model"]; b = lm[other]; m = ok.values; st = a.st.values[m]; da = a.ndcg.values[m] - b.ndcg.values[m]; t1 = a.top1.values - b.top1.values
        out[f"model_minus_{other}"] = {"ndcg_at_3": paired_bootstrap(st, lambda z: da[z].mean(), 200, 8), "precision_top1": paired_bootstrap(a.st.values, lambda z: t1[z].mean(), 200, 9)}
    return out
CTX_SPLIT = [None]
def main(data, out, art):
    ctx = load_context(data); CTX_SPLIT[0] = ctx["split"]; df = build_rank(ctx)
    rep, _ = run_classification("recommendation_ranking", df, RANK_FEATS, "y", ctx, baselines, groups, out, art, extra_eval=extra, notes=["label = tapped (feedback), not 'helped'", "ranking is evaluated on the lists of suggestions the student saw on one day", "the shown POSITION is not a feature: in production the ranker decides the position", "LIMITATION: logged taps are biased by the order the old engine used (top items get tapped more). Offline NDCG on logged data therefore flatters orders similar to the old one and cannot prove that a new order increases real usefulness; an A/B test with consent is required before any claim"])
    rank = rep["extra"]; g = rep["gate"]; d1 = rank["model_minus_app_rule_priority"]["ndcg_at_3"]; g["ranking_beats_app_rule"] = bool(d1["lo95"] > 0); g["passes_synthetic_gate"] = bool(g["passes_synthetic_gate"] and g["ranking_beats_app_rule"]); write_report(out, "recommendation_ranking", rep)
    return rep
if __name__ == "__main__":
    import sys; main(sys.argv[1], sys.argv[2], sys.argv[3])
