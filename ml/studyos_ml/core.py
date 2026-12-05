"""Shared tools: metrics, models (ridge, logistic, gradient-boosted trees), leak-safe history helpers, splits, bootstrap.
Only NumPy and pandas are used (no scikit-learn in the environment this was built in). Every function here is covered by tests/test_core.py."""
import numpy as np, pandas as pd, json, os, time, hashlib, math

PKG_VERSION = "0.2.0"
COHORT_NAMES = ["school calendar A (holiday days 45-52, inside the training period)", "school calendar B (holiday days 70-77, inside the training period)", "school calendar C (holiday days 102-109, inside the TEST period: distribution shift)"]
P1_END, P2_END, HORIZON = 80, 100, 119          # train period < 80, validation period 80-99, untouched test period >= 100 (days)

def sigmoid(z):
    return 1.0 / (1.0 + np.exp(-np.clip(z, -35, 35)))

# ------------------------------------------------------------------ metrics
def mae(y, p): return float(np.mean(np.abs(np.asarray(y) - np.asarray(p))))
def rmse(y, p): return float(np.sqrt(np.mean((np.asarray(y) - np.asarray(p)) ** 2)))
def medae(y, p): return float(np.median(np.abs(np.asarray(y) - np.asarray(p))))
def brier(y, p): return float(np.mean((np.asarray(y, float) - np.asarray(p)) ** 2))
def logloss(y, p, eps=1e-6):
    y = np.asarray(y, float); p = np.clip(np.asarray(p, float), eps, 1 - eps)
    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
def auc(y, s):
    y = np.asarray(y).astype(int); s = np.asarray(s, float)
    n1 = int(y.sum()); n0 = len(y) - n1
    if n1 == 0 or n0 == 0: return float("nan")
    r = pd.Series(s).rank(method="average").values
    return float((r[y == 1].sum() - n1 * (n1 + 1) / 2) / (n1 * n0))
def prf(y, p, thr):
    y = np.asarray(y).astype(int); pred = np.asarray(p) >= thr
    tp = int((pred & (y == 1)).sum()); fp = int((pred & (y == 0)).sum()); fn = int(((~pred) & (y == 1)).sum())
    pr = tp / max(tp + fp, 1); rc = tp / max(tp + fn, 1); f1 = 2 * pr * rc / max(pr + rc, 1e-12)
    return {"precision": float(pr), "recall": float(rc), "f1": float(f1)}
def best_f1_threshold(y, p):
    grid = np.linspace(0.05, 0.95, 91); f = [prf(y, p, t)["f1"] for t in grid]
    return float(grid[int(np.argmax(f))])
def ece(y, p, bins=10):
    y = np.asarray(y, float); p = np.asarray(p, float); e = 0.0
    idx = np.minimum((p * bins).astype(int), bins - 1)
    for b in range(bins):
        m = idx == b
        if m.any(): e += m.mean() * abs(y[m].mean() - p[m].mean())
    return float(e)
def calibration_table(y, p, bins=10):
    y = np.asarray(y, float); p = np.asarray(p, float); idx = np.minimum((p * bins).astype(int), bins - 1); out = []
    for b in range(bins):
        m = idx == b
        if m.sum(): out.append({"bin": f"{b/bins:.1f}-{(b+1)/bins:.1f}", "n": int(m.sum()), "predicted": float(p[m].mean()), "observed": float(y[m].mean())})
    return out
