"""FPL expected-points model: LightGBM on this season's gameweek histories, tested week by week.

    ~/.venvs/sportstips/bin/python -I tools/ml_points.py test     # walk-forward test vs the current formula
    ~/.venvs/sportstips/bin/python -I tools/ml_points.py predict  # train on everything, write state/ml_points.json

One row per player per fixture. Every feature uses only matches before that fixture
(the price for that gameweek is known before kickoff, so it's allowed).
Needs data/hist/<id>.json from tools/fetch_histories.py and data/bootstrap-static.json + data/fixtures.json.
"""
import json
import math
import os
import sys
from collections import defaultdict

import lightgbm as lgb
import numpy as np
import pandas as pd

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
GOAL_PTS = {1: 10, 2: 6, 3: 5, 4: 4}
CS_PTS = {1: 4, 2: 4, 3: 1, 4: 0}
HOME_ADV, AWAY_ADV = 1.1, 0.9
PARAMS = dict(objective="regression", learning_rate=0.03, num_leaves=31, min_child_samples=60, feature_fraction=0.8,
              bagging_fraction=0.8, bagging_freq=1, lambda_l2=5.0, verbose=-1, seed=7)
# production model, chosen 29 Dec 2026 by the walk-forward test (GW6-17, trained on 3 past seasons + earlier GWs):
# Tweedie LightGBM, blended 70/30 with the hand-built formula in build.py
PROD = dict(PARAMS, objective="tweedie", tweedie_variance_power=1.3)
PROD_ROUNDS = 600
BLEND_ML = 0.7
NUM = lambda x: float(x) if x not in (None, "") else 0.0  # noqa: E731


def load():
    boot = json.load(open(os.path.join(ROOT, "data", "bootstrap-static.json")))
    fixtures = json.load(open(os.path.join(ROOT, "data", "fixtures.json")))
    pos = {p["id"]: p["element_type"] for p in boot["elements"]}
    team = {p["id"]: p["team"] for p in boot["elements"]}
    rows = []
    # only matches that have been played: a gameweek in progress lists unplayed fixtures with 0 minutes
    done = {x["id"] for x in fixtures if x.get("finished") or x.get("finished_provisional")}
    for p in boot["elements"]:
        path = os.path.join(ROOT, "data", "hist", f"{p['id']}.json")
        if not os.path.exists(path):
            continue
        for h in json.load(open(path))["history"]:
            if h["fixture"] not in done:
                continue
            rows.append({"pid": p["id"], "pos": pos[p["id"]], "round": h["round"], "fixture": h["fixture"], "kick": h["kickoff_time"],
                         "home": int(h["was_home"]), "opp": h["opponent_team"], "pts": h["total_points"], "mins": h["minutes"],
                         "starts": h.get("starts", 0), "xg": NUM(h["expected_goals"]), "xa": NUM(h["expected_assists"]),
                         "xgc": NUM(h["expected_goals_conceded"]), "goals": h["goals_scored"], "assists": h["assists"],
                         "cs": h["clean_sheets"], "gc": h["goals_conceded"], "saves": h["saves"], "bonus": h["bonus"], "bps": h["bps"],
                         "dc": h.get("defensive_contribution", 0), "value": h["value"] / 10, "selected": h["selected"],
                         "ict": NUM(h["ict_index"]), "th": h["team_h_score"], "ta": h["team_a_score"]})
    df = pd.DataFrame(rows)
    # the player's team in each fixture (transfers between clubs: infer from the fixture list)
    fx = {x["id"]: x for x in fixtures}
    df["team"] = [(fx[f]["team_h"] if h else fx[f]["team_a"]) if f in fx else team[p] for f, h, p in zip(df.fixture, df.home, df.pid)]
    df["season"] = CUR
    df["team"] = CUR + ":" + df.team.astype(str)
    df["opp"] = CUR + ":" + df.opp.astype(str)
    df["fixture"] = CUR + ":" + df.fixture.astype(str)
    if os.environ.get("PAST", "1") == "1":
        df = pd.concat([load_past(), df], ignore_index=True)
    df["dc_era"] = (df.season >= "2025-26").astype(int)
    df = df.sort_values(["kick", "fixture"]).reset_index(drop=True)
    return boot, fixtures, df


CUR = "2026-27"
POS = {"GK": 1, "GKP": 1, "DEF": 2, "MID": 3, "FWD": 4}


