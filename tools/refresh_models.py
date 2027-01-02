"""Fetch fresh FPL data and rebuild every model's predictions before build.py runs.

    python tools/refresh_models.py      (needs lightgbm, pandas, scipy, scikit-learn)
Each step is independent: if one fails, build.py falls back (formula, no minutes model, ...).
"""
import os
import subprocess
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
UA = {"User-Agent": "Mozilla/5.0 (fantasyformguide.com builder)"}
PAST = {  # earlier seasons' gameweek rows (vaastav/Fantasy-Premier-League, MIT)
    s: f"https://raw.githubusercontent.com/vaastav/Fantasy-Premier-League/master/data/{s}/gws/merged_gw.csv" for s in ("2023-24", "2024-25", "2025-26")}


def get(url, path):
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=120) as r, open(path, "wb") as fh:
        fh.write(r.read())


def step(name, args):
    t = time.time()
    r = subprocess.run([sys.executable, *args], cwd=ROOT)
    print(f"== {name}: {'ok' if r.returncode == 0 else 'FAILED'} in {time.time() - t:.0f}s", flush=True)
    return r.returncode == 0


def main():
    os.makedirs(os.path.join(ROOT, "data", "past"), exist_ok=True)
    for s, url in PAST.items():
        path = os.path.join(ROOT, "data", "past", f"merged_gw_{s}.csv")
        if not os.path.exists(path):
            try:
                get(url, path); print("downloaded", s)
            except Exception as e:  # noqa: BLE001
                print("could not download past season", s, e)
    for name in ("bootstrap-static", "fixtures"):
        get(f"https://fantasy.premierleague.com/api/{name}/", os.path.join(ROOT, "data", f"{name}.json"))
    step("histories", ["tools/fetch_histories.py"])
    step("points model", ["tools/ml_points.py", "predict"])
    step("team model", ["tools/team_model.py", "predict"])
    step("minutes model", ["tools/minutes_model.py", "predict"])


if __name__ == "__main__":
    main()
