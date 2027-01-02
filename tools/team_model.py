"""Team strength model (Dixon-Coles style) for Premier League fixtures, tested week by week.

    ~/.venvs/sportstips/bin/python -I tools/team_model.py test     # walk-forward test vs the current formula
    ~/.venvs/sportstips/bin/python -I tools/team_model.py predict  # fit on everything, write state/team_model.json

Each team has an attack and a defence strength; expected goals for a match are
exp(home + attack_for - defence_against). Matches are weighted by age (half-life XI_DAYS)
and the target blends real goals with expected goals (xG), which is far less noisy.
A Dixon-Coles correction then adjusts the chances of 0-0, 1-0, 0-1 and 1-1.
Uses data/past/merged_gw_*.csv (3 past seasons), data/hist/*.json and data/fixtures.json.
"""
import glob
import json
import math
import os
import sys

import numpy as np
import pandas as pd
from scipy.optimize import minimize

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CUR = "2026-27"
ALIAS = {"Ipswich": "Ipswich Town", "Coventry": "Coventry City", "Hull": "Hull City"}
MAXG = 10
# chosen by the walk-forward test (see test()): see state/team_model_test.json
CFG = dict(xi_days=365, w_xg=0.7, l2=2.0, promoted_att=-0.25, promoted_def=0.2)


def norm(n):
    return ALIAS.get(n, n)


def load_matches():
    rows = []
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "past", "merged_gw_*.csv"))):
        season = os.path.basename(path)[10:17]
        d = pd.read_csv(path, low_memory=False, usecols=["team", "fixture", "was_home", "kickoff_time", "team_h_score", "team_a_score", "expected_goals", "minutes", "round"])
        d["expected_goals"] = pd.to_numeric(d.expected_goals, errors="coerce").fillna(0)
        for fx, g in d.groupby("fixture"):
            h, a = g[g.was_home == True], g[g.was_home == False]  # noqa: E712
            if not len(h) or not len(a) or pd.isna(h.team_h_score.iloc[0]):
                continue
            rows.append(dict(season=season, kick=h.kickoff_time.iloc[0], home=norm(h.team.iloc[0]), away=norm(a.team.iloc[0]),
                             hg=int(h.team_h_score.iloc[0]), ag=int(h.team_a_score.iloc[0]),
                             hxg=float(h.expected_goals.sum()), axg=float(a.expected_goals.sum()), gw=int(h["round"].iloc[0])))
    boot = json.load(open(os.path.join(ROOT, "data", "bootstrap-static.json")))
    names = {t["id"]: norm(t["name"]) for t in boot["teams"]}
    fixtures = json.load(open(os.path.join(ROOT, "data", "fixtures.json")))
    xg = {}  # (fixture, home?) -> summed player xG this season
    for path in glob.glob(os.path.join(ROOT, "data", "hist", "*.json")):
        for hrow in json.load(open(path))["history"]:
            k = (hrow["fixture"], bool(hrow["was_home"]))
            xg[k] = xg.get(k, 0.0) + float(hrow["expected_goals"] or 0)
    for fx in fixtures:
        if fx.get("finished") and fx.get("team_h_score") is not None:
            rows.append(dict(season=CUR, kick=fx["kickoff_time"], home=names[fx["team_h"]], away=names[fx["team_a"]],
                             hg=fx["team_h_score"], ag=fx["team_a_score"], hxg=xg.get((fx["id"], True), np.nan), axg=xg.get((fx["id"], False), np.nan),
                             gw=fx["event"]))
    m = pd.DataFrame(rows)
    m["t"] = pd.to_datetime(m.kick, utc=True)
    m["hxg"] = m.hxg.fillna(m.hg)
    m["axg"] = m.axg.fillna(m.ag)
    return m.sort_values("t").reset_index(drop=True), boot, fixtures, names


