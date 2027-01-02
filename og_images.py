"""Preview pictures for shared links (what WhatsApp, Messenger and X show), drawn at build time with Pillow.

build.py works without Pillow: pages then fall back to the plain pictures in static/og/.
"""
import functools
import os
import unicodedata

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
W, H = 1200, 630
INK, LIME, GREEN, ORANGE, WHITE, SOFT = "#0b1a12", "#c8f53c", "#0fa356", "#ff5a1f", "#ffffff", "#c3d3c8"
_PLAIN = str.maketrans({"Ł": "L", "ł": "l", "Đ": "D", "đ": "d", "ı": "i", "Œ": "OE", "œ": "oe"})


def clean(s):
    """The font files hold Latin-1 only: drop accents outside it."""
    return "".join(c if ord(c) < 256 else unicodedata.normalize("NFKD", c).encode("ascii", "ignore").decode() for c in str(s).translate(_PLAIN))


@functools.lru_cache(None)
def font(size, weight=900, italic=False, width=112):
    f = ImageFont.truetype(os.path.join(ROOT, "static", "fonts", "archivo-italic.woff2" if italic else "archivo.woff2"), size)
    f.set_variation_by_axes([weight, width])
    return f


def fit(text, size, max_w, **kw):
    while size > 24 and font(size, **kw).getlength(text) > max_w:
        size -= 2
    return font(size, **kw)


@functools.lru_cache(None)
def _base(sport="football"):
    im = Image.open(os.path.join(ROOT, "static", "posters", f"{sport}-night.webp")).convert("RGB")
    k = max(W / im.width, H / im.height)
    im = im.resize((round(im.width * k), round(im.height * k)))
    x, y = (im.width - W) // 2, (im.height - H) // 2
    im = im.crop((x, y, x + W, y + H))
    shade = Image.new("L", (W, 1))
    shade.putdata([round(244 - 74 * max(0, (i - 420) / (W - 420))) for i in range(W)])
    im.paste(Image.new("RGB", (W, H), INK), (0, 0), shade.resize((W, H)))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle((60, 46, 138, 96), 14, fill=GREEN)
    d.text((99, 71), "FFG", font=font(25), fill=WHITE, anchor="mm")
    x = 156
    for word, it, col in (("Fantasy", False, WHITE), ("Form", True, LIME), ("Guide", False, WHITE)):
        d.text((x, 71), word, font=font(32, italic=it), fill=col, anchor="lm")
        x += font(32, italic=it).getlength(word)
    return im


def _start(sport="football"):
    im = _base(sport).copy()
    return im, ImageDraw.Draw(im)


def _pill(d, text, x=60, y=540):
    f = font(27, 800)
    w = f.getlength(text)
    d.rounded_rectangle((x, y, x + w + 52, y + 54), 27, fill=LIME)
    d.text((x + 26, y + 27), text, font=f, fill=INK, anchor="lm")


@functools.lru_cache(None)
def _shirt(size, shirt, stripe, sleeve, band):
    s = size * 3 / 100
    im = Image.new("RGBA", (size * 3, size * 3))
    d = ImageDraw.Draw(im)
    P = lambda pts: [(x * s, y * s) for x, y in pts]
    for arm in ([(22, 20), (8, 34), (18, 46), (24, 41)], [(78, 20), (92, 34), (82, 46), (76, 41)]):
        d.polygon(P(arm), fill=sleeve or shirt)
    body = P([(22, 20), (38, 13), (44, 16.5), (50, 17.5), (56, 16.5), (62, 13), (78, 20), (78, 92), (22, 92)])
    fill = Image.new("RGBA", im.size, shirt)
    fd = ImageDraw.Draw(fill)
    if stripe:
        for x in range(29, 78, 14):
            fd.rectangle((x * s, 0, (x + 7) * s, 100 * s), fill=stripe)
    if band:
        fd.rectangle((0, 38 * s, 100 * s, 48 * s), fill=band)
    mask = Image.new("L", im.size)
    ImageDraw.Draw(mask).polygon(body, fill=255)
    im.paste(fill, (0, 0), mask)
    return im.resize((size, size), Image.LANCZOS)


def shirt(im, kit, pos, x, y, size):
    gk = pos == "GK"
    s = _shirt(size, kit.get("gk", "#e0a800") if gk else kit["shirt"], None if gk else kit.get("stripe"), None if gk else kit.get("sleeve"), None if gk else kit.get("band"))
    im.paste(s, (round(x), round(y)), s)