def ndcg_at_k(rel, score, group, k=3):
    """Mean NDCG@k over groups (one group = one list shown to a student on one day). Lists with no relevant item are skipped."""
    df = pd.DataFrame({"g": group, "r": np.asarray(rel, float), "s": np.asarray(score, float)})
    df = df.sample(frac=1.0, random_state=0).sort_values(["g", "s"], ascending=[True, False], kind="mergesort")
    df["rank"] = df.groupby("g").cumcount()
    disc = 1.0 / np.log2(df["rank"].values + 2.0)
    df["dcg"] = np.where(df["rank"].values < k, (2 ** df["r"].values - 1) * disc, 0.0)
    ideal = df.sort_values(["g", "r"], ascending=[True, False], kind="mergesort").copy()
    ideal["rank"] = ideal.groupby("g").cumcount()
    ideal["idcg"] = np.where(ideal["rank"].values < k, (2 ** ideal["r"].values - 1) / np.log2(ideal["rank"].values + 2.0), 0.0)
    a = df.groupby("g")["dcg"].sum(); b = ideal.groupby("g")["idcg"].sum()
    m = b > 0
    return float((a[m] / b[m]).mean()) if m.any() else float("nan")
def hit_at_1(rel, score, group):
    df = pd.DataFrame({"g": group, "r": np.asarray(rel, float), "s": np.asarray(score, float)}).sample(frac=1.0, random_state=0)
    top = df.sort_values(["g", "s"], ascending=[True, False], kind="mergesort").groupby("g").head(1)
    has = df.groupby("g")["r"].max() > 0
    return float(top.set_index("g")["r"][has].mean())

# ------------------------------------------------------------------ preprocessing
class Prep:
    """Median imputation (train medians only) + a missing-indicator for columns that had gaps in training. Deterministic and serialisable."""
    def fit(self, df, cols):
        self.cols = list(cols); self.med = {c: float(np.nanmedian(df[c].values.astype(float))) if np.isfinite(df[c].values.astype(float)).any() else 0.0 for c in self.cols}
        self.miss = [c for c in self.cols if np.isnan(df[c].values.astype(float)).mean() > 0.005]
        return self
    def transform(self, df):
        X = np.empty((len(df), len(self.cols) + len(self.miss)), dtype=np.float32)
        for j, c in enumerate(self.cols):
            v = df[c].values.astype(float); X[:, j] = np.where(np.isfinite(v), v, self.med[c])
        for k, c in enumerate(self.miss): X[:, len(self.cols) + k] = (~np.isfinite(df[c].values.astype(float))).astype(float)
        return X
    @property
    def names(self): return self.cols + [c + "__missing" for c in self.miss]
    def to_dict(self): return {"cols": self.cols, "median": self.med, "missing_indicators": self.miss}

# ------------------------------------------------------------------ linear models
_CH = 20000
class Ridge:
    def __init__(self, l2=1.0): self.l2 = l2
    def fit(self, X, y):
        X = np.asarray(X, np.float32); self.mu = X.mean(0, dtype=np.float64); self.sd = X.std(0, dtype=np.float64) + 1e-9; y = np.asarray(y, np.float64); self.b = float(np.mean(y)); p = X.shape[1]
        A = np.zeros((p, p)); r = np.zeros(p)
        for i in range(0, len(X), _CH):
            z = (X[i:i + _CH].astype(np.float64) - self.mu) / self.sd; A += z.T @ z; r += z.T @ (y[i:i + _CH] - self.b)
        self.w = np.linalg.solve(A + self.l2 * len(X) / 1000.0 * np.eye(p), r); return self
    def predict(self, X):
        X = np.asarray(X, np.float32); out = np.empty(len(X))
        for i in range(0, len(X), _CH): out[i:i + _CH] = ((X[i:i + _CH].astype(np.float64) - self.mu) / self.sd) @ self.w + self.b
        return out
    def to_dict(self): return {"type": "ridge", "mu": self.mu.tolist(), "sd": self.sd.tolist(), "w": self.w.tolist(), "b": self.b}