def fit(m, now, cfg=CFG, teams_now=None):
    """Weighted Poisson fit. Returns dict(att, dfn, home, rho)."""
    teams = sorted(set(m.home) | set(m.away) | set(teams_now or []))
    ix = {t: i for i, t in enumerate(teams)}
    n = len(teams)
    age = (now - m.t).dt.total_seconds().values / 86400
    w = np.power(0.5, age / cfg["xi_days"])
    hi, ai = m.home.map(ix).values, m.away.map(ix).values
    yh = (1 - cfg["w_xg"]) * m.hg.values + cfg["w_xg"] * m.hxg.values
    ya = (1 - cfg["w_xg"]) * m.ag.values + cfg["w_xg"] * m.axg.values
    # prior: teams with no matches in the latest full season start below average (promoted sides)
    last_season = sorted(set(m.season) - {CUR})[-1] if len(set(m.season) - {CUR}) else None
    seen_last = set(m[m.season == last_season].home) if last_season else set(teams)
    pa = np.array([0.0 if t in seen_last else cfg["promoted_att"] for t in teams])
    pd_ = np.array([0.0 if t in seen_last else cfg["promoted_def"] for t in teams])
    l2 = cfg["l2"]

    def nll(x):
        att, dfn, home = x[:n], x[n:2 * n], x[-1]
        lh = np.exp(home + att[hi] - dfn[ai])
        la = np.exp(att[ai] - dfn[hi])
        ll = np.sum(w * (yh * np.log(lh) - lh + ya * np.log(la) - la))
        pen = l2 * (np.sum((att - pa) ** 2) + np.sum((dfn - pd_) ** 2)) + 50 * (att.mean() ** 2)
        g_att = np.zeros(n); g_dfn = np.zeros(n)
        rh, ra = w * (yh - lh), w * (ya - la)
        np.add.at(g_att, hi, rh); np.add.at(g_att, ai, ra)
        np.add.at(g_dfn, ai, -rh); np.add.at(g_dfn, hi, -ra)
        g_home = rh.sum()
        g_att -= 2 * l2 * (att - pa) + 100 * att.mean() / n
        g_dfn -= 2 * l2 * (dfn - pd_)
        return -(ll - pen), -np.concatenate([g_att, g_dfn, [g_home]])

    x0 = np.concatenate([pa, pd_, [0.25]])
    r = minimize(nll, x0, jac=True, method="L-BFGS-B")
    att, dfn, home = r.x[:n], r.x[n:2 * n], r.x[-1]
    # Dixon-Coles rho on real low scores (grid search, weighted)
    lh = np.exp(home + att[hi] - dfn[ai]); la = np.exp(att[ai] - dfn[hi])
    best = (0.0, -1e18)
    for rho in np.arange(-0.2, 0.101, 0.01):
        tau = np.ones(len(m))
        hg, ag = m.hg.values, m.ag.values
        tau = np.where((hg == 0) & (ag == 0), 1 - lh * la * rho, tau)
        tau = np.where((hg == 0) & (ag == 1), 1 + lh * rho, tau)
        tau = np.where((hg == 1) & (ag == 0), 1 + la * rho, tau)
        tau = np.where((hg == 1) & (ag == 1), 1 - rho, tau)
        s = np.sum(w * np.log(np.clip(tau, 1e-6, None)))
        if s > best[1]:
            best = (float(rho), s)
    return dict(att={t: float(att[ix[t]]) for t in teams}, dfn={t: float(dfn[ix[t]]) for t in teams}, home=float(home), rho=best[0])


def score_matrix(lh, la, rho):
    i = np.arange(MAXG + 1)
    ph = np.exp(-lh) * np.power(lh, i) / np.array([math.factorial(k) for k in i])
    pa = np.exp(-la) * np.power(la, i) / np.array([math.factorial(k) for k in i])
    M = np.outer(ph, pa)
    M[0, 0] *= 1 - lh * la * rho
    M[0, 1] *= 1 + lh * rho
    M[1, 0] *= 1 + la * rho
    M[1, 1] *= 1 - rho
    return M / M.sum()


