# STEM For Tomorrow 2026 submission

**Project:** RotorMargin — will this propeller, motor and battery combination lift, for how many minutes, and what reaches the limit first
**Entrant:** Kim Jin-gyu, solo. Hanseo University, Unmanned Aircraft Systems (on leave of absence). Gumi, Republic of Korea.
**Repo:** https://github.com/jin010511/RotorMargin (MIT)
**Live:** https://jin010511.github.io/RotorMargin/
**Deadline:** 2026-12-18 23:59 PST = **2026-12-19 16:59 KST**
**Rules checked:** https://stem-for-tomorrow.devpost.com/rules — students worldwide, individual or team up to 4, free, AI-assisted tools permitted when disclosed, one project per participant, original development during the event window.
**Judging (read from the public page 2026-12-15):** Innovation & Creativity 25 · Technical Implementation 25 · Real-World Impact 20 · Functionality & Execution 20 · Presentation & Documentation 10.
**Prizes:** $100 total — Grand $50, Second $30, Third $20; .xyz domain giveaway for up to 350 participants.

## Project fields

**Project name:** RotorMargin

**Tagline:** Before you buy the propeller: will it lift, for how long, and what reaches the limit first.

**What it does (short):** A one-file web desk that answers five questions about a multirotor build before any part is bought — does the thrust-to-weight clear hover, how many minutes of hover the pack actually gives at that current, what throttle fraction hover eats, how far the airframe sits from the mass where hover stops, and which single part change buys the most flight time. It solves the propeller, motor and battery equations together instead of quoting a table, and it recalibrates its propeller coefficients from one 30-second bench reading.

## About the project (long description)

### Inspiration

In the UAV department at Hanseo University the expensive mistakes are quiet ones. A team buys a 6S pack and a 1750 Kv motor for a 5-inch frame, hovers for four minutes, and only then learns that the pack was not the problem: the propeller needed more RPM than the pack voltage could deliver at that weight. The numbers that decide this are published — thrust rises with the square of RPM, shaft power with the cube, a motor's back-EMF and copper loss set what RPM a voltage can reach, and a pack sags under load — but they are spread over three datasheets and one forum thread, none of them computed for *this* airframe.

A static calculator that returns one number hides the interesting part. The useful answer is a margin: hover at 37% throttle with 7 minutes is a different aircraft from hover at 78% with 7 minutes, even though both "fly". And a number with no error bar invites a decision it cannot support, so the answer is given as a range.

### What it does

* **Verdict first.** `FLY`, `WATCH`, `NO HOVER` — with `WATCH` when hover throttle passes 60% (an aircraft that has no collective left for gusts) or hover time falls under four minutes.
* **Hover time from the pack, not the label.** Usable capacity is reduced by the reserve fraction and by a Peukert penalty at the actual discharge rate, then divided by the pack current at hover.
* **Pack current computed separately from motor current.** The ESC is a buck converter: at 37% throttle the pack delivers far less current than the motors draw. Summing four motor currents is a common and optimistic mistake; this tool does not make it.
* **Hover limit.** The heaviest takeoff mass the whole chain holds — propeller, motor, pack sag and the pack's deliverable power — found by bisection, drawn as the line where the curve stops and as a bar that shows how far this build sits from it.
* **The error bar, on screen.** The propeller power coefficient is a literature value until it is measured, so the solve runs again at ±20% and hover time is reported as a range (7.3 min is 6.2–8.7 min at the 5-inch default), shaded on the curve.
* **Which single change buys the most.** Capacity +25%, one more cell, one inch more diameter, 10% less mass, a fresher pack: each solved through the same chain and ranked. At the 5-inch default a quarter more capacity returns +2.0 min, one inch more diameter +1.8 min, one more cell +1.4 min, 10% less mass +1.1 min — which is the order to spend money in.
* **One-reading calibration.** Fly 30 seconds, read the pack current, and the tool solves for the C<sub>P</sub> multiplier that makes its prediction match the reading (8.2 A → 1.177, hover 7.3 → 6.3 min). The correction is shown, not hidden.
* **Hand it on.** Every field travels in the address bar, the summary copies as plain text for a build log, and the print sheet puts verdict, inputs, curve and levers on one or two pages.
* **Warnings that name the constraint:** throttle headroom, discharge rate against cell limits, a figure of merit outside the physically plausible band, sub-four-minute endurance, and a pack that cannot deliver the power a hover would ask for.

