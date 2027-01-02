"""Extra Fantasy Form Guide pages, built from the same data as build.py:
match predictions, price changes, minutes and rotation, chip planner, transfer planner, model accuracy.

build_extra(ctx) is called from build.build(); ctx carries the helpers (write, page, esc, ...) and data.
"""
import json
import math
import os

ROOT = os.path.dirname(os.path.abspath(__file__))


def pct(x, d=0):
    return f"{x * 100:.{d}f}%"


def load_state(name):
    path = os.path.join(ROOT, "state", name)
    if not os.path.exists(path):
        return None
    with open(path) as fh:
        return json.load(fh)


def build_extra(c):
    pages = []
    for fn in (match_predictions, price_changes, minutes_page, chip_planner, transfer_planner, accuracy):
        try:
            r = fn(c)
            if r:
                pages.append(r)
        except Exception as e:  # noqa: BLE001  a broken extra page must never stop the main site building
            print(f"extra page {fn.__name__} failed: {e!r}")
    return pages


# ---------------------------------------------------------------- match predictions
def match_predictions(c):
    esc, DC, teams, gw = c["esc"], c["DC"], c["teams"], c["gw"]
    if not DC or not DC.get("fixtures"):
        return None
    kit = c["kit_for"]
    fx_meta = {str(f["id"]): f for f in c["fixtures"]}
    sections = []
    for g in c["future_gws"][:3]:
        cards = []
        rows = sorted(((fx_meta[k]["kickoff_time"] or "", k, v) for k, v in DC["fixtures"].items() if v["gw"] == g and k in fx_meta))
        for ko, fid, v in rows:
            h, a = teams[v["h"]], teams[v["a"]]
            kh = kit(h["short_name"]); ka = kit(a["short_name"], away_of=kh)
            when = c["uk_time"](ko) if ko else "Date to be confirmed"
            scores = " · ".join(f"{i}-{j} <small>{pct(p)}</small>" for i, j, p in v["top"])
            cards.append(f"""<article class="mp-card rv">
<div class="mp-top"><span class="mp-when">{esc(when)}</span></div>
<div class="mp-teams"><div class="mp-t"><i class="mp-kit" style="--k:{kh['shirt']}"></i><b>{esc(h['name'])}</b></div>
<div class="mp-t mp-away"><b>{esc(a['name'])}</b><i class="mp-kit" style="--k:{ka['shirt']}"></i></div></div>
<div class="mp-bar" role="img" aria-label="{esc(h['name'])} {pct(v['ph'])}, draw {pct(v['pd'])}, {esc(a['name'])} {pct(v['pa'])}"><span class="mp-h" style="--w:{v['ph'] * 100:.1f}%">{pct(v['ph'])}</span><span class="mp-d" style="--w:{v['pd'] * 100:.1f}%">{pct(v['pd'])}</span><span class="mp-a" style="--w:{v['pa'] * 100:.1f}%">{pct(v['pa'])}</span></div>
<div class="mp-key"><span>{esc(h['short_name'])} win</span><span>Draw</span><span>{esc(a['short_name'])} win</span></div>
<dl class="mp-stats"><div><dt>{esc(h['short_name'])} clean sheet</dt><dd>{pct(v['cs_h'])}</dd></div><div><dt>{esc(a['short_name'])} clean sheet</dt><dd>{pct(v['cs_a'])}</dd></div>
<div><dt>{esc(h['short_name'])} expected goals</dt><dd>{v['lh']:.1f}</dd></div><div><dt>{esc(a['short_name'])} expected goals</dt><dd>{v['la']:.1f}</dd></div></dl>
<p class="mp-scores">Most likely scores: {scores}</p></article>""")
        if cards:
            sections.append(f'<h2 class="sec" id="gw{g}">Gameweek {g}</h2><section class="mp-grid">{"".join(cards)}</section>')
    t = load_state("team_model_test.json") or {}
    v = t.get("variants", {})
    best = v.get(t.get("best", ""), {})
    base = v.get("current formula", {})
    proof = ""
    if best and base:
        proof = (f"<p>Tested on {best['n']} Premier League matches, each predicted using only games played before it, "
                 f"this model's clean sheet chances were more accurate than our old ratings (Brier score {best['brier_cs']:.3f} against {base['brier_cs']:.3f}, lower is better) "
                 f"and so were its win, draw and loss chances. Full numbers are on the <a href=\"/model-accuracy/\">model accuracy</a> page.</p>")
    body = c["page_head"](f"Premier League · Gameweek {gw}", "Match <em>predictions</em>",
                          "Win, draw and clean sheet chances for every Premier League match, from our team strength model.", c["stamp"]) + f"""
<div class="mp-jump" role="navigation" aria-label="Gameweeks">{''.join(f'<a href="#gw{g}">GW{g}</a>' for g in c['future_gws'][:3])}</div>
{''.join(sections)}
<section class="panel howto"><h2>How the predictions work</h2>
<p>Every team gets an attack and a defence rating, fitted to three and a half seasons of Premier League matches with recent games counting most. Ratings learn from expected goals (xG) as well as real goals, because xG settles down much faster. The two ratings give each side's expected goals in a match, which turn into the chance of every scoreline, with a small correction for how often low-scoring draws happen.</p>
{proof}
<p>These are estimates for fantasy football planning, not certainties. Upsets happen every week.</p></section>"""
    c["write"]("/match-predictions/", c["page"]("/match-predictions/", f"Premier League Predictions, Gameweek {gw}: Win and Clean Sheet Chances | {c['SITE_NAME']}",
                                              f"Premier League match predictions for Gameweek {gw}: win, draw and clean sheet chances, expected goals and likely scores for every fixture.", body))
    return "/match-predictions/"