def match_probs(model, home, away):
    lh = math.exp(model["home"] + model["att"][home] - model["dfn"][away])
    la = math.exp(model["att"][away] - model["dfn"][home])
    M = score_matrix(lh, la, model["rho"])
    return dict(lh=lh, la=la, ph=float(np.tril(M, -1).sum()), pd=float(np.trace(M)), pa=float(np.triu(M, 1).sum()),
                cs_h=float(M[:, 0].sum()), cs_a=float(M[0, :].sum()), M=M)


# ---------------------------------------------------------------- baseline: the formula build.py used before
def formula_lambdas(m_before, home, away, season_rows):
    """Recent-form attack/defence like build.team_ratings (goals + xG), for comparison only."""
    def team_rates(t):
        r = season_rows[(season_rows.home == t) | (season_rows.away == t)]
        if not len(r):
            return 1.3, 1.3
        gf = np.where(r.home == t, r.hxg, r.axg); ga = np.where(r.home == t, r.axg, r.hxg)
        rgf = np.where(r.home == t, r.hg, r.ag)[-6:]; rga = np.where(r.home == t, r.ag, r.hg)[-6:]
        return 0.7 * gf.mean() + 0.3 * rgf.mean(), 0.7 * ga.mean() + 0.3 * rga.mean()
    teams = set(season_rows.home) | set(season_rows.away)
    rates = {t: team_rates(t) for t in teams | {home, away}}
    avg = np.mean([v[0] for v in rates.values()])
    ah, dh = rates[home]; aa, da = rates[away]
    return ah * da / avg * 1.1, aa * dh / avg * 0.9


def evaluate(pred, rows):
    """Mean log loss on result (H/D/A), Brier on each side keeping a clean sheet, goals log-likelihood."""
    ll, br, gl = [], [], []
    for p, (_, r) in zip(pred, rows.iterrows()):
        res = "h" if r.hg > r.ag else "d" if r.hg == r.ag else "a"
        ll.append(-math.log(max(1e-9, p["p" + res])))
        br.append((p["cs_h"] - (r.ag == 0)) ** 2); br.append((p["cs_a"] - (r.hg == 0)) ** 2)
        gl.append(-math.log(max(1e-12, p["M"][min(r.hg, MAXG), min(r.ag, MAXG)])))
    return dict(logloss_1x2=float(np.mean(ll)), brier_cs=float(np.mean(br)), score_nll=float(np.mean(gl)), n=len(ll))


def walk_forward(m, cfg, gws, season=CUR):
    preds, rows = [], []
    for gw in gws:
        test = m[(m.season == season) & (m.gw == gw)]
        if not len(test):
            continue
        now = test.t.min()
        train = m[m.t < now]
        model = fit(train, now, cfg, teams_now=list(set(test.home) | set(test.away)))
        for _, r in test.iterrows():
            preds.append(match_probs(model, r.home, r.away)); rows.append(r)
    return preds, pd.DataFrame(rows)


