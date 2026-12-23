#!/usr/bin/env python3
"""Fantasy Form Guide: static site builder.

Pulls the public FPL data, runs a simple expected-points model and writes
the site to ./site. No third-party packages needed.

Usage:  python3 build.py            (fetches live data)
        python3 build.py --cache    (reuses data/*.json if present)
"""
import html
import json
import math
import os
import shutil
import sys
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(ROOT, "site")
DATA = os.path.join(ROOT, "data")
SITE_URL = "https://fantasyformguide.com"
SITE_NAME = "Fantasy Form Guide"
CONTACT_EMAIL = "hello@fantasyformguide.com"
GA_ID = os.environ.get("GA_ID", "")  # e.g. G-XXXXXXX; analytics only loads after consent
GSC_TOKEN = os.environ.get("GSC_TOKEN", "")  # optional Search Console meta verification

API = "https://fantasy.premierleague.com/api/"
POS = {1: "GK", 2: "DEF", 3: "MID", 4: "FWD"}
GOAL_PTS = {1: 10, 2: 6, 3: 5, 4: 4}
CS_PTS = {1: 4, 2: 4, 3: 1, 4: 0}
HOME_ADV = 1.10
AWAY_ADV = 0.90
MIN_MINUTES = 360  # ignore players with too little game time for picks


# ---------------------------------------------------------------- data
def fetch(name, cache):
    os.makedirs(DATA, exist_ok=True)
    path = os.path.join(DATA, name.strip("/").replace("/", "_") + ".json")
    if cache and os.path.exists(path):
        with open(path) as f:
            return json.load(f)
    req = urllib.request.Request(API + name, headers={"User-Agent": "Mozilla/5.0 (fantasyformguide.com builder)"})
    with urllib.request.urlopen(req, timeout=60) as r:
        data = json.load(r)
    with open(path, "w") as f:
        json.dump(data, f)
    return data


def f(x):
    try:
        return float(x)
    except (TypeError, ValueError):
        return 0.0


# ---------------------------------------------------------------- model
def team_ratings(boot, fixtures):
    """Attack/defence ratings per team: goals-per-game scale, blending season xG with recent goals."""
    teams = {t["id"]: t for t in boot["teams"]}
    played = {tid: [] for tid in teams}
    for fx in fixtures:
        if fx.get("finished") and fx["team_h_score"] is not None:
            played[fx["team_h"]].append((fx["kickoff_time"], fx["team_h_score"], fx["team_a_score"]))
            played[fx["team_a"]].append((fx["kickoff_time"], fx["team_a_score"], fx["team_h_score"]))
    games = {tid: max(1, len(v)) for tid, v in played.items()}

    xg_for = {tid: 0.0 for tid in teams}
    xga90 = {}
    best_mins = {}
    for p in boot["elements"]:
        xg_for[p["team"]] += f(p["expected_goals"])
        # the player with most minutes gives the cleanest team xG-against per 90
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


def fixture_lambda(team, opp, home, att, dfn, avg):
    """Expected goals for `team` against `opp`."""
    lam = att[team] * dfn[opp] / avg
    return lam * (HOME_ADV if home else AWAY_ADV)


def upcoming(fixtures, gw):
    """{team_id: [(opp, is_home), ...]} for one gameweek (handles blanks and doubles)."""
    out = {}
    for fx in fixtures:
        if fx["event"] == gw:
            out.setdefault(fx["team_h"], []).append((fx["team_a"], True))
            out.setdefault(fx["team_a"], []).append((fx["team_h"], False))
    return out


