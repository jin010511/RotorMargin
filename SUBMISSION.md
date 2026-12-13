# STEM For Tomorrow 2026 submission

**Project:** RotorMargin — will this propeller, motor and battery combination lift, for how many minutes, and what reaches the limit first
**Entrant:** Kim Jin-gyu, solo. Hanseo University, Unmanned Aircraft Systems (on leave of absence). Gumi, Republic of Korea.
**Repo:** https://github.com/jin010511/RotorMargin (MIT)
**Live:** https://jin010511.github.io/RotorMargin/
**Deadline:** 2026-12-18 23:59 PST = **2026-12-19 16:59 KST**
**Rules checked:** https://stem-for-tomorrow.devpost.com/rules — students worldwide, individual or team up to 4, free, AI-assisted tools permitted when disclosed, one project per participant, original development during the event window.
**Prizes:** $100 total — Grand $50, Second $30, Third $20; .xyz domain giveaway for up to 350 participants.

## Project fields

**Project name:** RotorMargin

**Tagline:** Before you buy the propeller: will it lift, for how long, and what reaches the limit first.

**What it does (short):** A one-file web desk that answers four questions about a multirotor build before any part is bought — does the thrust-to-weight clear hover, how many minutes of hover the pack actually gives at that current, what throttle fraction hover eats, and which maximum the airframe hits first. It solves the propeller, motor and battery equations together instead of quoting a table, and it recalibrates its propeller coefficients from one 30-second bench reading.

## About the project (long description)

### Inspiration

In the UAV department at Hanseo University the expensive mistakes are quiet ones. A team buys a 6S pack and a 1750 Kv motor for a 5-inch frame, hovers for four minutes, and only then learns that the pack was not the problem: the propeller needed more RPM than the pack voltage could deliver at that weight. The numbers that decide this are published — thrust rises with the square of RPM, shaft power with the cube, a motor's back-EMF and copper loss set what RPM a voltage can reach, and a pack sags under load — but they are spread over three datasheets and one forum thread, none of them computed for *this* airframe.

A static calculator that returns one number hides the interesting part. The useful answer is a margin: hover at 37% throttle with 7 minutes is a different aircraft from hover at 78% with 7 minutes, even though both "fly".

### What it does

* **Verdict first.** `FLY`, `WATCH`, `NO HOVER` — with `WATCH` when hover throttle passes 60% (an aircraft that has no collective left for gusts) or hover time falls under four minutes.
* **Hover time from the pack, not the label.** Usable capacity is reduced by the reserve fraction and by a Peukert penalty at the actual discharge rate, then divided by the pack current at hover.
* **Pack current computed separately from motor current.** The ESC is a buck converter: at 37% throttle the pack delivers far less current than the motors draw. Summing four motor currents is a common and optimistic mistake; this tool does not make it.
* **Maximum hover mass.** The heaviest airframe this propulsion set can hold at 100% throttle, plus a curve of hover time against mass with the hover-limit line drawn where it stops existing.
* **One-reading calibration.** Propeller coefficients in the literature vary by blade shape. Fly 30 seconds, read the pack current, and the tool solves for the C<sub>P</sub> multiplier that makes its prediction match the reading. The correction is shown, not hidden.
* **Warnings that name the constraint:** throttle headroom, discharge rate against cell limits, a figure of merit outside the physically plausible band, sub-four-minute endurance.

### How the model works

```
T = C_T ρ n² D⁴            P_shaft = C_P ρ n³ D⁵
V_motor = K_e ω + I R_m     I = Q/K_t + I₀
V_motor = σ η_ESC (V_oc − I_pack R_pack)
V_oc = V_oc0 − I_pack R_pack
```

For a throttle σ, the RPM that satisfies the voltage equation is found by bisection; the thrust at that RPM is then inverted by a second bisection to find the σ that holds the weight. Air density comes from the ISA model at the entered altitude and temperature. Figure of merit (ideal momentum-theory power over shaft power) is reported so a user can see when the coefficients have gone somewhere unphysical.

### Tested, not asserted

`python3 tests/test_rotormargin.py` → **37 checks, all passing**, each run against `dist/index.html` in Chromium (the shipped page, not a copy of the model):

* RPM doubled → thrust exactly 4×, shaft power exactly 8×;
* hover thrust sum equals the entered weight within 0.2%;
* hover time falls monotonically as mass rises, and roughly doubles when capacity doubles (1.75–2.15×);
* the Peukert penalty is larger for the heavier airframe drawing the same pack harder;
* calibration returns the measured current within 0.06 A;
* 3 kg on a 5-inch 4S set returns `NO HOVER` with the thrust shortfall in newtons;
* shaft power is below pack input (losses exist), and the sum of motor currents differs from pack current (buck);
* the page redraws its verdict when mass changes, every input has a label, the chart paints pixels, and **zero network requests** occur while it runs;
* the build stays under 120 KB with no external script, font or image.

### Honest limits