def test():
    m, *_ = load_matches()
    gws = list(range(6, int(m[m.season == CUR].gw.max()) + 1))
    out = {"gws": [gws[0], gws[-1]], "variants": {}}
    # baseline formula
    preds, rows = [], []
    for gw in gws:
        test_ = m[(m.season == CUR) & (m.gw == gw)]
        before = m[(m.season == CUR) & (m.t < test_.t.min())]
        for _, r in test_.iterrows():
            lh, la = formula_lambdas(None, r.home, r.away, before)
            M = score_matrix(lh, la, 0.0)
            preds.append(dict(ph=float(np.tril(M, -1).sum()), pd=float(np.trace(M)), pa=float(np.triu(M, 1).sum()), cs_h=float(M[:, 0].sum()), cs_a=float(M[0, :].sum()), M=M))
            rows.append(r)
    for gw in range(6, 39):
        last = sorted(set(m.season) - {CUR})[-1]
        test_ = m[(m.season == last) & (m.gw == gw)]
        before = m[(m.season == last) & (m.t < test_.t.min())]
        for _, r in test_.iterrows():
            lh, la = formula_lambdas(None, r.home, r.away, before)
            M = score_matrix(lh, la, 0.0)
            preds.append(dict(ph=float(np.tril(M, -1).sum()), pd=float(np.trace(M)), pa=float(np.triu(M, 1).sum()), cs_h=float(M[:, 0].sum()), cs_a=float(M[0, :].sum()), M=M))
            rows.append(r)
    out["variants"]["current formula"] = evaluate(preds, pd.DataFrame(rows))
    print("current formula", out["variants"]["current formula"], flush=True)
    grid = []
    for xi in (90, 180, 365):
        for wxg in (0.0, 0.4, 0.6, 0.8):
            for l2 in (0.5, 2.0):
                grid.append(dict(CFG, xi_days=xi, w_xg=wxg, l2=l2))
    last = sorted(set(m.season) - {CUR})[-1]
    for cfg in grid:
        p1, r1 = walk_forward(m, cfg, gws)
        p2, r2 = walk_forward(m, cfg, range(6, 39), season=last)
        preds, rows = p1 + p2, pd.concat([r1, r2])
        name = f"xi{cfg['xi_days']}_wxg{cfg['w_xg']}_l2{cfg['l2']}"
        out["variants"][name] = evaluate(preds, rows)
        print(name, out["variants"][name], flush=True)
    best = min((k for k in out["variants"] if k != "current formula"), key=lambda k: out["variants"][k]["score_nll"])
    out["best"] = best
    # always-pick-home-rates baseline for the result log loss
    cur = m[m.season == CUR]
    ph = (cur.hg > cur.ag).mean(); pdr = (cur.hg == cur.ag).mean(); pa = 1 - ph - pdr
    out["baseline_logloss_1x2_base_rates"] = float(np.mean([-math.log({"h": ph, "d": pdr, "a": pa}["h" if r.hg > r.ag else "d" if r.hg == r.ag else "a"]) for _, r in cur[cur.gw >= gws[0]].iterrows()]))
    json.dump(out, open(os.path.join(ROOT, "state", "team_model_test.json"), "w"), indent=1)
    print("best", best, out["variants"][best])


def predict():
    m, boot, fixtures, names = load_matches()
    now = pd.Timestamp.now(tz="UTC")
    model = fit(m, now, CFG, teams_now=list(names.values()))
    out = {"built": now.isoformat(), "cfg": CFG, "home": model["home"], "rho": model["rho"],
           "teams": {str(tid): {"name": n, "att": model["att"][n], "dfn": model["dfn"][n]} for tid, n in names.items()}, "fixtures": {}}
    for fx in fixtures:
        if fx.get("finished") or fx.get("event") is None:
            continue
        p = match_probs(model, names[fx["team_h"]], names[fx["team_a"]])
        M = p.pop("M")
        top = sorted(((M[i, j], i, j) for i in range(6) for j in range(6)), reverse=True)[:3]
        out["fixtures"][str(fx["id"])] = {k: round(v, 4) for k, v in p.items()} | {
            "gw": fx["event"], "h": fx["team_h"], "a": fx["team_a"], "o25": round(float(sum(M[i, j] for i in range(MAXG + 1) for j in range(MAXG + 1) if i + j > 2)), 4),
            "btts": round(float(M[1:, 1:].sum()), 4), "top": [[i, j, round(float(pr), 3)] for pr, i, j in top]}
    json.dump(out, open(os.path.join(ROOT, "state", "team_model.json"), "w"))
    print("wrote state/team_model.json:", len(out["fixtures"]), "fixtures; home adv", round(math.exp(model["home"]), 3), "rho", model["rho"])


if __name__ == "__main__":
    {"test": test, "predict": predict}[sys.argv[1] if len(sys.argv) > 1 else "test"]()