# ---------------------------------------------------------------- price changes
LIKELY = {5: "Very likely", 4: "Likely", 3: "Building", 2: "Building", 1: "Slow"}


def price_changes(c):
    esc, price, boot, teams = c["esc"], c["price"], c["boot"], c["teams"]
    slug = {p["id"]: p.get("slug") for p in c["players"]}
    rows = []
    for p in boot["elements"]:
        pr = p.get("price_change_projections") or []
        if not pr:
            continue
        now = float(p.get("price_change_percent") or 0)
        p0, p2 = pr[0], pr[-1]
        rows.append(dict(id=p["id"], n=p["web_name"], t=teams[p["team"]]["short_name"], pos=c["POS"][p["element_type"]], c=p["now_cost"],
                         own=float(p["selected_by_percent"] or 0), now=now, p0=float(p0["projected_percent"]), l0=p0["likelihood"],
                         p2=float(p2["projected_percent"]), l2=p2["likelihood"], net=(p.get("transfers_in_event") or 0) - (p.get("transfers_out_event") or 0),
                         locked=bool(p.get("price_change_locked_until")), ch=p.get("cost_change_event") or 0, s=slug.get(p["id"])))
    if not rows:
        return None

    def name(r):
        n = esc(r["n"])
        return f'<a href="/players/{r["s"]}/">{n}</a>' if r["s"] else n

    def table(items, sign):
        if not items:
            return '<p class="muted">Nobody right now.</p>'
        trs = "".join(f"""<tr><td><b>{name(r)}</b><small>{esc(r['t'])} · {r['pos']}<span class="m-in"> · {price(r['c'])}</span></small></td><td class="n m-hide">{price(r['c'])}</td><td class="n m-hide">{r['own']:.1f}%</td>
<td class="n m-hide">{r['net']:+,}</td><td class="pc-prog"><span class="pc-meter {'up' if sign > 0 else 'down'}" style="--w:{min(100, abs(r['p0'])):.0f}%"></span><b>{abs(r['p0']):.0f}%</b></td>
<td>{LIKELY.get(abs(r['l0']), '')}{' · on hold' if r['locked'] else ''}</td></tr>""" for r in items)
        return f'<div class="tablebox"><table class="grid pc"><thead><tr><th>Player</th><th class="n m-hide">Price</th><th class="n m-hide">Owned</th><th class="n m-hide">Net transfers</th><th>Progress to change</th><th>Tonight</th></tr></thead><tbody>{trs}</tbody></table></div>'
    rise = sorted([r for r in rows if r["l0"] >= 4], key=lambda r: -r["p0"])[:20]
    rise_soon = sorted([r for r in rows if r["l0"] in (2, 3) or (r["l0"] < 4 and r["l2"] >= 4)], key=lambda r: -r["p2"])[:15]
    fall = sorted([r for r in rows if r["l0"] <= -4], key=lambda r: r["p0"])[:20]
    fall_soon = sorted([r for r in rows if r["l0"] in (-2, -3) or (r["l0"] > -4 and r["l2"] <= -4)], key=lambda r: r["p2"])[:15]
    moved = sorted([r for r in rows if r["ch"]], key=lambda r: -r["ch"])
    moved_html = "".join(f'<span class="chip {"up" if r["ch"] > 0 else "down"}">{esc(r["n"])} {"+" if r["ch"] > 0 else "−"}£{abs(r["ch"]) / 10:.1f}m</span>' for r in moved) or '<span class="muted">No changes yet this gameweek.</span>'
    body = c["page_head"]("FPL prices", "Price <em>changes</em>",
                          "Who is about to rise or fall in Fantasy Premier League, from FPL's own price projections and this gameweek's transfers.", c["stamp"]) + f"""
<section class="panel rv"><div class="panel-h"><h2><span class="dot hot"></span>Rising tonight</h2></div>{table(rise, 1)}</section>
<section class="panel rv"><div class="panel-h"><h2><span class="dot cold"></span>Falling tonight</h2></div>{table(fall, -1)}</section>
<section class="panel rv"><div class="panel-h"><h2>Rising in the next few nights</h2></div>{table(rise_soon, 1)}</section>
<section class="panel rv"><div class="panel-h"><h2>Falling in the next few nights</h2></div>{table(fall_soon, -1)}</section>
<section class="panel rv"><div class="panel-h"><h2>Already moved this gameweek</h2></div><div class="chips">{moved_html}</div></section>
<section class="panel howto"><h2>How to read this</h2>
<p>FPL changes prices overnight when enough managers buy or sell a player. Progress shows how close each player is to his next change, from FPL's own projection: 100% means he's ready to move. "Tonight" is FPL's own likelihood for the next price update. We refresh this page several times a day. The time of the last update is at the top, so check the official game before making a late move.</p>
<p>Prices are locked for a short while after a change, and FPL sometimes pauses changes around deadlines and holidays.</p></section>"""
    c["write"]("/price-changes/", c["page"]("/price-changes/", f"FPL Price Changes Tonight: Predicted Risers and Fallers | {c['SITE_NAME']}",
                                          "FPL price change predictions: players likely to rise or fall tonight and over the next few nights, from FPL's own projections and net transfers.", body))
    return "/price-changes/"