### How the model works

```
T = C_T ρ n² D⁴            P_shaft = C_P ρ n³ D⁵
V_motor = K_e ω + I R_m     I = Q/K_t + I₀
V_motor = σ η_ESC (V_oc − I_pack R_pack)
I_pack = (V_oc − √(V_oc² − 4 R_pack P)) / (2 R_pack)
```

For a throttle σ, the RPM that satisfies the voltage equation is found by bisection; the thrust at that RPM is then inverted by a second bisection to find the σ that holds the weight. Air density comes from the ISA standard atmosphere at the entered altitude and temperature. Figure of merit (ideal momentum-theory power over shaft power) is reported so a user can see when the coefficients have gone somewhere unphysical.

Two thrust numbers are deliberately kept apart: **thrust-to-weight** is the highest thrust at nominal pack voltage, and the **hover limit** is the heaviest mass that still hovers once the pack sags under the current that mass needs, so it is the lower of the two. When full throttle would ask more than the pack's ceiling of V_oc²/(4 R_pack), no pack current is quoted at all; the warning names both powers and the throttle where the pack runs out.

### Tested, not asserted

`python3 tests/test_rotormargin.py` → **75 checks, all passing**, each run against `dist/index.html` in Chromium (the shipped page, not a copy of the model):

* RPM doubled → thrust exactly 4×, shaft power exactly 8×;
* air density matches the published ISA table at 0 m (1.225), 2500 m (0.9569) and 5000 m (0.7364), each at that altitude's ISA temperature;
* hover thrust sum equals the entered weight within 0.2%, and specific thrust lands in the 3–6 g/W band bench tests report;
* hover time falls monotonically as mass rises, and roughly doubles when capacity doubles (1.75–2.15×); the Peukert penalty is larger for the heavier airframe drawing the same pack harder;
* the hover limit does not move with the mass typed in, 100 g below it the build flies and 100 g above it does not;
* the ±20% coefficient band brackets the central time and is at least ±10% wide; five single-field changes are ranked and at least one returns half a minute;
* a pack that cannot feed the hover returns `NO HOVER` with both powers instead of a number;
* calibration returns the measured current within 0.06 A;
* page: a blank field keeps its last value and says so, an out-of-range field names its range, the share link restores every field and the verdict, the chart paints, every input has a label, the phone shows the verdict in its first screen, **zero network requests** occur, and no script error is raised while interacting;
* build: single file under 120 KB with no external script, font or image, and a print sheet defined.

### Honest limits

Static hover only: no wind, no forward flight, no attitude-control throttle variation, no ground effect. C<sub>T</sub> and C<sub>P</sub> are literature starting values for each propeller class, not manufacturer data; before calibration expect hover time within roughly ±30%, which is why the band is shown. Battery ageing is not modelled (enter a larger cell resistance for an old pack). There is no motor or propeller catalogue — the point is that the numbers on a parts page are enough, and one measurement corrects the rest. The last word belongs to a thrust stand and a real flight; this tool removes candidates before either.

### Built with

Vanilla JavaScript, HTML and CSS in a single file — no framework, no server, no network. `build.py` inlines the sources and fails on an external reference or a size overrun. Tests and screenshots run the built file in Playwright/Chromium.

### AI disclosure

The physics, code, tests and text are my own work; an AI coding assistant was used inside the authoring environment for drafting and review, as the rules permit with disclosure. The page itself sends no data anywhere and contains no model.

## Submission record

