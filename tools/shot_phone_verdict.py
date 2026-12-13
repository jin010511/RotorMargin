import os
from pathlib import Path
ROOT = Path(__file__).resolve().parents[1]
syslibs = "/workspace/syslibs/usr/lib/x86_64-linux-gnu"
if Path(syslibs).exists():
    prev = os.environ.get("LD_LIBRARY_PATH") or ""
    os.environ["LD_LIBRARY_PATH"] = syslibs + (":" + prev if prev else "")
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/workspace/.pw-browsers")
from playwright.sync_api import sync_playwright
url = (ROOT/'dist'/'index.html').as_uri()
with sync_playwright() as pw:
    b = pw.chromium.launch()
    p = b.new_page(viewport={"width":390,"height":844}, device_scale_factor=3, is_mobile=True)
    p.goto(url); p.wait_for_function("window.RMApp"); p.wait_for_timeout(400)
    p.evaluate("window.scrollTo(0, document.querySelector('#verdict').getBoundingClientRect().top + window.scrollY - 16)")
    p.wait_for_timeout(400)
    p.screenshot(path=str(ROOT/'screens'/'06-phone-verdict.png'))
    b.close()
print("ok")
