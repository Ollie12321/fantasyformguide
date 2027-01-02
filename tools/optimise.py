"""Best FPL squad under the real rules, solved exactly as an integer programme (scipy's HiGHS solver).

best_squad(players, score) -> (squad ids, XI ids, captain id, XI points)
  players: dicts with id, pos (GK/DEF/MID/FWD), price (tenths of £m), tid (club id)
  score:   function player -> projected points for the period being optimised
Rules: 2 GK, 5 DEF, 5 MID, 3 FWD, £100.0m, at most 3 per club; XI = 1 GK, 3-5 DEF, 2-5 MID, 1-3 FWD.
The objective counts the XI in full plus a small weight on the bench, so the bench isn't wasted.
"""
import numpy as np
from scipy.optimize import Bounds, LinearConstraint, milp

SQUAD = {"GK": 2, "DEF": 5, "MID": 5, "FWD": 3}
XI_MIN = {"GK": 1, "DEF": 3, "MID": 2, "FWD": 1}
XI_MAX = {"GK": 1, "DEF": 5, "MID": 5, "FWD": 3}


def best_squad(players, score, budget=1000, bench_w=0.1, captain=True):
    players = [p for p in players if score(p) is not None]
    n = len(players)
    pts = np.array([max(0.0, score(p)) for p in players])
    # variables: squad s_i (n), starter x_i (n), captain c_i (n)
    nv = 3 * n
    c = -np.concatenate([bench_w * pts, (1 - bench_w) * pts, pts if captain else np.zeros(n)])
    rows, lo, hi = [], [], []

    def add(coef, a, b):
        rows.append(coef); lo.append(a); hi.append(b)
    for pos, k in SQUAD.items():
        v = np.zeros(nv); v[:n] = [p["pos"] == pos for p in players]; add(v, k, k)
        v = np.zeros(nv); v[n:2 * n] = [p["pos"] == pos for p in players]; add(v, XI_MIN[pos], XI_MAX[pos])
    v = np.zeros(nv); v[n:2 * n] = 1; add(v, 11, 11)
    v = np.zeros(nv); v[:n] = [p["price"] for p in players]; add(v, 0, budget)
    for t in {p["tid"] for p in players}:
        v = np.zeros(nv); v[:n] = [p["tid"] == t for p in players]; add(v, 0, 3)
    v = np.zeros(nv); v[2 * n:] = 1; add(v, 1 if captain else 0, 1 if captain else 0)
    A = np.array(rows)
    # x_i <= s_i, c_i <= x_i
    link = np.zeros((2 * n, nv))
    for i in range(n):
        link[i, n + i] = 1; link[i, i] = -1
        link[n + i, 2 * n + i] = 1; link[n + i, n + i] = -1
    cons = [LinearConstraint(A, lo, hi), LinearConstraint(link, -np.inf, 0)]
    r = milp(c, constraints=cons, integrality=np.ones(nv), bounds=Bounds(0, 1), options={"time_limit": 30})
    if r.x is None:
        return None
    s = r.x[:n] > .5; x = r.x[n:2 * n] > .5; cp = r.x[2 * n:] > .5
    squad = [players[i]["id"] for i in range(n) if s[i]]
    xi = [players[i]["id"] for i in range(n) if x[i]]
    cap = next((players[i]["id"] for i in range(n) if cp[i]), None)
    xi_pts = float(sum(pts[i] for i in range(n) if x[i]) + (max(pts[i] for i in range(n) if cp[i]) if captain and cap else 0))
    return squad, xi, cap, xi_pts


def best_xi(squad_players, score):
    """Best legal XI and captain from a fixed 15 (brute force over formations)."""
    by = {k: sorted([p for p in squad_players if p["pos"] == k], key=lambda p: -score(p)) for k in SQUAD}
    best = None
    for d in range(3, 6):
        for m in range(2, 6):
            f = 10 - d - m
            if not 1 <= f <= 3 or len(by["DEF"]) < d or len(by["MID"]) < m or len(by["FWD"]) < f or not by["GK"]:
                continue
            xi = by["GK"][:1] + by["DEF"][:d] + by["MID"][:m] + by["FWD"][:f]
            tot = sum(score(p) for p in xi) + max(score(p) for p in xi)
            if best is None or tot > best[0]:
                best = (tot, xi)
    if best is None:
        return 0.0, []
    return best