def project_player(p, fx_list, att, dfn, avg, games):
    """Expected FPL points for one player over a list of fixtures."""
    pos = p["element_type"]
    g = games[p["team"]]
    starts = p.get("starts") or 0
    start_p = min(1.0, starts / g) if g else 0.0
    mins_factor = min(1.0, p["minutes"] / (g * 90)) if g else 0.0
    chance = p["chance_of_playing_next_round"]
    if chance is None:
        chance = 0 if p["status"] in ("i", "s", "u", "n") else 100
    avail = chance / 100.0
    xg90, xa90 = f(p["expected_goals_per_90"]), f(p["expected_assists_per_90"])
    if p["minutes"] >= 450:  # blend in real output so proven finishers get credit (70% xG, 30% actual)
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
        pts = 2 * start_p + 0.6 * (1 - start_p) * mins_factor  # appearance points
        pts += xg90 * mins_factor * att_mult * GOAL_PTS[pos]
        pts += xa90 * mins_factor * att_mult * 3
        pts += CS_PTS[pos] * cs_prob * start_p
        if pos in (1, 2):
            pts -= 0.5 * lam_against * start_p  # -1 per 2 goals conceded
        if pos == 1:
            pts += saves90 / 3 * start_p * (dfn[p["team"]] / avg)
        if pos == 2:
            pts += 2 * max(0.0, min(0.85, (dc90 - 6) / 8)) * start_p
        if pos in (3, 4):
            pts += 2 * max(0.0, min(0.85, (dc90 - 8) / 8)) * start_p
        pts += 0.5 * (xg90 + xa90) * mins_factor * att_mult  # rough bonus allowance
        total += pts
    return total * avail


# ---------------------------------------------------------------- html helpers
def esc(s):
    return html.escape(str(s), quote=True)


NAV = [
    ("/", "This week"),
    ("/captains/", "Captains"),
    ("/players/", "Player projections"),
    ("/fixtures/", "Fixture planner"),
    ("/fantasy-sites/", "Fantasy sites"),
]


def page(path, title, desc, body, h1=None, updated=None):
    nav = "".join(
        f'<a href="{href}"{" aria-current=\"page\"" if href == path else ""}>{esc(label)}</a>' for href, label in NAV
    )
    ga = ""
    if GA_ID:
        ga = f"""<script>
window.dataLayer=window.dataLayer||[];function gtag(){{dataLayer.push(arguments);}}
gtag('consent','default',{{analytics_storage:'denied',ad_storage:'denied',ad_user_data:'denied',ad_personalization:'denied'}});
if(localStorage.getItem('ffg_consent')==='yes'){{gtag('consent','update',{{analytics_storage:'granted'}});}}
gtag('js',new Date());gtag('config','{GA_ID}');
</script>
<script async src="https://www.googletagmanager.com/gtag/js?id={GA_ID}"></script>"""
    gsc = f'<meta name="google-site-verification" content="{esc(GSC_TOKEN)}">' if GSC_TOKEN else ""
    upd = f'<p class="updated">Updated {esc(updated)}</p>' if updated else ""
    canonical = SITE_URL + path
    return f"""<!DOCTYPE html>
<html lang="en-GB">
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
<meta name="theme-color" content="#10231c">
<link rel="icon" href="/static/favicon.svg" type="image/svg+xml">
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800&family=Inter:wght@400;500;600&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/static/style.css">
{gsc}
{ga}
</head>
<body>
<header class="site-header">
  <div class="wrap header-inner">
    <a class="brand" href="/"><span class="mark" aria-hidden="true">F</span>Fantasy Form Guide</a>
    <button class="nav-toggle" aria-expanded="false" aria-controls="nav">Menu</button>
    <nav id="nav">{nav}</nav>
  </div>
</header>
<main class="wrap">
<h1>{esc(h1 or title)}</h1>
{upd}
{body}
</main>
<footer class="site-footer">
  <div class="wrap footer-inner">
    <div>
      <p class="brand-small">Fantasy Form Guide</p>
      <p>Data-led fantasy sports picks. Projections come from our own model using public data and are estimates, not guarantees.</p>
      <p class="small">Not affiliated with the Premier League or Fantasy Premier League. Club and player names are used for information only.</p>
    </div>
    <div class="footer-links">
      <a href="/about/">About and method</a>
      <a href="/contact/">Contact</a>
      <a href="/privacy/">Privacy and cookies</a>
      <a href="/safer-gambling/">Safer gambling</a>
    </div>
  </div>
</footer>
<div id="consent" class="consent" hidden>
  <p>We use analytics cookies to see which pages are useful. No ads, no selling data. <a href="/privacy/">More</a></p>
  <div><button data-consent="no" class="btn ghost">No thanks</button><button data-consent="yes" class="btn">Accept</button></div>
</div>
<script src="/static/app.js" defer></script>
</body>
</html>
"""


