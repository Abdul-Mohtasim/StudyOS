"""SYNTHETIC student data generator. Every record is fictional (ids look like SYN-000123) and the tables are written to files only:
nothing here imports into, or reads from, the StudyOS database. Same seed + same config -> byte-identical data (see table_hash).

Cause and effect that the generator builds in (so the models have something real to find, and so we can tell whether they find it):
  * a student's PATTERN (consistent, procrastinating ...) changes how often they study, how many tasks they get and how late they review.
    Patterns are CHANGEABLE: 30% of students switch to another pattern part-way through.
  * TASK minutes = estimate x exp(planning bias + subject difficulty - ability + noise). People under-estimate, subjects differ.
  * TASK completion on time depends on conscientiousness, procrastination, the workload due in the next 3 days relative to the
    student's study capacity, priority, daily motivation and the due-date distance.
  * SESSIONS are completed more often near the student's productive hour, early in the day's order, and on motivated days.
  * FLASHCARD recall follows a forgetting curve R = exp(-t / S). S (stability) depends on the student's memory, the card's difficulty and
    how earlier reviews went. Reviews are scheduled by the app's real SM-2 rules and happen late by an amount that depends on the pattern.
  * GRADES / EXAMS depend on ability, study minutes in the subject, task coverage, flashcard success and subject difficulty.
  * RECOMMENDATION acceptance depends on a personal taste per kind, how much the situation really calls for it, the time of day and position.
Hidden ground truth (columns starting with 'hid_') is kept ONLY for evaluation and is never used as a model feature."""
import numpy as np, pandas as pd, datetime as _dt

PATTERNS = ["consistent", "inconsistent", "exam_focused", "procrastinating", "improving", "overloaded", "balanced", "fast_learning", "frequent_revision"]
_PAR = {
    "consistent":        dict(act=1.2,  rate=0.7, proc=-0.4, trend=0.0,   rev=0.75, cram=0.3, cap=1.0, ab=0.0),
    "inconsistent":      dict(act=-0.4, rate=0.7, proc=0.3,  trend=0.0,   rev=0.45, cram=0.5, cap=1.0, ab=0.0),
    "exam_focused":      dict(act=0.2,  rate=0.6, proc=0.0,  trend=0.0,   rev=0.6,  cram=1.8, cap=1.1, ab=0.0),
    "procrastinating":   dict(act=0.0,  rate=0.8, proc=1.2,  trend=0.0,   rev=0.4,  cram=1.0, cap=0.9, ab=0.0),
    "improving":         dict(act=0.3,  rate=0.7, proc=0.0,  trend=0.006, rev=0.6,  cram=0.4, cap=1.0, ab=0.0),
    "overloaded":        dict(act=0.5,  rate=1.6, proc=0.4,  trend=0.0,   rev=0.4,  cram=0.6, cap=0.9, ab=0.0),
    "balanced":          dict(act=0.6,  rate=0.8, proc=-0.1, trend=0.0,   rev=0.65, cram=0.5, cap=1.0, ab=0.0),
    "fast_learning":     dict(act=0.4,  rate=0.8, proc=-0.1, trend=0.0,   rev=0.6,  cram=0.5, cap=1.0, ab=0.6),
    "frequent_revision": dict(act=0.7,  rate=0.7, proc=-0.2, trend=0.0,   rev=0.95, cram=0.4, cap=1.0, ab=0.0),
}
PARM = {k: np.array([_PAR[p][k] for p in PATTERNS]) for k in _PAR["consistent"]}
KINDS = ["first_task", "overdue", "due_soon", "cards_due", "difficult_cards", "subject_gap", "exam_prep", "focus", "comeback", "plan_today"]
EST_CHOICES = np.array([10, 15, 20, 25, 30, 45, 60, 90, 120]); EST_P = np.array([.04, .10, .12, .20, .20, .14, .10, .06, .04])
OFF_CHOICES = np.array([0, 1, 2, 3, 5, 7, 10, 14]); OFF_P = np.array([.10, .15, .15, .15, .15, .12, .10, .08])
START_DATE = _dt.date(2026, 7, 1)          # day 0 (a Wednesday). All dates are fictional.
LABEL = "SYNTHETIC - fictional students - NOT real data"