class Logit:
    """L2-regularised logistic regression fitted by Newton / IRLS (deterministic, no learning rate). Works in chunks so large tables fit in little memory."""
    def __init__(self, l2=1.0, iters=30): self.l2 = l2; self.iters = iters
    def fit(self, X, y, sw=None):
        X = np.asarray(X, np.float32); self.mu = X.mean(0, dtype=np.float64); self.sd = X.std(0, dtype=np.float64) + 1e-9; y = np.asarray(y, np.float64); n, p = X.shape; k = p + 1
        sw = np.ones(n) if sw is None else np.asarray(sw, np.float64); w = np.zeros(k); reg = self.l2 * np.eye(k); reg[0, 0] = 0
        def blocks():
            for i in range(0, n, _CH):
                z = (X[i:i + _CH].astype(np.float64) - self.mu) / self.sd; yield i, np.hstack([np.ones((len(z), 1)), z])
        for _ in range(self.iters):
            g = reg @ w; H = reg.copy()
            for i, Z1 in blocks():
                pr = sigmoid(Z1 @ w); s = sw[i:i + len(Z1)]; g += Z1.T @ (s * (pr - y[i:i + len(Z1)])); H += (Z1 * (s * pr * (1 - pr) + 1e-9)[:, None]).T @ Z1
            step = np.linalg.solve(H, g); w -= step
            if np.max(np.abs(step)) < 1e-7: break
        self.w = w; return self
    def decision(self, X):
        X = np.asarray(X, np.float32); out = np.empty(len(X))
        for i in range(0, len(X), _CH): out[i:i + _CH] = ((X[i:i + _CH].astype(np.float64) - self.mu) / self.sd) @ self.w[1:] + self.w[0]
        return out
    def predict_proba(self, X): return sigmoid(self.decision(X))
    def to_dict(self): return {"type": "logistic", "mu": self.mu.tolist(), "sd": self.sd.tolist(), "w": self.w.tolist()}

class Platt:
    """Calibration: p' = sigmoid(a * logit(p) + b), fitted on VALIDATION data only."""
    def fit(self, p, y):
        z = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))[:, None]
        self.m = Logit(l2=0.01).fit(z, y); return self
    def transform(self, p):
        z = np.log(np.clip(p, 1e-6, 1 - 1e-6) / (1 - np.clip(p, 1e-6, 1 - 1e-6)))[:, None]
        return self.m.predict_proba(z)
    def to_dict(self): return self.m.to_dict()

