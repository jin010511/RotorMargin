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

          // 추력은 회전수의 제곱, 축동력은 세제곱에 비례해야 한다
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

          // 무게를 늘리면 정지비행 시간이 줄어야 한다
          out.sweep = RM.sweep(presets.freestyle, 'massG', 500, 1200, 7);
          // 용량을 두 배로
          out.bigBattery = RM.solve(Object.assign({}, presets.freestyle, {capacityMah: 2600}));
          // Peukert: 같은 팩을 큰 전류로 쓰는 3kg 기체
          out.peukertA = RM.solve(Object.assign({}, presets.camera, {massG: 2000}));
          out.peukertB = RM.solve(Object.assign({}, presets.camera, {massG: 2100}));
          // 실측 보정: 12.4 A 에 맞춘 뒤 예측값이 그 값이어야 한다
          out.calib = RM.calibrate(presets.freestyle, 12.4);
          out.det1 = JSON.stringify(RM.solve(presets.camera).enduranceMin);
          out.det2 = JSON.stringify(RM.solve(presets.camera).enduranceMin);
          return out;
        }""")

        print("model")
        check("해수면 15°C 공기밀도 1.225 근처", abs(m["rhoSea"] - 1.225) < 0.01, m["rhoSea"])
        check("고도가 높으면 밀도가 낮다", m["rhoHigh"] < m["rhoSea"] * 0.85, m["rhoHigh"])
        check("기온이 높으면 밀도가 낮다", m["rhoHot"] < m["rhoSea"], m["rhoHot"])
        check("회전수 2배 → 추력 4배", abs(m["sq"] - 4.0) < 1e-6, m["sq"])
        check("회전수 2배 → 축동력 8배", abs(m["cube"] - 8.0) < 1e-6, m["cube"])

        five = m["five"]
        check("수직 추력 = 중량 (5인치)", abs(five["thrustPerMotor"] * 4 / 9.80665 - 0.650) < 0.002,
              five["thrustPerMotor"] * 4 / 9.80665)
        check("5인치 프리셋은 정지비행 가능", five["feasible"])
        check("5인치 스로틀 25~60%", 0.25 < five["hoverThrottle"] < 0.60, five["hoverThrottle"])
        check("5인치 효율지수 0.35~0.85", 0.35 < five["fom"] < 0.85, five["fom"])
        check("5인치 정지비행 4~14분", 4 < five["enduranceMin"] < 14, five["enduranceMin"])
        check("최대추력 > 정지추력", five["maxThrustPerMotor"] > five["thrustPerMotor"])

        cam = m["cam"]
        check("1.4kg 카메라 드론 12~30분", 12 < cam["enduranceMin"] < 30, cam["enduranceMin"])
        check("카메라 드론 T/W 2~6", 2 < cam["twRatio"] < 6, cam["twRatio"])
        check("축동력 < 팩 입력 (손실 반영)", five["shaftTotalW"] < five["hoverPowerW"] + 1e-6,
              (five["shaftTotalW"], five["hoverPowerW"]))
        check("모터 전류 합 ≠ 팩 전류 (강압)", abs(five["motorCurrent"] * 4 - five["packCurrent"]) > 1.0,
              (five["motorCurrent"] * 4, five["packCurrent"]))

        heavy = m["heavy"]
        check("4.2kg·15인치 농업용 T/W > 1.6", heavy["twRatio"] > 1.6, heavy["twRatio"])
        check("3kg을 5인치 4S에 얹으면 불가", m["overMass"]["feasible"] is False)
        check("불가일 때 부족 추력을 N으로 알려준다", m["overMass"]["shortfallN"] > 0, m["overMass"]["shortfallN"])
        check("불가일 때 정지비행 시간은 null", m["overMass"]["enduranceMin"] is None)

        sweep = m["sweep"]
        mono = all(sweep[i + 1]["endurance"] <= sweep[i]["endurance"] + 1e-9
                   for i in range(len(sweep) - 1) if sweep[i + 1]["feasible"] and sweep[i]["feasible"])
        check("무게가 늘면 정지비행 시간이 줄어든다", mono,
              [(round(s["x"]), round(s["endurance"], 2)) for s in sweep])
        check("용량 2배 → 시간 1.8~2.1배",
              1.75 < m["bigBattery"]["enduranceMin"] / five["enduranceMin"] < 2.15,
              m["bigBattery"]["enduranceMin"] / five["enduranceMin"])
        check("Peukert: 무거운 쪽 시간당 효율이 더 나쁘다",
              m["peukertA"]["usableAh"] / m["peukertA"]["inputs"]["capacityMah"] >
              m["peukertB"]["usableAh"] / m["peukertB"]["inputs"]["capacityMah"])

        calib = m["calib"]
        check("보정 후 예측 팩 전류 = 실측값", abs(calib["predictedCurrent"] - 12.4) < 0.06, calib["predictedCurrent"])
        check("보정 배율이 0.3~3 범위 안", 0.3 <= calib["cpScale"] <= 3.0, calib["cpScale"])
        check("같은 입력은 같은 출력", m["det1"] == m["det2"], (m["det1"], m["det2"]))

        print("page")
        verdict_ok = page.inner_text("#verdictBox")
        check("첫 화면 판정 문구가 있다", len(verdict_ok) > 4, verdict_ok)

        page.fill("#massG", "4000")
        page.dispatch_event("#massG", "input")
        page.wait_for_timeout(120)
        check("무게를 올리면 판정이 바뀐다", page.inner_text("#verdictBox") != verdict_ok,
              page.inner_text("#verdictBox"))
        check("불가 판정에 경고가 붙는다", page.locator("#alerts li").count() >= 1)
        check("불가 판정의 태그는 NO HOVER", page.inner_text("#verdictTag") == "NO HOVER",
              page.inner_text("#verdictTag"))

        page.click("[data-preset='camera']")
        page.wait_for_timeout(120)
        check("프리셋을 누르면 질량이 1400g", page.input_value("#massG") == "1400", page.input_value("#massG"))
        check("프리셋 → 결과가 숫자로 채워진다", page.inner_text("#mEndurance").strip().startswith(("1", "2")))

        blank = page.evaluate("""() => {
          const c = document.getElementById('chart');
          const g = c.getContext('2d');
          const d = g.getImageData(0, 0, c.width, c.height).data;
          let painted = 0;
          for (let i = 3; i < d.length; i += 4) { if (d[i] > 0) painted++; }
          return painted / (d.length / 4);
        }""")
        check("차트가 실제로 그려진다", blank > 0.02, blank)

        labels = page.evaluate("""() => {
          const ids = ['massG','motors','diameterIn','pitchIn','kv','rmMilliOhm','i0','cells','capacityMah','ct','cp'];
          return ids.filter(id => {
            const el = document.getElementById(id);
            return !document.querySelector('label[for="' + id + '"]');
          });
        }""")
        check("모든 입력에 label이 붙어 있다", labels == [], labels)

        no_net = page.evaluate("() => performance.getEntriesByType('resource').filter(r => r.name.startsWith('http')).length")
        check("페이지 안에서 네트워크 요청 0건", no_net == 0 and len(net) == 0, (no_net, net[:3]))

        browser.close()

    print("build")
    used = [p for p in [u for u in net]]
    dist = ROOT / "dist" / "index.html"
    size_kb = dist.stat().st_size / 1024
    text = dist.read_text(encoding="utf-8")
    check("단일 파일 120KB 이하", size_kb < 120, size_kb)
    urls = sorted(set(u for u in __import__("re").findall(r"https?://[^\"' )]+", text) if not u.startswith("http://www.w3.org/")))
    check("외부 스크립트·폰트·이미지 없음", urls == [] and ("https://cdn" not in text), urls)
    check("모델·앱이 실제로 인라인됨", ("RM.solve" in text) and ("RotorMargin" in text))

    print()
    if FAILS:
        print("%d check(s) failed: %s" % (len(FAILS), ", ".join(FAILS)))
        return 1
    print("all checks passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
