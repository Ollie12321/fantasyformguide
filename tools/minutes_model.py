"""Minutes model: chance a player starts, and plays 60+ minutes, in his next match. Tested week by week.

    ~/.venvs/sportstips/bin/python -I tools/minutes_model.py test
    ~/.venvs/sportstips/bin/python -I tools/minutes_model.py predict   # writes state/minutes_model.json

LightGBM classifiers on every player-match from 3 past seasons and this one. Features use only
earlier matches: recent starts and minutes, his share of the team's minutes, price, ownership.
Injury news isn't in the history, so build.py multiplies by FPL's chance of playing.
"""
import json
import os
import sys

import lightgbm as lgb
import numpy as np
import pandas as pd
from sklearn.metrics import brier_score_loss, roc_auc_score

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ml_points  # noqa: E402

ROOT = ml_points.ROOT
PARAMS = dict(objective="binary", learning_rate=0.03, num_leaves=31, min_child_samples=80, feature_fraction=0.8,
              bagging_fraction=0.8, bagging_freq=1, lambda_l2=5.0, verbose=-1, seed=11)
ROUNDS = 500
FEATS = ["pos", "value", "st1", "st3", "st5", "st10", "m3", "m5", "m10", "s60_5", "since_start", "season_rate",
         "n_prev", "team_share5", "sub_apps5", "dc_era"]


def features(df):
    df = df.sort_values(["kick", "fixture"]).copy()
    df["start"] = (df.starts > 0).astype(int)
    # seasons without a 'starts' column: treat 60+ minutes as a start
    df.loc[df.starts.isna(), "start"] = (df.mins >= 60).astype(int)
    df["p60"] = (df.mins >= 60).astype(int)
    df["sub"] = ((df.mins > 0) & (df.start == 0)).astype(int)
    g = df.groupby("pid", sort=False)
    sh = lambda c, k, fn="mean": g[c].transform(lambda s: getattr(s.shift(1).rolling(k, min_periods=1), fn)())  # noqa: E731
    df["st1"] = g.start.shift(1)
    for k in (3, 5, 10):
        df[f"st{k}"] = sh("start", k)
        df[f"m{k}"] = sh("mins", k)
    df["s60_5"] = sh("p60", 5)
    df["sub_apps5"] = sh("sub", 5, "sum")
    df["n_prev"] = g.cumcount()
    # matches since his last start
    last = df.kick.where(df.start == 1)
    df["last_start"] = last.groupby(df.pid).transform(lambda s: s.shift(1).ffill())
    df["idx"] = g.cumcount()
    idx_last = df.idx.where(df.start == 1).groupby(df.pid).transform(lambda s: s.shift(1).ffill())
    df["since_start"] = (df.idx - idx_last).fillna(99)
    df["season_rate"] = df.groupby(["pid", "season"]).start.transform(lambda s: s.shift(1).expanding().mean())
    # share of his team's minutes over the last 5 team matches (team has 990 outfield+gk minutes a match)
    df["team_share5"] = df.m5 / 90
    tot_sel = df.groupby("fixture").selected.transform("sum").replace(0, np.nan)
    df["own_share"] = df.selected / tot_sel
    return df


def train(d, target):
    return lgb.train(PARAMS, lgb.Dataset(d[FEATS], d[target]), ROUNDS)


def test():
    _, _, df = ml_points.load()
    df = features(df)
    cur = ml_points.CUR
    gws = range(6, int(df[df.season == cur]["round"].max()) + 1)
    res = {}
    for target in ("start", "p60"):
        ps, ys, base = [], [], []
        for gw in gws:
            te = df[(df.season == cur) & (df["round"] == gw) & (df.n_prev > 0)]
            tr = df[df.kick < te.kick.min()]
            tr = tr[tr.n_prev > 0]
            m = train(tr, target)
            ps += list(m.predict(te[FEATS])); ys += list(te[target]); base += list(te.st5.fillna(0) if target == "start" else te.s60_5.fillna(0))
        ys, ps, base = np.array(ys), np.array(ps), np.clip(np.array(base), 0.01, 0.99)
        res[target] = dict(n=int(len(ys)), auc=float(roc_auc_score(ys, ps)), brier=float(brier_score_loss(ys, ps)),
                           auc_last5=float(roc_auc_score(ys, base)), brier_last5=float(brier_score_loss(ys, base)),
                           brier_rate=float(brier_score_loss(ys, np.full(len(ys), ys.mean()))))
        # calibration bins
        bins = np.linspace(0, 1, 11)
        cal = []
        for a, b in zip(bins[:-1], bins[1:]):
            msk = (ps >= a) & (ps < b if b < 1 else ps <= b)
            if msk.sum() >= 20:
                cal.append([round(float(ps[msk].mean()), 3), round(float(ys[msk].mean()), 3), int(msk.sum())])
        res[target]["calibration"] = cal
        print(target, {k: v for k, v in res[target].items() if k != "calibration"}, flush=True)
    res["gws"] = [gws[0], gws[-1]]
    json.dump(res, open(os.path.join(ROOT, "state", "minutes_model_test.json"), "w"), indent=1)


def predict():
    boot, _, df = ml_points.load()
    cur = ml_points.CUR
    # one future row per current player so the rolling features cover his latest match
    pids = [p["id"] for p in boot["elements"]]
    future = pd.DataFrame({"pid": pids, "kick": "2099-01-01T00:00:00Z", "fixture": cur + ":future", "season": cur,
                           "starts": 0, "mins": 0, "selected": [p["selected_by_percent"] for p in boot["elements"]]})
    pos = {p["id"]: p["element_type"] for p in boot["elements"]}
    future["pos"] = future.pid.map(pos)
    future["value"] = [p["now_cost"] / 10 for p in boot["elements"]]
    future["dc_era"] = 1
    future["selected"] = pd.to_numeric(future.selected) * 1e5
    df = features(pd.concat([df, future], ignore_index=True))
    tr = df[(df.fixture != cur + ":future") & (df.n_prev > 0)]
    fut = df[df.fixture == cur + ":future"]
    out = {}
    for target in ("start", "p60"):
        m = train(tr, target)
        pr = m.predict(fut[FEATS])
        for pid, p, n in zip(fut.pid, pr, fut.n_prev):
            out.setdefault(str(pid), {})[target] = round(float(p) if n > 0 else 0.0, 3)
    json.dump({"built": pd.Timestamp.now(tz="UTC").isoformat(), "p": out}, open(os.path.join(ROOT, "state", "minutes_model.json"), "w"))
    print("wrote state/minutes_model.json for", len(out), "players")


if __name__ == "__main__":
    {"test": test, "predict": predict}[sys.argv[1] if len(sys.argv) > 1 else "test"]()