# ---------------------------------------------------------------- minutes
def start_chance(c, p):
    mm = c["MINS"].get(p["id"])
    if mm is None:
        return None, None
    ch = p["chance"]
    avail = (ch if ch is not None else 100) / 100
    if p.get("status") in ("i", "s", "u", "n") and ch is None:
        avail = 0
    return mm["start"] * avail, mm["p60"] * avail


def minutes_page(c):
    esc, price = c["esc"], c["price"]
    if not c["MINS"]:
        return None
    rows = []
    for p in c["players"]:
        if p["mins"] <= 0 and p["own"] < 1:
            continue
        st, p60 = start_chance(c, p)
        if st is None:
            continue
        rows.append({"id": p["id"], "n": p["name"], "t": p["team"], "p": p["pos"], "c": p["price"], "o": p["own"], "st": round(st, 3), "p60": round(p60, 3),
                     "x": p["proj"], "s": p.get("slug", ""), "news": p["news"]})
    fit = {p["id"] for p in c["players"] if p["status"] == "a" and (p["chance"] is None or p["chance"] >= 75)}
    doubts = sorted([r for r in rows if r["o"] >= 3 and r["id"] not in fit], key=lambda r: -r["o"])[:12]
    risks = sorted([r for r in rows if r["o"] >= 5 and r["st"] < 0.7 and r["id"] in fit], key=lambda r: -r["o"])[:12]
    nailed = sorted([r for r in rows if r["c"] <= 55 and r["st"] >= 0.85], key=lambda r: -r["x"])[:12]

    def mini(items):
        return "".join(f'<li><a href="/players/{r["s"]}/"><b>{esc(r["n"])}</b><small>{esc(r["t"])} · {r["p"]} · {price(r["c"])} · {r["o"]:.1f}% owned</small><span>{pct(r["st"])}</span></a></li>' if r["s"] else
                       f'<li><b>{esc(r["n"])}</b><span>{pct(r["st"])}</span></li>' for r in items) or '<li class="muted">None right now.</li>'
    mt = load_state("minutes_model_test.json") or {}
    s = mt.get("start", {})
    proof = (f"<p>Tested on {s['n']:,} player-matches this season, each predicted using only earlier games, it ranked starters ahead of non-starters {s['auc'] * 100:.0f}% of the time "
             f"(against {s['auc_last5'] * 100:.0f}% for simply counting starts in his last five), and when it says 80%, players start about 80% of the time. "
             f"See the <a href=\"/model-accuracy/\">model accuracy</a> page.</p>") if s else ""
    body = c["page_head"](f"FPL · Gameweek {c['gw']}", "Minutes and <em>rotation</em>",
                          "The chance every player starts and plays an hour in his next match: who's nailed, who's a rotation risk and who's doubtful.", c["stamp"]) + f"""
<section class="split rv"><div class="panel"><div class="panel-h"><h2><span class="dot cold"></span>Popular rotation risks</h2><span class="muted">5%+ owned</span></div><ul class="plinks">{mini(risks)}</ul></div>
<div class="panel"><div class="panel-h"><h2><span class="dot hot"></span>Nailed on, £5.5m or less</h2></div><ul class="plinks">{mini(nailed)}</ul></div></section>
<section class="panel rv"><div class="panel-h"><h2>Injured, suspended or doubtful</h2><span class="muted">3%+ owned</span></div><ul class="plinks">{mini(doubts)}</ul></section>
<div class="filters"><div class="seg" id="m-pos"><button class="on" data-v="">All</button><button data-v="GK">GK</button><button data-v="DEF">DEF</button><button data-v="MID">MID</button><button data-v="FWD">FWD</button></div>
<label class="grow">Search <input id="m-q" type="search" placeholder="Player or team"></label></div>
<div class="tablebox"><table class="grid" id="mtable"><thead><tr><th>Player</th><th class="n m-hide">Price</th><th class="n m-hide">Owned</th><th class="n">Starts</th><th class="n">Plays 60+</th><th class="m-hide">News</th></tr></thead><tbody></tbody></table></div>
<script id="mdata" type="application/json">{json.dumps(rows, separators=(",", ":"))}</script>
<section class="panel howto"><h2>How it works</h2><p>A machine-learning model (LightGBM) trained on every Premier League player's matches over three past seasons and this one looks at his recent starts and minutes, how often he comes off the bench, how long since his last start and his price. We then multiply by FPL's official chance of playing, so injury news counts too.</p>{proof}</section>"""
    c["write"]("/minutes/", c["page"]("/minutes/", f"FPL Rotation Risks and Nailed Players, Gameweek {c['gw']} | {c['SITE_NAME']}",
                                    f"The chance every FPL player starts in Gameweek {c['gw']}: rotation risks, nailed-on bargains and injury doubts, from our minutes model.", body))
    return "/minutes/"