def _sig(z): return 1.0 / (1.0 + np.exp(-np.clip(z, -35, 35)))
def _pick(rng, W):
    """Row-wise categorical sample from non-negative weights W (rows x k)."""
    c = np.cumsum(W / W.sum(1, keepdims=True), 1); return np.minimum((rng.random(len(W))[:, None] > c).sum(1), W.shape[1] - 1)

def generate(N=5000, D=120, seed=20260701, inject_bad=True):
    rng = np.random.default_rng(seed); S = 5; days = np.arange(D)
    # ---------------- student latents (hidden: only used to create behaviour)
    ab = rng.normal(0, .5, N); cons = rng.normal(0, 1, N); proc = rng.normal(0, .6, N); bias = rng.normal(.22, .25, N); mem = rng.normal(0, .4, N)
    cap = np.clip(np.exp(rng.normal(np.log(75), .5, N)), 25, 300); lenp = np.clip(np.exp(rng.normal(np.log(35), .4, N)), 15, 90)
    prefh = np.clip(rng.choice([7., 10., 14., 17., 19., 21., 23.], size=N, p=[.08, .10, .16, .14, .24, .18, .10]) + rng.normal(0, 1.3, N), 5, 23.5)
    ns = rng.integers(3, 6, N); dsub = rng.normal(0, .4, (N, S))
    # ---- v0.2 realism: habits are messy. Many students have two preferred times, a school-day block, a habit that drifts over the term, and sessions that start 'whenever there is time'.
    bimod = rng.random(N) < .35; prefh2 = np.clip(prefh + rng.choice([-1, 1], N) * rng.uniform(5, 9, N), 5, 23.5); w1 = np.where(bimod, rng.uniform(.4, .75, N), 1.0)
    hsd = np.exp(rng.normal(np.log(1.6), .5, N)); flat = np.clip(rng.beta(1.2, 6, N), 0, .7); busy = rng.random(N) < .55
    drift = np.where(rng.random(N) < .35, rng.normal(0, 1.8, N), 0.0); wkend = rng.normal(1.0, 1.2, N)
    prodh = np.clip(.55 * prefh + .45 * rng.choice([8., 14., 19., 22.], N) + rng.normal(0, 1.5, N), 5, 23.5)       # when they are most productive is NOT the same as when they start
    lsens = np.clip(rng.normal(1, .45, N), 0, 2.5); msens = np.clip(rng.normal(1, .4, N), .1, 2.2); nz = np.exp(rng.normal(0, .35, N))   # each student reacts differently
    join = np.where(rng.random(N) < .6, 0, rng.integers(1, 80, N)); churn = np.where(rng.random(N) < .08, rng.integers(60, 119, N), 10 ** 6)  # late joiners and drop-outs
    cohort = rng.integers(0, 3, N); HOL = np.array([[45, 52], [70, 77], [102, 109]]); sdev = rng.normal(0, .5, (N, S))                        # school calendars; unobserved difficulty per student and subject
    subw = rng.dirichlet(np.ones(S) * 2.0, N) * (np.arange(S)[None, :] < ns[:, None]); subw /= subw.sum(1, keepdims=True)
    pat_a = rng.integers(0, 9, N); swi = rng.random(N) < .30; sday = rng.integers(30, 91, N); pat_b = (pat_a + rng.integers(1, 9, N)) % 9
    pa = np.where(days[None, :] >= np.where(swi, sday, 10 ** 6)[:, None], pat_b[:, None], pat_a[:, None]).astype(np.int8)       # pattern in force each day
    par = lambda k: PARM[k][pa]
    e = rng.normal(size=(N, D)); mot = np.zeros((N, D)); mot[:, 0] = e[:, 0]
    for d in range(1, D): mot[:, d] = .85 * mot[:, d - 1] + .53 * e[:, d]
    dow = (days + START_DATE.weekday()) % 7; weekend = (dow >= 5)[None, :]
    valid = np.arange(S)[None, :] < ns[:, None]
    exd = np.where(valid, rng.integers(20, 119, (N, S)), 10 ** 6).astype(float)                           # one exam per subject
    diff = exd[:, :, None] - days[None, None, :]; prox_sub = np.where((diff >= 0) & (diff <= 14), np.exp(-np.clip(diff, 0, None) / 6.0), 0.0).astype(np.float32); prox = prox_sub.max(1)
    abl_day = ab[:, None] + par("ab") + par("trend") * days[None, :]
    # ---------------- daily activity and focus sessions
    holi = (days[None, :] >= HOL[cohort][:, :1]) & (days[None, :] <= HOL[cohort][:, 1:])
    ev = rng.random((N, D)) < .012; gl = rng.integers(2, 6, (N, D)); gapm = np.zeros((N, D), bool)        # illness / travel gaps of 2-5 days
    for L in range(5): gapm[:, L:] |= (ev & (gl > L))[:, :D - L]
    lg = par("act") + .4 * cons[:, None] + .7 * msens[:, None] * mot - .3 * weekend + par("cram") * prox * 1.5 - 1.4 * holi - 3.0 * gapm
    live = (days[None, :] >= join[:, None]) & (days[None, :] < churn[:, None])
    active = (rng.random((N, D)) < _sig(lg)) & live; si, di = np.nonzero(active); R0 = len(si)
    cap_eff = cap[si] * par("cap")[si, di] * np.exp(rng.normal(0, .45, R0) * nz[si]) * (1 + .4 * par("cram")[si, di] * prox[si, di]) * (.7 + .3 * _sig(mot[si, di] * 2))
    k = np.clip(1 + rng.poisson(np.maximum(cap_eff / lenp[si] - 1, .2)), 1, 6); rep = np.repeat(np.arange(R0), k)
    s = si[rep]; d = di[rep]; first = np.concatenate([[0], np.cumsum(k)[:-1]]); idx = np.arange(len(rep)) - np.repeat(first, k); R = len(rep)
    planned = np.clip(np.round(lenp[s] * np.exp(rng.normal(0, .35, R)) / 5) * 5, 10, 120)
    pk = np.where(rng.random(R) < w1[s], prefh[s], prefh2[s]) + drift[s] * d / D + np.where(dow[d] >= 5, wkend[s], 0.0) + .8 * prox[s, d]
    hour = pk + rng.normal(0, 1, R) * hsd[s] * nz[s] + 1.5 * idx
    hour = np.where(rng.random(R) < flat[s], rng.uniform(6, 23.5, R), hour)                                   # 'whatever time is free'
    hour = np.where(hour > 23.5, 47.0 - hour, hour); hour = np.where(hour < 5, 10.0 - hour, hour); hour = np.clip(hour, 5, 23.5)                  # reflect at the edges of the day instead of piling up
    hour = np.where(busy[s] & (dow[d] < 5) & (hour >= 8) & (hour < 15.5), np.minimum(15.5 + rng.exponential(1.8, R), 23.4), hour)  # school block on weekdays (applied last so nothing lands back inside it)
    fit = np.exp(-.5 * ((hour - prodh[s]) / 3.5) ** 2)
    pcomp = _sig(.1 + 1.4 * fit + .3 * cons[s] + .35 * msens[s] * mot[s, d] - .2 * idx - .25 * (planned > 60) + rng.normal(0, .5, R)); comp = rng.random(R) < pcomp
    minutes = np.where(comp, np.round(planned * rng.uniform(.9, 1.1, R)), np.maximum(1, np.round(planned * rng.uniform(.1, .7, R)))).astype(int); minutes = np.clip(minutes, 1, 180)
    status = np.where(comp, 0, np.where(rng.random(R) < .4, 1, 2)).astype(np.int8)
    W = subw[s] * (1 + par("cram")[s, d][:, None] * 3 * prox_sub[s[:, None], np.arange(S)[None, :], d[:, None]]); subj_s = _pick(rng, W)
    brk = np.where(comp & (minutes >= 25), rng.choice([5, 10, 15], R, p=[.45, .4, .15]), 0).astype(int)
    sessions = pd.DataFrame({"student": s, "day": d, "start_hour": np.round(hour, 2), "planned": planned.astype(int), "minutes": minutes, "status": status, "subject": subj_s, "order": idx, "break_min": brk}); sessions["subject"] = np.where(rng.random(R) < .08, -1, sessions["subject"].values)
    dm = np.zeros((N, D)); cm = sessions.status.values == 0; np.add.at(dm, (s[cm], d[cm]), minutes[cm])
    sg = np.zeros((N, S, D)); np.add.at(sg, (s[cm], subj_s[cm], d[cm]), minutes[cm])
    # ---------------- tasks
    lam = par("rate") * .9 * (1 + .2 * (~weekend)) * live * (1 - .5 * holi); cnt = rng.poisson(lam); ti, td = np.nonzero(cnt); rr = cnt[ti, td]; ts = np.repeat(ti, rr); tcd = np.repeat(td, rr); T = len(ts)
    tsub = _pick(rng, subw[ts]); est = rng.choice(EST_CHOICES, T, p=EST_P); prio = rng.choice(3, T, p=[.25, .5, .25]); off = rng.choice(OFF_CHOICES, T, p=OFF_P); nodue = rng.random(T) < .15
    due = tcd + off; abl = abl_day[ts, tcd]
    true = np.exp(.62 + .78 * np.log(est) + .9 * bias[ts] + dsub[ts, tsub] + .5 * sdev[ts, tsub] - .3 * abl + rng.normal(0, .3, T) + rng.normal(0, .2, T) * nz[ts]); true = np.where(rng.random(T) < .03, true * rng.uniform(2, 6, T), true); true = np.clip(np.round(true), 3, 600)
    duegrid = np.zeros((N, D + 60)); dd = np.where(nodue, tcd + 5, due); np.add.at(duegrid, (ts, np.minimum(dd, D + 59)), true); cdue = cumgrid_np(duegrid)
    load3 = (cdue[ts, np.minimum(dd + 4, D + 60)] - cdue[ts, np.minimum(dd, D + 60)]) / (3.0 * cap[ts])
    proc_t = proc[ts] + par("proc")[ts, tcd]
    pc = _sig(1.1 + .5 * cons[ts] - .9 * proc_t - .7 * lsens[ts] * load3 + .35 * (prio == 2) - .2 * (prio == 0) + .4 * msens[ts] * mot[ts, tcd] + .1 * np.log1p(off) + .2 * abl - .1 * (est > 60) + rng.normal(0, .9, T))
    ontime = rng.random(T) < pc
    slack = np.floor(rng.exponential((1 - _sig(proc_t)) * off * .5 + .3)); c_on = np.clip(due - slack, tcd, due)
    late_done = rng.random(T) < .8; c_late = due + 1 + rng.geometric(.45, T) - 1
    comp_day = np.where(ontime, c_on, np.where(late_done, c_late, np.nan)); status_t = np.where(ontime, 0, np.where(late_done, 1, 2)).astype(np.int8)
    c_nd = tcd + np.floor(rng.exponential(4.0, T)); comp_day = np.where(nodue, np.where(rng.random(T) < .8, c_nd, np.nan), comp_day)
    comp_day = np.where(comp_day > D - 1, np.nan, comp_day); done = np.isfinite(comp_day)
    comp_day = np.where(done & (rng.random(T) < .2), comp_day + rng.integers(1, 3, T), comp_day); comp_day = np.where(comp_day > D - 1, np.nan, comp_day); done = np.isfinite(comp_day)   # students tick tasks off a day or two late
    ontime = done & (comp_day <= due)
    est_obs = np.where(rng.random(T) < .10, np.nan, est.astype(float)); subj_obs = np.where(rng.random(T) < .08, -1, tsub)
    tasks = pd.DataFrame({"student": ts, "created_day": tcd, "subject": subj_obs, "est_min": est_obs, "priority": prio, "due_day": np.where(nodue, np.nan, due), "complete_day": comp_day,
                          "on_time": np.where(nodue, np.nan, ontime.astype(float)), "done": done.astype(np.int8), "true_min": true, "measured": ((rng.random(T) < .35) & done).astype(np.int8),
                          "archived": (rng.random(T) < .03).astype(np.int8), "hid_subject": tsub})
    # ---------------- flashcards (SM-2 schedule exactly like the app's backend/utils/srs.js) with a hidden forgetting curve
    ncards = rng.poisson(22 * np.where(pat_a == 8, 1.5, 1.0)); cs = np.repeat(np.arange(N), ncards); C = len(cs); cj = _pick(rng, subw[cs]); cday = np.minimum(join[cs] + rng.integers(0, 95, C), 110).astype(float); dc = rng.normal(0, .5, C); cre = rng.normal(0, .5, C); cc = rng.choice([1.2, 2.0, 4.0], C, p=[.3, .4, .3])      # per-card forgetting-curve shape: R = (1 + t/(c S))^-c (c large -> exponential)
    revp = PARM["rev"][pa[cs, cday.astype(int)]]; ease = np.full(C, 2.5); ivl = np.zeros(C); reps = np.zeros(C); laps = np.zeros(C); last = cday.copy(); due_d = cday.copy(); Sst = np.zeros(C); act = np.ones(C, bool)
    rows = []; cdgrid = np.zeros((N, D + 2)); cid = np.arange(C)
    for step in range(14):
        late = rng.exponential((1 - revp) * 3.0 + .2) if step else rng.exponential(.3 + (1 - revp) * 1.5)
        rd = due_d + late; alive = act & (rd <= D - 1 + .99) & (rd < churn[cs])
        if step: alive &= rng.random(C) > .06
        a = np.nonzero(alive)[0]
        if len(a) == 0: break
        t = rd - last; Rr = np.where(step == 0, _sig(.9 + .6 * mem[cs] - .6 * dc + cre), (1.0 + np.maximum(t, 1e-4) / (cc * np.maximum(Sst, .05))) ** (-cc))
        y = rng.random(C) < Rr; u = rng.random(C)
        g = np.where(~y, 0, np.where((Rr > .93) & (u < .5), 3, np.where((Rr < .78) & (u < .6), 1, 2))).astype(int)
        rows.append(pd.DataFrame({"student": cs[a], "card": cid[a], "subject": cj[a], "step": step, "day": rd[a], "elapsed": np.where(step == 0, np.nan, t[a]), "sched_interval": ivl[a], "ease": ease[a], "reps": reps[a], "lapses": laps[a], "success": y[a].astype(np.int8), "grade": g[a],
                                  "hid_recall": Rr[a], "hid_S_before": np.where(step == 0, np.nan, Sst[a]), "hid_cc": cc[a]}))
        np.add.at(cdgrid, (cs[a], np.minimum(np.floor(due_d[a]).astype(int), D)), 1); np.add.at(cdgrid, (cs[a], np.minimum(np.floor(rd[a]).astype(int) + 1, D + 1)), -1)
        Sn = np.where(step == 0, np.exp(1.3 + .5 * mem[cs] - .6 * dc + .3 * y + .5 * cre), np.where(y, Sst * (2.2 + .9 * (1 - Rr) + .3 * mem[cs]), np.maximum(.6, Sst * .55))); Sst = np.where(alive, np.clip(Sn * np.exp(rng.normal(0, .25, C)), .05, 400), Sst)
        e0, i0, r0, l0 = ease.copy(), ivl.copy(), reps.copy(), laps.copy(); n_r = r0 + 1
        ni = np.where(n_r == 1, np.array([0, 1, 1, 4])[g], np.where(n_r == 2, np.array([0, 3, 6, 8])[g], np.where(g == 1, np.maximum(i0 + 1, np.floor(i0 * 1.2 + .5)), np.where(g == 2, np.maximum(i0 + 1, np.floor(i0 * e0 + .5)), np.maximum(i0 + 2, np.floor(i0 * e0 * 1.3 + .5))))))
        ne = np.where(g == 1, np.maximum(1.3, e0 - .15), np.where(g == 3, e0 + .15, e0)); ne = np.where((n_r <= 2) & (g > 0), e0, ne)
        fail = g == 0; ni = np.where(fail, 0, np.minimum(ni, 3650)); ne = np.where(fail, np.maximum(1.3, e0 - .2), ne)
        reps = np.where(alive, np.where(fail, 0, n_r), reps); laps = np.where(alive, l0 + fail, laps); ivl = np.where(alive, ni, ivl); ease = np.where(alive, ne, ease)
        last = np.where(alive, rd, last); due_d = np.where(alive, rd + np.where(fail, 10 / 1440.0, ni), due_d); act = alive & (due_d <= D - 1)
    fin = np.nonzero(due_d <= D - 1)[0]; np.add.at(cdgrid, (cs[fin], np.floor(due_d[fin]).astype(int)), 1)        # cards still waiting at the end stay "due"
    cards = pd.DataFrame({"student": cs, "card": cid, "subject": cj, "created_day": cday, "hid_difficulty": dc})
    reviews = pd.concat(rows, ignore_index=True) if rows else pd.DataFrame()
    # state AFTER each review (for the scheduling evaluation): hidden stability and the SM-2 interval that was assigned
    # ---------------- grades and exams (use the same world: study minutes, task coverage, card success)
    smin = cumgrid_np(sg); tcr = np.zeros((N, S, D)); tdn = np.zeros((N, S, D)); tt = tasks.hid_subject.values
    np.add.at(tcr, (ts, tt, tcd), 1); dmask = done; np.add.at(tdn, (ts[dmask], tt[dmask], comp_day[dmask].astype(int)), 1); tcr_c = cumgrid_np(tcr); tdn_c = cumgrid_np(tdn)
    rs = np.zeros((N, S, D)); rn = np.zeros((N, S, D)); rdays = np.minimum(np.floor(reviews.day.values).astype(int), D - 1); np.add.at(rs, (reviews.student.values, reviews.subject.values, rdays), reviews.success.values); np.add.at(rn, (reviews.student.values, reviews.subject.values, rdays), 1)
    rs_c = cumgrid_np(rs); rn_c = cumgrid_np(rn)
    gr = []
    for j in range(S):
        stud = np.nonzero(valid[:, j])[0]
        nq = rng.poisson(7, len(stud)) + 1; qs = np.repeat(stud, nq); qd = np.minimum(np.maximum(rng.integers(8, D, len(qs)), join[qs] + 3), D - 1); typ = np.zeros(len(qs), int)
        es_, ed_ = stud, exd[stud, j].astype(int); qs = np.concatenate([qs, es_]); qd = np.concatenate([qd, ed_]); typ = np.concatenate([typ, np.ones(len(es_), int)])
        m45 = _gw(smin, qs, j, qd, 45); m7 = _gw(smin, qs, j, qd, 7); tc = _gw(tcr_c, qs, j, qd, 400); tdn_ = _gw(tdn_c, qs, j, qd, 400); cov = np.where(tc > 0, tdn_ / np.maximum(tc, 1), .5)
        rn30 = _gw(rn_c, qs, j, qd, 30); rsu = np.where(rn30 >= 3, _gw(rs_c, qs, j, qd, 30) / np.maximum(rn30, 1), .7)
        z = -.6 + .6 * abl_day[qs, qd] + .3 * np.log1p(m45 / 60) + .45 * (cov - .5) + .4 * (rsu - .7) * (rn30 >= 3) - .4 * dsub[qs, j] - .5 * sdev[qs, j] + (typ == 1) * (.12 * np.log1p(m7 / 60) + rng.normal(0, .5, len(qs))) + rng.normal(0, .8, len(qs))
        pct = 100 * _sig(z); mx = rng.choice([10, 20, 50, 100], len(qs)); gr.append(pd.DataFrame({"student": qs, "subject": j, "day": qd, "type": typ, "pct": np.round(pct, 2), "max_score": mx, "score": np.round(pct / 100 * mx, 2)}).pipe(lambda d_: d_[(d_.day >= join[d_.student.values]) & (d_.day < churn[d_.student.values])]))
    grades = pd.concat(gr, ignore_index=True).sort_values(["student", "day"], kind="mergesort").reset_index(drop=True)
    exams = pd.DataFrame({"student": np.repeat(np.arange(N), S)[valid.ravel()], "subject": np.tile(np.arange(S), N)[valid.ravel()], "exam_day": exd[valid]})
    # ---------------- recommendation impressions (what the app showed and what the student did)
    cd_grid = np.cumsum(cdgrid, 1)[:, :D]; odg = np.zeros((N, D + 1)); hasd = ~nodue
    np.add.at(odg, (ts[hasd], np.minimum(due[hasd] + 1, D).astype(int)), 1); cdn = np.where(done & hasd, comp_day, np.nan); okc = np.isfinite(cdn) & (cdn >= due) | np.zeros(T, bool)
    stillopen = hasd & (~done | (comp_day > due)); np.add.at(odg, (ts[stillopen & done], np.minimum(comp_day[stillopen & done] + 1, D).astype(int)), -1); od_grid = np.cumsum(odg, 1)[:, :D]
    lastact = np.where(active, days[None, :], -1); lastact = np.maximum.accumulate(lastact, 1); idle = np.where(lastact >= 0, days[None, :] - lastact, days[None, :] + 1)
    openg = np.zeros((N, D + 8)); np.add.at(openg, (ts, tcd), est); np.add.at(openg, (ts[done], np.minimum(comp_day[done].astype(int) + 1, D + 7)), -est[done]); dueg_est = np.zeros((N, D + 8)); np.add.at(dueg_est, (ts[hasd], np.minimum(due[hasd], D + 7)), est[hasd])
    pref = rng.normal(0, .9, (N, len(KINDS))); imps = []
    for dd_ in range(8, D):
        pr = np.where(active[:, dd_], .35, .1); st = np.nonzero(rng.random(N) < pr)[0]
        if not len(st): continue
        dn = np.minimum(exd[st] - dd_, 10 ** 6); dn = np.where(dn >= 0, dn, 10 ** 6).min(1); n_od = od_grid[st, dd_]; n_cd = cd_grid[st, dd_]; idl = idle[st, dd_]; opn = np.cumsum(openg, 1)[st, dd_]; due2 = dueg_est[st, dd_:dd_ + 3].sum(1)
        elig = np.zeros((len(st), 10), bool); elig[:, 0] = opn > 0; elig[:, 1] = n_od > 0; elig[:, 2] = due2 >= 40; elig[:, 3] = n_cd >= 5; elig[:, 4] = (n_cd >= 8) & (rng.random(len(st)) < .5)
        elig[:, 5] = rng.random(len(st)) < .3; elig[:, 6] = dn <= 14; elig[:, 7] = rng.random(len(st)) < .6; elig[:, 8] = idl >= 5; elig[:, 9] = opn >= 60
        need = np.zeros((len(st), 10)); need[:, 0] = .5; need[:, 1] = np.minimum(n_od, 5) / 5; need[:, 2] = np.minimum(due2, 180) / 180; need[:, 3] = np.minimum(n_cd, 30) / 30; need[:, 4] = np.minimum(n_cd, 30) / 40; need[:, 5] = .3
        need[:, 6] = np.where(dn <= 14, (14 - np.minimum(dn, 14)) / 14, 0); need[:, 7] = .3; need[:, 8] = np.minimum(idl, 14) / 14; need[:, 9] = .4
        kk = np.minimum(rng.integers(3, 7, len(st)), elig.sum(1)); noisy = np.where(elig, rng.random(elig.shape), -1.0); rank = np.argsort(-noisy, 1)
        for kidx in range(6):
            ok = (kidx < kk); rows_i = np.nonzero(ok)[0]
            if not len(rows_i): continue
            kind = rank[rows_i, kidx]; sidx = st[rows_i]; nd = need[rows_i, kind]; hshow = np.clip(prefh[sidx] + rng.normal(0, 2.5, len(rows_i)), 5, 23.5)
            tier = ((kind == 1) | (kind == 2) | ((kind == 6) & (dn[rows_i] <= 3))).astype(int)
            rule = np.clip(30 + 40 * nd + 25 * tier + rng.normal(0, 8, len(rows_i)) - 3 * kidx * 0, 0, 100); conf = np.clip(.5 + .35 * (tier == 0) + rng.normal(0, .08, len(rows_i)), .35, .99)
            imps.append(pd.DataFrame({"student": sidx, "day": dd_, "kind": kind, "tier": tier, "rule_priority": rule.round(1), "confidence": conf.round(2), "hour": hshow.round(1), "need": nd, "n_overdue": n_od[rows_i], "n_cards_due": n_cd[rows_i], "idle_days": idl[rows_i], "days_to_exam": np.where(dn[rows_i] > 400, np.nan, dn[rows_i])}))
    imp = pd.concat(imps, ignore_index=True).sort_values(["day", "student", "rule_priority"], ascending=[True, True, False], kind="mergesort").reset_index(drop=True)
    imp["list_id"] = imp.groupby(["day", "student"], sort=False).ngroup(); imp["pos"] = imp.groupby("list_id").cumcount()
    tf = np.exp(-.5 * ((imp.hour.values - prodh[imp.student.values]) / 3.0) ** 2) - .5
    pa_ = _sig(-1.0 + pref[imp.student.values, imp.kind.values] + .5 * imp.need.values + .6 * tf + .2 * cons[imp.student.values] - .3 * imp.pos.values + rng.normal(0, .7, len(imp)))
    imp["accepted"] = (rng.random(len(imp)) < pa_).astype(np.int8); imp["completed"] = (imp.accepted.values * (rng.random(len(imp)) < _sig(.2 + .6 * cons[imp.student.values]))).astype(np.int8)
    imp["hid_p_accept"] = pa_.round(4)
    # ---------------- weekly planner entries (fictional)
    pl_n = rng.integers(2, 6, N); ps = np.repeat(np.arange(N), pl_n); planner = pd.DataFrame({"student": ps, "weekday": rng.integers(0, 7, len(ps)), "start_hour": np.clip(np.round(prefh[ps] + rng.normal(0, 1.5, len(ps))), 5, 22), "minutes": rng.choice([30, 45, 60, 90], len(ps)), "subject": _pick(rng, subw[ps])})
    students = pd.DataFrame({"student": np.arange(N), "synthetic": 1, "n_subjects": ns, "pattern_start": pat_a, "pattern_end": pat_b, "switch_day": np.where(swi, sday, -1), "hid_ability": ab, "hid_conscientiousness": cons, "hid_memory": mem, "hid_capacity": cap, "hid_pref_hour": prefh, "hid_pref_hour2": prefh2, "hid_bimodal": bimod.astype(np.int8), "hid_hour_sd": hsd, "hid_flat": flat, "hid_busy": busy.astype(np.int8), "hid_drift": drift, "hid_join": join, "hid_churn": np.minimum(churn, 999), "hid_cohort": cohort})
    tabs = {"students": students, "sessions": sessions, "tasks": tasks, "cards": cards, "reviews": reviews, "grades": grades, "exams": exams, "impressions": imp, "planner": planner}
    arrays = {"daily_pattern": pa, "cohort": cohort.astype(np.int8)}
    if inject_bad: tabs["sessions"] = _inject(tabs["sessions"], rng)
    for k, v in tabs.items():
        for c in v.columns:
            if v[c].dtype == np.float64: v[c] = v[c].astype(np.float32)
            elif v[c].dtype == np.int64: v[c] = v[c].astype(np.int32)
    return tabs, arrays

