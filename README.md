# RotorMargin

A browser tool that works out, before you buy anything, whether a propeller, motor and battery combination actually lifts, for how many minutes, which limit it reaches first, and which single part change buys the most flight time. No install, no account, no server.

- Live: https://jin010511.github.io/RotorMargin/
- Entry: STEM For Tomorrow 2026 (Devpost) · solo
- Single file: `dist/index.html`, 76 KB, zero network requests while it runs
- Demo (English, 1920×1080): `demo/rotormargin-demo-en.mp4`

## Why it exists

When a student team is deciding whether to hang a 6-cell pack on a 5-inch frame or stretch to 7 inches, four numbers are what actually matter: does it have the thrust-to-weight to hover, how many minutes does it hover, what throttle fraction hover eats, and which limit it hits first. Forum posts and datasheets do not give all four at once, and when they do, they are not computed for *this* airframe and *this* pack.

The arithmetic is not hard. Propeller thrust rises with the square of RPM, shaft power with the cube, a motor gets its RPM from voltage, and a pack sags under load by its internal resistance. The hard part is finding the one point that satisfies all three relations **at the same time**. If that point sits above full throttle, the combination does not hover.

## What it does

- **Verdict:** `FLY` / `WATCH` / `NO HOVER`. Above 60% hover throttle (or under four minutes) it is `WATCH`; the aircraft flies, but there is nothing left for attitude control.
- **Hover time** from pack current, with heating, internal resistance and Peukert loss included. A usable fraction of 0.8 keeps a landing reserve.
- **Hover limit:** the heaviest takeoff mass the whole chain still holds — propeller, motor, pack sag and the pack's deliverable power — found by bisection, together with a bar showing how far this build sits from it.
- **The band around the answer:** the propeller power coefficient is a literature value until it is measured, so the solve is repeated ±20% and the hover time is reported as a range, shaded on the curve.
- **Which single change buys the most:** capacity +25%, one more cell, one inch more diameter, 10% less mass and a fresher pack are each solved and ranked by how much hover time they return.
- **Measured calibration:** hover for 30 seconds, read pack current with a meter, type it in, and the propeller coefficient (C<sub>P</sub>) is re-fitted to that airframe.
- **Share, log, print:** the whole build travels in the address bar; the summary copies as plain text for a build log; the print sheet puts the verdict, inputs, curve and levers on paper.
- **Warnings that name the constraint:** throttle headroom, discharge rate against cell limits, a figure of merit outside the physically plausible band, hover time under four minutes, and a pack that cannot deliver the power a hover would ask for.

## Presets (numbers from the current build)

| Preset | Hover time | Hover throttle | Thrust-to-weight | Hover limit |
| --- | --- | --- | --- | --- |
| 5″ freestyle, 650 g, 6S 1300 mAh | 7.3 min (6.2–8.7 with C<sub>P</sub> ±20%) | 37% | 6.80× | 3.68 kg |
| 7″ long range, 800 g, 6S 2200 mAh | 15.9 min | 29% | 10.02× | 5.84 kg |
| 1.4 kg camera, 9.4″ on 4S 5200 mAh | 16.8 min | 47% | 3.92× | 4.33 kg |
| 2.8 kg endurance, 12″ on 6S 6000 mAh | 14.7 min | 59% | 2.76× | 6.72 kg |

## How it computes

```
thrust        T = C_T · ρ · n² · D⁴
shaft power   P_shaft = C_P · ρ · n³ · D⁵
motor         V_motor = K_e · ω + I · R_m ,   I = Q/K_t + I₀
ESC + pack    V_motor = σ · η_ESC · (V_oc − I_pack · R_pack)
pack current  I_pack = (V_oc − √(V_oc² − 4·R_pack·P)) / (2·R_pack)
hover time    t = capacity × usable fraction × Peukert penalty ÷ I_pack
```

For a given throttle σ, a bisection finds the ω that satisfies the voltage equation; a second bisection finds the σ whose thrust carries the weight. Because the ESC is a buck converter, motor current and pack current are computed separately — the sum of four motor currents is *not* the pack current. Air density comes from the ISA standard atmosphere at the entered altitude and temperature.

Two thrust numbers are reported and they mean different things: **thrust-to-weight** is the highest thrust at nominal pack voltage, and the **hover limit** is the heaviest mass that still hovers once the pack sags under the current that mass needs. The hover limit is the lower of the two. When the demand at full throttle passes what the pack can deliver, the pack current at that point is not reported at all and the warning names both powers and the throttle where the pack runs out.

## Checks

`python3 tests/test_rotormargin.py` — **60 checks, all passing**, run against the shipped `dist/index.html` in Chromium. The checks look at relations, limits and published reference values, not golden numbers copied from the code's output.

- double the RPM → exactly 4× the thrust, exactly 8× the shaft power
- air density matches the ISA table at 0 m/15 °C (1.225), 2500 m (0.9569) and 5000 m (0.7364), each at that altitude's ISA temperature
- at hover, the sum of motor thrust equals the airframe weight (±0.2%); specific thrust lands in the 3–6 g/W band bench tests report
- hover time falls monotonically as mass rises; double the capacity → 1.75–2.15× the time; the Peukert penalty grows with draw
- the hover limit does not depend on the mass typed in; 100 g under it the build flies, 100 g over it does not
- the ±20% coefficient band brackets the central hover time and is at least ±10% wide
- five single-field changes are each solved and ranked, and at least one returns half a minute
- a pack that cannot feed the hover reports no hover with both powers, instead of a number
- after calibration, the predicted pack current equals the measured value (±0.06 A)
- page: a blank field keeps the last value and says so; an out-of-range field names its range; the share link restores every field and the verdict; the levers table, the curve table and the band are on screen; the chart paints; every input has a label; the phone shows the verdict in its first screen; **zero network requests**; no script errors while interacting
- build: single file under 120 KB, zero external scripts, fonts or images, print sheet defined

## Honest limits

- **These are hover numbers.** No wind, no forward flight, no throttle variation for attitude control, no ground effect.
- **C<sub>T</sub> and C<sub>P</sub> are approximate starting points.** They come from the literature range for propellers of the same class, not from manufacturer data. Before calibration, hover time can be off by around ±30%; the band on screen shows a ±20% coefficient error.
- **Pack ageing is not modelled.** Enter the cell resistance of a new pack; for an old pack, raise that value.
- **No component database.** Unlike eCalc there is no motor/prop catalogue: the point is that the numbers a student has on a parts page are enough, and one measurement corrects the rest.
- Final confirmation is a bench thrust stand and an actual flight. This tool is for narrowing the candidates before that.

## Files

```
index.html       template (style and script placeholders)
styles.css
src/model.js     physics and numerics (the tests run this file in the browser, unmodified)
src/app.js       the screen
build.py         inlines everything into one file, checks size and external references
tests/           60 checks (Playwright, against the real dist/index.html)
tools/           screenshot and demo recording scripts
screens/         screenshots for the submission
demo/            demo video, narration cues and subtitles
REVIEW.md        the five-perspective self-scoring record for the Devpost entry
```

## Build

```
python3 build.py
python3 tests/test_rotormargin.py
```

MIT licence. Kim Jin-gyu (Hanseo University, Unmanned Aircraft Systems; on leave of absence).
