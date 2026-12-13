#!/usr/bin/env python3
"""Screenshots for the Devpost gallery, taken from dist/index.html.

    python3 tools/shots.py
"""
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
syslibs = "/workspace/syslibs/usr/lib/x86_64-linux-gnu"
if Path(syslibs).exists():
    prev = os.environ.get("LD_LIBRARY_PATH") or ""
    os.environ["LD_LIBRARY_PATH"] = syslibs + (":" + prev if prev else "")
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/workspace/.pw-browsers")

from playwright.sync_api import sync_playwright  # noqa: E402

SHOTS = ROOT / "screens"


def main():
    SHOTS.mkdir(exist_ok=True)
    url = (ROOT / "dist" / "index.html").as_uri()
    with sync_playwright() as pw:
        b = pw.chromium.launch()

        page = b.new_page(viewport={"width": 1320, "height": 1080}, device_scale_factor=2)
        page.goto(url)
        page.wait_for_function("window.RMApp")
        page.wait_for_timeout(350)
        page.screenshot(path=str(SHOTS / "01-freestyle-verdict.png"), full_page=True)

        page.click("[data-preset='camera']")
        page.wait_for_timeout(250)
        page.screenshot(path=str(SHOTS / "02-camera-drone.png"), full_page=True)

        page.fill("#massG", "6500")
        page.dispatch_event("#massG", "input")
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(250)
        page.locator("#verdict").screenshot(path=str(SHOTS / "03-no-hover.png"))

        page.click("[data-preset='freestyle']")
        page.fill("#measuredCurrent", "8.6")
        page.click("#calibrateBtn")
        page.wait_for_timeout(250)
        page.evaluate("window.scrollTo(0,0)")
        page.evaluate("document.querySelector('.alerts') && document.querySelector('.calib').closest('.panel').scrollIntoView({block:'center'})")
        page.wait_for_timeout(300)
        page.locator(".calib").locator("xpath=..").screenshot(path=str(SHOTS / "04-calibration.png"))

        page.evaluate("window.scrollTo(0,0)")
        page.click("[data-preset='heavy']")
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(250)
        page.screenshot(path=str(SHOTS / "05-heavy-lift.png"))

        # 3:2 thumbnail
        page.set_viewport_size({"width": 1200, "height": 800})
        page.click("[data-preset='camera']")
        page.evaluate("window.scrollTo(0,0)")
        page.wait_for_timeout(300)
        page.screenshot(path=str(SHOTS / "thumbnail-3x2.png"))

        # phone screen
        phone = b.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=3, is_mobile=True)
        phone.goto(url)
        phone.wait_for_function("window.RMApp")
        phone.wait_for_timeout(350)
        phone.screenshot(path=str(SHOTS / "06-phone.png"))

        b.close()
    for f in sorted(SHOTS.glob("*.png")):
        print(f.relative_to(ROOT), "%.0f KB" % (f.stat().st_size / 1024))


if __name__ == "__main__":
    main()
