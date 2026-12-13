#!/usr/bin/env python3
"""Record the RotorMargin demo in English at 1920x1080 from the built page.

    python3 tools/record_demo_en.py record   # drives the page, writes demo/raw-en + vo-en
    python3 tools/record_demo_en.py mux      # burns nothing, muxes voice onto the video

Same pipeline as tools/record_demo.py (Korean), with en-US narration and English
captions. Terminology rule from the owner: a 6-cell pack is said "6-cell", never
"six ess". Every number spoken here was read off the running page.
"""
from __future__ import annotations

import json
import hashlib
import os
import shutil
import subprocess
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEMO = ROOT / "demo"
SITE = (ROOT / "dist" / "index.html").as_uri()
W, H = 1920, 1080
VOICE = "en-US-AvaNeural"
RAW = DEMO / "raw-en"
VO = DEMO / "vo-en"
CUES = DEMO / "cues-en.json"
OUT = DEMO / "rotormargin-demo-en.mp4"

syslibs = "/workspace/syslibs/usr/lib/x86_64-linux-gnu"
if Path(syslibs).exists():
    prev = os.environ.get("LD_LIBRARY_PATH") or ""
    os.environ["LD_LIBRARY_PATH"] = syslibs + (":" + prev if prev else "")
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/workspace/.pw-browsers")

from playwright.sync_api import sync_playwright  # noqa: E402

OVERLAY = r"""
(() => {
  if (window.__rmOverlay) return;
  window.__rmOverlay = true;
  const CSS = `
  #__cur{position:fixed;left:-60px;top:-60px;width:30px;height:30px;z-index:2147483647;pointer-events:none;transition:transform .12s linear}
  #__cur svg{filter:drop-shadow(0 2px 3px rgba(0,0,0,.35))}
  #__rip{position:fixed;left:0;top:0;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;
    border:3px solid #0e7c6b;opacity:0;z-index:2147483646;pointer-events:none}
  #__rip.on{animation:__rp .6s ease-out}
  @keyframes __rp{0%{opacity:.9;transform:scale(.25)}100%{opacity:0;transform:scale(1.25)}}
  #__cap{position:fixed;left:50%;transform:translateX(-50%);bottom:34px;max-width:1560px;z-index:2147483645;
    display:flex;gap:20px;align-items:center;padding:20px 30px 22px;color:#fbfaf7;opacity:0;transition:opacity .18s;
    border-radius:12px;background:rgba(18,28,26,.95);box-shadow:0 18px 40px -20px rgba(0,0,0,.6);
    border-bottom:3px solid #0e7c6b;font:600 31px/1.36 "Noto Sans KR","Liberation Sans",Arial,sans-serif}
  #__cap.on{opacity:1}
  #__cap .t{flex:1}
  #__cap .n{font:700 13px/1 "Liberation Sans",Arial,sans-serif;letter-spacing:.14em;text-transform:uppercase;
    color:#8fd6c8;padding:9px 12px;border:1px solid rgba(143,214,200,.45);border-radius:999px;white-space:nowrap}
  #__end{position:fixed;inset:0;z-index:2147483644;display:none;flex-direction:column;justify-content:center;
    gap:18px;padding:0 130px;background:#fbfaf7;color:#141a1f;
    font:700 66px/1.05 "Noto Sans KR","Liberation Sans",Arial,sans-serif}
  #__end.on{display:flex}
  #__end .sub{font:400 30px/1.5 "Noto Sans KR","Liberation Sans",Arial,sans-serif;color:#3d464e;max-width:1320px}
  #__end .mono{font:400 25px/1.7 ui-monospace,Consolas,monospace;color:#0a5c4f}
  #__end .tag{font:700 16px/1 "Liberation Sans",Arial,sans-serif;letter-spacing:.18em;color:#0e7c6b}
  #__end .big{font:800 96px/1 ui-monospace,Consolas,monospace;color:#0e7c6b}
  #__hl{position:fixed;border:3px solid #0e7c6b;border-radius:10px;pointer-events:none;z-index:2147483643;
    opacity:0;transition:opacity .2s,all .3s}
  #__hl.on{opacity:1;box-shadow:0 0 0 6px rgba(14,124,107,.14)}
  `;
  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.appendChild(style);
  const cur = document.createElement('div'); cur.id = '__cur';
  cur.innerHTML = '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M4 2l14 9-6.2 1.3L9 20z" fill="#141a1f" stroke="#fff" stroke-width="1.6"/></svg>';
  const rip = document.createElement('div'); rip.id = '__rip';
  const cap = document.createElement('div'); cap.id = '__cap';
  const capT = document.createElement('div'); capT.className = 't';
  const capN = document.createElement('div'); capN.className = 'n';
  cap.append(capT, capN);
  const end = document.createElement('div'); end.id = '__end';
  const hl = document.createElement('div'); hl.id = '__hl';
  document.body.append(cur, rip, cap, end, hl);
  const move = (x, y) => { cur.style.transform = `translate(${x}px,${y}px)`; };
  document.addEventListener('mousemove', (e) => move(e.clientX, e.clientY), true);
  document.addEventListener('mousedown', (e) => {
    move(e.clientX, e.clientY);
    rip.style.left = e.clientX + 'px'; rip.style.top = e.clientY + 'px';
    rip.classList.remove('on'); void rip.offsetWidth; rip.classList.add('on');
  }, true);
  window.__rmCap = (text, tag) => { capT.textContent = text; capN.textContent = tag || ''; cap.classList.toggle('on', !!text); };
  window.__rmEnd = (on) => end.classList.toggle('on', !!on);
  window.__rmEndHtml = (html) => { end.innerHTML = html; };
  window.__rmHi = (sel) => {
    if (!sel) { hl.classList.remove('on'); return; }
    const el = document.querySelector(sel);
    if (!el) { hl.classList.remove('on'); return; }
    const r = el.getBoundingClientRect();
    hl.style.left = (r.left - 6) + 'px'; hl.style.top = (r.top - 6) + 'px';
    hl.style.width = (r.width + 12) + 'px'; hl.style.height = (r.height + 12) + 'px';
    hl.classList.add('on');
  };
})();
"""