def title(kicker, line1, line2, sub, pill="fantasyformguide.com", sport="football"):
    im, d = _start(sport)
    d.text((60, 190), clean(kicker).upper(), font=font(28, 800), fill=LIME, anchor="lm")
    d.text((56, 275), clean(line1).upper(), font=fit(clean(line1).upper(), 104, 1080), fill=WHITE, anchor="lm")
    d.text((56, 380), clean(line2).upper(), font=fit(clean(line2).upper(), 104, 1080, italic=True), fill=LIME, anchor="lm")
    d.text((60, 480), clean(sub), font=fit(clean(sub), 34, 1080, weight=600, width=100), fill=SOFT, anchor="lm")
    _pill(d, pill)
    return im


def player(p, kit, gw):
    im, d = _start()
    d.text((60, 176), clean(f"Gameweek {gw} · {p['team']} · {p['pos']}").upper(), font=font(28, 800), fill=LIME, anchor="lm")
    nm = clean(p["name"]).upper()
    d.text((56, 262), nm, font=fit(nm, 110, 690), fill=WHITE, anchor="lm")
    d.text((60, 345), clean("Next: " + p["fx"]), font=fit(clean("Next: " + p["fx"]), 34, 690, weight=600, width=100), fill=SOFT, anchor="lm")
    for i, (v, lab) in enumerate(((f"£{p['price'] / 10:.1f}m", "price"), (f"{p['proj6']:.1f}", "next 6 gameweeks"), (f"{p['own']:.1f}%", "owned"))):
        x = 60 + i * 232
        d.rounded_rectangle((x, 392, x + 216, 500), 20, fill="#1d3226")
        d.text((x + 18, 430), v, font=font(40), fill=WHITE, anchor="lm")
        d.text((x + 18, 474), lab, font=font(21, 600, width=100), fill=SOFT, anchor="lm")
    _pill(d, "See the full projection")
    shirt(im, kit, p["pos"], 765, 60, 400)
    d.text((965, 500), f"{p['proj']:.1f}", font=font(130, italic=True), fill=LIME, anchor="mm")
    d.text((965, 586), "projected points", font=font(27, 800), fill=WHITE, anchor="mm")
    return im


def captains(top, kits, gw):
    im, d = _start()
    d.text((60, 168), f"FPL GAMEWEEK {gw}", font=font(28, 800), fill=LIME, anchor="lm")
    d.text((56, 232), "WHO GETS THE ARMBAND?", font=fit("WHO GETS THE ARMBAND?", 70, 1080), fill=WHITE, anchor="lm")
    for i, p in enumerate(top[:3]):
        x = 60 + i * 366
        d.rounded_rectangle((x, 290, x + 348, 510), 26, fill="#1d3226")
        shirt(im, kits[p["team"]], p["pos"], x + 8, 298, 130)
        d.text((x + 326, 358), f"{p['proj']:.1f}", font=font(66, italic=True), fill=LIME, anchor="rm")
        nm = clean(p["name"]).upper()
        d.text((x + 22, 446), nm, font=fit(nm, 36, 304), fill=WHITE, anchor="lm")
        d.text((x + 22, 484), clean(p["fx"]), font=fit(clean(p["fx"]), 24, 304, weight=600, width=100), fill=SOFT, anchor="lm")
    _pill(d, "See the top 25")
    return im


def clash(pairs, kits, gw, picks=None):
    """picks is a string like 'aba', or None for the plain game picture."""
    im, d = _start()
    d.text((60, 156), f"CAPTAIN CLASH · GAMEWEEK {gw}", font=font(28, 800), fill=LIME, anchor="lm")
    head = "MY CALLS. BEAT ME?" if picks else "WHO SCORES MORE?"
    d.text((56, 218), head, font=fit(head, 70, 1080), fill=WHITE, anchor="lm")
    for i, pr in enumerate(pairs[:3]):
        y = 268 + i * 88
        for side, x in (("a", 60), ("b", 636)):
            p, on = pr[side], bool(picks) and picks[i] == side
            d.rounded_rectangle((x, y, x + 504, y + 78), 20, fill=LIME if on else "#1d3226")
            shirt(im, kits.get(p["team"], {"shirt": GREEN}), p["pos"], x + 10, y + 4, 70)
            nm = clean(p["name"]).upper()
            d.text((x + 94, y + 39), nm, font=fit(nm, 36, 390), fill=INK if on else (WHITE if not picks else "#8ea396"), anchor="lm")
        d.text((600, y + 39), "V", font=font(28, italic=True), fill=SOFT, anchor="mm")
    _pill(d, "Make your calls, free")
    return im


def score(kicker, big, line, pill, col=LIME):
    im, d = _start()
    d.text((60, 190), clean(kicker).upper(), font=font(30, 800), fill=LIME, anchor="lm")
    d.text((54, 335), big, font=font(230, italic=True), fill=col, anchor="lm")
    d.text((60, 480), clean(line).upper(), font=fit(clean(line).upper(), 58, 1080), fill=WHITE, anchor="lm")
    _pill(d, pill)
    return im