def load_past():
    """Earlier seasons' gameweek rows (vaastav/Fantasy-Premier-League merged_gw.csv: FPL's own data, MIT-licensed collector)."""
    import glob
    out = []
    for path in sorted(glob.glob(os.path.join(ROOT, "data", "past", "merged_gw_*.csv"))):
        season = os.path.basename(path)[10:17]
        d = pd.read_csv(path, low_memory=False)
        d = d[d.position.isin(POS)]
        # opponent ids -> team names, via the other side of each fixture
        sides = d.groupby(["fixture", "was_home"]).team.first().unstack()
        idmap = {}
        for fxid, r in sides.iterrows():
            opp_of_home = d[(d.fixture == fxid) & (d.was_home)].opponent_team
            opp_of_away = d[(d.fixture == fxid) & (~d.was_home)].opponent_team
            if len(opp_of_home) and isinstance(r.get(False), str):
                idmap[int(opp_of_home.iloc[0])] = r[False]
            if len(opp_of_away) and isinstance(r.get(True), str):
                idmap[int(opp_of_away.iloc[0])] = r[True]
        g = lambda c: pd.to_numeric(d[c], errors="coerce").fillna(0) if c in d else 0.0  # noqa: E731
        out.append(pd.DataFrame({
            "pid": season + ":" + d.element.astype(str), "pos": d.position.map(POS), "round": d.GW, "fixture": season + ":" + d.fixture.astype(str),
            "kick": d.kickoff_time, "home": d.was_home.astype(int), "opp": season + ":" + d.opponent_team.map(idmap).fillna("?"),
            "pts": d.total_points, "mins": d.minutes, "starts": g("starts"), "xg": g("expected_goals"), "xa": g("expected_assists"),
            "xgc": g("expected_goals_conceded"), "goals": d.goals_scored, "assists": d.assists, "cs": d.clean_sheets, "gc": d.goals_conceded,
            "saves": d.saves, "bonus": d.bonus, "bps": d.bps, "dc": g("defensive_contribution"), "value": d.value / 10, "selected": d.selected,
            "ict": g("ict_index"), "th": d.team_h_score, "ta": d.team_a_score, "team": season + ":" + d.team, "season": season}))
    return pd.concat(out, ignore_index=True) if out else pd.DataFrame()


def team_tables(df):
    """Per team per fixture: goals for/against and xG for/against (xGA from the player with most minutes)."""
    g = df.groupby(["team", "fixture", "kick", "round", "home", "opp"])
    t = g.agg(xg_for=("xg", "sum")).reset_index()
    top = df.sort_values("mins").groupby(["team", "fixture"]).tail(1)[["team", "fixture", "xgc", "th", "ta", "home"]]
    t = t.merge(top.rename(columns={"home": "h2"}), on=["team", "fixture"])
    t["gf"] = np.where(t.home == 1, t.th, t.ta)
    t["ga"] = np.where(t.home == 1, t.ta, t.th)
    t = t.rename(columns={"xgc": "xg_against"}).sort_values("kick")
    return t[["team", "fixture", "kick", "round", "xg_for", "xg_against", "gf", "ga"]]


def team_form(t, before_kick):
    """att/dfn ratings per team from fixtures strictly before a kickoff time (same blend as the live formula)."""
    s = t[t.kick < before_kick]
    att, dfn = {}, {}
    for tid, grp in s.groupby("team"):
        n = len(grp)
        r6 = grp.tail(6)
        att[tid] = 0.7 * grp.xg_for.sum() / n + 0.3 * r6.gf.mean()
        dfn[tid] = 0.7 * grp.xg_against.sum() / n + 0.3 * r6.ga.mean()
    return att, dfn


def features(df, t):
    """Add pre-match features to every row (rolling over the player's earlier rows only)."""
    df = df.copy()
    g = df.groupby("pid", sort=False)
    for c in ("pts", "mins", "starts", "xg", "xa", "xgc", "bps", "bonus", "dc", "saves", "cs", "ict", "goals", "assists"):
        sh = g[c].shift(1)
        df[f"{c}_l1"] = sh
        df[f"{c}_m3"] = sh.groupby(df.pid).transform(lambda s: s.rolling(3, min_periods=1).mean())
        df[f"{c}_m6"] = sh.groupby(df.pid).transform(lambda s: s.rolling(6, min_periods=1).mean())
        df[f"{c}_cum"] = sh.groupby(df.pid).cumsum()
    df["n_prev"] = g.cumcount()
    m = df.mins_cum.replace(0, np.nan)
    for c in ("xg", "xa", "dc", "saves", "bps", "pts", "goals", "assists"):
        df[f"{c}90"] = df[f"{c}_cum"] / m * 90
    df["start_rate"] = df.starts_cum / df.n_prev.replace(0, np.nan)
    df["mins_share"] = df.mins_cum / (df.n_prev.replace(0, np.nan) * 90)
    df["sel_l1"] = g.selected.shift(1)
    df["value_ch"] = df.value - g.value.shift(1)
    # team strength before this kickoff
    kicks = sorted(df.kick.unique())
    att_c, dfn_c = {}, {}
    for k in kicks:
        att_c[k], dfn_c[k] = team_form(t, k)
    df["t_att"] = [att_c[k].get(tm, np.nan) for k, tm in zip(df.kick, df.team)]
    df["t_dfn"] = [dfn_c[k].get(tm, np.nan) for k, tm in zip(df.kick, df.team)]
    df["o_att"] = [att_c[k].get(o, np.nan) for k, o in zip(df.kick, df.opp)]
    df["o_dfn"] = [dfn_c[k].get(o, np.nan) for k, o in zip(df.kick, df.opp)]
    avg = {k: (np.mean(list(att_c[k].values())) if att_c[k] else np.nan) for k in kicks}
    df["lg_avg"] = df.kick.map(avg)
    adv = np.where(df.home == 1, HOME_ADV, AWAY_ADV)
    adv_o = np.where(df.home == 1, AWAY_ADV, HOME_ADV)
    df["lam_for"] = df.t_att * df.o_dfn / df.lg_avg * adv
    df["lam_against"] = df.o_att * df.t_dfn / df.lg_avg * adv_o
    df["cs_prob"] = np.exp(-df.lam_against)
    df["formula"] = formula(df)
    return df