def generate_chunked(N=5000, D=120, seed=20260701, chunk=500, inject_bad=True):
    """Same data model, built 'chunk' students at a time (keeps memory small). Each chunk has its own seed derived from the main seed, so the
    result is deterministic. Student, card and list ids are shifted so they stay unique across chunks."""
    parts = {}; arrs = []; coh = []; s0 = 0; c0 = 0; l0 = 0
    for ci, a in enumerate(range(0, N, chunk)):
        n = min(chunk, N - a); tabs, arr = generate(N=n, D=D, seed=seed * 1000 + ci, inject_bad=inject_bad)
        for k, v in tabs.items():
            v = v.copy(); v["student"] = v["student"] + s0
            if "card" in v: v["card"] = v["card"] + c0
            if "list_id" in v: v["list_id"] = v["list_id"] + l0
            parts.setdefault(k, []).append(v)
        c0 += int(len(tabs["cards"])); l0 += int(tabs["impressions"].list_id.max()) + 1 if len(tabs["impressions"]) else 0; s0 += n; arrs.append(arr["daily_pattern"]); coh.append(arr["cohort"])
        del tabs
    out = {k: pd.concat(v, ignore_index=True) for k, v in parts.items()}
    return out, {"daily_pattern": np.concatenate(arrs, 0), "cohort": np.concatenate(coh, 0)}

def _inject(sess, rng):
    """Deliberate dirty rows so the validator is tested: duplicates (0.1%) and impossible minutes (0.05%)."""
    n = len(sess); dup = sess.sample(int(n * .001), random_state=1); bad = sess.sample(int(n * .0005), random_state=2).copy(); bad["minutes"] = rng.choice([0, 181, 400, -5], len(bad))
    out = pd.concat([sess, dup, bad], ignore_index=True); out["injected"] = 0; out.loc[n:, "injected"] = 1; return out

def cumgrid_np(g):
    return np.concatenate([np.zeros(g.shape[:-1] + (1,)), np.cumsum(g, axis=-1)], axis=-1)
def _gw(cum, s, j, q, w):
    D1 = cum.shape[-1] - 1; q = np.clip(q, 0, D1); lo = np.clip(q - w, 0, D1); return cum[s, j, q] - cum[s, j, lo]
def date_of(day): return (START_DATE + _dt.timedelta(days=int(day))).isoformat()
def sid(i): return f"SYN-{int(i):06d}"