# ---------------------------------------------------------------- chip planner
def chip_planner(c):
    esc, price, teams, players = c["esc"], c["price"], c["teams"], c["players"]
    try:
        import sys
        sys.path.insert(0, os.path.join(ROOT, "tools"))
        from optimise import best_squad, best_xi
    except Exception as e:  # noqa: BLE001
        print("chip planner needs scipy:", e)
        return None
    gws = c["future_gws"]
    pool = [p for p in players if p["mins"] > 0 or p["own"] >= 1]
    ix = {g: k for k, g in enumerate(gws)}
    res = best_squad(pool, lambda p: sum(p["gwp"]))
    if not res:
        return None
    base_ids, _, _, _ = res
    base = [p for p in pool if p["id"] in base_ids]
    by_id = {p["id"]: p for p in pool}
    rows = []
    for g in gws:
        k = ix[g]
        sc = lambda p, k=k: p["gwp"][k]  # noqa: E731
        bx_pts, bxi = best_xi(base, sc)
        bench = [p for p in base if p not in bxi]
        fh = best_squad(pool, sc)
        fh_pts = fh[3] if fh else bx_pts
        cap = max(bxi, key=sc) if bxi else None
        top = max(pool, key=sc)
        playing = c["fx_by_gw"][g]
        doubles = [teams[t]["short_name"] for t, fl in playing.items() if len(fl) >= 2]
        blanks = [teams[t]["short_name"] for t in teams if t not in playing]
        rows.append(dict(g=g, bb=sum(sc(p) for p in bench), fh=fh_pts - bx_pts, tc=sc(cap) if cap else 0, tcn=cap["name"] if cap else "", top=sc(top), topn=top["name"],
                         d=doubles, b=blanks, fh_ids=fh[0] if fh else []))
    # chip windows from the game's own settings
    chips = {}
    for ch in c["boot"].get("chips", []):
        chips.setdefault(ch["name"], []).append((ch["start_event"], ch["stop_event"]))
    gw = c["gw"]

    def window(name):
        for a, b in chips.get(name, []):
            if a <= gw <= b:
                return a, b
        return None
    rec = []
    for key, label, metric, what in (("bboost", "Bench Boost", "bb", "your bench"), ("freehit", "Free Hit", "fh", "a one-week squad"), ("3xc", "Triple Captain", "tc", "a triple captain")):
        for a_, b_ in sorted(chips.get(key, [])):
            if b_ < gw:
                continue
            cand = [r for r in rows if a_ <= r["g"] <= b_]
            if not cand:
                continue
            r = max(cand, key=lambda r: r[metric])
            extra = f" ({esc(r['tcn'])})" if key == "3xc" else ""
            first = a_ <= gw
            setname = "first set" if first and b_ < 38 else "second set" if a_ > 1 else ""
            if len(cand) == 1 and first:
                txt = f"Last chance for your {setname} {label}: it expires after Gameweek {b_}. Worth about {r[metric]:.1f} extra points from {what} this week, so use it rather than lose it."
            else:
                span = f"Gameweeks {cand[0]['g']} to {cand[-1]['g']}"
                txt = f"Best week for your {setname} {label} among {span}: worth about {r[metric]:.1f} extra points from {what}. We'll update this as more fixtures come into view."
            rec.append(f'<div class="chip-rec rv"><span class="kicker">{label}{" · " + setname if setname else ""}</span><b>Gameweek {r["g"]}{extra}</b><p>{txt}</p></div>')
    later = {}
    for fx in c["fixtures"]:
        if fx.get("event") and fx["event"] > gws[-1] and not fx.get("finished"):
            later.setdefault(fx["event"], []).append(fx)
    unsched = sum(1 for fx in c["fixtures"] if fx.get("event") is None)
    odd = []
    for g, fl in sorted(later.items()):
        cnt = {}
        for fx in fl:
            cnt[fx["team_h"]] = cnt.get(fx["team_h"], 0) + 1
            cnt[fx["team_a"]] = cnt.get(fx["team_a"], 0) + 1
        dg = [teams[t]["short_name"] for t, n in cnt.items() if n >= 2]
        bg = [teams[t]["short_name"] for t in teams if t not in cnt]
        if dg or bg:
            odd.append(f"<li><b>GW{g}</b>: {'doubles for ' + ', '.join(dg) if dg else ''}{'; ' if dg and bg else ''}{'blanks for ' + ', '.join(bg) if bg else ''}</li>")
    show_db = any(r["d"] or r["b"] for r in rows)  # no empty columns when nobody doubles or blanks

    def db_cells(r):
        return f"<td>{', '.join(r['d']) or 'None'}</td><td>{', '.join(r['b']) or 'None'}</td>" if show_db else ""
    trs = "".join(f"""<tr><th scope="row">GW{r['g']}</th>{db_cells(r)}
<td class="n">{r['bb']:.1f}</td><td class="n">{r['fh']:.1f}</td><td class="n">{r['tc']:.1f} <small>{esc(r['tcn'])}</small></td></tr>""" for r in rows)
    note_exp = ""
    w1 = window("wildcard")
    if w1 and w1[1] < 38:
        note_exp = f'<p class="chip-warn">Your first set of chips (Wildcard, Free Hit, Bench Boost and Triple Captain) expires after Gameweek {w1[1]}. A second set arrives for Gameweek {w1[1] + 1} onwards.</p>'
    fh_best = max(rows, key=lambda r: r["fh"])
    fh_list = "".join(f'<li>{esc(by_id[i]["name"])} <small>{esc(by_id[i]["team"])} · {by_id[i]["pos"]} · {price(by_id[i]["price"])}</small></li>' for i in sorted(fh_best["fh_ids"], key=lambda i: "GDMF".index(by_id[i]["pos"][0])))
    body = c["page_head"]("FPL chips", "Chip <em>planner</em>",
                          "When to play your Bench Boost, Free Hit and Triple Captain, worked out from projected points for the next six gameweeks.", c["stamp"]) + f"""
{note_exp}
<section class="chip-recs">{''.join(rec)}</section>
<div class="tablebox"><table class="grid"><thead><tr><th>Gameweek</th>{"<th>Doubles</th><th>Blanks</th>" if show_db else ""}<th class="n">Bench Boost gain</th><th class="n">Free Hit gain</th><th class="n">Triple Captain gain</th></tr></thead><tbody>{trs}</tbody></table></div>
<section class="split"><div class="panel"><h2>Free Hit squad for Gameweek {fh_best['g']}</h2><p class="muted">The best 15 for that week alone, inside £100m and three per club.</p><ul class="list">{fh_list}</ul></div>
<div class="panel"><h2>Doubles and blanks further ahead</h2><ul class="list">{''.join(odd) or '<li class="muted">No doubles or blanks scheduled beyond the next six gameweeks yet.</li>'}</ul>
{f'<p class="muted">{unsched} matches are still waiting for a date, so more doubles are likely once cup rounds are settled.</p>' if unsched else ''}</div></section>
<section class="panel howto"><h2>How we work it out</h2><p>We pick the best possible squad for the next six gameweeks (exactly, with an optimiser, under the real £100m and three-per-club rules) as a stand-in for a strong team. Then for each gameweek: the Bench Boost gain is what that squad's bench is projected to score, the Free Hit gain is how many more points the best one-week squad would score than it, and the Triple Captain gain is the captain's projection. Your own squad will differ, so treat this as a guide to which weeks are special.</p></section>"""
    c["write"]("/chip-planner/", c["page"]("/chip-planner/", f"FPL Chip Planner: When to Bench Boost, Free Hit and Triple Captain | {c['SITE_NAME']}",
                                         "When to play your FPL chips: Bench Boost, Free Hit and Triple Captain gains for the next six gameweeks, doubles and blanks, worked out from projected points.", body))
    return "/chip-planner/"


