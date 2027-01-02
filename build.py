#!/usr/bin/env python3
"""Fantasy Form Guide: static site builder.

Pulls the public FPL data, runs an expected-points model, keeps the
Captain Clash game state in state/clashes.json and writes the site to ./site.
No third-party packages needed (Pillow, if installed, draws the preview pictures for shared links).

Usage:  python3 build.py            (fetches live data)
        python3 build.py --cache    (reuses data/*.json if present)
"""
import html
import io
import itertools
import json
import math
import os
import random
import re
import shutil
import sys
import urllib.request
from datetime import datetime, timezone, timedelta
from zoneinfo import ZoneInfo

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "site")
DATA = os.path.join(ROOT, "data")
STATE = os.path.join(ROOT, "state", "clashes.json")
import hashlib as _h, pathlib as _p
ASSET_V = _h.md5(b''.join((_p.Path(__file__).parent / 'static' / f).read_bytes() for f in ('style.css', 'app.js', 'stage.js', 'motion.js', 'scenes.js', 'play.js', 'games.js', 'tools.js'))).hexdigest()[:8]
SITE_URL = "https://fantasyformguide.com"
SITE_NAME = "Fantasy Form Guide"
CONTACT_EMAIL = "hello@fantasyformguide.com"
GA_ID = os.environ.get("GA_ID", "")
TEAM_API = os.environ.get("TEAM_API", "").rstrip("/")  # address of worker/ (loads a team by FPL ID); empty = feature hidden
SIGNUP_URL = os.environ.get("SIGNUP_URL", "")  # email provider's form address; empty = sign-up hidden
GSC_TOKEN = os.environ.get("GSC_TOKEN", "")
UK = ZoneInfo("Europe/London")

API = "https://fantasy.premierleague.com/api/"
POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}
POS_LONG = {"GK": "Goalkeepers", "DEF": "Defenders", "MID": "Midfielders", "FWD": "Forwards"}
# Club colours for the 3D players (colours only: no badges or sponsor marks).
# shirt, shorts, socks, optional stripe / sleeve colour, keeper shirt, and a change kit for colour clashes.
KITS = {
    "ARS": dict(shirt="#db0007", shorts="#ffffff", socks="#ffffff", sleeve="#ffffff", gk="#c8f53c", away=dict(shirt="#f2e6c9", shorts="#13243d", socks="#f2e6c9")),
    "AVL": dict(shirt="#7a003c", shorts="#ffffff", socks="#7a003c", sleeve="#95bfe5", gk="#ffd23f", away=dict(shirt="#ffffff", shorts="#7a003c", socks="#ffffff")),
    "BOU": dict(shirt="#da291c", stripe="#111111", shorts="#111111", socks="#111111", gk="#2f8fe0", away=dict(shirt="#ffffff", shorts="#ffffff", socks="#ffffff")),
    "BRE": dict(shirt="#e30613", stripe="#ffffff", shorts="#111111", socks="#e30613", gk="#ffd23f", away=dict(shirt="#1d3557", shorts="#1d3557", socks="#1d3557")),
    "BHA": dict(shirt="#0057b8", stripe="#ffffff", shorts="#0057b8", socks="#ffffff", gk="#ffd23f", away=dict(shirt="#ffd23f", shorts="#0b1a12", socks="#ffd23f")),
    "CHE": dict(shirt="#034694", shorts="#034694", socks="#ffffff", gk="#c8f53c", away=dict(shirt="#f2f2f2", shorts="#111111", socks="#f2f2f2")),
    "COV": dict(shirt="#6fb6e8", shorts="#6fb6e8", socks="#6fb6e8", gk="#ffd23f", away=dict(shirt="#13243d", shorts="#13243d", socks="#13243d")),
    "CRY": dict(shirt="#1b458f", stripe="#c4122e", shorts="#1b458f", socks="#1b458f", gk="#ffd23f", away=dict(shirt="#ffffff", shorts="#ffffff", socks="#ffffff")),
    "EVE": dict(shirt="#003399", shorts="#ffffff", socks="#ffffff", gk="#ffd23f", away=dict(shirt="#f6a01a", shorts="#111111", socks="#f6a01a")),
    "FUL": dict(shirt="#ffffff", shorts="#111111", socks="#ffffff", gk="#2f8fe0", away=dict(shirt="#c8102e", shorts="#111111", socks="#c8102e")),
    "HUL": dict(shirt="#f5a12d", stripe="#111111", shorts="#111111", socks="#f5a12d", gk="#2f8fe0", away=dict(shirt="#ffffff", shorts="#ffffff", socks="#ffffff")),
    "IPS": dict(shirt="#3a64a3", shorts="#ffffff", socks="#3a64a3", gk="#ffd23f", away=dict(shirt="#c8102e", shorts="#c8102e", socks="#c8102e")),
    "LEE": dict(shirt="#ffffff", shorts="#ffffff", socks="#ffffff", band="#1d428a", gk="#c8f53c", away=dict(shirt="#1d428a", shorts="#1d428a", socks="#1d428a")),
    "LIV": dict(shirt="#c8102e", shorts="#c8102e", socks="#c8102e", gk="#c8f53c", away=dict(shirt="#f2f2f2", shorts="#f2f2f2", socks="#f2f2f2")),
    "MCI": dict(shirt="#6cabdd", shorts="#ffffff", socks="#6cabdd", gk="#ffd23f", away=dict(shirt="#13243d", shorts="#13243d", socks="#13243d")),
    "MUN": dict(shirt="#da291c", shorts="#ffffff", socks="#111111", gk="#2f8fe0", away=dict(shirt="#ffffff", shorts="#111111", socks="#ffffff")),
    "NEW": dict(shirt="#111111", stripe="#ffffff", shorts="#111111", socks="#111111", gk="#c8f53c", away=dict(shirt="#2f8fe0", shorts="#2f8fe0", socks="#2f8fe0")),
    "NFO": dict(shirt="#dd0000", shorts="#ffffff", socks="#dd0000", gk="#ffd23f", away=dict(shirt="#ffffff", shorts="#111111", socks="#ffffff")),
    "TOT": dict(shirt="#ffffff", shorts="#132257", socks="#ffffff", gk="#ffd23f", away=dict(shirt="#132257", shorts="#132257", socks="#132257")),
    "SUN": dict(shirt="#eb172b", stripe="#ffffff", shorts="#111111", socks="#eb172b", gk="#2f8fe0", away=dict(shirt="#111111", shorts="#111111", socks="#111111")),
}
DEFAULT_KIT = dict(shirt="#0fa356", shorts="#ffffff", socks="#0fa356", gk="#ffd23f", away=dict(shirt="#ffffff", shorts="#0fa356", socks="#ffffff"))


def _rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


def _cdist(a, b):
    return sum((x - y) ** 2 for x, y in zip(_rgb(a), _rgb(b))) ** .5


def kit_for(short, away_of=None):
    """Kit for a club; the away side switches to its change kit if the shirts are too alike."""
    k = dict(KITS.get(short, DEFAULT_KIT))
    if away_of is not None and (_cdist(k["shirt"], away_of["shirt"]) < 120 or _cdist(k["shorts"], away_of["shorts"]) < 40 and _cdist(k["shirt"], away_of["shirt"]) < 160):
        k = {**k, **k["away"], "stripe": None, "sleeve": None, "band": None}
    if away_of is not None and _cdist(k["gk"], away_of["gk"]) < 90:
        k["gk"] = "#ff5aa0"
    k.pop("away", None)
    return {x: y for x, y in k.items() if y}


def match_card(fx, teams, quality):
    """The gameweek's headline fixture, for the home-page simulation."""
    if not fx:
        return None
    best = max(fx, key=lambda m: quality.get(m["team_h"], 0) + quality.get(m["team_a"], 0))
    h, a = teams[best["team_h"]]["short_name"], teams[best["team_a"]]["short_name"]
    hk = kit_for(h)
    ak = kit_for(a, hk)
    ko = datetime.fromisoformat(best["kickoff_time"].replace("Z", "+00:00")).astimezone(UK) if best.get("kickoff_time") else None
    return {"h": {"n": h, **hk}, "a": {"n": a, **ak}, "label": f'{teams[best["team_h"]]["name"]} v {teams[best["team_a"]]["name"]}',
            "when": ko.strftime("%a %-d %b, %H:%M") if ko else "this gameweek"}


GOAL_PTS = {1: 10, 2: 6, 3: 5, 4: 4}
CS_PTS = {1: 4, 2: 4, 3: 1, 4: 0}
CAL_WEBCAL = "webcal://fantasyformguide.com/deadlines.ics"
CAL_GOOGLE = "https://calendar.google.com/calendar/render?cid=webcal%3A%2F%2Ffantasyformguide.com%2Fdeadlines.ics"
INDEXNOW_KEY = "21261028a20093962e4283ad83c6e038"
HOME_ADV, AWAY_ADV = 1.10, 0.90
MIN_MINUTES = 360