def fmt_price(now_cost):
    return f"£{now_cost / 10:.1f}m"


def fixture_label(fx_list, teams):
    if not fx_list:
        return '<span class="blank">Blank</span>'
    return ", ".join(f"{teams[o]['short_name']} ({'H' if h else 'A'})" for o, h in fx_list)


def deadline_text(event):
    dt = datetime.fromisoformat(event["deadline_time"].replace("Z", "+00:00"))
    # UK time: GMT in winter, BST late March to late October
    from zoneinfo import ZoneInfo

    uk = dt.astimezone(ZoneInfo("Europe/London"))
    return uk.strftime("%A %-d %B, %H:%M"), event["deadline_time"]


# ---------------------------------------------------------------- build
def build(cache=False):
    boot = fetch("bootstrap-static/", cache)
    fixtures = fetch("fixtures/", cache)
    teams = {t["id"]: t for t in boot["teams"]}
    events = boot["events"]
    nxt = next((e for e in events if e["is_next"]), None) or next(e for e in events if not e["finished"])
    gw = nxt["id"]
    att, dfn, avg, games = team_ratings(boot, fixtures)

    future_gws = [e["id"] for e in events if e["id"] >= gw][:6]
    fx_by_gw = {g: upcoming(fixtures, g) for g in future_gws}

    players = []
    for p in boot["elements"]:
        if p.get("removed") or not p.get("can_select", True):
            continue
        proj = project_player(p, fx_by_gw[gw].get(p["team"], []), att, dfn, avg, games)
        proj6 = sum(
            project_player(p, fx_by_gw[g].get(p["team"], []), att, dfn, avg, games) for g in future_gws
        )
        players.append(
            {
                "id": p["id"],
                "name": p["web_name"],
                "team": teams[p["team"]]["short_name"],
                "team_name": teams[p["team"]]["name"],
                "pos": POS[p["element_type"]],
                "price": p["now_cost"],
                "own": f(p["selected_by_percent"]),
                "form": f(p["form"]),
                "pts": p["total_points"],
                "mins": p["minutes"],
                "xgi90": f(p["expected_goal_involvements_per_90"]),
                "proj": round(proj, 2),
                "proj6": round(proj6, 1),
                "fx": fixture_label(fx_by_gw[gw].get(p["team"], []), teams),
                "news": p.get("news") or "",
                "chance": p["chance_of_playing_next_round"],
            }
        )
    pool = [p for p in players if p["mins"] >= MIN_MINUTES and p["proj"] > 0]
    pool.sort(key=lambda p: -p["proj"])
    deadline, deadline_iso = deadline_text(nxt)
    stamp = datetime.now(timezone.utc).astimezone().strftime("%-d %B %Y, %H:%M")

    if os.path.exists(OUT):
        shutil.rmtree(OUT)
    os.makedirs(OUT)
    shutil.copytree(os.path.join(ROOT, "static"), os.path.join(OUT, "static"))

    pages = {}

    def write(path, content):
        full = os.path.join(OUT, path.strip("/"), "index.html") if path != "/404.html" else os.path.join(OUT, "404.html")
        os.makedirs(os.path.dirname(full), exist_ok=True)
        with open(full, "w") as fh:
            fh.write(content)
        if path != "/404.html":
            pages[path] = True

    def row(p, rank=None, extra=""):
        news = f'<span class="flag" title="{esc(p["news"])}">{esc(p["chance"])}%</span>' if p["news"] and p["chance"] is not None else ""
        r = f"<td class='num'>{rank}</td>" if rank else ""
        return (
            f"<tr>{r}<td><strong>{esc(p['name'])}</strong> {news}<span class='sub'>{esc(p['team'])} · {p['pos']}</span></td>"
            f"<td>{p['fx']}</td><td class='num'>{fmt_price(p['price'])}</td><td class='num'>{p['own']:.1f}%</td>"
            f"<td class='num strong'>{p['proj']:.1f}</td>{extra}</tr>"
        )

    head = "<tr><th class='num'>#</th><th>Player</th><th>Fixture</th><th class='num'>Price</th><th class='num'>Owned</th><th class='num'>Proj. pts</th></tr>"

    # ---- home
    captains = pool[:5]
    by_pos = {pos: [p for p in pool if p["pos"] == pos][:3] for pos in ("GK", "DEF", "MID", "FWD")}
    diffs = [p for p in pool if p["own"] < 5][:5]
    value = sorted([p for p in pool if p["proj"] >= 3], key=lambda p: -p["proj"] / (p["price"] / 10))[:5]

    def card_list(items, metric=lambda p: f"{p['proj']:.1f} pts"):
        lis = "".join(
            f"<li><span><strong>{esc(p['name'])}</strong><span class='sub'>{esc(p['team'])} · {p['pos']} · {fmt_price(p['price'])} · {p['fx']}</span></span><span class='metric'>{metric(p)}</span></li>"
            for p in items
        )
        return f"<ol class='pick-list'>{lis}</ol>"

    pos_names = {"GK": "Goalkeepers", "DEF": "Defenders", "MID": "Midfielders", "FWD": "Forwards"}
    pos_cards = "".join(
        f"<section class='card'><h3>{pos_names[k]}</h3>{card_list(v)}</section>" for k, v in by_pos.items()
    )
    body = f"""
<section class="hero">
  <p class="eyebrow">FPL Gameweek {gw}</p>
  <p class="lede">The players our model expects to score most this gameweek, built from expected goals, expected assists, minutes and fixture strength.</p>
  <p class="deadline">Deadline: <strong>{esc(deadline)}</strong> <span class="countdown" data-deadline="{deadline_iso}"></span></p>
</section>
<div class="grid two">
  <section class="card feature">
    <h2>Top captain picks</h2>
    {card_list(captains)}
    <a class="more" href="/captains/">All captain rankings</a>
  </section>
  <section class="card">
    <h2>Differentials</h2>
    <p class="note">Strong projections, owned by under 5% of managers.</p>
    {card_list(diffs, lambda p: f"{p['own']:.1f}% owned")}
  </section>
</div>
<h2 class="section-title">Best picks by position</h2>
<div class="grid four">{pos_cards}</div>
<div class="grid two">
  <section class="card">
    <h2>Best value</h2>
    <p class="note">Projected points per £1m, minimum 3 projected points.</p>
    {card_list(value, lambda p: f"{p['proj'] / (p['price'] / 10):.2f} per £m")}
  </section>
  <section class="card">
    <h2>Plan ahead</h2>
    <p>See which teams have the kindest run of fixtures over the next six gameweeks, rated by our own attack and defence model rather than a fixed table.</p>
    <a class="btn" href="/fixtures/">Open the fixture planner</a>
    <p class="note" style="margin-top:1rem">Weekly picks by email are coming soon.</p>
  </section>
</div>
"""
    write("/", page("/", f"FPL Gameweek {gw} Picks, Captains and Differentials | {SITE_NAME}",
                    f"Data-led FPL picks for Gameweek {gw}: top captains, differentials, best value players and picks by position, updated daily.",
                    body, h1=f"Gameweek {gw} form guide", updated=stamp))

    # ---- captains
    rows = "".join(row(p, i + 1) for i, p in enumerate(pool[:25]))
    body = f"""<p class="lede">Every available player ranked by projected points for Gameweek {gw}. Double gameweek players get both fixtures counted.</p>
<div class="table-wrap"><table class="data">{head}{rows}</table></div>
<p class="note">Projected points are an estimate from our model, not a guarantee. A % flag means the player is a doubt; hover for the news.</p>"""
    write("/captains/", page("/captains/", f"FPL Gameweek {gw} Captain Picks: Top 25 Ranked | {SITE_NAME}",
                             f"Who to captain in FPL Gameweek {gw}? The top 25 captain options ranked by projected points from expected goals, assists and fixtures.",
                             body, h1=f"Gameweek {gw} captain rankings", updated=stamp))

    # ---- player projections (interactive table)
    pdata = [
        {k: p[k] for k in ("name", "team", "pos", "price", "own", "proj", "proj6", "form", "pts", "xgi90")}
        | {"fx": html.unescape(p["fx"]).replace('<span class="blank">Blank</span>', "Blank")}
        for p in sorted([p for p in players if p["mins"] >= 90], key=lambda p: -p["proj"])
    ]
    body = f"""<p class="lede">Projections for every Premier League player with game time this season. Filter by position and price, and sort by any column.</p>
<div class="filters">
  <label>Position <select id="f-pos"><option value="">All</option><option>GK</option><option>DEF</option><option>MID</option><option>FWD</option></select></label>
  <label>Max price <select id="f-price"><option value="999">Any</option>{''.join(f'<option value="{v}">£{v/10:.1f}m</option>' for v in range(45, 150, 5))}</select></label>
  <label>Search <input id="f-q" type="search" placeholder="Player or team"></label>
</div>
<div class="table-wrap"><table class="data sortable" id="ptable">
<thead><tr><th data-k="name">Player</th><th data-k="fx">GW{gw}</th><th class="num" data-k="price">Price</th><th class="num" data-k="own">Owned</th><th class="num" data-k="form">Form</th><th class="num" data-k="xgi90">xGI/90</th><th class="num" data-k="pts">Season pts</th><th class="num" data-k="proj">GW{gw} proj.</th><th class="num" data-k="proj6">Next 6 proj.</th></tr></thead>
<tbody></tbody></table></div>
<script id="pdata" type="application/json">{json.dumps(pdata, separators=(",", ":"))}</script>
<p class="note">xGI/90 is expected goal involvements per 90 minutes. Next 6 adds up projections for the next six gameweeks.</p>"""
    write("/players/", page("/players/", f"FPL Player Projections and Expected Points, Gameweek {gw} | {SITE_NAME}",
                            "Projected FPL points for every Premier League player this gameweek and the next six, with price, ownership, form and xGI filters.",
                            body, h1="Player projections", updated=stamp))

    # ---- fixture planner
    rows = []
    for tid, t in teams.items():
        cells, total = [], 0.0
        for g in future_gws:
            fl = fx_by_gw[g].get(tid, [])
            if not fl:
                cells.append("<td class='fdr blank'>-</td>")
                continue
            parts, score = [], 0.0
            for opp, home in fl:
                lam_for = fixture_lambda(tid, opp, home, att, dfn, avg)
                lam_against = fixture_lambda(opp, tid, not home, att, dfn, avg)
                ease = lam_for - lam_against  # positive = good fixture
                score += ease
                parts.append(f"{teams[opp]['short_name']} {'H' if home else 'a'}")
            total += score
            band = 1 if score > 0.8 else 2 if score > 0.25 else 3 if score > -0.25 else 4 if score > -0.8 else 5
            cells.append(f"<td class='fdr d{band}' title='Expected goal difference {score:+.2f}'>{'<br>'.join(parts)}</td>")
        rows.append((total, f"<tr><th scope='row'>{esc(t['name'])}</th>{''.join(cells)}<td class='num strong'>{total:+.1f}</td></tr>"))
    rows.sort(key=lambda r: -r[0])
    ghead = "".join(f"<th>GW{g}</th>" for g in future_gws)
    body = f"""<p class="lede">Every team's next six fixtures, rated by expected goal difference from our attack and defence ratings. Teams are sorted from easiest run to hardest.</p>
<div class="legend"><span class="fdr d1">Great</span><span class="fdr d2">Good</span><span class="fdr d3">Even</span><span class="fdr d4">Tough</span><span class="fdr d5">Very tough</span></div>
<div class="table-wrap"><table class="data fixtures"><tr><th>Team</th>{ghead}<th class="num">Run</th></tr>{''.join(r for _, r in rows)}</table></div>
<p class="note">Capital H means home, lower-case a means away. Run is the total expected goal difference across the six gameweeks. Ratings blend season-long expected goals with the last six results.</p>"""
    write("/fixtures/", page("/fixtures/", f"FPL Fixture Planner: Next 6 Gameweeks Rated | {SITE_NAME}",
                             "FPL fixture difficulty for every Premier League team over the next six gameweeks, rated by expected goal difference instead of a fixed table.",
                             body, h1="Fixture planner", updated=stamp))

    # ---- fantasy sites (operator page; no affiliate links until programmes approve us)
    body = """<p class="lede">An honest guide to the main fantasy football games UK players can join, free and paid.</p>
<section class="card">
<h2>Free to play</h2>
<ul class="plain">
<li><strong>Fantasy Premier League (FPL)</strong>: the official Premier League game. Free, with over ten million players, and the one our picks are built for.</li>
<li><strong>FPL Draft</strong>: the official draft version, played in private leagues with friends. Each player can only be owned by one manager in your league.</li>
<li><strong>UEFA Champions League Fantasy</strong>: the official Champions League game, with its own transfer and captain rules for the knockout rounds.</li>
</ul>
</section>
<section class="card age-gate">
<h2>Paid fantasy sites</h2>
<p class="badge">18+ only</p>
<p>Some fantasy sites charge an entry fee and pay cash prizes. In Great Britain these are licensed by the Gambling Commission, so treat them the same way you would any other paid game: set a budget, never chase losses, and only play with money you can afford to lose.</p>
<p>Reviews of licensed paid fantasy sites are coming soon.</p>
<p class="small">Help and support: <a href="https://www.begambleaware.org" rel="nofollow noopener" target="_blank">BeGambleAware.org</a> · National Gambling Helpline 0808 8020 133 (free, 24/7) · <a href="/safer-gambling/">Our safer gambling page</a></p>
</section>"""
    write("/fantasy-sites/", page("/fantasy-sites/", f"Fantasy Football Sites UK: Free and Paid Games Compared | {SITE_NAME}",
                                  "The main fantasy football games for UK players: free official games like FPL, FPL Draft and UCL Fantasy, plus paid fantasy sites (18+).",
                                  body, h1="Fantasy football sites"))

    # ---- static pages
    write("/about/", page("/about/", f"About and Method | {SITE_NAME}",
                          "How Fantasy Form Guide works: a data-led model built on expected goals, expected assists, minutes and fixture strength.",
                          f"""<p class="lede">Fantasy Form Guide turns public football data into simple, honest fantasy picks. No hunches, no hype: just the numbers, explained.</p>
<section class="card"><h2>How the projections work</h2>
<ol class="plain">
<li><strong>Team ratings.</strong> Each team gets an attack and a defence rating, blending season-long expected goals (70%) with the last six results (30%).</li>
<li><strong>Fixture strength.</strong> For every match we estimate how many goals each side should score, with a small home advantage.</li>
<li><strong>Player output.</strong> A player's expected goals and assists per 90 minutes (blended 70:30 with their actual goals and assists) are scaled up or down by how good the fixture is, then turned into FPL points using the official scoring for their position.</li>
<li><strong>Minutes.</strong> Players who start most games get full credit; rotation risks and injury doubts are scaled down using their starts and the official availability news.</li>
<li><strong>Defence.</strong> Clean sheet chances, goals conceded, saves and defensive contribution points are included for the positions that score them.</li>
</ol>
<p>The model updates every day from the public FPL data feed. Projections are estimates and football is unpredictable, so use them as one input alongside your own judgement.</p></section>
<section class="card"><h2>Independent</h2><p>We are not connected to the Premier League, Fantasy Premier League or any club. If we ever earn money from a link on this site, we will say so clearly next to it.</p></section>""",
                          h1="About Fantasy Form Guide"))
    write("/contact/", page("/contact/", f"Contact | {SITE_NAME}", "Get in touch with Fantasy Form Guide.",
                            f"""<p class="lede">Questions, corrections, partnership or sponsorship ideas: we read everything.</p>
<p>Email <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a></p>""", h1="Contact"))
    write("/privacy/", page("/privacy/", f"Privacy and Cookies | {SITE_NAME}", "How Fantasy Form Guide uses cookies and data.",
                            f"""<section class="card"><h2>What we collect</h2>
<p>If you accept analytics cookies, we use Google Analytics to count visits and see which pages are useful. It records things like the pages you view, your device type and roughly where you are (city level). It does not tell us who you are.</p>
<p>If you decline, Google Analytics stays switched off and no analytics cookies are set. You can change your mind at any time with the button below.</p>
<p><button class="btn ghost" id="reset-consent">Change cookie choice</button></p></section>
<section class="card"><h2>Email</h2><p>If you email us, we use your address only to reply. When our weekly picks email launches, you will only receive it if you sign up, and every email will have an unsubscribe link.</p></section>
<section class="card"><h2>Contact</h2><p>Questions about your data: <a href="mailto:{CONTACT_EMAIL}">{CONTACT_EMAIL}</a>.</p></section>""",
                            h1="Privacy and cookies"))
    write("/safer-gambling/", page("/safer-gambling/", f"Safer Gambling | {SITE_NAME}",
                                   "Safer gambling advice and where to get free, confidential help in the UK.",
                                   """<p class="lede">Most of this site is about free fantasy games. Some fantasy sites charge entry fees and pay cash prizes, and those count as gambling. If you play them, keep it fun.</p>
<section class="card"><h2>Keep it in control</h2>
<ul class="plain">
<li>You must be 18 or over to play any paid game.</li>
<li>Set a budget before you start and stick to it.</li>
<li>Never chase losses or play with money meant for bills.</li>
<li>Use deposit limits, time-outs and self-exclusion tools. GamStop blocks every licensed UK gambling site at once.</li>
</ul></section>
<section class="card"><h2>Free, confidential help</h2>
<ul class="plain">
<li>National Gambling Helpline: 0808 8020 133, free, 24 hours a day</li>
<li><a href="https://www.begambleaware.org" rel="nofollow noopener" target="_blank">BeGambleAware.org</a></li>
<li><a href="https://www.gamstop.co.uk" rel="nofollow noopener" target="_blank">GamStop</a> (free self-exclusion)</li>
<li><a href="https://www.gamcare.org.uk" rel="nofollow noopener" target="_blank">GamCare</a></li>
</ul></section>""", h1="Safer gambling"))
    write("/404.html", page("/404.html", f"Page not found | {SITE_NAME}", "Page not found.",
                            '<p>That page has moved or never existed. <a href="/">Back to this week\'s picks</a>.</p>', h1="Page not found"))

    # ---- seo files
    today = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    urls = "".join(f"<url><loc>{SITE_URL}{p}</loc><lastmod>{today}</lastmod></url>" for p in pages)
    with open(os.path.join(OUT, "sitemap.xml"), "w") as fh:
        fh.write(f'<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>')
    with open(os.path.join(OUT, "robots.txt"), "w") as fh:
        fh.write(f"User-agent: *\nAllow: /\nSitemap: {SITE_URL}/sitemap.xml\n")
    with open(os.path.join(OUT, "CNAME"), "w") as fh:
        fh.write("fantasyformguide.com\n")
    open(os.path.join(OUT, ".nojekyll"), "w").close()

    print(f"Built GW{gw}: {len(players)} players, {len(pool)} in pick pool, {len(pages)} pages -> {OUT}")
    print("Top 5:", ", ".join(f"{p['name']} {p['proj']:.1f}" for p in pool[:5]))


if __name__ == "__main__":
    build(cache="--cache" in sys.argv)
