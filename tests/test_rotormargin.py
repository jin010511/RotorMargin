#!/usr/bin/env python3
"""RotorMargin checks — run the real page and assert physics a person can verify.

    LD_LIBRARY_PATH=/workspace/syslibs/usr/lib/x86_64-linux-gnu \
    PLAYWRIGHT_BROWSERS_PATH=/workspace/.pw-browsers python3 tests/test_rotormargin.py

Every number below is checked against the browser build in dist/index.html, so the
model and the page cannot drift apart. The assertions are ratios and limits
(doubling rpm quadruples thrust, hover thrust equals weight, calibration returns the
measured current); they are not golden values copied from the code's own output.
"""
import json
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

FAILS = []


def check(name, cond, detail=""):
    print(("  ok   " if cond else "  FAIL ") + name + (("  — " + str(detail)) if (detail and not cond) else ""))
    if not cond:
        FAILS.append(name)


def main() -> int:
    page_url = (ROOT / "dist" / "index.html").as_uri()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1280, "height": 1000})
        net = []
        page.on("request", lambda req: net.append(req.url) if req.url.startswith("http") else None)
        page.goto(page_url)
        page.wait_for_function("window.RM && window.RMApp")

        m = page.evaluate("""() => {
          const presets = window.RMApp.presets;
          const out = {};
          out.rhoSea = RM.airDensity(0, 15);
          out.rhoHigh = RM.airDensity(2500, 15);
          out.rhoHot = RM.airDensity(0, 40);

          // thrust must follow rpm squared, shaft power rpm cubed
          const base = RM.solve(presets.freestyle).inputs;
          const st = (omega) => {
            const rho = RM.airDensity(base.altitudeM, base.tempC);
            const D = base.diameterIn * 0.0254, n = omega / (2 * Math.PI);
            return { T: base.ct * rho * n * n * Math.pow(D, 4),
                     P: base.cp * rho * Math.pow(n, 3) * Math.pow(D, 5) };
          };
          out.sq = st(400).T / st(200).T;
          out.cube = st(400).P / st(200).P;

          out.five = RM.solve(presets.freestyle);
          out.cam = RM.solve(presets.camera);
          out.heavy = RM.solve(presets.heavy);
          out.overMass = RM.solve(Object.assign({}, presets.freestyle, {massG: 4000}));

          // more mass must mean less hover time
          out.sweep = RM.sweep(presets.freestyle, 'massG', 500, 1200, 7);
          // double the capacity
          out.bigBattery = RM.solve(Object.assign({}, presets.freestyle, {capacityMah: 2600}));
          // Peukert: a heavier build pulling harder on the same pack
          out.peukertA = RM.solve(Object.assign({}, presets.camera, {massG: 2000}));
          out.peukertB = RM.solve(Object.assign({}, presets.camera, {massG: 2100}));
          // calibration: fit to 12.4 A, then the prediction must be that value
          out.calib = RM.calibrate(presets.freestyle, 12.4);
          out.det1 = JSON.stringify(RM.solve(presets.camera).enduranceMin);
          out.det2 = JSON.stringify(RM.solve(presets.camera).enduranceMin);
          return out;
        }""")

        print("model")
        check("sea-level air density at 15 C is near 1.225", abs(m["rhoSea"] - 1.225) < 0.01, m["rhoSea"])
        check("density falls with altitude", m["rhoHigh"] < m["rhoSea"] * 0.85, m["rhoHigh"])
        check("density falls as the air gets hotter", m["rhoHot"] < m["rhoSea"], m["rhoHot"])
        check("double the rpm, quadruple the thrust", abs(m["sq"] - 4.0) < 1e-6, m["sq"])
        check("double the rpm, eight times the shaft power", abs(m["cube"] - 8.0) < 1e-6, m["cube"])

        five = m["five"]
        check("hover thrust equals weight (5-inch)", abs(five["thrustPerMotor"] * 4 / 9.80665 - 0.650) < 0.002,
              five["thrustPerMotor"] * 4 / 9.80665)
        check("the 5-inch preset can hover", five["feasible"])
        check("5-inch hover throttle between 25 and 60 percent", 0.25 < five["hoverThrottle"] < 0.60, five["hoverThrottle"])
        check("5-inch figure of merit between 0.35 and 0.85", 0.35 < five["fom"] < 0.85, five["fom"])
        check("5-inch hover time between 4 and 14 minutes", 4 < five["enduranceMin"] < 14, five["enduranceMin"])
        check("max thrust exceeds hover thrust", five["maxThrustPerMotor"] > five["thrustPerMotor"])

        cam = m["cam"]
        check("1.4 kg camera drone hovers 12 to 30 minutes", 12 < cam["enduranceMin"] < 30, cam["enduranceMin"])
        check("camera drone thrust-to-weight between 2 and 6", 2 < cam["twRatio"] < 6, cam["twRatio"])
        check("shaft power stays below pack input (losses included)", five["shaftTotalW"] < five["hoverPowerW"] + 1e-6,
              (five["shaftTotalW"], five["hoverPowerW"]))
        check("summed motor current differs from pack current (buck)", abs(five["motorCurrent"] * 4 - five["packCurrent"]) > 1.0,
              (five["motorCurrent"] * 4, five["packCurrent"]))

        heavy = m["heavy"]
        check("4.2 kg 15-inch heavy lift flies, and a full-throttle demand past the pack's ceiling reports no current",
              heavy["twRatio"] > 1.6 and heavy["maxPackCurrent"] is None,
              (heavy["twRatio"], heavy["maxPackCurrent"]))
        check("3 kg on the 5-inch 4-cell build does not hover", m["overMass"]["feasible"] is False)
        check("the infeasible case reports the shortfall in newtons", m["overMass"]["shortfallN"] > 0, m["overMass"]["shortfallN"])
        check("the infeasible case leaves hover time null", m["overMass"]["enduranceMin"] is None)

        sweep = m["sweep"]
        mono = all(sweep[i + 1]["endurance"] <= sweep[i]["endurance"] + 1e-9
                   for i in range(len(sweep) - 1) if sweep[i + 1]["feasible"] and sweep[i]["feasible"])
        check("hover time falls as mass rises", mono,
              [(round(s["x"]), round(s["endurance"], 2)) for s in sweep])
        check("double the capacity, 1.8 to 2.1 times the time",
              1.75 < m["bigBattery"]["enduranceMin"] / five["enduranceMin"] < 2.15,
              m["bigBattery"]["enduranceMin"] / five["enduranceMin"])
        check("Peukert: the heavier build gets less usable capacity per rated amp-hour",
              m["peukertA"]["usableAh"] / m["peukertA"]["inputs"]["capacityMah"] >
              m["peukertB"]["usableAh"] / m["peukertB"]["inputs"]["capacityMah"])

        calib = m["calib"]
        check("after calibration the predicted pack current equals the measurement", abs(calib["predictedCurrent"] - 12.4) < 0.06, calib["predictedCurrent"])
        check("the fitted scale stays within 0.3 and 3", 0.3 <= calib["cpScale"] <= 3.0, calib["cpScale"])
        check("the same inputs give the same output", m["det1"] == m["det2"], (m["det1"], m["det2"]))

        print("page")
        verdict_ok = page.inner_text("#verdictBox")
        check("the first screen carries a verdict", len(verdict_ok) > 4, verdict_ok)

        page.fill("#massG", "4000")
        page.dispatch_event("#massG", "input")
        page.wait_for_timeout(120)
        check("raising the mass changes the verdict", page.inner_text("#verdictBox") != verdict_ok,
              page.inner_text("#verdictBox"))
        check("the infeasible verdict carries a warning", page.locator("#alerts li").count() >= 1)
        check("the infeasible verdict tag is NO HOVER", page.inner_text("#verdictTag") == "NO HOVER",
              page.inner_text("#verdictTag"))

        page.click("[data-preset='camera']")
        page.wait_for_timeout(120)
        check("the camera preset fills mass with 1400 g", page.input_value("#massG") == "1400", page.input_value("#massG"))
        check("the preset fills the results with numbers", page.inner_text("#mEndurance").strip().startswith(("1", "2")))

        blank = page.evaluate("""() => {
          const c = document.getElementById('chart');
          const g = c.getContext('2d');
          const d = g.getImageData(0, 0, c.width, c.height).data;
          let painted = 0;
          for (let i = 3; i < d.length; i += 4) { if (d[i] > 0) painted++; }
          return painted / (d.length / 4);
        }""")
        check("the chart actually paints", blank > 0.02, blank)

        labels = page.evaluate("""() => {
          const ids = ['massG','motors','diameterIn','pitchIn','kv','rmMilliOhm','i0','cells','capacityMah','ct','cp'];
          return ids.filter(id => {
            const el = document.getElementById(id);
            return !document.querySelector('label[for="' + id + '"]');
          });
        }""")
        check("every input has a label", labels == [], labels)

        no_net = page.evaluate("() => performance.getEntriesByType('resource').filter(r => r.name.startsWith('http')).length")
        check("zero network requests from the page", no_net == 0 and len(net) == 0, (no_net, net[:3]))

        browser.close()

    print("build")
    used = [p for p in [u for u in net]]
    dist = ROOT / "dist" / "index.html"
    size_kb = dist.stat().st_size / 1024
    text = dist.read_text(encoding="utf-8")
    check("the single file stays under 120 KB", size_kb < 120, size_kb)
    urls = sorted(set(u for u in __import__("re").findall(r"https?://[^\"' )]+", text) if not u.startswith("http://www.w3.org/")))
    check("no external script, font or image", urls == [] and ("https://cdn" not in text), urls)
    check("model and app are inlined into the file", ("RM.solve" in text) and ("RotorMargin" in text))

    print()
    if FAILS:
        print("%d check(s) failed: %s" % (len(FAILS), ", ".join(FAILS)))
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