# ------------------------------------------------------------------ gradient-boosted trees (histogram, level-wise, complete trees)
class GBM:
    def __init__(self, loss="l2", rounds=150, depth=4, lr=0.08, bins=32, min_child=40.0, l2=5.0, subsample=1.0, seed=0, early=15):
        self.loss = loss; self.rounds = rounds; self.depth = depth; self.lr = lr; self.bins = bins; self.min_child = min_child; self.l2 = l2
        self.subsample = subsample; self.seed = seed; self.early = early
    def _bin(self, X):
        X = np.asarray(X, np.float32); B = np.empty(X.shape, dtype=np.int16)
        for j in range(X.shape[1]): B[:, j] = np.searchsorted(self.edges[j], X[:, j], side="right")
        return B
    def _grow(self, B, g, h):
        m, p = B.shape; nb = self.bins; nid = np.zeros(m, dtype=np.int64); feats = []; thrs = []
        for d in range(self.depth):
            nn = 2 ** d; bg = np.full(nn, 1e-9); bf = np.zeros(nn, dtype=np.int64); bt = np.full(nn, nb, dtype=np.int64)
            for j in range(p):
                key = nid * nb + B[:, j]
                G = np.bincount(key, weights=g, minlength=nn * nb).reshape(nn, nb); H = np.bincount(key, weights=h, minlength=nn * nb).reshape(nn, nb)
                cG = np.cumsum(G, 1); cH = np.cumsum(H, 1); Gt = cG[:, -1:]; Ht = cH[:, -1:]
                GL, HL, GR, HR = cG, cH, Gt - cG, Ht - cH
                gain = GL ** 2 / (HL + self.l2) + GR ** 2 / (HR + self.l2) - Gt ** 2 / (Ht + self.l2)
                gain[(HL < self.min_child) | (HR < self.min_child)] = -1.0
                b = np.argmax(gain, 1); gv = gain[np.arange(nn), b]; upd = gv > bg
                bg = np.where(upd, gv, bg); bf = np.where(upd, j, bf); bt = np.where(upd, b, bt)
            feats.append(bf); thrs.append(bt)
            nid = 2 * nid + (B[np.arange(m), bf[nid]] > bt[nid]).astype(np.int64)
        L = 2 ** self.depth; G = np.bincount(nid, weights=g, minlength=L); H = np.bincount(nid, weights=h, minlength=L)
        return feats, thrs, -G / (H + self.l2) * self.lr
    def _apply(self, B, tree):
        feats, thrs, leaf = tree; nid = np.zeros(len(B), dtype=np.int64)
        for d in range(self.depth): nid = 2 * nid + (B[np.arange(len(B)), feats[d][nid]] > thrs[d][nid]).astype(np.int64)
        return leaf[nid]
    def _loss(self, y, F):
        return float(np.mean((y - F) ** 2)) if self.loss == "l2" else logloss(y, sigmoid(F))
    def fit(self, X, y, Xv=None, yv=None):
        X = np.asarray(X, np.float32); n, p = X.shape; rng = np.random.default_rng(self.seed); y = np.asarray(y, float)
        self.edges = [np.unique(np.quantile(X[:, j], np.linspace(0, 1, self.bins + 1)[1:-1]).astype(np.float32)).astype(np.float64) for j in range(p)]
        B = self._bin(X); self.init = float(y.mean()) if self.loss == "l2" else float(np.log(np.clip(y.mean(), 1e-4, 1 - 1e-4) / (1 - np.clip(y.mean(), 1e-4, 1 - 1e-4))))
        F = np.full(n, self.init); Bv = self._bin(Xv) if Xv is not None else None; Fv = np.full(len(Xv), self.init) if Xv is not None else None
        self.trees = []; best = float("inf"); best_n = 0; hist = []
        for r in range(self.rounds):
            if self.loss == "l2": g = F - y; h = np.ones(n)
            else: pr = sigmoid(F); g = pr - y; h = pr * (1 - pr) + 1e-6
            idx = np.arange(n) if self.subsample >= 1 else np.sort(rng.choice(n, int(n * self.subsample), replace=False))
            tree = self._grow(B[idx], g[idx], h[idx]); self.trees.append(tree); F += self._apply(B, tree)
            if Bv is not None:
                Fv += self._apply(Bv, tree); v = self._loss(np.asarray(yv, float), Fv); hist.append(v)
                if v < best - 1e-9: best = v; best_n = r + 1
                elif r + 1 - best_n >= self.early: break
        if Bv is not None: self.trees = self.trees[:best_n]
        self.val_curve = hist; self.best_rounds = len(self.trees); return self
    def raw(self, X):
        B = self._bin(X); F = np.full(len(X), self.init)
        for t in self.trees: F += self._apply(B, t)
        return F
    def predict(self, X): return self.raw(X)
    def predict_proba(self, X): return sigmoid(self.raw(X))
    def to_dict(self):
        trees = []
        for feats, thrs, leaf in self.trees:
            levels = []
            for d in range(self.depth):
                tv = [float(self.edges[int(f)][int(t)]) if int(t) < len(self.edges[int(f)]) else 1e30 for f, t in zip(feats[d], thrs[d])]
                levels.append({"feature": [int(f) for f in feats[d]], "threshold": tv})        # a row goes RIGHT when x >= threshold
            trees.append({"levels": levels, "leaf": [float(v) for v in leaf]})
        return {"type": "gbm", "loss": self.loss, "init": self.init, "depth": self.depth, "trees": trees}