# ---------------------------------------------------------------- transfer planner
IMPORT = """<form class="tp-import" id="tp-import" data-api="{api}"><input id="tp-id" inputmode="numeric" pattern="[0-9]+" maxlength="9" placeholder="Your FPL team ID" aria-label="Your FPL team ID" required><button class="btn hot" type="submit">Load my team</button>
  <p class="muted" id="tp-imsg">Find it in the web address on your FPL Points page: /entry/<b>1234567</b>/. No password needed.</p></form>"""


def transfer_planner(c):
    players = c["players"]  # everyone: real squads often hold a cheap bench player who never plays
    data = {"gws": c["future_gws"], "p": []}
    for p in players:
        st, _ = start_chance(c, p)
        data["p"].append({"i": p["id"], "n": p["name"], "t": p["team"], "tid": p["tid"], "p": p["pos"], "c": p["price"], "o": p["own"],
                          "g": p["gwp"], "st": round(st, 2) if st is not None else None, "s": p.get("slug", ""), "d": 1 if (p["chance"] is not None and p["chance"] < 75) else 0})
    body = c["page_head"](f"Free tool · Gameweek {c['gw']}", "Transfer <em>planner</em>",
                          "Load your squad, set your bank and free transfers, and see the moves that add the most projected points, hits included.") + """
<section class="tp" id="tp">
 <div class="tp-side panel">
  <h2>Your squad</h2>
  {TP_IMPORT}
  <p class="muted" id="tp-src">We use the squad saved in the <a href="/squad-builder/">Squad Builder</a> on this device. Add or swap players here too.</p>
  <ul class="tp-squad" id="tp-squad"></ul>
  <div class="tp-add"><input id="tp-q" type="search" placeholder="Add a player: search name or team" autocomplete="off"><ul class="tp-sugg" id="tp-sugg" hidden></ul></div>
 </div>
 <div class="tp-main">
  <div class="panel tp-ctrl">
   <label>In the bank <span class="tp-money">£<input id="tp-bank" type="number" min="0" max="50" step="0.1" value="0.0">m</span></label>
   <label>Free transfers <select id="tp-ft"><option>0</option><option selected>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></label>
   <label>Plan over <select id="tp-h"><option value="1">This gameweek</option><option value="3" selected>Next 3 gameweeks</option><option value="6">Next 6 gameweeks</option></select></label>
   <button class="btn hot" id="tp-go" type="button">Find my best moves</button>
  </div>
  <div id="tp-out" class="tp-out"><p class="muted">Pick your 15 to get started.</p></div>
 </div>
</section>
<script id="tpdata" type="application/json">""".replace("{TP_IMPORT}", IMPORT.format(api=c["esc"](c["TEAM_API"])) if c.get("TEAM_API") else "") + json.dumps(data, separators=(",", ":")) + """</script>
<section class="panel howto"><h2>How it works</h2><p>For every possible transfer (and pairs and trios of transfers) that keeps you inside your budget and three per club, we pick your best eleven and captain for each gameweek in your plan using our projections, and add up the points. Each transfer beyond your free ones costs 4 points. Selling prices in FPL can be lower than current prices if a player has risen since you bought him, so leave a little room in the bank if that applies.</p></section>"""
    c["write"]("/transfer-planner/", c["page"]("/transfer-planner/", f"FPL Transfer Planner: Best Transfers for Gameweek {c['gw']} | {c['SITE_NAME']}",
                                             f"Free FPL transfer planner: load your squad and see the transfers that add the most projected points for Gameweek {c['gw']} and the next six, hits included.", body, "tp-page"))
    return "/transfer-planner/"