class Rec:
    def __init__(self, page, vo_dir: Path):
        self.page = page
        self.vo_dir = vo_dir
        self.t0 = time.time()
        self.cues = []
        self.i = 0
        self._spoken = {}

    def t(self) -> float:
        return time.time() - self.t0

    def speak(self, text: str):
        # cache by text so a re-run does not re-synthesise the whole narration
        key = hashlib.sha1((VOICE + "|" + text).encode("utf-8")).hexdigest()[:8]
        path = self.vo_dir / f"en{self.i:02d}-{key}.mp3"
        try:
            if not (path.exists() and path.stat().st_size > 2000):
                subprocess.run([sys.executable, "-m", "edge_tts", "--voice", VOICE, "--text", text,
                                "--write-media", str(path)], check=True, capture_output=True)
            dur = float(subprocess.run(
                ["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(path)],
                capture_output=True, text=True).stdout.strip())
        except Exception as err:
            print("  voice failed:", err)
            dur, path = max(3.2, len(text) / 15.5), None
        return dur, path

    def cap(self, text: str, tag: str = "", extra: float = 0.35, gap: float = 0.18):
        dur, path = self.speak(text)
        self.page.evaluate("([t,g]) => window.__rmCap(t,g)", [text, tag])
        start = self.t()
        self.cues.append({"text": text, "tag": tag, "start": start,
                          "voice": str(path) if path else None, "dur": dur})
        self.i += 1
        self.page.wait_for_timeout(int(max(0.9, dur + 0.25) * 1000))
        self.page.wait_for_timeout(int(extra * 1000))
        self.page.evaluate("() => window.__rmCap('','')")
        self.page.wait_for_timeout(int(gap * 1000))

    def hold(self, seconds: float):
        self.page.wait_for_timeout(int(seconds * 1000))

    def point(self, selector: str, ms: int = 650):
        box = self.page.locator(selector).first.bounding_box()
        if not box:
            return
        x = box["x"] + min(box["width"] / 2, 200)
        y = box["y"] + box["height"] / 2
        self.page.mouse.move(x, y, steps=16)
        self.hold(ms / 1000)

    def click(self, selector: str, settle: float = 0.5, hi: str | None = None):
        self.point(selector, ms=240)
        if hi:
            self.page.evaluate("(s) => window.__rmHi(s)", hi)
        self.page.locator(selector).first.click()
        self.hold(settle)

    def highlight(self, selector: str | None, ms: int = 900):
        self.page.evaluate("(s) => window.__rmHi(s)", selector)
        self.hold(ms / 1000)

    def setnum(self, selector: str, value: str, settle: float = 0.9):
        # set through the DOM so the page does not auto-scroll the field into view
        self.page.evaluate("([s,v]) => { const el = document.querySelector(s); el.value = v;"
                           " el.dispatchEvent(new Event('input', {bubbles:true})); }", [selector, value])
        self.hold(settle)

    def scroll_to(self, y: int, settle: float = 0.75):
        self.page.evaluate("(y) => window.scrollTo({top: y, behavior: 'smooth'})", y)
        self.hold(settle)

    def js_click(self, selector: str, settle: float = 0.5, hi: str | None = None):
        if hi:
            self.page.evaluate("(s) => window.__rmHi(s)", hi)
        self.page.evaluate("(s) => document.querySelector(s).click()", selector)
        self.hold(settle)

    def hover_el(self, selector: str, ms: int = 500):
        box = self.page.locator(selector).first.bounding_box()
        if not box:
            return
        self.page.mouse.move(box["x"] + min(box["width"] / 2, 200), box["y"] + box["height"] / 2, steps=14)
        self.hold(ms / 1000)


def record():
    DEMO.mkdir(exist_ok=True)
    for d in (RAW, VO):
        shutil.rmtree(d, ignore_errors=True)
        d.mkdir(parents=True)

    with sync_playwright() as p:
        browser = p.chromium.launch(args=["--disable-dev-shm-usage"])
        ctx = browser.new_context(viewport={"width": W, "height": H}, record_video_dir=str(RAW),
                                  record_video_size={"width": W, "height": H}, locale="en-US",
                                  timezone_id="Asia/Seoul", device_scale_factor=1)
        page = ctx.new_page()
        page.goto(SITE, wait_until="load")
        page.wait_for_timeout(2500)
        page.evaluate(OVERLAY)
        page.mouse.move(1010, 520)
        rec = Rec(page, VO)

        # 1 — the problem
        rec.cap("A student team hangs a 6-cell pack on a 5-inch frame. Four hours later they find out the pack was never the problem.",
                "01 · problem")
        rec.cap("At that weight, this propeller needed more RPM than the pack voltage could deliver.", "01 · problem")

        # 2 — four answers
        rec.highlight("#verdict", 1300)
        rec.cap("RotorMargin answers four questions before you buy. Does it fly, for how many minutes, at what hover throttle, and which limit it hits first.",
                "02 · four answers")
        rec.highlight("#mEndurance", 800)
        rec.cap("This is a 650 gram 5-inch frame on a 6-cell pack. Hover time 7.3 minutes, hover throttle 37 percent, max thrust-to-weight 6.8.",
                "02 · result")
        rec.highlight("#mTw", 700)
        rec.cap("What matters is not the thrust. It is the margin. At 37 percent throttle, most of the thrust is still in reserve to hold attitude when the wind pushes.",
                "02 · margin")

        # 3 — how it computes
        rec.highlight("#massG", 700)
        rec.cap("Inputs are frame mass, propeller, motor Kv and resistance, and battery cell count and capacity.", "03 · inputs")
        rec.highlight("#detailRows", 900)
        rec.cap("Thrust grows with RPM squared, shaft power with the cube. The motor gets its RPM from voltage, and the pack sags under load. The solver finds the one point where all three hold at once.",
                "03 · the math", extra=0.5)

        # 4 — the buck converter trap
        rec.highlight("#detailRows > div:nth-child(3)", 700)
        rec.cap("Here is the step almost everyone misses. The ESC is a buck converter, so the four motor currents do not add up to pack current.",
                "04 · buck")

        # 5 — mass sweep and the hover limit (verdict numbers and the curve in one frame)
        rec.highlight(None)
        rec.scroll_to(130)
        rec.cap("Now change only the mass. This curve is hover time against takeoff mass, and it simply stops where the powertrain runs out.",
                "05 · the limit")
        rec.scroll_to(0, 0.7)
        rec.setnum("#massG", "2000")
        rec.highlight("#mThrottle", 1200)
        rec.cap("At 2 kilograms it still flies. But throttle climbs to 68 percent and hover time falls to 1.4 minutes.",
                "05 · margin shrinking")

        # 6 — the combination that does not fly
        rec.setnum("#massG", "3800")
        rec.highlight("#verdict", 1500)
        rec.cap("At 3.8 kilograms there is no hover at all. It is 1.54 newtons short, and the app names the fix: a bigger propeller, a higher Kv, or less mass.",
                "06 · no hover")
        rec.scroll_to(605, 0.9)
        rec.highlight("#chart", 1600)
        rec.cap("The broken line is where hover ends for this powertrain: three point six six kilograms.",
                "06 · the edge")

        # 7 — a real airframe preset (clicked without letting the page scroll away from the result)
        rec.scroll_to(0, 0.9)
        rec.hover_el("[data-preset='camera']", 300)
        rec.js_click("[data-preset='camera']", 0.8, hi="#verdict")
        rec.cap("The camera preset: 1.4 kilograms, a 9.4 inch propeller on a 4-cell 5200 milliamp-hour pack. Hover time 16.8 minutes, thrust-to-weight 3.9.",
                "07 · preset")

        # 8 — measured correction
        rec.scroll_to(430)
        rec.highlight(".calib", 900)
        rec.cap("Every calculation starts from published propeller coefficients. That is why there is a measured correction.",
                "08 · calibration")
        page.evaluate("() => { document.querySelector(\"[data-preset='freestyle']\").click(); }")
        rec.hold(0.5)
        rec.setnum("#measuredCurrent", "8.2", 0.5)
        rec.hover_el("#calibrateBtn", 250)
        rec.js_click("#calibrateBtn", 0.9)
        rec.highlight("#calibOut", 1400)
        rec.cap("Hover thirty seconds, read pack current with a meter, and type in 8.2 amps. The factor is re-solved to 1.177, hover time drops to 6.3 minutes, and the predicted pack current comes out at exactly 8.2.",
                "08 · re-fitted", extra=0.5)

        # 9 — what it does not do
        rec.highlight(None)
        rec.scroll_to(400)
        rec.js_click("details.method summary", 0.7)
        rec.scroll_to(605, 0.9)
        rec.highlight("details.method .eq", 1500)
        rec.cap("No wind, no forward flight, no ground effect. These are hover reference numbers, and the last word comes from a thrust stand and a flying aircraft.",
                "09 · limits")
        rec.js_click("details.method summary", 0.4)
        rec.highlight(None)

        # 10 — checks
        rec.scroll_to(0, 0.9)
        rec.cap("Every number on this page is pinned by the test suite. Double the RPM, and thrust must rise exactly four times, shaft power eight.",
                "10 · checks")
        rec.cap("Hover thrust must match the mass you typed within 0.2 percent, hover time must fall as mass rises, and after calibration the predicted current must equal the measured one. Thirty-seven checks pass.",
                "10 · 37 checks", extra=0.5)

        # 11 — one file
        rec.scroll_to(605, 0.9)
        rec.cap("No server, no account, no install. One 40 kilobyte file, and zero network requests while it runs.", "11 · one file")

        # 12 — end card
        page.evaluate("""() => {
          window.__rmHi(null);
          window.__rmEndHtml(`
            <div class="tag">STEM FOR TOMORROW 2026 · SOLO ENTRY</div>
            <div>RotorMargin</div>
            <div class="sub">Before you buy a propeller, it tells you whether this build hovers, for how long,<br>
            and which limit it hits first. One measurement re-fits the coefficients.</div>
            <div class="big">37 / 37</div>
            <div class="mono">checks passing · 40 KB single file · zero network requests</div>
            <div class="mono">jin010511.github.io/RotorMargin · github.com/jin010511/RotorMargin</div>
          `);
          window.__rmEnd(true);
        }""")
        rec.hold(5.0)

        total = rec.t()
        ctx.close()
        browser.close()

    webm = sorted(RAW.glob("*.webm"))[0]
    CUES.write_text(json.dumps({"voice": VOICE, "cues": rec.cues, "duration": total}, indent=1), encoding="utf-8")
    print(f"recorded {total:.1f}s -> {webm}")


def srt(cues, out: Path):
    def ts(t: float) -> str:
        h, rem = divmod(t, 3600)
        m, s = divmod(rem, 60)
        return f"{int(h):02d}:{int(m):02d}:{int(s):02d},{int(round((s - int(s)) * 1000)):03d}"
    blocks = []
    for i, c in enumerate([c for c in cues if c.get("text")], 1):
        blocks.append(f"{i}\n{ts(c['start'])} --> {ts(c['start'] + c['dur'] + 0.3)}\n{c['text']}\n")
    out.write_text("\n".join(blocks), encoding="utf-8")
    print("wrote", out)


# The recorder starts the page video before the narration clock starts (page load and
# settle wait), so the picture runs this many seconds behind the cue timeline.
VIDEO_OFFSET = 3.1


def mix_audio(cues, total: float, out: Path):
    """One pass for the voice track: each cue placed at its cue time, then loudness."""

    def ts(t: float) -> str:
        h, rem = divmod(max(0.0, t), 3600)
        m, sec = divmod(rem, 60)
        return f"{int(h):02d}:{int(m):02d}:{sec:06.3f}"

    usable = [c for c in cues if c.get("voice")]
    args = ["ffmpeg", "-y", "-hide_banner", "-loglevel", "error"]
    for c in usable:
        args += ["-i", c["voice"]]
    filters, labels = [], []
    for i, c in enumerate(usable):
        delay = int(max(0.0, c["start"]) * 1000)
        filters.append(f"[{i}:a]aresample=48000,aformat=channel_layouts=mono,adelay={delay}|{delay}[a{i}]")
        labels.append(f"[a{i}]")
    filters.append(f"anullsrc=r=48000:cl=mono,atrim=0:{total:.3f}[base]")
    filters.append(f"{''.join(labels)}[base]amix=inputs={len(labels) + 1}:duration=longest:normalize=0,"
                   f"loudnorm=I=-16:TP=-2,aresample=48000[ao]")
    subprocess.run(args + ["-filter_complex", ";".join(filters), "-map", "[ao]",
                           "-c:a", "pcm_s16le", "-ar", "48000", "-ac", "1", str(out)], check=True)
    print("mixed", out)


def mux():
    data = json.loads(CUES.read_text(encoding="utf-8"))
    cues, total = data["cues"], data["duration"]
    webm = sorted(RAW.glob("*.webm"))[0]
    voice = VO / "mix.wav"
    mix_audio(cues, total, voice)
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error",
                    "-ss", f"{VIDEO_OFFSET:.3f}", "-i", str(webm), "-i", str(voice),
                    "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "160k", "-ar", "48000",
                    "-c:v", "libx264", "-crf", "19", "-preset", "medium", "-pix_fmt", "yuv420p",
                    "-r", "30", "-movflags", "+faststart", "-shortest", str(OUT)], check=True)
    srt(cues, DEMO / "rotormargin-demo-en.srt")
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration",
                                "-of", "csv=p=0", str(OUT)], capture_output=True, text=True).stdout.strip())
    print(f"wrote {OUT} {OUT.stat().st_size // 1024} KB, {dur:.1f}s")


if __name__ == "__main__":
    cmd = sys.argv[1] if len(sys.argv) > 1 else "record"
    record() if cmd == "record" else mux()
