"""Download every player's gameweek-by-gameweek history from the public FPL API (element-summary).

    python3 tools/fetch_histories.py            # skips players fetched in the last 12 hours
Saves data/hist/<id>.json. About 0.3 s between calls.
"""
import json
import os
import sys
import time
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
API = "https://fantasy.premierleague.com/api/"
OUT = os.path.join(ROOT, "data", "hist")
UA = {"User-Agent": "Mozilla/5.0 (fantasyformguide.com builder)"}


def get(path):
    req = urllib.request.Request(API + path, headers=UA)
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.load(r)


def main():
    os.makedirs(OUT, exist_ok=True)
    boot = json.load(open(os.path.join(ROOT, "data", "bootstrap-static.json")))
    ids = [p["id"] for p in boot["elements"]]
    fresh = time.time() - 12 * 3600
    done = 0
    for i, pid in enumerate(ids):
        path = os.path.join(OUT, f"{pid}.json")
        if os.path.exists(path) and os.path.getmtime(path) > fresh:
            continue
        for attempt in range(3):
            try:
                d = get(f"element-summary/{pid}/")
                break
            except Exception as e:  # noqa: BLE001
                time.sleep(3 * (attempt + 1))
                d = None
        if d is not None:
            json.dump({"history": d.get("history", []), "fixtures": d.get("fixtures", [])}, open(path, "w"))
            done += 1
        time.sleep(0.3)
        if i % 100 == 0:
            print(i, "/", len(ids), flush=True)
    print("fetched", done, "players")


if __name__ == "__main__":
    sys.exit(main())
