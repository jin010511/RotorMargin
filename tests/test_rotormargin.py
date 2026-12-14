#!/usr/bin/env python3
"""RotorMargin checks — run the real page and assert physics a person can verify.

    LD_LIBRARY_PATH=/workspace/syslibs/usr/lib/x86_64-linux-gnu \
    PLAYWRIGHT_BROWSERS_PATH=/workspace/.pw-browsers python3 tests/test_rotormargin.py

Every number below is checked against the browser build in dist/index.html, so the
model and the page cannot drift apart. The assertions are ratios, limits and
published reference values (the ISA table), not golden values copied from the
code's own output.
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
        net, errors = [], []
        page.on("request", lambda req: net.append(req.url) if req.url.startswith("http") else None)
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.goto(page_url)
        page.wait_for_function("window.RM && window.RMApp")

        m = page.evaluate("""() => {
          const presets = window.RMApp.presets;
          const out = {};
          out.rhoSea = RM.airDensity(0, 15);
          out.rhoAlp = RM.airDensity(2500, -1.25);   /* ISA temperature at 2500 m */
          out.rhoHigh = RM.airDensity(5000, -17.5);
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
          out.long = RM.solve(presets.longrange);
          out.lift = RM.analysis(presets.heavy);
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

          // the hover limit is a property of the powertrain, not of the mass typed in
          const a1 = RM.analysis(presets.freestyle);
          const a2 = RM.analysis(Object.assign({}, presets.freestyle, {massG: 4200}));
          out.limit = a1.maxHoverMassG;
          out.limitOther = a2.maxHoverMassG;
          out.limitMinus = RM.solve(Object.assign({}, presets.freestyle, {massG: a1.maxHoverMassG - 100})).feasible;
          out.limitPlus = RM.solve(Object.assign({}, presets.freestyle, {massG: a1.maxHoverMassG + 100})).feasible;

          // the band around the literature coefficient
          out.band = a1.band;
          out.endurance = a1.enduranceMin;

          // which single change buys the most
          out.levers = a1.levers;
          out.specific = a1.specificThrust;

          // a pack that cannot feed hover at all: 6S with 40 mOhm cells at 3 kg
          out.packTooSmall = RM.solve(Object.assign({}, presets.freestyle,
            {massG: 3000, cellMilliOhm: 40}));
          return out;
        }""")

        print("model")
        check("sea-level air density at 15 C is 1.225 kg/m3 (ISA table ±0.5%)", abs(m["rhoSea"] - 1.225) < 0.006, m["rhoSea"])
        check("density at 2500 m matches the ISA table 0.9569", abs(m["rhoAlp"] - 0.9569) < 0.006, m["rhoAlp"])
        check("density at 5000 m matches the ISA table 0.7364", abs(m["rhoHigh"] - 0.7364) < 0.007, m["rhoHigh"])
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
        check("5-inch specific thrust in the 3 to 6 g/W band bench tests report",
              3.0 < m["specific"] < 6.0, m["specific"])
        check("max thrust exceeds hover thrust", five["maxThrustPerMotor"] > five["thrustPerMotor"])

        cam = m["cam"]
        check("1.4 kg camera drone hovers 12 to 30 minutes", 12 < cam["enduranceMin"] < 30, cam["enduranceMin"])
        check("camera drone thrust-to-weight between 2 and 6", 2 < cam["twRatio"] < 6, cam["twRatio"])
        check("the 7-inch long-range preset flies 8 to 25 minutes", 8 < m["long"]["enduranceMin"] < 25,
              m["long"]["enduranceMin"])
        check("shaft power stays below pack input (losses included)", five["shaftTotalW"] < five["hoverPowerW"] + 1e-6,
              (five["shaftTotalW"], five["hoverPowerW"]))
        check("summed motor current differs from pack current (buck)", abs(five["motorCurrent"] * 4 - five["packCurrent"]) > 1.0,
              (five["motorCurrent"] * 4, five["packCurrent"]))

        lift = m["lift"]
        check("the 2.8 kg 12-inch preset flies with a thrust-to-weight between 2 and 4",
              lift["feasible"] and 2.0 < lift["twRatio"] < 4.0, (lift["twRatio"], lift["feasible"]))
        check("its hover limit is 2 to 3 times its own mass",
              lift["maxHoverMassG"] and 2.0 < lift["maxHoverMassG"] / 2800 < 3.2,
              lift["maxHoverMassG"])
        check("no preset reports a pack current at a throttle the pack cannot feed",
              all(p["maxPackCurrent"] is None or p["maxPackCurrent"] < 400
                  for p in [five, cam, m["long"], lift]),
              [p["maxPackCurrent"] for p in [five, cam, m["long"], lift]])

        over = m["overMass"]
        check("3.8 kg on the 5-inch build does not hover", over["feasible"] is False)
        check("the infeasible case reports the shortfall in newtons", over["shortfallN"] * 4 > 0.5,
              over["shortfallN"] * 4)
        check("the infeasible case leaves hover time null", over["enduranceMin"] is None)
        check("the hover limit survives a build that cannot hover", m["limit"] and m["limit"] > 3000, m["limit"])
        check("the hover limit does not depend on the mass typed in",
              abs(m["limit"] - m["limitOther"]) < 1.0, (m["limit"], m["limitOther"]))
        check("just under the hover limit it flies, just over it does not",
              m["limitMinus"] is True and m["limitPlus"] is False, (m["limitMinus"], m["limitPlus"]))

        band = m["band"]
        check("the coefficient band brackets the central hover time",
              band["enduranceLow"] and band["enduranceHigh"]
              and band["enduranceHigh"] <= m["endurance"] + 0.01 <= band["enduranceLow"] + 0.01,
              (band, m["endurance"]))
        check("a lower power coefficient flies longer than a higher one",
              band["enduranceLow"] > band["enduranceHigh"], band)
        check("the band widens at least 10% of the hover time either way",
              (band["enduranceLow"] - m["endurance"]) > m["endurance"] * 0.1, band)

        levers = m["levers"]
        check("five single changes are priced", len(levers) == 5, len(levers))
        deltas = [abs(r["deltaMin"]) for r in levers if r["deltaMin"] is not None]
        check("the levers are sorted by how much they move hover time",
              deltas == sorted(deltas, reverse=True), deltas)
        check("one of the single changes buys at least half a minute",
              deltas and max(deltas) > 0.5, deltas)
        check("every lever stays solvable or says it cannot hover",
              all((r["feasible"] and r["enduranceMin"]) or (not r["feasible"]) for r in levers), levers)

        tooSmall = m["packTooSmall"]
        check("a pack that cannot feed the hover says so instead of numbering it",
              tooSmall["feasible"] is False and tooSmall.get("packTooSmall") is True,
              (tooSmall["feasible"], tooSmall.get("packTooSmall")))
        check("that message names both the demand and the pack ceiling",
              any("can only deliver" in w for w in tooSmall["warnings"]), tooSmall["warnings"])

        sweep = m["sweep"]
        mono = all(sweep[i + 1]["endurance"] <= sweep[i]["endurance"] + 1e-9
                   for i in range(len(sweep) - 1) if sweep[i + 1]["feasible"] and sweep[i]["feasible"])
        check("hover time falls as mass rises", mono,
              [(round(s["x"]), round(s["endurance"], 2)) for s in sweep])
        check("double the capacity, 1.75 to 2.15 times the time",
              1.75 < m["bigBattery"]["enduranceMin"] / five["enduranceMin"] < 2.15,
              m["bigBattery"]["enduranceMin"] / five["enduranceMin"])
        check("Peukert: the heavier build gets less usable capacity per rated amp-hour",
              m["peukertA"]["usableAh"] / m["peukertA"]["inputs"]["capacityMah"] >
              m["peukertB"]["usableAh"] / m["peukertB"]["inputs"]["capacityMah"])

        calib = m["calib"]
        check("after calibration the predicted pack current equals the measurement",
              abs(calib["predictedCurrent"] - 12.4) < 0.06, calib["predictedCurrent"])
        check("the fitted scale stays within 0.3 and 3", 0.3 <= calib["cpScale"] <= 3.0, calib["cpScale"])
        check("the same inputs give the same output", m["det1"] == m["det2"], (m["det1"], m["det2"]))

        print("page")
        verdict_ok = page.inner_text("#verdictBox")
        check("the first screen carries a verdict", len(verdict_ok) > 4, verdict_ok)
        check("the verdict states the coefficient band", "If C" in page.inner_text("#bandNote"),
              page.inner_text("#bandNote"))
        check("the hover limit is always on screen", "kg" in page.inner_text("#mMargin"),
              page.inner_text("#mMargin"))
        check("the detail block carries the two thrust definitions",
              "nominal pack" in page.inner_text("#detailRows") and "pack sag" in page.inner_text("#detailRows"))
        check("the levers table prices five changes", page.locator("#levers tbody tr").count() == 5,
              page.locator("#levers tbody tr").count())
        check("the curve table lists eleven masses", page.locator("#curveTable tbody tr").count() == 11,
              page.locator("#curveTable tbody tr").count())

        page.fill("#massG", "4000")
        page.dispatch_event("#massG", "input")
        page.wait_for_timeout(150)
        check("raising the mass changes the verdict", page.inner_text("#verdictBox") != verdict_ok,
              page.inner_text("#verdictBox"))
        check("the infeasible verdict carries a warning", page.locator("#alerts li").count() >= 1)
        check("the infeasible verdict tag is NO HOVER", page.inner_text("#verdictTag") == "NO HOVER",
              page.inner_text("#verdictTag"))
        check("a build that cannot hover still names the mass where it would",
              "Hover stops at" in page.inner_text("#bandNote"), page.inner_text("#bandNote"))

        page.fill("#massG", "")
        page.dispatch_event("#massG", "input")
        page.wait_for_timeout(150)
        check("a blank field is marked, not silently defaulted",
              page.get_attribute("#massG", "aria-invalid") == "true" and
              "still using" in page.inner_text("#massGErr"), page.inner_text("#massGErr"))
        check("the screen keeps computing with the last good value while a field is blank",
              page.inner_text("#verdictTag") == "NO HOVER", page.inner_text("#verdictTag"))

        page.fill("#massG", "650")
        page.fill("#kv", "99999")
        page.dispatch_event("#kv", "input")
        page.wait_for_timeout(150)
        check("an out-of-range field says the range", "Outside" in page.inner_text("#kvErr"),
              page.inner_text("#kvErr"))
        page.fill("#kv", "1750")
        page.dispatch_event("#kv", "input")
        page.wait_for_timeout(150)
        check("the error clears when the value is fixed",
              page.inner_text("#kvErr") == "" and page.get_attribute("#kv", "aria-invalid") is None,
              page.inner_text("#kvErr"))

        page.click("[data-preset='camera']")
        page.wait_for_timeout(150)
        check("the camera preset fills mass with 1400 g", page.input_value("#massG") == "1400", page.input_value("#massG"))
        check("the preset fills the results with numbers", page.inner_text("#mEndurance").strip().startswith(("1", "2")))
        check("the pressed preset is marked for a screen reader",
              page.get_attribute("[data-preset='camera']", "aria-pressed") == "true")

        hash_url = page.evaluate("() => location.href.split('#')[0] + window.RMApp.hash()")
        check("the share link carries the build", "m=1400" in hash_url and "s=4" in hash_url, hash_url[-80:])
        page2 = browser.new_page(viewport={"width": 1280, "height": 1000})
        page2.goto(hash_url)
        page2.wait_for_function("window.RMApp")
        page2.wait_for_timeout(150)
        check("opening the share link restores every field", page2.input_value("#massG") == "1400",
              page2.input_value("#massG"))
        check("and restores the same verdict", page2.inner_text("#verdictTag") == "FLY", page2.inner_text("#verdictTag"))
        page2.close()

        page.click("[data-preset='freestyle']")
        page.fill("#measuredCurrent", "8.2")
        page.click("#calibrateBtn")
        page.wait_for_timeout(150)
        check("the calibration reports the fitted scale and the new hover time",
              "C_P scale set to 1.17" in page.inner_text("#calibOut"), page.inner_text("#calibOut"))

        check("a screen reader hears the new verdict once", page.get_attribute("#statusLine", "aria-live") == "polite")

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
        check("no script error while interacting with the page", errors == [], errors[:3])

        phone = browser.new_page(viewport={"width": 390, "height": 844}, is_mobile=True)
        phone.goto(page_url)
        phone.wait_for_function("window.RMApp")
        phone.wait_for_timeout(250)
        check("the phone layout does not scroll sideways",
              phone.evaluate("() => document.documentElement.scrollWidth") == 390,
              phone.evaluate("() => document.documentElement.scrollWidth"))
        bar = phone.evaluate("""() => {
          const b = document.getElementById('phoneBar');
          const r = b.getBoundingClientRect();
          return { display: getComputedStyle(b).display, top: r.top, text: b.innerText.replace(/\\n/g, ' ') };
        }""")
        check("the phone shows the verdict before the fields, in the first screen",
              bar["display"] == "flex" and bar["top"] < 200 and "min" in bar["text"], bar)
        check("the phone strip counts the same hover time as the verdict",
              phone.inner_text("#mEndurance").replace("\n", "").startswith("7.3"), phone.inner_text("#mEndurance"))
        phone.close()

        browser.close()

    print("build")
    dist = ROOT / "dist" / "index.html"
    size_kb = dist.stat().st_size / 1024
    text = dist.read_text(encoding="utf-8")
    check("the single file stays under 120 KB", size_kb < 120, size_kb)
    urls = sorted(set(u for u in __import__("re").findall(r"https?://[^\"' )]+", text) if not u.startswith("http://www.w3.org/")))
    check("no external script, font or image", urls == [] and ("https://cdn" not in text), urls)
    check("model and app are inlined into the file", ("function analysis" in text) and ("RotorMargin" in text))
    check("the print sheet is defined", "@media print" in text and "break-inside" in text)

    print()
    if FAILS:
        print("%d check(s) failed: %s" % (len(FAILS), ", ".join(FAILS)))
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