def feature_importance(model, names):
    """Gain-free split-count importance (how often each feature is used in a split that actually splits)."""
    cnt = np.zeros(len(names))
    for feats, thrs, _ in model.trees:
        for d in range(model.depth):
            real = thrs[d] < model.bins
            np.add.at(cnt, feats[d][real], 1)
    tot = cnt.sum() or 1.0
    return sorted([(names[i], float(cnt[i] / tot)) for i in range(len(names))], key=lambda x: -x[1])[:12]

# ------------------------------------------------------------------ leak-safe history helpers
_K = 100000
def past_stat(q_s, q_day, e_s, e_day, e_val):
    """For each query (student s, day q): count and sum of event values of the SAME student with event day STRICTLY before q (whole days).
    Events of the query day and later are never visible, so no future information can enter a feature."""
    q_s = np.asarray(q_s, np.int64); e_s = np.asarray(e_s, np.int64)
    ek = e_s * _K + np.floor(np.asarray(e_day, float)).astype(np.int64)
    o = np.argsort(ek, kind="stable"); eks = ek[o]; v = np.asarray(e_val, float)[o]
    cs = np.concatenate([[0.0], np.cumsum(v)])
    qd = np.clip(np.floor(np.asarray(q_day, float)), 0, _K - 1).astype(np.int64)
    hi = np.searchsorted(eks, q_s * _K + qd, side="left"); lo = np.searchsorted(eks, q_s * _K, side="left")
    return (hi - lo).astype(float), cs[hi] - cs[lo]
def past_window(q_s, q_day, e_s, e_day, e_val, w):
    """Count and sum over days [q - w, q)."""
    n1, s1 = past_stat(q_s, q_day, e_s, e_day, e_val); n0, s0 = past_stat(q_s, np.maximum(np.asarray(q_day, float) - w, 0), e_s, e_day, e_val)
    return n1 - n0, s1 - s0
def cumgrid(grid):
    """grid[..., D] -> cum[..., D+1] where cum[..., k] = sum over days < k."""
    z = np.zeros(grid.shape[:-1] + (1,), dtype=np.float64)
    return np.concatenate([z, np.cumsum(grid, axis=-1, dtype=np.float64)], axis=-1)
def grid_window(cum, idx, q, w):
    """Sum over days [q-w, q) from a cumulative grid; idx is a tuple of index arrays for the leading dimensions."""
    D1 = cum.shape[-1] - 1; q = np.clip(np.asarray(q).astype(int), 0, D1); lo = np.clip(q - w, 0, D1)
    return cum[idx + (q,)] - cum[idx + (lo,)]

# ------------------------------------------------------------------ splits and bootstrap
def student_split(n, seed=7, frac=(0.6, 0.2, 0.2)):
    """0 = train, 1 = validation, 2 = test. Whole students go to one side, so no student's history is on both sides."""
    perm = np.random.default_rng(seed).permutation(n); out = np.empty(n, dtype=np.int8)
    a = int(n * frac[0]); b = int(n * (frac[0] + frac[1])); out[perm[:a]] = 0; out[perm[a:b]] = 1; out[perm[b:]] = 2
    return out
def make_masks(df, split_of_student, day="day", resolve="resolve_day"):
    """Train: train-students, row AND its label known before day 80. Validation: validation-students, rows in days 80-99 with label known before day 100.
    Test: untouched test-students, rows from day 100 on with the label known by the end of the data. Students AND time are separated."""
    sp = split_of_student[df["student"].values]; d = df[day].values; r = df[resolve].values if resolve in df else d
    return {"train": (sp == 0) & (d < P1_END) & (r < P1_END), "val": (sp == 1) & (d >= P1_END) & (d < P2_END) & (r < P2_END), "test": (sp == 2) & (d >= P2_END) & (r <= HORIZON)}