- Submitted to STEM For Tomorrow 2026 on Devpost: **2026-12-13 19:58 KST** (deadline 2026-12-19 16:59 KST)
- Updated **2026-12-13 21:45 KST**: video demo link set, gallery replaced with the English UI shots, About text brought to 37 checks, ZIP replaced with the English build
- Updated **2026-12-15**: 95-point rework — hover limit bisection, nominal-vs-sag thrust definitions, ±20% band, levers ranking, share link, blank/range field handling, phone verdict-first layout, print sheet; About text and gallery replaced (9 images, new captions), ZIP replaced with **`rotormargin-submission-en-v5.zip`** (2,969,602 bytes, md5 11049110622d75049ca475495525df9e, 22 files incl. REVIEW.md); Devpost Additional info shows that exact name. (v3 and v4 were interim uploads superseded because their bundled docs still said "60 checks".)
- Devpost confirmation screenshot after the update: `submission-updated-2026-12-15.png` (public project page after the final save: video + 9 images = 10 carousel items, "75 checks" in the story, Submitted 5/5)
- Gallery order after the video: `thumbnail-3x2.png` (hero), `01-freestyle-verdict.png`, `02-camera-drone.png`, `03-no-hover.png`, `07-levers.png`, `08-band-curve.png`, `04-calibration.png`, `05-endurance-12in.png`, `06-phone.png` (captions ≤140 characters, the field limit)
- Self-scoring record: `REVIEW.md` — R1 67.8 → R2 80.7 → R3 82.8 of 100 across five perspectives; remaining deductions and what closes them are listed there
- Project page: https://devpost.com/software/rotormargin — 5/5 steps
- Video demo link: **https://youtu.be/ki3ZLtlQVfw** — the recording predates this rework; it says "37 checks" and "a 40 kilobyte file", which were true at 2026-12-13. The live build runs 75 checks and is 76 KB (about 20 KB over the wire). Every number the video speaks about the model (7.3 min / 37% / 6.80×, 1.54 N short at 3.8 kg, 3.66 kg hover limit, 16.8 min / 3.9× camera, calibration 8.2 A → 1.177 / 6.3 min) still matches the live page.

## What changed in the 2026-12-15 rework

| Was | Now |
| --- | --- |
| Full-throttle thrust computed at nominal pack voltage with no pack limit, so the 4.2 kg 15″ preset printed T/W 11.1× and a 46.8 kg hover limit | Thrust-to-weight is labelled nominal; the hover limit is a bisection on what the chain actually holds (5-inch default 3.68 kg, which is the 3.66 kg line the video quotes); a demand past the pack ceiling reports no current and names both powers |
| 15″ 12S 400 Kv preset (a winding nobody flies on that prop) | 12″ 6S 380 Kv endurance preset: 14.7 min, 59%, 2.76×, limit 6.72 kg |
| Unused `climbCeiling` / `excessShaftW` code that saturated at its 30 m/s bound | Removed |
| A single curve and a single hover time, presented as certain | A ±20% coefficient band on the screen and on the curve |
| The user had to guess what to change | Five single-field changes solved and ranked by minutes gained |
| Blank or out-of-range fields silently fell back to model defaults | Each field says what it needs and keeps the last good value |
| Phone: 19 fields before the verdict | Phone: sticky verdict strip, verdict card first, fields after it |
| No way to save or share a build; calibration "not saved anywhere" | Address-bar link with every field, plain-text summary, print sheet |
| 37 checks | 75 checks |

## Pack-ceiling fix (2026-12-13 21:52 KST, kept)

- **Defect:** the 4.2 kg 12S Heavy Lift preset printed `Pack current at full throttle 2662731331.2 A`. `packLoad()` iterated `I = P / (V_oc − I·R_pack)` four times, which diverges when the demand passes `V_oc²/(4·R_pack)`.
- **Fix:** the pack current is the lower root of `I²·R_pack − V_oc·I + P = 0`. Past the ceiling the row shows `—` and a warning names both powers and the throttle where the pack runs out.

## Demo video (English UI + English narration, recorded 2026-12-13 21:31 KST)

- File: `contest-board/projects/stem-for-tomorrow-2026/demo/rotormargin-demo-en.mp4` — 1920×1080, 30 fps, **4 min 20 s** (rules ask for 2–5 min), H.264 + AAC
- Subtitles: `demo/rotormargin-demo-en.srt`, cue sheet `demo/cues-en.json`
- Scenes: the problem (5-inch, 6-cell) → four verdict numbers → how the model works → the ESC buck trap → mass sweep and the hover limit → 3.8 kg `NO HOVER` (1.54 N short) → camera-drone preset → measured correction (8.2 A → 1.177) → what it does not do → checks → one file → end card
- Narration: English voice (edge-tts en-US-AvaNeural); on-screen captions are timed to the voice. A 6-cell pack is spoken as "6-cell", never "six ess".
- Every number spoken was read off the running `dist/index.html` and re-checked against it.
- Reproduce: `python3 tools/record_demo_en.py record && python3 tools/record_demo_en.py mux`
- The Korean-language cut `demo/rotormargin-demo.mp4` predates the English UI; the English cut supersedes it.
