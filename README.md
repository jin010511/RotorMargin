# RotorMargin

A browser tool that works out, before you buy anything, whether a propeller, motor and battery combination actually lifts, for how many minutes, and which limit it reaches first. No install, no account, no server.

- Live: https://jin010511.github.io/RotorMargin/
- Entry: STEM For Tomorrow 2026 (Devpost) · solo
- Single file: `dist/index.html`, 40 KB, zero network requests while it runs
- Demo (English, 1920×1080): `demo/rotormargin-demo-en.mp4`

## Why it exists

When a student team is deciding whether to hang a 6-cell pack on a 5-inch frame or stretch to 7 inches, four numbers are what actually matter: does it have the thrust-to-weight to hover, how many minutes does it hover, what throttle fraction hover eats, and which limit it hits first. Forum posts and datasheets do not give all four at once, and when they do, they are not computed for *this* airframe and *this* pack.

The arithmetic is not hard. Propeller thrust rises with the square of RPM, shaft power with the cube, a motor gets its RPM from voltage, and a pack sags under load by its internal resistance. The hard part is finding the one point that satisfies all three relations **at the same time**. If that point sits above full throttle, the combination does not hover.

## What it does

- **Verdict:** `FLY` / `WATCH` / `NO HOVER`. Above 75% hover throttle it is treated conservatively — it flies, but there is nothing left for attitude control.
- **Hover time:** computed from pack current, with heating, internal resistance and Peukert loss included. A usable fraction of 0.8 keeps a landing reserve.
- **Max hover mass:** the heaviest airframe this propulsion set can hold, plus a curve of hover time against mass that shows where it stops.
- **Measured calibration:** hover for 30 seconds, read pack current with a meter, type it in, and the propeller coefficient (C<sub>P</sub>) is re-fitted to that airframe. Covering the error in literature coefficients with one field reading is the point of the tool.
- **Warnings:** throttle headroom, discharge rate against cell limits, a figure of merit outside the physically plausible band, hover time under four minutes.

## How it computes

```
thrust        T = C_T · ρ · n² · D⁴
shaft power   P_shaft = C_P · ρ · n³ · D⁵
motor         V_motor = K_e · ω + I · R_m ,   I = Q/K_t + I₀
ESC + pack    V_motor = σ · η_ESC · (V_oc − I_pack · R_pack)
hover time    t = capacity × usable fraction × Peukert penalty ÷ I_pack
```

For a given throttle σ, a bisection finds the ω that satisfies the voltage equation; a second bisection finds the σ whose thrust carries the weight. Because the ESC is a buck converter, motor current and pack current are computed separately — the sum of four motor currents is *not* the pack current.

Air density comes from the ISA standard atmosphere at the entered altitude and temperature.

## Checks

`python3 tests/test_rotormargin.py` — **37 checks, all passing**. The checks look at relations, not golden values.

- double the RPM → exactly 4× the thrust, exactly 8× the shaft power
- at hover, the sum of motor thrust equals the airframe weight (±0.2%)
- hover time falls monotonically as mass rises
- double the capacity → 1.75–2.15× the time
- Peukert: the build pulling harder gets a lower usable-capacity ratio
- after calibration, the predicted pack current equals the measured value (±0.06 A)
- 3 kg on a 5-inch 4-cell build → `NO HOVER` plus the shortfall in newtons
- shaft power < pack input (losses included); summed motor current ≠ pack current (buck)
- page: changing mass changes the verdict, every input has a label, the chart paints real pixels, **zero network requests**
- build: single file under 120 KB, zero external scripts, fonts or images

## Honest limits

- **These are hover numbers.** No wind, no forward flight, no throttle variation for attitude control, no ground effect.
- **C<sub>T</sub> and C<sub>P</sub> are approximate starting points.** They come from the literature range for propellers of the same class, not from manufacturer data. Before calibration, hover time can be off by around ±30%.
- **Pack ageing is not modelled.** Enter the cell resistance of a new pack; for an old pack, raise that value.
- Final confirmation is a bench thrust stand and an actual flight. This tool is for narrowing the candidates before that.

## Files

```
index.html       template (style and script placeholders)
styles.css
src/model.js     physics and numerics (the tests run this file in the browser, unmodified)
src/app.js       the screen
build.py         inlines everything into one file, checks size and external references
tests/           37 checks (Playwright, against the real dist/index.html)
tools/           screenshot and demo recording scripts
screens/         screenshots for the submission
demo/            demo video, narration cues and subtitles
```

## Build

```
python3 build.py
python3 tests/test_rotormargin.py
```

MIT licence. Kim Jin-gyu (Hanseo University, Unmanned Aircraft Systems; on leave of absence).