def formula(df):
    """The live site's hand-built projection, recomputed from data available before each fixture."""
    start_p = df.start_rate.fillna(0).clip(0, 1)
    mf = df.mins_share.fillna(0).clip(0, 1)
    xg90, xa90 = df.xg90.fillna(0), df.xa90.fillna(0)
    big = df.mins_cum >= 450
    n90 = (df.mins_cum / 90).replace(0, np.nan)
    xg90 = np.where(big, 0.7 * xg90 + 0.3 * (df.goals_cum / n90), xg90)
    xa90 = np.where(big, 0.7 * xa90 + 0.3 * (df.assists_cum / n90), xa90)
    att_mult = (df.lam_for / df.t_att).fillna(1)
    gp = df.pos.map(GOAL_PTS)
    cp = df.pos.map(CS_PTS)
    pts = 2 * start_p + 0.6 * (1 - start_p) * mf
    pts += xg90 * mf * att_mult * gp + xa90 * mf * att_mult * 3
    pts += cp * df.cs_prob.fillna(0.25) * start_p
    pts -= np.where(df.pos <= 2, 0.5 * df.lam_against.fillna(1.3) * start_p, 0)
    pts += np.where(df.pos == 1, df.saves90.fillna(0) / 3 * start_p * (df.t_dfn / df.lg_avg).fillna(1), 0)
    dc = df.dc90.fillna(0)
    pts += np.where(df.pos == 2, 2 * np.clip((dc - 6) / 8, 0, .85) * start_p, 0)
    pts += np.where(df.pos >= 3, 2 * np.clip((dc - 8) / 8, 0, .85) * start_p, 0)
    pts += 0.5 * (xg90 + xa90) * mf * att_mult
    return pd.Series(np.nan_to_num(pts), index=df.index)


FEATS = None


def feat_cols(df):
    skip = {"season", "pid", "round", "fixture", "kick", "opp", "pts", "mins", "starts", "xg", "xa", "xgc", "goals", "assists", "cs", "gc",
            "saves", "bonus", "bps", "dc", "selected", "ict", "th", "ta", "team"}
    return [c for c in df.columns if c not in skip]


def evaluate(test, col):
    out = {"mae": float((test[col] - test.pts).abs().mean()), "corr": float(test[[col, "pts"]].corr().iloc[0, 1])}
    caps, top10 = [], []
    for _, g in test.groupby("round"):
        gs = g.sort_values(col, ascending=False)
        caps.append(gs.pts.iloc[0])
        top10.append(gs.pts.head(10).mean())
    out["captain_pts"] = float(np.mean(caps))
    out["top10_pts"] = float(np.mean(top10))
    return out


def season_test(df, feats, season, finished, step, first=6):
    """Walk forward through one season: train on earlier matches only, retraining every `step` gameweeks."""
    df = df[df.season <= season]
    cur = df.season == season
    rounds = [r for r in sorted(df[cur]["round"].unique()) if r >= first and (finished is None or r in finished)]
    out = []
    for k in range(0, len(rounds), step):
        block = rounds[k:k + step]
        tr = df[((~cur) | (df["round"] < block[0])) & (df.n_prev >= 1)]
        te = df[cur & df["round"].isin(block) & (df.n_prev >= 1)].copy()
        b = lgb.train(PROD, lgb.Dataset(tr[feats], tr.pts.clip(lower=0)), num_boost_round=PROD_ROUNDS)
        te["ml"] = b.predict(te[feats])
        out.append(te)
    res = pd.concat(out)
    res["last6"] = res.pts_m6.fillna(0)
    # double gameweeks add up, as they do in the game
    gw = res.groupby(["pid", "round"]).agg(pts=("pts", "sum"), ml=("ml", "sum"), formula=("formula", "sum"), last6=("last6", "sum"), most_owned=("selected", "max")).reset_index()
    gw["blend"] = BLEND_ML * gw.ml + (1 - BLEND_ML) * gw.formula
    return {"season": season, "rounds": [int(r) for r in rounds], "rows": int(len(gw)), "methods": {c: evaluate(gw, c) for c in ("blend", "ml", "formula", "last6", "most_owned")}}


