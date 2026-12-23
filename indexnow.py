#!/usr/bin/env python3
"""Tell IndexNow (Bing, Yandex, Seznam, Naver) about every URL in the live sitemap. Run after a deploy."""
import json, re, sys, urllib.request

sys.path.insert(0, ".")
from build import INDEXNOW_KEY, SITE_URL

host = SITE_URL.split("//")[1]
xml = urllib.request.urlopen(urllib.request.Request(SITE_URL + "/sitemap.xml", headers={"User-Agent": "ffg-indexnow"}), timeout=30).read().decode()
urls = re.findall(r"<loc>([^<]+)</loc>", xml)
body = json.dumps({"host": host, "key": INDEXNOW_KEY, "keyLocation": f"{SITE_URL}/{INDEXNOW_KEY}.txt", "urlList": urls}).encode()
req = urllib.request.Request("https://api.indexnow.org/indexnow", data=body, headers={"Content-Type": "application/json; charset=utf-8"})
try:
    with urllib.request.urlopen(req, timeout=30) as r:
        print("IndexNow", r.status, len(urls), "URLs")
except urllib.error.HTTPError as e:
    print("IndexNow error", e.code, e.read()[:200])