# ================================================================ data
def fetch(name, cache):
    os.makedirs(DATA, exist_ok=True)
    path = os.path.join(DATA, name.strip("/").replace("/", "_") + ".json")
    if cache and os.path.exists(path):
        with open(path) as fh:
            return json.load(fh)
    req = urllib.request.Request(API + name, headers={"User-Agent": "Mozilla/5.0 (fantasyformguide.com builder)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    with open(path, "w") as fh:
        json.dump(data, fh)
    return data


def sanity(boot, fixtures):
    """Stop the build (so the last good deploy stays live) if the FPL feed looks wrong."""
    problems = []
    if not isinstance(boot, dict):
        raise SystemExit("FPL sanity check failed: bootstrap-static is not an object")
    if len(boot.get("elements") or []) < 400:
        problems.append(f"only {len(boot.get('elements') or [])} players")
    if len(boot.get("teams") or []) != 20:
        problems.append(f"{len(boot.get('teams') or [])} teams")
    events = boot.get("events") or []
    if not any(e.get("is_next") or not e.get("finished") for e in events):
        problems.append("no upcoming gameweek")
    if not isinstance(fixtures, list) or len(fixtures) < 100:
        problems.append("fixtures list missing or short")
    if problems:
        raise SystemExit("FPL sanity check failed: " + "; ".join(problems))


def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


# ================================================================ model
def team_ratings(boot, fixtures):
    teams = {t["id"]: t for t in boot["teams"]}
    played = {tid: [] for tid in teams}
    for fx in fixtures:
        if fx.get("finished") and fx["team_h_score"] is not None:
            played[fx["team_h"]].append((fx["kickoff_time"], fx["team_h_score"], fx["team_a_score"]))
            played[fx["team_a"]].append((fx["kickoff_time"], fx["team_a_score"], fx["team_h_score"]))
    games = {tid: max(1, len(v)) for tid, v in played.items()}
    xg_for = {tid: 0.0 for tid in teams}
    xga90, best_mins = {}, {}
    for p in boot["elements"]:
        xg_for[p["team"]] += f(p["expected_goals"])
        if p["minutes"] > best_mins.get(p["team"], 0):
            best_mins[p["team"]] = p["minutes"]
            xga90[p["team"]] = f(p["expected_goals_conceded_per_90"])
    att, dfn = {}, {}
    for tid in teams:
        recent = sorted(played[tid])[-6:]
        rg_for = sum(g for _, g, _ in recent) / max(1, len(recent))
        rg_against = sum(a for _, _, a in recent) / max(1, len(recent))
        att[tid] = 0.7 * (xg_for[tid] / games[tid]) + 0.3 * rg_for
        dfn[tid] = 0.7 * xga90.get(tid, 1.3) + 0.3 * rg_against
    avg = sum(att.values()) / len(att)
    return att, dfn, avg, games


DC = {}   # team strength model (tools/team_model.py), keyed by team id; empty = old formula
DONE_FX = set()  # fixture ids already played (filled in build)
MINS = {}  # minutes model (tools/minutes_model.py): player id -> {"start", "p60"}


def fixture_lambda(team, opp, home, att, dfn, avg):
    if DC:
        return math.exp((DC["home"] if home else 0.0) + DC["att"][team] - DC["dfn"][opp])
    return att[team] * dfn[opp] / avg * (HOME_ADV if home else AWAY_ADV)


def hist_rows(pid):
    """This season's gameweek-by-gameweek points and minutes, if tools/fetch_histories.py has run."""
    path = os.path.join(DATA, "hist", f"{pid}.json")
    if not os.path.exists(path):
        return []
    try:
        with open(path) as fh:
            h = json.load(fh)["history"]
    except (ValueError, KeyError):
        return []
    return [[r["round"], r["total_points"], r["minutes"], int(bool(r.get("starts")))] for r in h if r["fixture"] in DONE_FX]


def save_proj_history(players, gw, events, cache):
    """Keep the projections published before each deadline, and the real points once the gameweek ends."""
    path = os.path.join(ROOT, "state", "proj_history.json")
    hist = {}
    if os.path.exists(path):
        with open(path) as fh:
            hist = json.load(fh)
    hist[str(gw)] = {"proj": {str(p["id"]): p["proj"] for p in players if p["proj"] >= 0.5 or p["own"] >= 1}, "actual": hist.get(str(gw), {}).get("actual")}
    finished = {e["id"] for e in events if e["finished"] and e.get("data_checked")}
    for g, rec in hist.items():
        if rec.get("actual") is None and int(g) in finished:
            try:
                live = fetch(f"event/{g}/live/", cache)
                pts = {str(e["id"]): e["stats"]["total_points"] for e in live["elements"]}
                rec["actual"] = {i: pts.get(i, 0) for i in rec["proj"]}
            except Exception as e:  # noqa: BLE001
                print("proj history: could not fetch live points for GW", g, e)
    keep = sorted(hist, key=int)[-12:]
    with open(path, "w") as fh:
        json.dump({k: hist[k] for k in keep}, fh, separators=(",", ":"))


def load_models(teams):
    """Load the team strength and minutes models if they are fresh (built in the last 3 days). Returns notes for the log."""
    notes = []
    now = datetime.now(timezone.utc)
    for name, target in (("team_model.json", DC), ("minutes_model.json", MINS)):
        path = os.path.join(ROOT, "state", name)
        if not os.path.exists(path):
            notes.append(f"{name} missing"); continue
        with open(path) as fh:
            d = json.load(fh)
        age = (now - datetime.fromisoformat(d["built"])).total_seconds() / 86400
        if age > 3:
            notes.append(f"{name} is {age:.1f} days old: ignored"); continue
        if name == "team_model.json":
            if not all(str(t) in d["teams"] for t in teams):
                notes.append("team_model.json is missing a team: ignored"); continue
            target.update(home=d["home"], rho=d["rho"], att={int(k): v["att"] for k, v in d["teams"].items()},
                          dfn={int(k): v["dfn"] for k, v in d["teams"].items()}, fixtures=d["fixtures"])
        else:
            target.update({int(k): v for k, v in d["p"].items()})
        notes.append(f"{name} loaded")
    return notes


def upcoming(fixtures, gw):
    out = {}
    for fx in fixtures:
        if fx["event"] == gw:
            out.setdefault(fx["team_h"], []).append((fx["team_a"], True))
            out.setdefault(fx["team_a"], []).append((fx["team_h"], False))
    return out


def project_player(p, fx_list, att, dfn, avg, games):
    pos = p["element_type"]
    g = games[p["team"]]
    start_p = min(1.0, (p.get("starts") or 0) / g) if g else 0.0
    mins_factor = min(1.0, p["minutes"] / (g * 90)) if g else 0.0
    mm = MINS.get(p["id"])
    if mm is not None:
        # minutes model, with a little of the season rate so regulars back from injury aren't written off
        new_start = 0.7 * mm["start"] + 0.3 * start_p
        mins_factor = min(1.0, mins_factor * new_start / start_p) if start_p > 0 else 0.85 * new_start
        start_p = new_start
    chance = p["chance_of_playing_next_round"]
    if chance is None:
        chance = 0 if p["status"] in ("i", "s", "u", "n") else 100
    avail = chance / 100.0
    xg90, xa90 = f(p["expected_goals_per_90"]), f(p["expected_assists_per_90"])
    if p["minutes"] >= 450:  # 70% xG, 30% real output, so proven finishers get credit
        n90 = p["minutes"] / 90
        xg90 = 0.7 * xg90 + 0.3 * (p["goals_scored"] / n90)
        xa90 = 0.7 * xa90 + 0.3 * (p["assists"] / n90)
    dc90 = f(p.get("defensive_contribution_per_90"))
    saves90 = f(p.get("saves_per_90"))
    total = 0.0
    for opp, home in fx_list:
        lam_for = fixture_lambda(p["team"], opp, home, att, dfn, avg)
        lam_against = fixture_lambda(opp, p["team"], not home, att, dfn, avg)
        att_mult = lam_for / att[p["team"]] if att[p["team"]] else 1.0
        cs_prob = math.exp(-lam_against)
        pts = 2 * start_p + 0.6 * (1 - start_p) * mins_factor
        pts += xg90 * mins_factor * att_mult * GOAL_PTS[pos]
        pts += xa90 * mins_factor * att_mult * 3
        pts += CS_PTS[pos] * cs_prob * start_p
        if pos in (1, 2):
            pts -= 0.5 * lam_against * start_p
        if pos == 1:
            pts += saves90 / 3 * start_p * (dfn[p["team"]] / avg)
        if pos == 2:
            pts += 2 * max(0.0, min(0.85, (dc90 - 6) / 8)) * start_p
        if pos in (3, 4):
            pts += 2 * max(0.0, min(0.85, (dc90 - 8) / 8)) * start_p
        pts += 0.5 * (xg90 + xa90) * mins_factor * att_mult
        total += pts
    return total * avail


# ================================================================ captain clash state
def update_clashes(events, players, pool, gw, deadline_iso, cache):
    os.makedirs(os.path.dirname(STATE), exist_ok=True)
    state = {"gws": []}
    if os.path.exists(STATE):
        with open(STATE) as fh:
            state = json.load(fh)
    have = {g["gw"] for g in state["gws"]}

    if gw not in have:
        # three close head-to-heads between well-known players with similar projections
        known = [p for p in pool if p["own"] >= 3][:14]
        known.sort(key=lambda p: -p["proj"])
        pairs, used = [], set()
        for i, a in enumerate(known):
            if a["id"] in used:
                continue
            for b in known[i + 1:]:
                if b["id"] not in used and b["team"] != a["team"]:
                    pairs.append({"a": slim(a), "b": slim(b)})
                    used |= {a["id"], b["id"]}
                    break
            if len(pairs) == 3:
                break
        state["gws"].append({"gw": gw, "deadline": deadline_iso, "pairs": pairs, "results": None})

    finished = {e["id"] for e in events if e["finished"]}
    for g in state["gws"]:
        if g["results"] is None and g["gw"] in finished:
            live = fetch(f"event/{g['gw']}/live/", cache)
            pts = {e["id"]: e["stats"]["total_points"] for e in live["elements"]}
            ids = [p[k]["id"] for p in g["pairs"] for k in ("a", "b")]
            g["results"] = {str(i): pts.get(i, 0) for i in ids}
    state["gws"].sort(key=lambda g: g["gw"])
    with open(STATE, "w") as fh:
        json.dump(state, fh, indent=1)
    return state


def slim(p):
    return {"id": p["id"], "name": p["name"], "team": p["team"], "pos": p["pos"], "proj": p["proj"], "own": p["own"], "price": p["price"]}


# ================================================================ html
def signup_form():
    if not SIGNUP_URL:
        return ""
    return f"""<section class="panel rv mail" id="email"><div><h2>Picks before every deadline</h2><p class="muted">One free email a gameweek: captains, differentials and price changes. Unsubscribe any time.</p></div>
<form action="{esc(SIGNUP_URL)}" method="post" target="_blank" rel="noopener"><input type="email" name="email" placeholder="you@example.com" aria-label="Email address" autocomplete="email" required><input type="hidden" name="embed" value="1"><button class="btn hot" type="submit">Send me the picks</button></form>
<p class="muted">Check your inbox afterwards to confirm. We use your address only for this email. See our <a href="/privacy/">privacy page</a>.</p></section>
"""


def esc(s):
    return html.escape(str(s), quote=True)


NAV = [
    ("/", "This week"),
    ("Picks", [
        ("/captains/", "Captains", "Top 25 ranked for this gameweek"),
        ("/players/", "Projections", "Expected points for every player"),
        ("/fixtures/", "Fixtures", "The next six gameweeks, rated"),
        ("/squad-builder/", "Squad Builder", "Build your 15 on a 3D pitch"),
        ("/gameweek-preview/", "Gameweek preview", "Captains, fixtures and differentials"),
    ]),
    ("Tools", [
        ("/transfer-planner/", "Transfer planner", "Your best moves, hits included"),
        ("/chip-planner/", "Chip planner", "When to Bench Boost, Free Hit, Triple Captain"),
        ("/price-changes/", "Price changes", "Who rises and falls tonight"),
        ("/minutes/", "Minutes and rotation", "Who's nailed and who's a risk"),
        ("/match-predictions/", "Match predictions", "Win and clean sheet chances"),
        ("/model-accuracy/", "Model accuracy", "How our numbers have done"),
    ]),
    ("Games", [
        ("/games/", "All games", "Your scores and streaks in one place"),
        ("/penalties/", "Daily shootout", "Five penalties, same keeper for everyone"),
        ("/captain-clash/", "Captain Clash", "Call three head-to-heads"),
        ("/guess/", "Guess the Player", "Daily mystery player puzzle"),
    ]),
    ("/fantasy-sites/", "Fantasy sites"),
]
NAV_FLAT = [(h, l) for h, l in NAV if isinstance(l, str)] + [(h, l) for _, g in NAV if isinstance(g, list) for h, l, _d in g]

ICONS = {
    "football": '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7.6l4.2 3-1.6 4.9H9.4l-1.6-4.9z"/><path d="M12 7.6V2.6M16.2 10.6l4.7-1.4M14.6 15.5l2.9 4M9.4 15.5l-2.9 4M7.8 10.6L3.1 9.2"/></svg>',
    "rugby": '<svg viewBox="0 0 24 24" aria-hidden="true"><ellipse cx="12" cy="12" rx="10" ry="5.6" transform="rotate(-38 12 12)"/><path d="M8.3 15.7l7.4-7.4M10 12.2l1.8 1.8M11.8 10.4l1.8 1.8"/></svg>',
    "f1": '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 21.5V2.5"/><path d="M5 3.5h14.5v10H5"/><path class="fill" d="M5 3.5h3.6v3.33H5zM12.3 3.5h3.6v3.33h-3.6zM8.6 6.83h3.6v3.33H8.6zM15.9 6.83h3.6v3.33h-3.6zM5 10.17h3.6v3.33H5zM12.3 10.17h3.6v3.33h-3.6z"/></svg>',
}
SPORTS = [
    ("football", "/", "Football", "FPL · live", True),
    ("rugby", "/six-nations/", "Six Nations", "from Feb", False),
    ("f1", "/f1/", "F1", "from Mar", False),
]


def sport_bar(path):
    cur = "rugby" if path.startswith("/six-nations/") else "f1" if path.startswith("/f1/") else "football"
    pills = "".join(
        f'<a class="sp{" on" if key == cur else ""}{" sp-soon" if not live and key != cur else ""}" href="{href}"{" aria-current=\"true\"" if key == cur else ""}>{ICONS[key]}<span>{label}</span><small class="{"live" if live else ""}">{note}</small></a>'
        for key, href, label, note, live in SPORTS
    )
    return f'<div class="sports"><div class="shell sports-in" role="navigation" aria-label="Sport">{pills}</div></div>'


# ================================================================ sharing
OG = {}  # page path -> its own preview picture (address); other pages use the plain one for their sport
# pages with a share button under the heading, and the message it sends
SHARE_TEXT = {
    "/captains/": "Who gets your armband this week? These are the top 25 captain picks:",
    "/players/": "Projected FPL points for every player this gameweek:",
    "/fixtures/": "Which teams have the best FPL fixtures coming up:",
    "/gameweek-preview/": "FPL gameweek preview, with captains, fixtures and differentials:",
    "/transfer-planner/": "This works out your best FPL transfers, hits included:",
    "/chip-planner/": "When to play your FPL chips:",
    "/price-changes/": "FPL players who could rise or fall in price tonight:",
    "/minutes/": "FPL rotation risks. Anyone in your team on here?",
    "/match-predictions/": "Win and clean sheet chances for every match this gameweek:",
}


def share_button(text, cls="chip"):
    return f'<button class="{cls} share-b" type="button" data-link-share="{esc(text)}">Share</button>'


def build_og(players, pool, teams, clashes, gw):
    """Draw a preview picture for each page and challenge link. Without Pillow the site still builds."""
    try:
        import og_images as og
    except ImportError as e:
        print("og images skipped:", e)
        return
    folder = os.path.join(OUT, "static", "og", "p")
    os.makedirs(folder, exist_ok=True)

    def save(path, im):
        buf = io.BytesIO()
        im.save(buf, "JPEG", quality=80, optimize=True)
        name = (path.strip("/").replace("/", "_") or "home") + ".jpg"
        with open(os.path.join(folder, name), "wb") as fh:
            fh.write(buf.getvalue())
        OG[path] = f"{SITE_URL}/static/og/p/{name}?v={_h.md5(buf.getvalue()).hexdigest()[:8]}"

    kits = {t["short_name"]: kit_for(t["short_name"]) for t in teams.values()}
    for p in players:
        if p.get("slug"):
            save(f"/players/{p['slug']}/", og.player(p, kits[p["team"]], gw))
    cap = og.captains(pool, kits, gw)
    save("/captains/", cap)
    save("/gameweek-preview/", cap)
    g = f"FPL · Gameweek {gw}"
    for path, *a in [
        ("/", g, "Captains, picks", "and differentials", "Projected points for every player, planning tools and daily games"),
        ("/players/", g, "Every player,", "projected", "Sort by points, price, form and ownership"),
        ("/fixtures/", g, "Who has the", "easiest run?", "The next six gameweeks, rated for every team"),
        ("/transfer-planner/", g, "Your best", "transfers", "Pick your squad and see the moves worth making, hits included"),
        ("/chip-planner/", g, "When to play", "your chips", "Bench Boost, Free Hit and Triple Captain"),
        ("/price-changes/", "FPL · Tonight", "Who rises,", "who falls", "Predicted FPL price changes"),
        ("/minutes/", g, "Nailed or", "rotation risk?", "The chance each player starts"),
        ("/match-predictions/", g, "Match", "predictions", "Win and clean sheet chances for every game"),
        ("/model-accuracy/", "Checked against real points", "How good are", "our numbers?", "Two seasons of projections, marked"),
        ("/squad-builder/", "Free tool", "Build your", "best 15", "£100m, three per club, on a 3D pitch"),
        ("/squad/", "FPL Squad Builder", "Rate my", "squad", "See my 15, then build one that beats it", "Open my squad"),
        ("/guess/", "New every day", "Guess", "the player", "One mystery Premier League player, six guesses", "Play free"),
        ("/penalties/", "New every day", "Daily", "shootout", "Five penalties, same keeper for everyone", "Play free"),
        ("/games/", "No sign-up", "Free football,", "rugby and F1 games", "Play on your phone in a minute", "Play free"),
    ]:
        save(path, og.title(*a))
    for c in clashes["gws"]:
        if c["gw"] == gw:
            save("/captain-clash/", og.clash(c["pairs"], kits, gw))
        for code in clash_codes(c):
            save(f"/captain-clash/c/{c['gw']}-{code}/", og.clash(c["pairs"], kits, c["gw"], code))
    for n in range(6):
        save(f"/penalties/c/{n}/", og.score("Daily penalty shootout", f"{n}/5", "Beat that" if n else "Surely you can beat that", "Take your five"))
    for n in range(1, 7):
        save(f"/guess/c/{n}/", og.score("Guess the player", f"{n}/6", "Can you get it quicker?" if n > 1 else "First guess. Match that?", "Play free"))
    save("/guess/c/x/", og.score("Guess the player", "X/6", "It beat me. Can you get it?", "Play free", og.ORANGE))


def clash_codes(c):
    return ["".join(x) for x in itertools.product("ab", repeat=len(c["pairs"]))] if c["pairs"] else []


def build_challenges(clashes):
    """Landing pages for challenge links. Chat apps read the title and picture here; people go straight on to the game.
    Not in the sitemap, and no og:url, so apps keep the part of the address after the question mark."""
    def stub(path, dest, title, desc):
        img = OG.get(path) or f"{SITE_URL}/static/og/football.jpg?v={ASSET_V}"
        full = os.path.join(OUT, path.strip("/"))
        os.makedirs(full, exist_ok=True)
        with open(os.path.join(full, "index.html"), "w") as fh:
            fh.write(f"""<!DOCTYPE html>
<html lang="en-GB"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title><meta name="robots" content="noindex"><meta name="description" content="{esc(desc)}">
<meta property="og:title" content="{esc(title)}"><meta property="og:description" content="{esc(desc)}"><meta property="og:site_name" content="{SITE_NAME}">
<meta property="og:type" content="website"><meta property="og:image" content="{img}"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:image" content="{img}">
<script>(function(){{var d={json.dumps(dest)},q=location.search.slice(1);location.replace(d+(q?(d.indexOf('?')<0?'?':'&')+q:''))}})()</script></head>
<body style="font-family:sans-serif;padding:2rem"><a href="{esc(dest)}">{esc(title)}</a></body></html>""")

    for c in clashes["gws"]:
        for code in clash_codes(c):
            names = ", ".join(pr[s]["name"] for pr, s in zip(c["pairs"], code))
            stub(f"/captain-clash/c/{c['gw']}-{code}/", f"/captain-clash/?vs={c['gw']}-{code}", f"Beat my Gameweek {c['gw']} calls", f"I've gone {names}. Make your three calls and see who's right. Free, no sign-up.")
    for n in range(6):
        stub(f"/penalties/c/{n}/", f"/penalties/?beat={n}", f"I scored {n}/5. Beat that", "Five penalties, the same keeper for everyone today. Free, no sign-up.")
    for n in range(1, 7):
        stub(f"/guess/c/{n}/", f"/guess/?beat={n}", f"I got the mystery player in {n}. Can you?", "A new Premier League player every day, six guesses. Free, no sign-up.")
    stub("/guess/c/x/", "/guess/?beat=x", "The mystery player beat me. Can you get it?", "A new Premier League player every day, six guesses. Free, no sign-up.")
    stub("/squad/", "/squad-builder/", "Rate my FPL squad", "See my 15 on the pitch, then build one that beats it. Free, no sign-up.")


def page(path, title, desc, body, bodyclass=""):
    def nav_item(item):
        a, b = item
        if isinstance(b, str):
            return f'<a href="{a}"{" aria-current=\"page\"" if a == path else ""}>{esc(b)}</a>'
        cur = any(h == path for h, _l, _d in b)
        links = "".join(f'<a href="{h}"{" aria-current=\"page\"" if h == path else ""}><b>{esc(l)}</b><small>{esc(d)}</small></a>' for h, l, d in b)
        return (f'<div class="dd{" cur" if cur else ""}{" dd-games" if a == "Games" else ""}"><button class="dd-b" type="button" aria-expanded="false">{esc(a)}<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></button>'
                f'<div class="dd-m">{links}</div></div>')
    nav = "".join(nav_item(i) for i in NAV)
    ga = ""
    if GA_ID:
        ga = f"""<script>
window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}
gtag('consent','default',{{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'}});
if(localStorage.getItem('ffg_consent')==='yes'){{gtag('consent','update',{{analytics_storage:'granted'}});}}
gtag('js',new Date());gtag('config','{GA_ID}');
var ffgE=0;function ffgErr(m){{if(ffgE++<5)gtag('event','js_error',{{description:String(m).slice(0,150),page_path:location.pathname}});}}
addEventListener('error',function(e){{if(e.message)ffgErr(e.message+' @'+String(e.filename||'').split('/').pop()+':'+e.lineno);}});
addEventListener('unhandledrejection',function(e){{ffgErr('promise: '+(e.reason&&e.reason.message||e.reason));}});
</script>
<script async src="https://www.googletagmanager.com/gtag/js?id={GA_ID}"></script>"""
    gsc = f'<meta name="google-site-verification" content="{esc(GSC_TOKEN)}">' if GSC_TOKEN else ""
    canonical = SITE_URL + path
    m = re.search(r'id="stage" data-scene="(\w+)"', body)
    poster = f' data-poster="{m.group(1)}"' if m else ""
    sport = "rugby" if path.startswith("/six-nations/") else "f1" if path.startswith("/f1/") else "football"
    og = OG.get(path) or f"{SITE_URL}/static/og/{sport}.jpg?v={ASSET_V}"
    if path in SHARE_TEXT:
        # the share button sits beside the "Updated" stamp in the heading
        body, n = re.subn(r'(<span class="stamp">[^<]*</span>)', lambda m: m.group(1) + share_button(SHARE_TEXT[path]), body, count=1)
        if not n:
            body, n = re.subn(r'(<p class="lede">.*?</p>)', lambda m: m.group(1) + share_button(SHARE_TEXT[path]), body, count=1, flags=re.S)
        if not n:
            print("no place for a share button on", path)
    robots = '<meta name="robots" content="noindex">\n' if path == "/404.html" else ""
    if path == "/":
        site_ld = {"@context": "https://schema.org", "@graph": [
            {"@type": "WebSite", "@id": SITE_URL + "/#website", "name": SITE_NAME, "alternateName": "FFG", "url": SITE_URL + "/", "inLanguage": "en-GB"},
            {"@type": "Organization", "@id": SITE_URL + "/#org", "name": SITE_NAME, "url": SITE_URL + "/", "logo": SITE_URL + "/static/icon-512.png"}]}
        robots += f'<script type="application/ld+json">{json.dumps(site_ld)}</script>\n'
        robots += "<meta name='impact-site-verification' value='d37c8a48-3b3e-493d-99b8-de27b56568db'>\n"
    return f"""<!DOCTYPE html>
<html lang="en-GB"{poster}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{esc(title)}</title>
<meta name="description" content="{esc(desc)}">
<link rel="canonical" href="{canonical}">
<meta property="og:title" content="{esc(title)}">
<meta property="og:description" content="{esc(desc)}">
<meta property="og:url" content="{canonical}">
<meta property="og:site_name" content="{SITE_NAME}">
<meta property="og:type" content="website">
<meta property="og:image" content="{og}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{esc(title)}">
<meta property="og:locale" content="en_GB">
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="{esc(title)}">
<meta name="twitter:description" content="{esc(desc)}">
<meta name="twitter:image" content="{og}">
{robots}<meta name="theme-color" content="#f4f7ef">
<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/static/apple-touch-icon.png">
<link rel="manifest" href="/static/site.webmanifest">
<script type="importmap">{{"imports":{{"three":"https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js","three/addons/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/","three/examples/jsm/":"https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/","postprocessing":"https://cdn.jsdelivr.net/npm/postprocessing@6.37.2/build/index.js","n8ao":"https://cdn.jsdelivr.net/npm/n8ao@1.10.1/dist/N8AO.js"}}}}</script>
<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>{'<link rel="modulepreload" href="https://cdn.jsdelivr.net/npm/three@0.170.0/build/three.module.min.js" crossorigin>' if ('id="stage"' in body or 'id="vis"' in body) else ''}
<link rel="preload" href="/static/fonts/archivo.woff2" as="font" type="font/woff2" crossorigin><link rel="preload" href="/static/fonts/schibsted.woff2" as="font" type="font/woff2" crossorigin>
<script>(function(d){{d.classList.add('js');try{{var q=new URLSearchParams(location.search).get('tod'),n=new Date(),r=Math.PI/180,y=(Date.UTC(n.getUTCFullYear(),n.getUTCMonth(),n.getUTCDate())-Date.UTC(n.getUTCFullYear(),0,0))/864e5,dc=-23.44*r*Math.cos(2*Math.PI/365*(y+10)),h=(n.getUTCHours()+n.getUTCMinutes()/60-.1-12)*15*r,la=52.5*r,e=Math.asin(Math.sin(la)*Math.sin(dc)+Math.cos(la)*Math.cos(dc)*Math.cos(h))/r;var t=q||(e<-4?'night':e<10?'dusk':'day');d.classList.add('tod-'+t);var ps=d.getAttribute('data-poster');if(ps){{var l=document.createElement('link');l.rel='preload';l.as='image';l.fetchPriority='high';l.href='/static/posters/'+ps+'-'+(t==='night'?'night':'day')+(innerWidth<=900?'-m':'')+'.webp';document.head.appendChild(l)}}}}catch(x){{}}}})(document.documentElement)</script>
<link rel="stylesheet" href="/static/style.css?v={ASSET_V}">
{gsc}
{ga}
</head>
<body class="{bodyclass}{" calm" if path in ("/fantasy-sites/", "/safer-gambling/") else ""}">
<header class="top">
  <div class="shell top-in">
    <a class="logo" href="/"><span class="logo-mark">FFG</span><span class="logo-word">Fantasy<b>Form</b>Guide</span></a>
    <button class="burger" aria-expanded="false" aria-controls="nav"><span></span><span></span><span></span><em>Menu</em></button>
    <nav id="nav">{nav}</nav>
  </div>
</header>
{sport_bar(path)}
<main class="shell">
{body}
</main>
<footer class="foot">
  <div class="shell foot-in">
    <div>
      <p class="logo-word big">Fantasy<b>Form</b>Guide</p>
      <p>Data-led fantasy sports picks, starting with Fantasy Premier League. Projections come from our own model using public data. They are estimates, not promises.</p>
      <p class="fine">Not affiliated with the Premier League, Fantasy Premier League, Six Nations Rugby or Formula 1. Team, driver and player names are used for information only.</p>
      <p class="fine">18+ only for any paid game. Some links to paid fantasy sites may earn us a commission. <a href="/safer-gambling/">Play safe</a>.</p>
    </div>
    <div class="foot-links">
      <a href="/gameweek-preview/">Gameweek preview</a><a href="/transfer-planner/">Transfer planner</a><a href="/chip-planner/">Chip planner</a><a href="/price-changes/">Price changes</a><a href="/minutes/">Minutes and rotation</a><a href="/match-predictions/">Match predictions</a><a href="/model-accuracy/">Model accuracy</a><a href="/about/">About and method</a><a href="/contact/">Contact</a><a href="/privacy/">Privacy and cookies</a><a href="/safer-gambling/">Safer gambling</a>
    </div>
  </div>
</footer>
<div id="consent" class="consent" hidden>
  <p>Analytics cookies help us see which pages people use. No ads, no selling data. <a href="/privacy/">Details</a></p>
  <div><button data-consent="no" class="chip">No thanks</button><button data-consent="yes" class="chip on">Accept</button></div>
</div>
<canvas id="fx" aria-hidden="true"></canvas>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/gsap.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/ScrollTrigger.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/SplitText.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/lenis@1.3.4/dist/lenis.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/Flip.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/ScrambleTextPlugin.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/CustomEase.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/CustomWiggle.min.js" defer></script>
<script src="https://cdn.jsdelivr.net/npm/gsap@3.13.0/dist/Physics2DPlugin.min.js" defer></script>
<script src="/static/app.js?v={ASSET_V}" defer></script>
<script src="/static/motion.js?v={ASSET_V}" defer></script>
<script src="/static/play.js?v={ASSET_V}" defer></script>{'<script src="/static/tools.js?v=' + ASSET_V + '" defer></script>' if ('id="tpdata"' in body or 'id="mdata"' in body) else ''}
<script type="module" src="/static/stage.js?v={ASSET_V}"></script>
<script type="module" src="/static/scenes.js?v={ASSET_V}"></script>{'<script type="module" src="/static/games.js?v=' + ASSET_V + '"></script>' if 'data-game=' in body else ''}
</body>
</html>
"""


def price(c):
    return f"£{c / 10:.1f}m"


def fixture_label(fx_list, teams):
    if not fx_list:
        return "Blank"
    return ", ".join(f"{teams[o]['short_name']} ({'H' if h else 'A'})" for o, h in fx_list)


def vis_head(vis, data, kicker, title, lede, updated=None, extra=""):
    """Page heading with a 3D scene behind it (static/scenes.js picks the scene from data-vis)."""
    upd = f'<span class="stamp">Updated {esc(updated)}</span>' if updated else ""
    return f"""<section class="vhead vh-{vis}"><canvas id="vis" data-vis="{vis}" data-d='{esc(json.dumps(data, separators=(",", ":")))}' aria-hidden="true"></canvas>
<div class="vhead-l phead"><p class="kicker">{esc(kicker)}</p><h1>{title}</h1><p class="lede">{lede}</p>{upd}{extra}</div></section>"""


def page_head(kicker, title, lede, updated=None):
    upd = f'<span class="stamp">Updated {esc(updated)}</span>' if updated else ""
    return f"""<section class="phead"><p class="kicker">{esc(kicker)}</p><h1>{title}</h1><p class="lede">{lede}</p>{upd}</section>"""


def flip_clock(iso):
    blocks = "".join(f'<span class="flip-b"><b data-u="{u}">--</b><i>{lab}</i></span>' for u, lab in (("d", "days"), ("h", "hrs"), ("m", "mins"), ("s", "secs")))
    return f'<div class="flip" data-deadline="{iso}">{blocks}</div>'


def board(items, metric_key="proj", fmt=lambda v: f"{v:.1f}", label="pts", cls=""):
    if not items:
        return ""
    top = max(p[metric_key] for p in items) or 1
    rows = "".join(
        f"""<li style="--w:{max(6, p[metric_key] / top * 100):.0f}%"><span class="rk">{i + 1:02d}</span>
<span class="nm"><b>{f'<a href="/players/{p["slug"]}/">{esc(p["name"])}</a>' if p.get("slug") else esc(p['name'])}</b><small>{esc(p['team'])} · {p['pos']} · {price(p['price'])} · {esc(p['fx'])}</small></span>
<span class="bar"><span></span></span><span class="val">{fmt(p[metric_key])}<small>{label}</small></span></li>"""
        for i, p in enumerate(items)
    )
    return f'<ol class="board {cls}">{rows}</ol>'


# ================================================================ player pages + gameweek preview (search content)
import unicodedata as _ud


def slugify(s):
    s = _ud.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def shirt_svg(kit, label):
    """Small kit-coloured shirt badge (colours only, no club marks)."""
    stripe = kit.get("stripe")
    pat = (f'<defs><pattern id="st{abs(hash(label)) % 99999}" width="14" height="10" patternUnits="userSpaceOnUse"><rect width="7" height="10" fill="{kit["shirt"]}"/>'
           f'<rect x="7" width="7" height="10" fill="{stripe}"/></pattern></defs>') if stripe else ""
    body = f'url(#st{abs(hash(label)) % 99999})' if stripe else kit["shirt"]
    sleeve = kit.get("sleeve") or kit["shirt"]
    band = f'<rect x="22" y="38" width="56" height="10" fill="{kit["band"]}"/>' if kit.get("band") else ""
    fg = "#13243d" if sum(int(kit["shirt"][i:i + 2], 16) for i in (1, 3, 5)) > 480 else "#ffffff"
    return (f'<svg class="shirt" viewBox="0 0 100 100" aria-hidden="true">{pat}'
            f'<path d="M22 20 L8 34 L18 46 L24 41 Z" fill="{sleeve}"/><path d="M78 20 L92 34 L82 46 L76 41 Z" fill="{sleeve}"/>'
            f'<path d="M22 20 L38 13 Q50 21 62 13 L78 20 L78 92 L22 92 Z" fill="{body}"/>{band}'
            f'<path d="M22 20 L38 13 Q50 21 62 13 L78 20 L78 92 L22 92 Z" fill="none" stroke="rgba(11,26,18,.25)" stroke-width="2"/>'
            f'<text x="50" y="72" text-anchor="middle" font-family="Archivo, sans-serif" font-weight="900" font-size="22" fill="{fg}" '
            f'stroke="{kit["shirt"] if stripe else "none"}" stroke-width="{4 if stripe else 0}" paint-order="stroke">{label}</text></svg>')


BAND_NAME = {0: "Blank", 1: "Great", 2: "Good", 3: "Even", 4: "Tough", 5: "Brutal"}


def build_player_pages(write, page, players, pool, teams, future_gws, team_fx, gw, stamp):
    by_pos = {}
    for p in sorted(players, key=lambda p: -p["proj"]):
        by_pos.setdefault(p["pos"], []).append(p)
    pool_rank = {p["id"]: i + 1 for i, p in enumerate(pool)}
    p6_sorted = {pos: sorted(lst, key=lambda p: -p["proj6"]) for pos, lst in by_pos.items()}
    out = []
    for p in players:
        if not p.get("slug"):
            continue
        tm = teams[p["tid"]]
        kit = kit_for(p["team"])
        pos_list = by_pos[p["pos"]]
        rk = next(i for i, q in enumerate(pos_list) if q["id"] == p["id"]) + 1
        rk6 = next(i for i, q in enumerate(p6_sorted[p["pos"]]) if q["id"] == p["id"]) + 1
        n_pos = len(pos_list)
        fxs = team_fx.get(p["tid"], {})
        bands = [b for g in future_gws[:3] for (_, _, b) in fxs.get(g, [])] or [3]
        avg_band = sum(bands) / len(bands)
        diff = p["form"] - p["ppg"]
        # plain-English verdict from the numbers
        notes = []
        if p["chance"] is not None and p["chance"] < 100 and p["news"]:
            notes.append(f"Flagged: {esc(p['news'])} ({p['chance']}% chance of playing).")
        cap = pool_rank.get(p["id"])
        if cap and cap <= 5:
            notes.append(f"One of our top five captain options for Gameweek {gw}, ranked {cap} overall.")
        elif cap and cap <= 15:
            notes.append(f"Ranked {cap} overall for Gameweek {gw}, so a captain option in the right week.")
        if diff >= 1.5:
            notes.append(f"In form: averaging {p['form']:.1f} points lately against {p['ppg']:.1f} across the season.")
        elif diff <= -1.5 and p["mins"] >= 450:
            notes.append(f"Cooling off: {p['form']:.1f} points a game lately against {p['ppg']:.1f} across the season.")
        if avg_band <= 2.3:
            notes.append("The next three fixtures look kind on our ratings.")
        elif avg_band >= 3.7:
            notes.append("The next three fixtures look tough on our ratings.")
        if p["own"] < 5 and rk6 <= max(5, n_pos // 10):
            notes.append(f"Only {p['own']:.1f}% of managers own him, which makes him a genuine differential.")
        elif p["own"] >= 30:
            notes.append(f"Owned by {p['own']:.1f}% of managers, so not having him is the bigger risk if he hauls.")
        if p["rise"] > 0:
            notes.append("His price rose this gameweek.")
        elif p["rise"] < 0:
            notes.append("His price dropped this gameweek.")
        if p["chance"] is not None and p["chance"] <= 50:
            verdict, vcls = "Avoid for now", "cold"
        elif rk6 <= max(3, n_pos // 12):
            verdict, vcls = "Strong buy", "hot"
        elif rk6 <= max(8, n_pos // 5):
            verdict, vcls = "Worth a look", "warm"
        else:
            verdict, vcls = "Watchlist", "even"
        if not notes:
            notes.append("Nothing stands out either way this week: a squad player rather than a priority.")
        strip = "".join(
            "<div class='fx-gw'><span>GW{g}</span>{cells}<b>{pts:.1f}</b></div>".format(
                g=g, pts=p["gwp"][k],
                cells="".join(f"<i class='fd f{b}'>{esc(o)} {'H' if h else 'a'}</i>" for o, h, b in fxs.get(g, [])) or "<i class='fd f0'>Blank</i>")
            for k, g in enumerate(future_gws))
        sim = sorted([q for q in pos_list if q["id"] != p["id"] and q.get("slug") and q["mins"] > 0], key=lambda q: (abs(q["price"] - p["price"]), -q["proj"]))[:4]
        sim.sort(key=lambda q: -q["proj"])
        mates = [q for q in sorted(players, key=lambda q: -q["proj"]) if q["tid"] == p["tid"] and q["id"] != p["id"] and q.get("slug")][:3]
        link = lambda q: f'<li><a href="/players/{q["slug"]}/"><b>{esc(q["name"])}</b><small>{esc(q["team"])} · {q["pos"]} · {price(q["price"])}</small><span>{q["proj"]:.1f}</span></a></li>'
        mm = MINS.get(p["id"])
        startc = None
        if mm is not None:
            av = (p["chance"] if p["chance"] is not None else (0 if p["status"] in ("i", "s", "u", "n") else 100)) / 100
            startc = mm["start"] * av
            if startc >= .85:
                notes.append(f"Nailed on: our minutes model gives him a {startc * 100:.0f}% chance of starting.")
            elif startc < .6 and p["own"] >= 3:
                notes.append(f"Rotation risk: only a {startc * 100:.0f}% chance of starting by our minutes model.")
        if p["pcl"] >= 4:
            notes.append("FPL's own projection says his price is likely to rise tonight.")
        elif p["pcl"] <= -4:
            notes.append("FPL's own projection says his price is likely to fall tonight.")
        if len(notes) > 1 and notes[0].startswith("Nothing stands out"):
            notes.pop(0)
        hh = p.get("hist") or []
        season = ""
        if hh:
            hm = max([r[1] for r in hh] + [6])
            hb = "".join(f'<div class="sh-b{" st" if r[3] else " sub" if r[2] > 0 else " dnp"}" title="GW{r[0]}: {r[1]} pts, {r[2]} mins"><span style="--h:{max(2, max(0, r[1]) / hm * 100):.0f}%"></span><i>{r[0]}</i></div>' for r in hh)
            starts = sum(r[3] for r in hh)
            season = f"""<section class="panel rv sh"><div class="panel-h"><h2>Season so far</h2><span class="muted">{starts} starts · {sum(r[1] for r in hh)} pts</span></div><div class="sh-bars">{hb}</div>
<p class="sh-key"><span class="st"></span> started <span class="sub"></span> off the bench <span class="dnp"></span> didn't play</p></section>"""
        tiles = "".join(f'<div class="ptile"><b>{v}</b><span>{k}</span></div>' for k, v in [
            (f"Projected GW{gw}", f"{p['proj']:.1f}"), ("Next 6 GWs", f"{p['proj6']:.1f}"), ("Price", price(p["price"])),
            ("Owned", f"{p['own']:.1f}%"), ("Form", f"{p['form']:.1f}"), ("Points", p["pts"]), ("Minutes", p["mins"]),
            ("Goals", p["goals"]), ("Assists", p["assists"]), ("xGI per 90", f"{p['xgi90']:.2f}")]
            + ([("Chance he starts", f"{startc * 100:.0f}%")] if startc is not None else []))
        crumbs = json.dumps({"@context": "https://schema.org", "@type": "BreadcrumbList", "itemListElement": [
            {"@type": "ListItem", "position": 1, "name": "Projections", "item": f"{SITE_URL}/players/"},
            {"@type": "ListItem", "position": 2, "name": p["full"], "item": f"{SITE_URL}/players/{p['slug']}/"}]})
        vd = {"k": kit, "n": p["name"], "t": p["team"], "p": p["pos"], "v": p["proj"], "c": p["price"], "gw": gw}
        mx = max(p["gwp"] + [1])
        bars = "".join(f'<div class="pch-b"><b>{v:.1f}</b><span style="--h:{max(3, v / mx * 100):.0f}%;--d:{k * .08:.2f}s" class="f{(fxs.get(g) or [(0, 0, 0)])[0][2]}"></span><i>GW{g}</i></div>' for k, (g, v) in enumerate(zip(future_gws, p["gwp"])))
        me = {"i": p["id"], "team": p["team"], "pos": p["pos"], "price": p["price"], "name": p["name"], "cap": (cap - 1) if cap and cap <= 25 else 99, "gw": gw}
        body = f"""
<section class="vhead vh-player"><canvas id="vis" data-vis="player" data-d='{esc(json.dumps(vd, separators=(",", ":")))}' aria-hidden="true"></canvas>
  <div class="vhead-l phead">
    <p class="kicker"><a href="/players/">Projections</a> · {esc(tm['name'])} · {POS_LONG[p['pos']][:-1]}</p>
    <h1>{esc(p['full'])}</h1>
    <p class="lede">{esc(p['name'])} costs {price(p['price'])} in Fantasy Premier League and is owned by {p['own']:.1f}% of managers. Our model projects {p['proj']:.1f} points for Gameweek {gw}, ranked {rk} of {n_pos} {POS_LONG[p['pos']].lower()}.</p>
    <span class="verdict {vcls}">{verdict}</span>
    <div class="pl-act" data-me='{esc(json.dumps(me, separators=(",", ":")))}'><button class="btn hot" type="button" data-pl="add">Add to my squad</button><button class="btn ghost" type="button" data-pl="cap">Make him my captain</button>{share_button(f"{p['name']}: {p['proj']:.1f} projected points for Gameweek {gw}. In or out?", "btn ghost")}</div>
  </div>
</section>
<section class="ptiles">{tiles}</section>
<section class="panel rv pch"><div class="panel-h"><h2>Projected points, next six</h2><span class="pch-tot">{p['proj6']:.1f}<small>total</small></span></div><div class="pch-bars">{bars}</div><p class="pch-key">Bar colour shows how hard the fixture is: green easy, orange tough.</p></section>
{season}
<section class="panel"><div class="panel-h"><h2>Fixtures and projected points</h2></div><div class="fx-strip">{strip}</div>
<p class="muted">Fixture colours come from our attack and defence ratings. Points are model projections, not promises.</p></section>
<section class="panel"><h2>Our read</h2><ul class="list">{''.join(f'<li>{n}</li>' for n in notes)}</ul>
<span class="stamp">Updated {esc(stamp)}</span></section>
<section class="split">
  <div class="panel"><h2>{POS_LONG[p['pos']]} at a similar price</h2><ul class="plinks">{''.join(link(q) for q in sim) or '<li class="muted">None close in price.</li>'}</ul></div>
  <div class="panel"><h2>{esc(tm['name'])} teammates</h2><ul class="plinks">{''.join(link(q) for q in mates)}</ul></div>
</section>
<div class="cta-row"><a class="btn hot" href="/captain-clash/">Play Captain Clash</a><a class="btn ghost" href="/captains/">Captain rankings</a><a class="btn ghost" href="/fixtures/">Fixture planner</a></div>
<script type="application/ld+json">{crumbs}</script>"""
        title = f"{p['full']} FPL: Price, Form, Fixtures and GW{gw} Projection | {SITE_NAME}"
        desc = f"{p['name']} ({tm['name']}, {p['pos']}, {price(p['price'])}): projected {p['proj']:.1f} FPL points in Gameweek {gw}, {p['proj6']:.1f} over six. Form, fixtures and our verdict."
        write(f"/players/{p['slug']}/", page(f"/players/{p['slug']}/", title, desc, body, "pl-page"))
        out.append(p["slug"])
    return out


def build_preview(write, page, players, pool, teams, fixtures_gw, team_fx, gw, deadline_txt, match, stamp):
    """A short written preview, generated from the same numbers, refreshed every build."""
    import random
    rnd = random.Random(gw)
    pick = lambda opts: rnd.choice(opts)
    link = lambda p: f'<a href="/players/{p["slug"]}/">{esc(p["name"])}</a>' if p.get("slug") else esc(p["name"])
    caps = pool[:3]
    team_scores = []
    for tid, t in teams.items():
        fl = team_fx.get(tid, {}).get(gw, [])
        if fl:
            team_scores.append((min(b for _, _, b in fl), len(fl), t["name"], ", ".join(f"{o} ({'H' if h else 'A'})" for o, h, _ in fl)))
    team_scores.sort()
    good = [x for x in team_scores if x[0] <= 2][:4]
    bad = [x for x in team_scores[::-1] if x[0] >= 4][:3]
    diffs = [p for p in pool if p["own"] < 5][:3]
    hot = sorted([p for p in pool if p["mins"] >= 600], key=lambda p: -(p["form"] - p["ppg"]))[:3]
    flagged = sorted([p for p in players if p["news"] and p["chance"] is not None and p["chance"] < 75 and p["own"] >= 5], key=lambda p: -p["own"])[:5]
    dgw = [t["name"] for tid, t in teams.items() if len(team_fx.get(tid, {}).get(gw, [])) > 1]
    blank = [t["name"] for tid, t in teams.items() if not team_fx.get(tid, {}).get(gw)]
    c1, c2, c3 = (caps + [None, None, None])[:3]
    intro = pick([
        f"Gameweek {gw} has {len(fixtures_gw)} matches and the deadline is {deadline_txt}.",
        f"The Gameweek {gw} deadline is {deadline_txt}, with {len(fixtures_gw)} matches to plan around.",
    ])
    if match:
        intro += " " + pick([f"The pick of the fixtures on paper is {esc(match['label'])} ({esc(match['when'])}).",
                             f"{esc(match['label'])} ({esc(match['when'])}) is the game everyone will be watching."])
    if dgw:
        intro += f" Doubles: {esc(', '.join(dgw))}."
    if blank:
        intro += f" Blanks: {esc(', '.join(blank))}."
    cap_txt = ""
    if c1:
        cap_txt = (f"<p>{link(c1)} leads our captain model on {c1['proj']:.1f} projected points ({esc(c1['fx'])}). "
                   + pick([f"He is averaging {c1['xgi90']:.2f} expected goal involvements per 90.", f"His form reads {c1['form']:.1f} against a season average of {c1['ppg']:.1f}."]) + "</p>")
    if c2 and c3:
        cap_txt += f"<p>Next come {link(c2)} ({c2['proj']:.1f}, {esc(c2['fx'])}) and {link(c3)} ({c3['proj']:.1f}, {esc(c3['fx'])}). The full order is on the <a href=\"/captains/\">captain rankings</a>.</p>"
    li = lambda rows: "".join(f"<li>{r}</li>" for r in rows)
    def diff_line(p):
        return f"{link(p)} ({esc(p['team'])}, {price(p['price'])}): {p['proj']:.1f} projected, {p['own']:.1f}% owned"

    def form_line(p):
        return f"{link(p)}: {p['form']:.1f} a game lately against {p['ppg']:.1f} this season"

    def news_line(p):
        return f"{link(p)} ({p['own']:.1f}% owned): {esc(p['news'])}"

    capcards = "".join(f'<div class="sc-cap"><span>{i + 1:02d}</span><b>{link(p)}</b><i>{esc(p["team"])} · {esc(p["fx"])}</i><strong data-count="{p["proj"]:.1f}">{p["proj"]:.1f}</strong></div>' for i, p in enumerate(caps))
    chips = lambda rows: "".join(f'<li><span class="fd f{b}">{BAND_NAME[b]}</span><b>{esc(n)}</b> play {esc(f)}</li>' for b, _, n, f in rows)
    chapters = [
        ("The week ahead", f"<p>{intro}</p>"),
        ("Captaincy", f'<div class="sc-caps">{capcards}</div>{cap_txt}'),
        ("Fixtures to target", f'<ul class="list sc-fx">{chips(good) or "<li>No standout fixtures this week.</li>"}</ul>'),
        ("Fixtures to avoid", f'<ul class="list sc-fx">{chips(bad) or "<li>Nothing brutal this week.</li>"}</ul>'),
        ("Differentials", f'<ul class="list">{li(diff_line(p) for p in diffs)}</ul>'),
        ("Hot form", f'<ul class="list">{li(form_line(p) for p in hot)}</ul>'),
        ("Injury watch", f'<ul class="list">{li(news_line(p) for p in flagged) or "<li>No big-name doubts right now.</li>"}</ul>'),
    ]
    rail = "".join(f'<li><a href="#ch{i + 1}"><span>{i + 1:02d}</span>{esc(t)}</a></li>' for i, (t, _) in enumerate(chapters))
    secs = "".join(f'<section class="ch" id="ch{i + 1}" data-n="{i + 1:02d}"><p class="ch-k">Chapter {i + 1:02d}</p><h2>{esc(t)}</h2>{h}</section>' for i, (t, h) in enumerate(chapters))
    body = page_head(f"FPL · Gameweek {gw}", f"Gameweek {gw} preview",
                     f"Captains, fixtures to target, differentials and injury news for FPL Gameweek {gw}, written from our model's numbers.", stamp) + f"""
<div class="scrolly">
<aside class="sc-rail" aria-label="Chapters"><b class="sc-num">01</b><span class="sc-prog"><i></i></span><ol>{rail}</ol></aside>
<article class="prose sc-body">{secs}
<p class="muted">Every number here comes from our projection model using public FPL data. They are estimates, not promises. Updated several times a day.</p>
</article>
</div>
<div class="cta-row"><a class="btn hot" href="/squad-builder/">Build your squad</a><a class="btn ghost" href="/captains/">Pick your captain</a><a class="btn ghost" href="/players/">All projections</a></div>"""
    write("/gameweek-preview/", page("/gameweek-preview/", f"FPL Gameweek {gw} Preview: Captains, Fixtures and Differentials | {SITE_NAME}",
                                     f"FPL Gameweek {gw} preview: who to captain, fixtures to target and avoid, differentials and injury news.", body))


# ================================================================ build
def build(cache=False):
    boot = fetch("bootstrap-static/", cache)
    fixtures = fetch("fixtures/", cache)
    sanity(boot, fixtures)
    teams = {t["id"]: t for t in boot["teams"]}
    events = boot["events"]
    nxt = next((e for e in events if e["is_next"]), None) or next(e for e in events if not e["finished"])
    gw = nxt["id"]
    att, dfn, avg, games = team_ratings(boot, fixtures)
    DONE_FX.update(x["id"] for x in fixtures if x.get("finished") or x.get("finished_provisional"))
    for note in load_models(teams):
        print("models:", note)
    if DC:
        # express the model's strengths as goals a game against an average side, which project_player expects
        md, ma = sum(DC["dfn"].values()) / len(DC["dfn"]), sum(DC["att"].values()) / len(DC["att"])
        att = {t: math.exp(DC["att"][t] + DC["home"] / 2 - md) for t in teams}
        dfn = {t: math.exp(ma + DC["home"] / 2 - DC["dfn"][t]) for t in teams}
        avg = sum(att.values()) / len(att)
    future_gws = [e["id"] for e in events if e["id"] >= gw][:6]
    fx_by_gw = {g: upcoming(fixtures, g) for g in future_gws}

    # machine-learning projections (tools/ml_points.py predict), blended with the formula; formula alone if missing or stale
    ml = {}
    ml_path = os.path.join(ROOT, "state", "ml_points.json")
    if os.path.exists(ml_path):
        with open(ml_path) as fh:
            ml = json.load(fh)
        if not ml.get("gws") or ml["gws"][0] != gw:
            print(f"ml_points.json is for GW {ml.get('gws', ['?'])[0]}, not {gw}: using the formula only")
            ml = {}
    blend = ml.get("blend_ml", 0.7)

    def proj_g(p, g):
        fl = fx_by_gw[g].get(p["team"], [])
        fp = project_player(p, fl, att, dfn, avg, games)
        mp = (ml.get("pred") or {}).get(str(p["id"]), {}).get(str(g)) if ml else None
        if mp is None or not fl:
            return fp
        chance = p["chance_of_playing_next_round"]
        if chance is None:
            chance = 0 if p["status"] in ("i", "s", "u", "n") else 100
        return blend * mp * chance / 100.0 + (1 - blend) * fp

    players = []
    for p in boot["elements"]:
        if p.get("removed") or not p.get("can_select", True):
            continue
        gwp = [proj_g(p, g) for g in future_gws]
        proj = gwp[0] if future_gws and future_gws[0] == gw else proj_g(p, gw)
        proj6 = sum(gwp)
        players.append({
            "id": p["id"], "name": p["web_name"], "team": teams[p["team"]]["short_name"], "tid": p["team"],
            "pos": POS[p["element_type"]], "price": p["now_cost"], "own": f(p["selected_by_percent"]),
            "form": f(p["form"]), "ppg": f(p["points_per_game"]), "pts": p["total_points"], "mins": p["minutes"],
            "goals": p["goals_scored"], "assists": p["assists"], "xgi90": f(p["expected_goal_involvements_per_90"]),
            "proj": round(proj, 2), "proj6": round(proj6, 1), "fx": fixture_label(fx_by_gw[gw].get(p["team"], []), teams),
            "news": p.get("news") or "", "chance": p["chance_of_playing_next_round"], "rise": p.get("cost_change_event", 0),
            "full": f'{p["first_name"]} {p["second_name"]}'.strip(),
            "gwp": [round(x, 1) for x in gwp], "status": p["status"],
            "pcp": float(p.get("price_change_percent") or 0), "pcl": ((p.get("price_change_projections") or [{}])[0]).get("likelihood", 0),
            "hist": hist_rows(p["id"]),
        })
    # pages for every player who has played or is owned
    seen_slugs = set()
    for pl in sorted(players, key=lambda q: -q["own"]):
        if pl["mins"] > 0 or pl["own"] >= .5:
            sl = slugify(pl["full"]) or str(pl["id"])
            if sl in seen_slugs:
                sl = f"{sl}-{pl['team'].lower()}"
            seen_slugs.add(sl)
            pl["slug"] = sl
    team_fx = {}
    for tid in teams:
        for g in future_gws:
            for opp, home in fx_by_gw[g].get(tid, []):
                sc = fixture_lambda(tid, opp, home, att, dfn, avg) - fixture_lambda(opp, tid, not home, att, dfn, avg)
                band = 1 if sc > 0.8 else 2 if sc > 0.25 else 3 if sc > -0.25 else 4 if sc > -0.8 else 5
                team_fx.setdefault(tid, {}).setdefault(g, []).append((teams[opp]["short_name"], home, band))
    pool = sorted([p for p in players if p["mins"] >= MIN_MINUTES and p["proj"] > 0], key=lambda p: -p["proj"])
    deadline_uk = datetime.fromisoformat(nxt["deadline_time"].replace("Z", "+00:00")).astimezone(UK)
    deadline_txt = deadline_uk.strftime("%A %-d %B, %H:%M")
    stamp = datetime.now(timezone.utc).astimezone(UK).strftime("%-d %B %Y, %H:%M")

    clashes = update_clashes(events, players, pool, gw, nxt["deadline_time"], cache)

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    shutil.copytree(os.path.join(ROOT, "static"), os.path.join(OUT, "static"))
    pages = []
    OG.clear()
    build_og(players, pool, teams, clashes, gw)
    build_challenges(clashes)

    def write(path, content):
        full = os.path.join(OUT, "404.html") if path == "/404.html" else os.path.join(OUT, path.strip("/"), "index.html")
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w") as fh:
            fh.write(content)
        if path != "/404.html":
            pages.append(path)

    # ---- home
    hot = sorted([p for p in pool if p["mins"] >= 600 and p["form"] > 0], key=lambda p: -(p["form"] - p["ppg"]))[:4]
    cold = sorted([p for p in players if p["mins"] >= 600 and p["own"] >= 10], key=lambda p: (p["form"] - p["ppg"]))[:4]
    diffs = [p for p in pool if p["own"] < 5][:6]
    value = sorted([p for p in pool if p["proj"] >= 3], key=lambda p: -p["proj"] / (p["price"] / 10))[:5]
    for p in value:
        p["vpm"] = p["proj"] / (p["price"] / 10)
    by_pos = {k: [p for p in pool if p["pos"] == k][:3] for k in ("GK", "DEF", "MID", "FWD")}

    def form_tiles(items, kind):
        return "".join(
            f"""<div class="tile {kind}"><span class="tile-k">{'+' if kind == 'hot' else ''}{p['form'] - p['ppg']:.1f}</span>
<b>{esc(p['name'])}</b><small>{esc(p['team'])} · form {p['form']:.1f} vs {p['ppg']:.1f} avg</small></div>"""
            for p in items
        )

    def wild_cards(items):
        return "".join(
            f"""<article class="wc" tabindex="0"><div class="wc-in"><div class="wc-front"><span class="wc-own">{p['own']:.1f}%</span><span class="wc-lbl">owned</span>
<b>{esc(p['name'])}</b><small>{esc(p['team'])} · {p['pos']} · {price(p['price'])}</small><span class="wc-tap">tap to flip</span></div>
<div class="wc-back"><span class="wc-big">{p['proj']:.1f}</span><span class="wc-lbl">projected pts</span><small>{esc(p['fx'])}<br>xGI/90 {p['xgi90']:.2f} · form {p['form']:.1f}</small></div></div></article>"""
            for p in items
        )

    # easiest runs teaser
    runs = []
    for tid, t in teams.items():
        s = 0.0
        for g in future_gws:
            for opp, home in fx_by_gw[g].get(tid, []):
                s += fixture_lambda(tid, opp, home, att, dfn, avg) - fixture_lambda(opp, tid, not home, att, dfn, avg)
        runs.append((s, t["name"]))
    runs.sort(reverse=True)
    run_rows = "".join(f'<li><span>{esc(n)}</span><b>{s:+.1f}</b></li>' for s, n in runs[:5])

    cur = clashes["gws"][-1]
    clash_teaser = "".join(
        f'<div class="vs-mini"><b>{esc(pr["a"]["name"])}</b><i>vs</i><b>{esc(pr["b"]["name"])}</b></div>' for pr in cur["pairs"]
    )

    # headline fixture: league position plus the pull of the biggest clubs
    big = {"ARS": 7, "MCI": 7, "LIV": 7, "MUN": 6, "CHE": 6, "TOT": 5, "NEW": 4}
    quality = {tid: (21 - (t.get("position") or 10)) + big.get(t["short_name"], 0) for tid, t in teams.items()}
    gw_fx = [m for m in fixtures if m.get("event") == gw]
    # the hero match is the top captain's game, so the floating cards can sit on real players in it
    cap_fx = [m for m in gw_fx if pool and pool[0]["tid"] in (m["team_h"], m["team_a"])]
    match = match_card(cap_fx[:1] or gw_fx, teams, quality)
    hero_cards = []
    if match and cap_fx:
        side_of = {cap_fx[0]["team_h"]: 0, cap_fx[0]["team_a"]: 1}
        for p in [q for q in pool if q["tid"] in side_of][:3]:
            hero_cards.append({"n": p["name"], "t": p["team"], "p": p["pos"], "v": round(p["proj"], 1), "f": p["fx"], "side": side_of[p["tid"]],
                               "l": "CAPTAIN PICK" if p is pool[0] else "ONE TO WATCH"})
    if not hero_cards:
        hero_cards = [{"n": p["name"], "t": p["team"], "p": p["pos"], "v": round(p["proj"], 1), "f": p["fx"], "l": "CAPTAIN PICK"} for p in pool[:3]]
    stage_data = json.dumps(hero_cards)
    body = f"""
<section class="hero" data-scene="football">
  <canvas id="stage" data-scene="football" data-cards='{esc(stage_data)}' data-match='{esc(json.dumps(match))}' aria-hidden="true"></canvas><div class="poster" aria-hidden="true"></div>
  <div class="hero-l">
    <p class="kicker">FPL · Gameweek {gw}</p>
    <h1 class="mega">Gameweek {gw}<br><em>form guide</em></h1>
    <p class="lede">Who to captain, who to sign and who nobody else has spotted. Every number comes from expected goals, minutes and fixture strength, rebuilt several times a day.</p>
    <p class="dl-label">Deadline · {esc(deadline_txt)}</p>
    {flip_clock(nxt['deadline_time'])}
    <a class="cal-link" href="{CAL_WEBCAL}" data-gcal="{CAL_GOOGLE}">＋ Add every deadline to my calendar</a>
    <div class="cta-row"><a class="btn hot" href="/captains/">See the captain picks</a><a class="btn ghost" href="/games/">Play today's games</a></div>
  </div>
</section>

<a class="preview-cta rv" href="/gameweek-preview/"><b>Gameweek {gw} <em>preview</em>: captains, fixtures, differentials</b><span>Read it →</span></a>

<section class="split rv">
  <div class="panel tilt">
    <div class="panel-h"><h2>Captain board</h2><a href="/captains/">Top 25 →</a></div>
    {board(pool[:6], cls="big")}
    <span class="stamp">Updated {esc(stamp)}</span>
  </div>
  <div class="panel tilt">
    <div class="panel-h"><h2>Kindest fixture runs</h2><a href="/fixtures/">Planner →</a></div>
    <ol class="runs">{run_rows}</ol>
    <p class="muted">Expected goal difference over the next six gameweeks.</p>
  </div>
</section>

<section class="rv">
  <div class="band-h"><h2>Plan ahead</h2><p>Free tools built on the same model as the picks.</p></div>
  <div class="tool-grid">{''.join(f'<a class="panel tilt tool-card" href="{h}"><h3>{esc(t)}</h3><p>{esc(d)}</p><span>Open →</span></a>' for h, t, d in dict((x[0], x[1]) for x in NAV if isinstance(x[1], list))["Tools"])}</div>
</section>

<section class="band rv">
  <div class="band-h"><h2>Wildcards</h2><p>Big projections, tiny ownership. Tap a card to flip it.</p></div>
  <div class="wc-row">{wild_cards(diffs)}</div>
</section>

<section class="split rv">
  <div class="panel tilt">
    <div class="panel-h"><h2><span class="dot hot"></span>On fire</h2></div>
    <div class="tiles">{form_tiles(hot, 'hot')}</div>
  </div>
  <div class="panel tilt">
    <div class="panel-h"><h2><span class="dot cold"></span>Gone cold</h2></div>
    <div class="tiles">{form_tiles(cold, 'cold')}</div>
  </div>
</section>

<section class="clash-band rv">
  <div><p class="kicker">Game · free</p><h2>Captain Clash</h2><p>Three head-to-heads for Gameweek {gw}. Call who outscores who, keep your streak alive, share your card.</p>
  <a class="btn hot" href="/captain-clash/">Make your calls</a></div>
  <div class="vs-stack">{clash_teaser}</div>
</section>

<section class="pk-band rv">
  <div><p class="kicker">Game · 30 seconds</p><h2>Penalty shootout</h2><p>Five kicks against a diving keeper. Score all five for the Clinical badge, then send your score to your mates.</p></div>
  <a class="btn hot" href="/penalties/">Take a penalty</a>
</section>

{signup_form()}
<h2 class="sec">Best by position</h2>
<section class="quad rv">{''.join(f'<div class="panel tilt"><div class="panel-h"><h3>{POS_LONG[k]}</h3></div>{board(v)}</div>' for k, v in by_pos.items())}</section>

<section class="split rv">
  <div class="panel tilt">
    <div class="panel-h"><h2>Best value</h2><span class="muted">pts per £1m</span></div>
    {board(value, 'vpm', lambda v: f'{v:.2f}', '/£m')}
  </div>
  <div class="panel tilt">
    <div class="panel-h"><h2>Differentials</h2><span class="muted">under 5% owned</span></div>
    {board(diffs[:5])}
  </div>
</section>
"""
    write("/", page("/", f"FPL Gameweek {gw} Picks, Captains and Differentials | {SITE_NAME}",
                    f"Data-led FPL picks for Gameweek {gw}: captain board, differentials, form, value picks and fixture runs, updated several times a day.",
                    body, "home"))

    # ---- captains
    rows = "".join(
        f"""<tr data-i="{i}" data-n="{esc(p['name'])}"><td class="rk"><button class="capbtn" type="button" aria-label="Make {esc(p['name'])} your captain">C</button><span>{i + 1:02d}</span></td><td><b>{esc(p['name'])}</b>{f'<span class="doubt" title="{esc(p["news"])}">{p["chance"]}%</span>' if p['news'] and p['chance'] is not None else ''}<small>{esc(p['team'])} · {p['pos']}</small></td>
<td>{esc(p['fx'])}</td><td class="n m-hide">{price(p['price'])}</td><td class="n m-hide">{p['own']:.1f}%</td><td class="n meter" style="--w:{p['proj'] / pool[0]['proj'] * 100:.0f}%"><span>{p['proj']:.1f}</span></td></tr>"""
        for i, p in enumerate(pool[:25])
    )
    podium = [{"n": p["name"], "t": p["team"], "p": p["pos"], "f": p["fx"], "v": round(p["proj"], 1), "k": kit_for(p["team"])} for p in pool[:3]]
    body = vis_head("podium", podium, f"FPL · Gameweek {gw}", "Captain rankings",
                     f"The top 25 players by projected points for Gameweek {gw}. Doubles count both games.", stamp,
                     '<p class="cap-hint" id="cap-hint">Drag the armband onto your captain, or tap <span class="capbtn-demo">C</span> in the table.</p>') + f"""
<div class="tablebox"><table class="grid capt" data-gw="{gw}"><thead><tr><th>#</th><th>Player</th><th>Fixture</th><th class="n m-hide">Price</th><th class="n m-hide">Owned</th><th class="n">Proj.</th></tr></thead><tbody>{rows}</tbody></table></div>
<p class="muted">Projections are model estimates. An orange % tag means a doubt: hover or tap it for the news.</p>"""
    write("/captains/", page("/captains/", f"FPL Gameweek {gw} Captain Picks: Top 25 Ranked | {SITE_NAME}",
                             f"Who to captain in FPL Gameweek {gw}? The top 25 options ranked by projected points from expected goals, assists and fixtures.", body))

    # ---- projections
    pdata = [{**{k: p[k] for k in ("name", "team", "pos", "price", "own", "proj", "proj6", "form", "pts", "xgi90", "fx")}, "s": p.get("slug", ""), "i": p["id"], "g": p["gwp"], "d": 1 if (p["chance"] is not None and p["chance"] < 75) else 0}
             for p in sorted([p for p in players if p["mins"] >= 90], key=lambda p: -p["proj"])]
    opts = "".join(f'<option value="{v}">£{v / 10:.1f}m</option>' for v in range(45, 150, 5))
    body = vis_head("galaxy", None, "Every player", "Projections", "Filter by position and price, search by name, sort by any column. Drag the galaxy to spin it: every dot is a player.", stamp,
                     '<div class="glegend"><span style="--c:#e0a800">GK</span><span style="--c:#2f8fe0">DEF</span><span style="--c:#0fa356">MID</span><span style="--c:#ff5a1f">FWD</span></div>') + f"""
<div class="filters">
 <div class="seg" id="f-pos"><button class="on" data-v="">All</button><button data-v="GK">GK</button><button data-v="DEF">DEF</button><button data-v="MID">MID</button><button data-v="FWD">FWD</button></div>
 <label>Max price <select id="f-price"><option value="999">Any</option>{opts}</select></label>
 <label class="grow">Search <input id="f-q" type="search" placeholder="Player or team"></label>
</div>
<div class="tablebox"><table class="grid sortable" id="ptable"><thead><tr><th data-k="name">Player</th><th data-k="fx">GW{gw}</th><th class="n" data-k="price">Price</th><th class="n" data-k="own">Owned</th><th class="n" data-k="form">Form</th><th class="n" data-k="xgi90">xGI/90</th><th class="n" data-k="pts">Pts</th><th class="n desc" data-k="proj">GW{gw}</th><th class="n" data-k="proj6">Next 6</th></tr></thead><tbody></tbody></table></div>
<script id="pdata" type="application/json">{json.dumps(pdata, separators=(",", ":"))}</script>
<script id="pkits" type="application/json">{json.dumps({"kits": {t["short_name"]: kit_for(t["short_name"]) for t in teams.values()}, "gws": future_gws}, separators=(",", ":"))}</script>
<p class="muted">xGI/90 is expected goal involvements per 90 minutes. Next 6 adds up projections for the next six gameweeks.</p>"""
    write("/players/", page("/players/", f"FPL Player Projections and Expected Points, Gameweek {gw} | {SITE_NAME}",
                            "Projected FPL points for every Premier League player this gameweek and the next six, with price, ownership, form and xGI filters.", body))

    # ---- squad builder
    sbp = sorted([p for p in players if p["mins"] >= 90 or p["own"] >= 1], key=lambda p: -p["proj6"])
    sbdata = {"gw": gw, "kits": {t["short_name"]: kit_for(t["short_name"]) for t in teams.values()},
              "p": [{"i": p["id"], "n": p["name"], "t": p["team"], "p": p["pos"], "c": p["price"], "x": p["proj"], "x6": p["proj6"],
                     "o": p["own"], "s": p.get("slug", ""), "d": 1 if (p["chance"] is not None and p["chance"] < 75) else 0} for p in sbp]}
    body = page_head(f"Free tool · Gameweek {gw}", "Squad <em>Builder</em>",
                     "Build your 15 on a 3D pitch: £100m, three per club, best XI picked for you. Tap a player to make him captain.") + f"""
<div class="vs-note" id="sb-note" hidden></div>
<section class="sb" data-game="squad">
 <div class="sb-stage"><canvas id="sbc" aria-label="Your squad on a 3D pitch"></canvas>
  <div class="sb-hud">
   <div class="sb-stat sb-pts"><i>GW{gw} projected</i><b id="sb-pts">0.0</b></div>
   <div class="sb-stat"><i>In the bank</i><b id="sb-bank">£100.0m</b><span class="sb-bar"><span id="sb-barf"></span></span></div>
   <div class="sb-stat"><i>Squad</i><b id="sb-n">0/15</b></div>
  </div>
  <div class="sb-tools"><button class="btn hot" id="sb-auto">Auto-pick</button><button class="btn ghost" id="sb-share">Share squad</button><button class="chip" id="sb-pic" data-share-img="squad">Picture</button><button class="chip" id="sb-clear">Clear</button></div>
  <div class="sb-menu" id="sb-menu" hidden></div>
 </div>
 <aside class="sb-pick panel">
  <div class="seg" id="sb-pos"><button class="on" data-v="">All</button><button data-v="GK">GK</button><button data-v="DEF">DEF</button><button data-v="MID">MID</button><button data-v="FWD">FWD</button></div>
  <div class="sb-row2"><input id="sb-q" type="search" placeholder="Search player or team"><select id="sb-sort" aria-label="Sort"><option value="x6">Next 6</option><option value="x">This GW</option><option value="c">Price</option><option value="v">Value</option><option value="o">Owned</option></select></div>
  <ul class="sb-list" id="sb-list"></ul>
 </aside>
</section>
<script id="sbdata" type="application/json">{json.dumps(sbdata, separators=(",", ":"))}</script>
<p class="muted">Projections are model estimates for this gameweek and the next six. The XI and formation are picked automatically from your 15 to score the most.</p>"""
    write("/squad-builder/", page("/squad-builder/", f"FPL Squad Builder: Build Your 15 in 3D, Gameweek {gw} | {SITE_NAME}",
                                  "Free FPL squad builder with projected points: pick 15 players inside £100m on a 3D pitch, auto-pick the best XI and share your team.", body, "game"))

    # ---- fixtures
    frows = []
    for tid, t in teams.items():
        cells, total = [], 0.0
        for g in future_gws:
            fl = fx_by_gw[g].get(tid, [])
            if not fl:
                cells.append("<td class='fd f0'>blank</td>")
                continue
            parts, score = [], 0.0
            for opp, home in fl:
                score += fixture_lambda(tid, opp, home, att, dfn, avg) - fixture_lambda(opp, tid, not home, att, dfn, avg)
                parts.append(f"{teams[opp]['short_name']}<i>{'H' if home else 'a'}</i>")
            total += score
            band = 1 if score > 0.8 else 2 if score > 0.25 else 3 if score > -0.25 else 4 if score > -0.8 else 5
            cells.append(f"<td class='fd f{band}' title='Expected goal difference {score:+.2f}'>{'<br>'.join(parts)}</td>")
        frows.append((total, f"<tr data-t='{esc(t['short_name'])}'><th scope='row'>{esc(t['name'])}</th>{''.join(cells)}<td class='n run'>{total:+.1f}</td></tr>",
                      {"t": t["short_name"], "b": [int(c.split("fd f")[1][0]) for c in cells], "c": [re.sub(r"<[^>]+>", " ", c.split(">", 1)[1].rsplit("</td>", 1)[0]).replace("  ", " ").strip() for c in cells], "r": round(total, 1)}))
    frows.sort(key=lambda r: -r[0])
    sky = {"g": list(future_gws), "rows": [r[2] for r in frows]}
    body = vis_head("skyline", sky, "Next six gameweeks", "Fixture planner",
                     "Every team's run rated by expected goal difference from our attack and defence ratings, easiest first.", stamp) + f"""
<div class="legend"><span class="fd f1">Great</span><span class="fd f2">Good</span><span class="fd f3">Even</span><span class="fd f4">Tough</span><span class="fd f5">Brutal</span></div>
<div class="fx-tools"><span>Tap a team to light up its run</span><button class="btn hot fx-best" type="button" data-t="{frows[0][2]['t']}">Show the easiest run</button><button class="chip fx-clear" type="button" hidden>Show all</button></div>
<div class="tablebox"><table class="grid fixtures"><thead><tr><th>Team</th>{''.join(f'<th>GW{g}</th>' for g in future_gws)}<th class="n">Run</th></tr></thead><tbody>{''.join(r[1] for r in frows)}</tbody></table></div>
<p class="muted">H means home, a means away. Ratings come from our <a href="/match-predictions/">team strength model</a>, which learns from expected goals and results, with recent matches counting most.</p>"""
    write("/fixtures/", page("/fixtures/", f"FPL Fixture Planner: Next 6 Gameweeks Rated | {SITE_NAME}",
                             "FPL fixture difficulty for every Premier League team over the next six gameweeks, rated by expected goal difference.", body))

    # ---- captain clash
    cur = next((g for g in clashes["gws"] if g["gw"] == gw), clashes["gws"][-1]) if clashes.get("gws") else None
    all_kits = {t["short_name"]: kit_for(t["short_name"]) for t in teams.values()}
    vs = {"p": [{"n": cur["pairs"][0][k]["name"], "t": cur["pairs"][0][k]["team"], "v": cur["pairs"][0][k]["proj"]} for k in ("a", "b")] if cur and cur["pairs"] else [], "kits": all_kits}
    body = vis_head("versus", vs, "Free game · new every gameweek", "Captain Clash",
                     "Three head-to-heads. Call which player scores more FPL points this gameweek. Get them right to build your streak.") + f"""
<div id="clash" class="clash"></div>
<section class="panel howto"><h2>How it works</h2><ol>
<li>Pick one player in each clash before the deadline. Your calls lock when the deadline passes.</li>
<li>When the gameweek finishes, the real FPL points land here and your calls are marked.</li>
<li>Every correct call adds to your streak. A wrong one resets it. Ties count as correct.</li>
<li>Your calls are saved in this browser, so use the same phone or laptop each week.</li></ol>
<p class="muted">Just for fun: no entry fee, no prizes, no sign-up.</p></section>
<script id="clashdata" type="application/json">{json.dumps(clashes, separators=(",", ":"))}</script>"""
    write("/captain-clash/", page("/captain-clash/", f"Captain Clash: the Free FPL Head-to-Head Game | {SITE_NAME}",
                                  f"Call three FPL head-to-heads for Gameweek {gw}, build your streak and share your card. Free, no sign-up.", body, "game"))

    # ---- guess the player
    gpool = sorted([p for p in players if p["mins"] >= 450], key=lambda p: p["name"])
    targets = sorted([p for p in players if p["mins"] >= 900 and (p["own"] >= 2 or p["pts"] >= 60)], key=lambda p: p["id"])
    random.Random(2026).shuffle(targets)
    gdata = {
        "start": "2026-12-23",
        "players": [{"i": p["id"], "n": p["name"], "t": p["team"], "p": p["pos"], "c": p["price"], "g": p["goals"], "a": p["assists"], "o": p["own"], "s": p["pts"]} for p in gpool],
        "targets": [p["id"] for p in targets],
    }
    body = vis_head("mystery", {"kits": all_kits}, "Daily puzzle · new at midnight", "Guess the Player",
                     "Name today's mystery Premier League player in six guesses. Each guess shows how close you are on team, position, price, goals, assists and ownership.") + f"""
<div id="guess" class="guess"></div>
<section class="panel howto"><h2>Reading the clues</h2><ul>
<li><span class="k k-y">green</span> exact match · <span class="k k-c">amber</span> close · <span class="k k-n">grey</span> not close</li>
<li>Arrows point towards the answer: ▲ means the mystery player's number is higher.</li>
<li>Close means within £0.5m on price, 2 goals or assists, or 3 points of ownership %.</li></ul>
<p class="muted">Stats are this season's FPL numbers, updated every morning.</p></section>
<script id="guessdata" type="application/json">{json.dumps(gdata, separators=(",", ":"))}</script>"""
    write("/guess/", page("/guess/", f"Guess the Player: Daily Premier League Puzzle | {SITE_NAME}",
                          "A new mystery Premier League player every day. Six guesses, clues on team, position, price, goals, assists and ownership. Keep your streak going.", body, "game"))

    # ---- fantasy sites
    body = vis_head("trophy", None, "Where to play", "Fantasy football sites", "An honest guide to the fantasy games UK players can join, free and paid.") + """
<section class="split">
<div class="panel"><div class="panel-h"><h2>Free to play</h2></div><ul class="list">
<li><b>Fantasy Premier League (FPL)</b>The official Premier League game. Free, over ten million players, and the one our picks are built for.</li>
<li><b>FPL Draft</b>The official draft version for private leagues with friends. Each player can only be owned by one manager in your league.</li>
<li><b>UEFA Champions League Fantasy</b>The official Champions League game, with its own transfer and captain rules for the knockout rounds.</li></ul></div>
<div class="panel gate"><div class="panel-h"><h2>Paid fantasy sites</h2><span class="age">18+</span></div>
<p>Some fantasy sites charge an entry fee and pay cash prizes. In Great Britain those are licensed by the Gambling Commission, so treat them like any paid game: set a budget, never chase losses, and only play with money you can afford to lose.</p>
<p>Reviews of licensed paid fantasy sites are coming soon.</p>
<p class="fine">How we make money: some links on this page may be affiliate links, which means we may earn a commission if you sign up. It costs you nothing extra and never changes our picks or ratings. Paid sites are 18+ only. T&amp;Cs apply.</p>
<p class="fine">Free help: <a href="https://www.begambleaware.org" rel="nofollow noopener" target="_blank">BeGambleAware.org</a> · National Gambling Helpline 0808 8020 133 (free, 24/7) · <a href="/safer-gambling/">Safer gambling</a></p></div>
</section>"""
    write("/fantasy-sites/", page("/fantasy-sites/", f"Fantasy Football Sites UK: Free and Paid Games Compared | {SITE_NAME}",
                                  "The main fantasy football games for UK players: free official games like FPL, FPL Draft and UCL Fantasy, plus paid fantasy sites (18+).", body))

    # ---- coming soon: other sports
    def soon_page(sport, kicker, title, lede, season, feats, note, card, extra=""):
        feat_html = "".join(f'<div class="feat"><span class="feat-n">{i + 1:02d}</span><b>{esc(t)}</b><p>{esc(d)}</p></div>' for i, (t, d) in enumerate(feats))
        return f"""
<section class="hero" data-scene="{sport}">
  <canvas id="stage" data-scene="{sport}" data-cards='{esc(json.dumps([card]))}' aria-hidden="true"></canvas><div class="poster" aria-hidden="true"></div>
  <div class="hero-l">
    <p class="kicker">{esc(kicker)}</p>
    <h1 class="mega">{title}</h1>
    <p class="lede">{lede}</p>
    <div class="cta-row"><a class="btn hot" href="/captain-clash/">Play Captain Clash</a><a class="btn ghost" href="/guess/">Today's player puzzle</a></div>
    <p class="fine">{esc(note)}</p>
  </div>
</section>
{extra}
<h2 class="sec rv">What's coming</h2>
<section class="feats rv">{feat_html}</section>
"""

    KICKS = '''
<section class="ck game-box" data-game="kicks">
 <div class="lo-head"><p class="kicker">Mini-game</p><h2>Conversion kicks</h2><p>Five kicks from wider and further out, with the wind picking up. Aim, then time your power.</p></div>
 <div class="ck-stage"><canvas aria-label="Conversion kick game"></canvas>
  <div class="ck-hud"><span class="ck-dots"><i></i><i></i><i></i><i></i><i></i></span><span class="ck-wind"></span></div>
  <div class="ck-msg"></div><div class="ck-meter" hidden><i></i></div>
 </div>
 <div class="ck-foot"><button class="btn hot ck-again" hidden>Kick again</button><button class="chip ck-share" data-share-img="kicks" hidden>Share my score</button></div>
</section>'''
    LIGHTS = '''
<section class="lo" data-game="lights" tabindex="0" aria-label="Lights out reaction test">
 <div class="lo-head"><p class="kicker">Mini-game</p><h2>Lights out</h2><p>Five red lights, then go. Tap the moment they go out. Too early is a jump start.</p></div>
 <div class="lo-pad" role="button" aria-label="Start, then react">
  <div class="lo-gantry"><div class="lo-pod"><i></i><i></i></div><div class="lo-pod"><i></i><i></i></div><div class="lo-pod"><i></i><i></i></div><div class="lo-pod"><i></i><i></i></div><div class="lo-pod"><i></i><i></i></div></div>
  <div class="lo-read"><b class="lo-t">0.000</b><span class="lo-tier"></span><span class="lo-msg">Tap here or press space to start</span></div>
 </div>
 <div class="lo-foot"><span class="lo-best">Your best <b>–</b></span><span class="muted">F1 drivers react in around 0.2 seconds</span><button class="chip lo-share" data-share-img="lights" hidden>Share my time</button></div>
</section>'''
    write("/six-nations/", page("/six-nations/", f"Fantasy Six Nations 2027 Tips and Picks: Coming Soon | {SITE_NAME}",
        "Fantasy Six Nations picks for 2027, round by round: who is starting, who is in form and who to captain. Launching before the Championship starts.",
        soon_page("rugby", "Coming February 2027", "Fantasy<br><em>Six Nations</em>",
                  "Round-by-round picks for the Six Nations fantasy game: who is starting, who is in form and who is worth the captaincy.",
                  "Six Nations 2027",
                  [("Picks for every round", "Our best XV for each round, with the reasoning, ready before the first deadline."),
                   ("Team news tracker", "Who has been named to start and who is on the bench, updated as each squad is announced."),
                   ("Captain shortlist", "The players most likely to rack up points this round, ranked."),
                   ("Rugby Guess the Player", "A daily mystery player puzzle for the Championship.")],
                  "England, France, Ireland, Italy, Scotland and Wales over five rounds from February to March. Not affiliated with Six Nations Rugby.",
                  {"k": "soon", "a": "FANTASY", "b": "SIX NATIONS", "d": "FEB 2027", "c": "#0b4f2e", "c2": "#1f8a55"}, KICKS), "sport-soon"))

    write("/f1/", page("/f1/", f"F1 Fantasy 2027 Tips and Picks: Coming Soon | {SITE_NAME}",
        "F1 Fantasy tips for the 2027 season, race by race: the best drivers and constructors for your budget and when to use your boosts.",
        soon_page("f1", "Coming March 2027", "F1<br><em>Fantasy</em>",
                  "Race-by-race picks for the official F1 Fantasy game: which drivers and constructors to pick, who is good value and when to play your boosts.",
                  "2027 season",
                  [("Driver and team projections", "Expected points for every driver and constructor, built from race and qualifying pace."),
                   ("Value picks", "Who scores the most for their price, so your budget goes further."),
                   ("Boost and chip timing", "Which race weekends suit your boosts and chips best."),
                   ("Head-to-head game", "A Captain Clash for race weekends: call which driver scores more.")],
                  "The 2027 season starts in March. Not affiliated with Formula 1.",
                  {"k": "soon", "a": "FANTASY", "b": "F1 FANTASY", "d": "MAR 2027", "c": "#c3122d", "c2": "#ff4d2e"}, LIGHTS), "sport-soon"))

    # ---- static pages
    # ---- games hub: every game in one place, with your own best scores (read from this browser)
    GAMES_LIST = [
        ("/penalties/", "pk", "Daily shootout", "Five penalties against the same keeper as everyone else today. New every midnight.", "Take your penalties"),
        ("/captain-clash/", "cc", "Captain Clash", f"Three FPL head-to-heads for Gameweek {gw}. Call who outscores who and build a streak.", "Make your calls"),
        ("/guess/", "gp", "Guess the Player", "Name the mystery Premier League player in six guesses. New puzzle every day.", "Play today's puzzle"),
        ("/squad-builder/", "sb", "Squad Builder", "Build your 15 on a 3D pitch and get it rated against our projections.", "Build your squad"),
        ("/six-nations/", "ck", "Conversion kicks", "Five kicks from the touchline with wind. Rugby's toughest test of nerve.", "Take a kick"),
        ("/f1/", "lo", "Lights out", "Five red lights, then go. How fast are your reactions off the line?", "Test your reactions"),
    ]
    cards = "".join(f'<a class="gh-card gh-{k}" href="{href}"><span class="gh-k">{"Daily" if k in ("pk", "gp") else "Weekly" if k == "cc" else "Any time"}</span><h2>{esc(t)}</h2><p>{esc(d)}</p><span class="gh-st" data-st="{k}">&nbsp;</span><span class="gh-go">{esc(go)} →</span></a>' for href, k, t, d, go in GAMES_LIST)
    hub_js = """<script>(function(){var g=function(k,d){try{var v=localStorage.getItem(k);return v==null?d:JSON.parse(v)}catch(e){return d}};
var n=new Date(),day=Math.max(1,Math.round((Date.UTC(n.getFullYear(),n.getMonth(),n.getDate())-Date.UTC(2026,11,23))/864e5)+1),GW=%d,st={};
var pd=g('ffg_pk_daily',null),pb=g('ffg_pk_best',0);st.pk=pd&&pd.day===day?'Today: '+pd.shots.filter(Boolean).length+'/5 '+pd.shots.map(function(x){return x?'\u26bd':'\u274c'}).join(''):'Not played today'+(pb?' · best '+pb+'/5':'');
var cp=(g('ffg_clash',{})||{})[GW]||[];var made=cp.filter(function(x){return x!=null}).length;st.cc=made?made+'/3 calls made for GW'+GW:'No calls yet this gameweek';
var gs=g('ffg_guess_stats',null),gd=g('ffg_guess',null);st.gp=(gd&&gd.done?(gd.won?'Solved today':'Stumped today'):'Not played today')+(gs&&gs.streak?' · streak '+gs.streak:'');
var sq=g('ffg_squad',null),c=0;if(sq)for(var k in sq)if(sq[k]&&sq[k].length)c+=sq[k].length;st.sb=c?c+'/15 players picked':'Squad not started';
var ck=g('ffg_ck_best',0);st.ck=ck?'Best '+ck+'/5':'No kicks yet';var lo=g('ffg_lights',0);st.lo=lo?'Best '+(lo/1000).toFixed(3)+'s':'Not tried yet';
document.querySelectorAll('[data-st]').forEach(function(e){e.textContent=st[e.getAttribute('data-st')]||''})})()</script>""" % gw
    write("/games/", page("/games/", f"Free Football, Rugby and F1 Games | {SITE_NAME}",
                          "Free daily games for fantasy fans: a penalty shootout, Captain Clash, Guess the Player, conversion kicks and an F1 reaction test. No sign-up.",
                          page_head("Free games · no sign-up", "Matchday <em>games</em>", "Quick games that earn you form points and badges. Daily ones reset at midnight, so come back tomorrow for a new one.")
                          + f'<section class="gh-grid">{cards}</section>' + hub_js, "game"))

    write("/about/", page("/about/", f"About and Method | {SITE_NAME}",
                          "How Fantasy Form Guide works: a model built on expected goals, expected assists, minutes and fixture strength.",
                          vis_head("engine", None, "About", "No hunches. Just numbers.", "Fantasy Form Guide turns public football data into simple fantasy picks, and explains every one. Tap the machine to run the model.") + """
<section class="panel"><div class="panel-h"><h2>How the projections work</h2></div><ol class="steps">
<li><b>Fixture strength.</b> A team strength model gives every club an attack and a defence rating, fitted to three and a half seasons of matches (recent ones count most, and expected goals count alongside real goals). That gives each side's expected goals and clean sheet chance in every match. See our <a href="/match-predictions/">match predictions</a>.</li>
<li><b>Player output.</b> Expected goals and assists per 90 minutes (blended 70:30 with real goals and assists) are scaled by how good the fixture is, then turned into FPL points using the official scoring for each position.</li>
<li><b>Minutes.</b> A minutes model estimates each player's chance of starting from his recent starts, minutes and substitute appearances, then the official availability news is applied. See <a href="/minutes/">minutes and rotation</a>.</li>
<li><b>Defence.</b> Clean sheet chances, goals conceded, saves and defensive contribution points are included where they apply.</li>
<li><b>Machine learning on top.</b> A LightGBM model trained on every Premier League player's gameweeks over three past seasons and this one picks up what the formula misses, such as how a player's minutes are trending and how price, ownership and fixture combine. The final projection is 70% model, 30% formula.</li></ol>
<p>We test it honestly (full numbers on the <a href="/model-accuracy/">model accuracy</a> page): across last season and this one, each week was predicted using only data from before it. The blend tracked real scores more closely than the formula alone in both seasons.</p>
<p>The model rebuilds several times a day from the public FPL data. Football is chaotic, so treat projections as one input alongside your own judgement.</p></section>
<section class="panel"><div class="panel-h"><h2>Independent</h2></div><p>We are not connected to the Premier League, Fantasy Premier League or any club. If we ever earn money from a link on this site, we will say so clearly next to it.</p></section>"""))
    write("/contact/", page("/contact/", f"Contact | {SITE_NAME}", "Get in touch with Fantasy Form Guide.",
                            vis_head("plane", None, "Contact", "Say hello", "Questions, corrections, partnership or sponsorship ideas: we read everything.") +
                            f'<p class="bigmail"><a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></p>'))
    write("/privacy/", page("/privacy/", f"Privacy and Cookies | {SITE_NAME}", "How Fantasy Form Guide uses cookies and data.",
                            vis_head("vault", None, "The small print", "Privacy and cookies", "Short version: analytics only if you say yes, and game progress stays on your device.") + f"""
<section class="panel"><h2>Analytics</h2><p>If you accept analytics cookies, we use Google Analytics to count visits and see which pages are useful. It records things like pages viewed, device type and rough location (city level). It does not tell us who you are. If you decline, analytics stays off.</p>
<p><button class="chip" id="reset-consent">Change cookie choice</button></p></section>
<section class="panel"><h2>Games</h2><p>Captain Clash calls and Guess the Player streaks are stored only in your browser's local storage. We never see them.</p>{"<p>If you load your FPL team by ID, the number goes through our own small service to the public FPL site to fetch your squad. We do not keep it: it is saved only in your browser.</p>" if TEAM_API else ""}</section>
<section class="panel"><h2>Email</h2><p>If you email us, we use your address only to reply. {"Our picks email is optional. If you sign up, Buttondown, the newsletter service we use, stores your address and sends the emails for us. We use it only for the picks email. You confirm by email first, and every email has an unsubscribe link. To have your address deleted, email us. See <a href=\"https://buttondown.com/legal/privacy\" rel=\"noopener\" target=\"_blank\">Buttondown's privacy policy</a>." if SIGNUP_URL else "When our weekly picks email launches, you will only get it if you sign up, with an unsubscribe link in every email."}</p></section>
<section class="panel"><h2>Contact</h2><p>Questions about your data: <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p></section>"""))
    write("/safer-gambling/", page("/safer-gambling/", f"Safer Gambling | {SITE_NAME}", "Safer gambling advice and where to get free, confidential help in the UK.",
                                   page_head("Play safe", "Safer gambling", "Most of this site is about free games. Some fantasy sites charge entry fees and pay cash prizes, and those count as gambling.") + """
<section class="split"><div class="panel"><h2>Keep it in control</h2><ul class="list">
<li>You must be 18 or over to play any paid game.</li><li>Set a budget before you start and stick to it.</li>
<li>Never chase losses or use money meant for bills.</li><li>Use deposit limits, time-outs and self-exclusion. GamStop blocks every licensed UK gambling site at once.</li></ul></div>
<div class="panel"><h2>Free, confidential help</h2><ul class="list">
<li>National Gambling Helpline: 0808 8020 133, free, 24 hours a day</li>
<li><a href="https://www.begambleaware.org" rel="nofollow noopener" target="_blank">BeGambleAware.org</a></li>
<li><a href="https://www.gamstop.co.uk" rel="nofollow noopener" target="_blank">GamStop</a> (free self-exclusion)</li>
<li><a href="https://www.gamcare.org.uk" rel="nofollow noopener" target="_blank">GamCare</a></li></ul></div></section>"""))
    PK_GAME = '''<section class="pk game-box" data-game="penalty">
 <div class="pk-stage"><canvas aria-label="Penalty shootout"></canvas>
  <div class="ck-hud"><span class="pk-dots ck-dots"><i></i><i></i><i></i><i></i><i></i></span><span class="pk-tip">Aim with your mouse or finger, tap to shoot</span></div>
  <div class="pk-msg"></div>
 </div>
 <div class="pk-foot ck-foot"><button class="btn hot pk-again" hidden>Go again</button><button class="btn hot pk-dare" data-link-share hidden>Challenge a mate</button><button class="chip pk-share" data-share-img="penalty" hidden>Share picture</button><a class="btn ghost" href="/">This week's picks</a></div>
</section>'''
    write("/penalties/", page("/penalties/", f"Daily Penalty Shootout: Free 3D Football Game | {SITE_NAME}",
                              "Take five penalties against a diving keeper in this free 3D football game. Beat your best, earn the Clinical badge and share your score. No sign-up.",
                              page_head("Free game · new every day", "Daily <em>shootout</em>", "Five kicks against the same keeper as everyone else today. One go, then share your score. After that, practise as much as you like.")
                              + PK_GAME.replace('data-game="penalty">', 'data-game="penalty" data-daily><div class="pk-mode"></div>', 1) + '''
<section class="panel howto"><h2>How to score</h2><ul>
<li>Move your mouse or finger to aim. The lower and closer to a post, the harder it is to save.</li>
<li>Tap or click to shoot. The keeper guesses a side, so keep him guessing.</li>
<li>Every goal earns form points. Five from five unlocks the Clinical badge.</li></ul>
<p class="muted">Just for fun: no entry fee, no prizes, no sign-up.</p></section>''', "game"))
    write("/404.html", page("/404.html", f"Offside | {SITE_NAME}", "Page not found.",
                            page_head("404", "Offside.", 'That page has moved or never existed. While you are here, take five penalties. Or head <a href="/">back to this week\'s picks</a>.') + PK_GAME))

    # ---- search content: a page per player and a written gameweek preview
    build_player_pages(write, page, players, pool, teams, future_gws, team_fx, gw, stamp)
    build_preview(write, page, players, pool, teams, [m for m in fixtures if m.get("event") == gw], team_fx, gw, deadline_txt, match, stamp)

    # ---- tools: match predictions, prices, minutes, chips, transfers, accuracy (extra_pages.py)
    save_proj_history(players, gw, events, cache)
    sys.path.insert(0, ROOT)
    import extra_pages
    extra_pages.build_extra(dict(write=write, page=page, esc=esc, price=price, page_head=page_head, vis_head=vis_head, kit_for=kit_for,
                                 players=players, boot=boot, fixtures=fixtures, teams=teams, gw=gw, future_gws=future_gws, fx_by_gw=fx_by_gw,
                                 stamp=stamp, TEAM_API=TEAM_API, DC=DC, MINS=MINS, POS=POS, SITE_NAME=SITE_NAME,
                                 uk_time=lambda iso: datetime.fromisoformat(iso.replace("Z", "+00:00")).astimezone(UK).strftime("%a %-d %b, %H:%M")))

    # ---- seo files
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    with open(os.path.join(OUT, "sitemap.xml"), "w") as fh:
        fh.write('<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                 + "".join(f"<url><loc>{SITE_URL}{p}</loc><lastmod>{today}</lastmod></url>" for p in pages) + "</urlset>")
    with open(os.path.join(OUT, "robots.txt"), "w") as fh:
        fh.write(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n")
    # deadline calendar: subscribers' calendars refresh this file, so every new gameweek appears on its own
    def ics_t(d): return d.strftime("%Y%m%dT%H%M%SZ")
    stamp_ics = ics_t(datetime.now(timezone.utc))
    vev = []
    for e in events:
        if not e.get("deadline_time") or e.get("finished"):
            continue
        dl = datetime.fromisoformat(e["deadline_time"].replace("Z", "+00:00"))
        vev.append("\r\n".join([
            "BEGIN:VEVENT", f"UID:fpl-gw{e['id']}-deadline@fantasyformguide.com", f"DTSTAMP:{stamp_ics}",
            f"DTSTART:{ics_t(dl - timedelta(minutes=30))}", f"DTEND:{ics_t(dl)}",
            f"SUMMARY:FPL Gameweek {e['id']} deadline", f"URL:{SITE_URL}/captains/",
            f"DESCRIPTION:Transfers and captain lock at the deadline. This week's picks: {SITE_URL}/captains/",
            "BEGIN:VALARM", "ACTION:DISPLAY", f"DESCRIPTION:FPL Gameweek {e['id']} deadline in 2 hours", "TRIGGER:-PT90M", "END:VALARM",
            "END:VEVENT"]))
    with open(os.path.join(OUT, "deadlines.ics"), "w", newline="") as fh:
        def fold(block): return "\r\n".join("\r\n ".join(ln[i:i + 73] for i in range(0, len(ln), 73)) if len(ln) > 75 else ln for ln in block.split("\r\n"))
        fh.write(fold("\r\n".join(["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Fantasy Form Guide//FPL deadlines//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
                               "X-WR-CALNAME:FPL deadlines (Fantasy Form Guide)", "X-PUBLISHED-TTL:PT12H", "REFRESH-INTERVAL;VALUE=DURATION:PT12H"] + vev + ["END:VCALENDAR"])) + "\r\n")
    # service worker: lets phones save the site as an app and open it offline.
    # Pages: network first (always fresh), cached copy if offline. Versioned files: cache first.
    with open(os.path.join(OUT, "sw.js"), "w") as fh:
        fh.write("""const V = 'ffg-%s';
self.addEventListener('install', (e) => { e.waitUntil(caches.open(V).then((c) => c.addAll(['/', '/games/', '/captains/'])).catch(() => {})); self.skipWaiting(); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== V).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const r = e.request; if (r.method !== 'GET') return;
  const u = new URL(r.url);
  if (r.mode === 'navigate') {
    e.respondWith(fetch(r).then((res) => { const cp = res.clone(); if (res.ok) caches.open(V).then((c) => c.put(r, cp)).catch(() => {}); return res; })
      .catch(() => caches.match(r).then((m) => m || caches.match('/'))));
    return;
  }
  const pinned = (u.origin === location.origin && (u.pathname.startsWith('/static/') && u.search)) || u.hostname === 'cdn.jsdelivr.net';
  if (pinned) e.respondWith(caches.match(r).then((m) => m || fetch(r).then((res) => { if (res.ok) { const cp = res.clone(); caches.open(V).then((c) => c.put(r, cp)).catch(() => {}); } return res; })));
});
""" % ASSET_V)
    # IndexNow key (public by design): lets Bing and others accept our URL pings
    with open(os.path.join(OUT, INDEXNOW_KEY + ".txt"), "w") as fh:
        fh.write(INDEXNOW_KEY)
    with open(os.path.join(OUT, "CNAME"), "w") as fh:
        fh.write("fantasyformguide.com\n")
    open(os.path.join(OUT, ".nojekyll"), "w").close()
    print(f"Built GW{gw}: {len(players)} players, {len(pool)} in pool, {len(pages)} pages, "
          f"{len(clashes['gws'])} clash gameweeks, {len(targets)} puzzle targets")


if __name__ == "__main__":
    build(cache="--cache" in sys.argv)