Static hover only: no wind, no forward flight, no attitude-control throttle variation, no ground effect. C<sub>T</sub> and C<sub>P</sub> are literature starting values for each propeller class, not manufacturer data; before calibration expect hover time within roughly ±30%. Battery ageing is not modelled (enter a larger cell resistance for an old pack). The last word belongs to a thrust stand and a real flight; this tool removes candidates before either.

### Built with

Vanilla JavaScript, HTML and CSS in a single 40 KB file — no framework, no server, no network. `build.py` inlines the sources and fails on an external reference or a size overrun. Tests and screenshots run the built file in Playwright/Chromium.

### AI disclosure

The physics, code, tests and text are my own work; an AI coding assistant was used inside the authoring environment for drafting and review, as the rules permit with disclosure. The page itself sends no data anywhere and contains no model.

## Submission record

- Submitted to STEM For Tomorrow 2026 on Devpost: **2026-12-13 19:58 KST** (deadline 2026-12-19 16:59 KST)
- Updated **2026-12-13 21:45 KST**: video demo link set, gallery replaced with the English UI shots, About text brought to 37 checks, ZIP replaced with the English build
- Project page: https://devpost.com/software/rotormargin — 5/5 steps, video embed + screenshots ×6 with captions, two Try-it-out links, ZIP attached
- Confirmation screenshot: `contest-board/projects/stem-for-tomorrow-2026/submission-confirmation.png` (first submit), `submission-updated-2026-12-13.png` (after the update)
- Video demo link: **https://youtu.be/ki3ZLtlQVfw** — YouTube oEmbed returns the title and channel (public, embeddable); the Devpost carousel plays it as item 1 of 7
- Gallery order (item 2–8): `thumbnail-3x2.png` (1.4 kg camera quad hero), `01-freestyle-verdict.png`, `02-camera-drone.png`, `03-no-hover.png`, `04-calibration.png`, `05-heavy-lift.png` (the pack-ceiling case, see below), `06-phone-verdict.png`
- Submission file on Devpost: **rotormargin-submission-en-v2.zip** (identical bytes to `rotormargin-submission.zip`, md5 308bff8ea37a87c71956e8c2e74f6423, 18 files) — renamed each time so the replacement is verifiable on the Additional info page

## Pack-ceiling fix (2026-12-13 21:52 KST)

- **Defect:** the 4.2 kg 12S Heavy Lift preset printed `Pack current at full throttle 2662731331.2 A`. `packLoad()` iterated `I = P / (V_oc − I·R_pack)` four times, which diverges when the demand passes `V_oc²/(4·R_pack)` — 13.7 kW at 12S with 3 mΩ/cell, against 26.6 kW demanded at full throttle.
- **Fix:** the pack current is now the lower root of `I²·R_pack − V_oc·I + P = 0`, the same answer wherever the old iteration converged. Past the ceiling the row shows `—` and a warning names both powers; a hover the pack cannot feed is reported as `NO HOVER` with the same explanation.
- **Tests:** still 37 checks, all passing; the heavy-lift check now also asserts the full-throttle pack current is null.
- **Live:** pushed as `2823c0c` and served from GitHub Pages (42,842 bytes); the heavy preset shows `—` with the warning on the public page.
- **Video:** the narration says "thirty-seven checks" and never shows the heavy preset, so it stays accurate; the YouTube poster still shows 128.4 A where the fixed page shows 128.5 A (one decimal, poster not re-uploaded).

## Demo video (English UI + English narration, recorded 2026-12-13 21:31 KST)

- File: `contest-board/projects/stem-for-tomorrow-2026/demo/rotormargin-demo-en.mp4` — 1920×1080, 30 fps, **4 min 20 s** (rules ask for 2–5 min), H.264 + AAC
- Subtitles: `demo/rotormargin-demo-en.srt`, cue sheet `demo/cues-en.json`
- Scenes: the problem (5-inch, 6-cell) → four verdict numbers → how the model works → the ESC buck trap → mass sweep and the hover limit → 3.8 kg `NO HOVER` (1.54 N short) → camera-drone preset → measured correction (8.2 A → 1.177) → what it does not do → 37 checks → one file → end card
- Narration: English voice (edge-tts en-US-AvaNeural); on-screen captions are timed to the voice. A 6-cell pack is spoken as "6-cell", never "six ess".
- Every number spoken was read off the running `dist/index.html` and re-checked against it (7.3 min / 37% / 6.80×, 68% and 1.4 min at 2 kg, 1.54 N at 3.8 kg, 3658 g hover limit, 16.8 min / 3.9× on the camera preset, scale 1.177 at 8.2 A).
- Reproduce: `python3 tools/record_demo_en.py record && python3 tools/record_demo_en.py mux`
- The Korean-language cut `demo/rotormargin-demo.mp4` (2026-12-13 20:28 KST) predates the English UI and no longer matches the live page; the English cut supersedes it.
- **YouTube link live since 2026-12-13 21:45 KST** and embedded on the Devpost project page.
