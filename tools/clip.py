"""Record a vertical (1080x1920) social clip of one of the site's 3D scenes.

Renders the scene frame by frame at a fixed time step (smooth whatever the machine),
then joins the frames into an MP4 with ffmpeg. Nothing is posted anywhere.

  python tools/clip.py                       # this week's top three captains podium
  python tools/clip.py --page /captain-clash/ --title "Who do you captain?" --seconds 10

Needs: playwright (with chromium) and ffmpeg. Serve the built site first:
  python3 -m http.server 8765 --directory site
"""
import argparse, asyncio, os, shutil, subprocess, tempfile, json, re, urllib.parse
from datetime import date
from playwright.async_api import async_playwright

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


async def record(url, out, seconds, fps):
    tmp = tempfile.mkdtemp(prefix="clip_")
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--use-angle=metal", "--enable-gpu", "--ignore-gpu-blocklist"])
        pg = await b.new_page(viewport={"width": 540, "height": 960}, device_scale_factor=2)
        await pg.add_init_script("localStorage.setItem('ffg_consent','no')")
        await pg.goto(url)
        await pg.wait_for_function("window.__clipReady === true", timeout=30000)
        await pg.wait_for_timeout(500)
        n = int(seconds * fps)
        for i in range(n):
            await pg.evaluate(f"window.__clipFrame({i / fps})")
            await pg.screenshot(path=os.path.join(tmp, f"f{i:05d}.jpg"), type="jpeg", quality=92)
        await b.close()
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", os.path.join(tmp, "f%05d.jpg"),
                    "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "19", "-preset", "slow", "-movflags", "+faststart", out], check=True)
    shutil.rmtree(tmp)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--page", default="/captains/")
    ap.add_argument("--kicker", default=None)
    ap.add_argument("--title", default=None)
    ap.add_argument("--seconds", type=float, default=12)
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--host", default="http://localhost:8765")
    a = ap.parse_args()
    if a.page == "/captains/" and not a.title:
        html = open(os.path.join(ROOT, "site", "captains", "index.html")).read()
        gw = re.search(r"Gameweek (\d+)", html)
        a.kicker = a.kicker or (f"FPL · Gameweek {gw.group(1)}" if gw else "FPL")
        a.title = "Top 3 captains"
    q = {"clip": "1", "tod": "day"}
    if a.kicker: q["k"] = a.kicker
    if a.title: q["h"] = a.title
    os.makedirs(os.path.join(ROOT, "clips"), exist_ok=True)
    name = a.page.strip("/").replace("/", "-") or "home"
    out = os.path.join(ROOT, "clips", f"{date.today().isoformat()}_{name}.mp4")
    asyncio.run(record(a.host + a.page + "?" + urllib.parse.urlencode(q), out, a.seconds, a.fps))
    print(out)


if __name__ == "__main__":
    main()