# ---------------------------------------------------------------- model accuracy
def accuracy(c):
    esc = c["esc"]
    ml, tm, mm = load_state("ml_points_test.json"), load_state("team_model_test.json"), load_state("minutes_model_test.json")
    hist = load_state("proj_history.json") or {}
    secs = []
    if ml:
        for s in ml["seasons"]:
            m = s["methods"]
            trs = "".join(f"<tr><th scope='row'>{label}</th><td class='n'>{m[k]['corr']:.2f}</td><td class='n'>{m[k]['captain_pts']:.1f}</td><td class='n'>{m[k]['top10_pts']:.1f}</td></tr>"
                          for k, label in (("blend", "Our projections"), ("formula", "Our old formula"), ("last6", "Average of last six games"), ("most_owned", "Most-owned players")))
            secs.append(f"""<section class="panel rv"><div class="panel-h"><h2>Points projections, {s['season'].replace('-', '/')}</h2><span class="muted">GW{s['rounds'][0]} to {s['rounds'][-1]}, {s['rows']:,} player-gameweeks</span></div>
<div class="tablebox"><table class="grid"><thead><tr><th>Method</th><th class="n">Match with real points</th><th class="n">No.1 pick scored</th><th class="n">Top 10 averaged</th></tr></thead><tbody>{trs}</tbody></table></div></section>""")
        secs.append("""<section class="panel howto"><h2>How to read this</h2><p>Each gameweek was predicted using only matches played before it, then compared with the real FPL scores. "Match with real points" is the correlation: 0 is no better than chance and 1 is perfect, and football is noisy enough that 0.5 or more for single gameweeks is strong. Higher is better in every column.</p>
<p>One captain pick a week is a small sample, so treat gaps in that column with care: a few lucky hauls can move it by a point or more. Past injury news isn't in these tests, but it is used in the live projections.</p></section>""")
    if tm:
        v = tm["variants"]; best = v[tm["best"]]; base = v["current formula"]
        secs.append(f"""<section class="panel rv"><div class="panel-h"><h2>Match predictions</h2><span class="muted">{best['n']} matches across this season and last</span></div>
<div class="tablebox"><table class="grid"><thead><tr><th>Method</th><th class="n">Win/draw/loss log loss</th><th class="n">Clean sheet Brier score</th><th class="n m-hide">Scoreline log loss</th></tr></thead><tbody>
<tr><th scope="row">Team strength model (used now)</th><td class="n">{best['logloss_1x2']:.3f}</td><td class="n">{best['brier_cs']:.3f}</td><td class="n m-hide">{best['score_nll']:.3f}</td></tr>
<tr><th scope="row">Old form ratings</th><td class="n">{base['logloss_1x2']:.3f}</td><td class="n">{base['brier_cs']:.3f}</td><td class="n m-hide">{base['score_nll']:.3f}</td></tr></tbody></table></div>
<p class="muted">Lower is better. Guessing from how often home wins, draws and away wins happen scores {tm.get('baseline_logloss_1x2_base_rates', 0):.3f} on the first measure.</p></section>""")
    if mm and "start" in mm:
        s = mm["start"]
        cal = "".join(f'<div class="cal-b"><span class="cal-p" style="--h:{p * 100:.0f}%"></span><span class="cal-y" style="--h:{y * 100:.0f}%"></span><i>{p * 100:.0f}%</i></div>' for p, y, n in s["calibration"])
        secs.append(f"""<section class="panel rv"><div class="panel-h"><h2>Minutes</h2><span class="muted">{s['n']:,} player-matches</span></div>
<p>The model put the player who started ahead of the one who didn't {s['auc'] * 100:.1f}% of the time (AUC), against {s['auc_last5'] * 100:.1f}% for counting starts in the last five games. Brier score {s['brier']:.3f} against {s['brier_last5']:.3f} (lower is better).</p>
<div class="cal"><div class="cal-bars">{cal}</div><p class="cal-key"><span class="cal-p"></span> what we said <span class="cal-y"></span> what happened</p></div></section>""")
    done = []
    for g, rec in sorted(hist.items(), key=lambda kv: int(kv[0])):
        if rec.get("actual"):
            pr, ac = rec["proj"], rec["actual"]
            ids = [i for i in pr if i in ac]
            if len(ids) < 50:
                continue
            xs = [pr[i] for i in ids]; ys = [ac[i] for i in ids]
            mx, my = sum(xs) / len(xs), sum(ys) / len(ys)
            cov = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
            corr = cov / math.sqrt(sum((x - mx) ** 2 for x in xs) * sum((y - my) ** 2 for y in ys) or 1)
            top = sorted(ids, key=lambda i: -pr[i])[:10]
            done.append(f"<tr><th scope='row'>GW{g}</th><td class='n'>{corr:.2f}</td><td class='n'>{sum(abs(x - y) for x, y in zip(xs, ys)) / len(xs):.2f}</td><td class='n'>{ac[top[0]]}</td><td class='n'>{sum(ac[i] for i in top) / 10:.1f}</td></tr>")
    live = (f"""<section class="panel rv"><div class="panel-h"><h2>Live record</h2></div><p>The projections we published before each deadline, against what happened.</p>
<div class="tablebox"><table class="grid"><thead><tr><th>Gameweek</th><th class="n">Correlation</th><th class="n">Average error</th><th class="n">Our no.1 captain scored</th><th class="n">Our top 10 averaged</th></tr></thead><tbody>{''.join(done)}</tbody></table></div></section>"""
            if done else '<section class="panel rv"><h2>Live record</h2><p>From Gameweek ' + str(c["gw"]) + ' we save the projections published before every deadline, and score them here once the gameweek ends.</p></section>')
    body = c["page_head"]("Honest numbers", "Model <em>accuracy</em>",
                          "How well our projections, match predictions and minutes model have done, tested the fair way: every week predicted using only what was known before it.", c["stamp"]) + live + "".join(secs)
    c["write"]("/model-accuracy/", c["page"]("/model-accuracy/", f"How Accurate Are Our FPL Projections? | {c['SITE_NAME']}",
                                           "Fantasy Form Guide's FPL projections, match predictions and minutes model tested week by week against real results.", body))
    return "/model-accuracy/"