def main():
    mode = sys.argv[1] if len(sys.argv) > 1 else "test"
    boot, fixtures, df = load()
    t = team_tables(df)
    df = features(df, t)
    feats = feat_cols(df)
    if mode == "test":
        # the exact live recipe (PROD model, BLEND_ML with the formula), on last season and this one
        finished = {e["id"] for e in boot["events"] if e["finished"]}
        report = {"blend_ml": BLEND_ML, "seasons": [season_test(df, feats, "2025-26", None, 3), season_test(df, feats, CUR, finished, 1)]}
        json.dump(report, open(os.path.join(ROOT, "state", "ml_points_test.json"), "w"), indent=1)
        print(json.dumps(report, indent=1))
    else:
        predict(boot, fixtures, df, t, feats)


def predict(boot, fixtures, df, t, feats):
    tr = df[df.n_prev >= 1]
    b = lgb.train(PROD, lgb.Dataset(tr[feats], tr.pts.clip(lower=0)), num_boost_round=PROD_ROUNDS)
    # same rule as build.py: start at the next deadline (a gameweek in progress is already locked)
    first = next((e["id"] for e in boot["events"] if e.get("is_next")), None) or next(e["id"] for e in boot["events"] if not e["finished"])
    gws = [e["id"] for e in boot["events"] if e["id"] >= first][:6]
    last = df.sort_values("kick").groupby("pid").tail(1).set_index("pid")
    elements = {p["id"]: p for p in boot["elements"]}
    att, dfn = team_form(t, "9999")
    avg = float(np.mean(list(att.values())))
    hist = df[df.season == CUR].copy()
    t = t[t.fixture.str.startswith(CUR)]
    rows = []
    for fxt in fixtures:
        if fxt["event"] not in gws:
            continue
        for side in ("h", "a"):
            tm, opp, home = (fxt["team_h"], fxt["team_a"], 1) if side == "h" else (fxt["team_a"], fxt["team_h"], 0)
            for pid, p in elements.items():
                if p["team"] != tm:
                    continue
                rows.append({"pid": pid, "pos": p["element_type"], "round": fxt["event"], "fixture": f"{CUR}:{fxt['id']}", "kick": "9999-" + str(fxt["event"]),
                             "home": home, "opp": f"{CUR}:{opp}", "team": f"{CUR}:{tm}", "season": CUR, "dc_era": 1, "value": p["now_cost"] / 10, "selected": 0, "pts": np.nan, "mins": 0, "starts": 0,
                             "xg": 0, "xa": 0, "xgc": 0, "goals": 0, "assists": 0, "cs": 0, "gc": 0, "saves": 0, "bonus": 0, "bps": 0, "dc": 0,
                             "ict": 0, "th": None, "ta": None})
    # append each future fixture as the player's next row, so the rolling features use all played matches
    fut = pd.DataFrame(rows)
    out = []
    for r in gws:
        part = fut[fut["round"] == r]
        if part.empty:
            continue
        allr = pd.concat([hist, part], ignore_index=True).sort_values(["kick", "fixture"]).reset_index(drop=True)
        f = features(allr, t)
        f = f[f["round"] == r]
        f = f[f.kick.str.startswith("9999")]
        f["pred"] = b.predict(f[feats])
        out.append(f[["pid", "round", "pred"]])
    pred = pd.concat(out).groupby(["pid", "round"]).pred.sum().reset_index()
    res = {}
    for pid, g in pred.groupby("pid"):
        res[str(int(pid))] = {str(int(r)): round(float(v), 2) for r, v in zip(g["round"], g.pred)}
    imp = pd.Series(b.feature_importance("gain"), index=feats).sort_values(ascending=False).head(12)
    json.dump({"gws": gws, "blend_ml": BLEND_ML, "model": "lgbm-tweedie, 3 past seasons + current", "pred": res, "top_features": {k: round(float(v)) for k, v in imp.items()}},
              open(os.path.join(ROOT, "state", "ml_points.json"), "w"), separators=(",", ":"))
    print("predicted", len(res), "players for GWs", gws)


if __name__ == "__main__":
    main()