def paired_bootstrap(groups, fn_diff, reps=200, seed=1):
    """Student-level bootstrap of a paired difference. fn_diff(index_array) -> float. Returns mean and the 95% interval."""
    groups = np.asarray(groups); u, inv = np.unique(groups, return_inverse=True); order = np.argsort(inv, kind="stable"); starts = np.searchsorted(inv[order], np.arange(len(u) + 1))
    rng = np.random.default_rng(seed); vals = []
    for _ in range(reps):
        pick = rng.integers(0, len(u), len(u)); idx = np.concatenate([order[starts[g]:starts[g + 1]] for g in pick]); vals.append(fn_diff(idx))
    vals = np.array(vals); return {"mean": float(vals.mean()), "lo95": float(np.percentile(vals, 2.5)), "hi95": float(np.percentile(vals, 97.5))}

# ------------------------------------------------------------------ io / reporting
def save_tables(tables, folder):
    os.makedirs(folder, exist_ok=True)
    for k, df in tables.items(): np.savez_compressed(os.path.join(folder, k + ".npz"), **{c: df[c].values for c in df.columns})
class LazyTables(dict):
    """Loads a table from disk the first time it is used (keeps memory small)."""
    def __init__(self, folder): super().__init__(); self.folder = folder
    def __missing__(self, key):
        with np.load(os.path.join(self.folder, key + ".npz"), allow_pickle=False) as z: df = pd.DataFrame({c: z[c] for c in z.files})
        self[key] = df; return df
    def drop(self, key): self.pop(key, None)
def restrict(df, split_of_student):
    """Keep only rows that belong to train, validation or test (the others are never used) and store floats as 32-bit."""
    mk = make_masks(df, split_of_student); keep = mk["train"] | mk["val"] | mk["test"]; df = df[keep].reset_index(drop=True)
    for c in df.columns:
        if df[c].dtype == np.float64: df[c] = df[c].astype(np.float32)
    return df
def load_tables(folder):
    out = {}
    for f in sorted(os.listdir(folder)):
        if f.endswith(".npz") and not f.startswith("_"):
            with np.load(os.path.join(folder, f), allow_pickle=False) as z: out[f[:-4]] = pd.DataFrame({c: z[c] for c in z.files})
    return out
def keep_rows(ctx, student, day, resolve):
    d = pd.DataFrame({"student": np.asarray(student), "day": np.asarray(day, float), "resolve_day": np.asarray(resolve, float)}); mk = make_masks(d, ctx["split"]); return mk["train"] | mk["val"] | mk["test"]
def sha(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, default=str).encode()).hexdigest()[:16]
def table_hash(tables):
    h = hashlib.sha256()
    for k in sorted(tables):
        df = tables[k]; h.update(k.encode())
        for c in df.columns: h.update(c.encode()); h.update(np.ascontiguousarray(df[c].values).tobytes())
    return h.hexdigest()[:16]
def jclean(o):
    if isinstance(o, dict): return {str(k): jclean(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [jclean(v) for v in o]
    if isinstance(o, (np.floating, float)): return None if not np.isfinite(o) else round(float(o), 5)
    if isinstance(o, (np.integer,)): return int(o)
    if isinstance(o, (np.bool_,)): return bool(o)
    return o
def jraw(o):
    """Like jclean but WITHOUT rounding: used for model artifacts, where weights, thresholds and leaf values must be stored exactly (reports may be rounded, models may not)."""
    if isinstance(o, dict): return {str(k): jraw(v) for k, v in o.items()}
    if isinstance(o, (list, tuple)): return [jraw(v) for v in o]
    if isinstance(o, np.ndarray): return jraw(o.tolist())
    if isinstance(o, (np.floating, float)): return None if not np.isfinite(o) else float(o)
    if isinstance(o, np.integer): return int(o)
    if isinstance(o, np.bool_): return bool(o)
    return o
def write_report(out_dir, name, report):
    os.makedirs(out_dir, exist_ok=True)
    with open(os.path.join(out_dir, name + ".json"), "w") as f: json.dump(jclean(report), f, indent=1)
