/* RotorMargin — multirotor hover margin model
 * Units: mass g, length m, voltage V, current A, power W, time min
 * Model: blade-element coefficients (C_T, C_P) + steady-state motor equations + pack resistance and Peukert.
 * Note: the ESC is a buck converter, so pack current and motor current differ. The battery is judged on pack-side power.
 */
(function (global) {
  'use strict';

  var G = 9.80665;

  /* Approximate propeller coefficients, for static hover. These are not manufacturer
   * data but a starting point from the literature range for propellers of the same class;
   * the measured calibration is what replaces them. */
  var PROPS = [
    { id: '5x4.3x3', label: '5×4.3 3-blade (freestyle)', diameterIn: 5.0, pitchIn: 4.3, ct: 0.100, cp: 0.060 },
    { id: '7x3.5x3', label: '7×3.5 3-blade (long range)', diameterIn: 7.0, pitchIn: 3.5, ct: 0.108, cp: 0.058 },
    { id: '9.4x4.5', label: '9.4×4.5 2-blade (camera drone)', diameterIn: 9.4, pitchIn: 4.5, ct: 0.115, cp: 0.057 },
    { id: '12x3.8', label: '12×3.8 2-blade (long endurance)', diameterIn: 12.0, pitchIn: 3.8, ct: 0.120, cp: 0.059 },
    { id: '15x5', label: '15×5 2-blade (agricultural, large)', diameterIn: 15.0, pitchIn: 5.0, ct: 0.118, cp: 0.060 },
    { id: 'custom', label: 'Custom', diameterIn: 0, pitchIn: 0, ct: 0.100, cp: 0.045 }
  ];

  /* The range each field is allowed to take. The screen marks a field outside it
   * instead of silently clamping it, and normalize() uses it as the last line of defence. */
  var RULES = {
    massG: [20, 200000], motors: [1, 12], diameterIn: [1, 60], pitchIn: [0, 30],
    kv: [50, 12000], rmMilliOhm: [1, 2000], i0: [0, 20], escEfficiency: [0.7, 1],
    cells: [1, 14], capacityMah: [50, 100000], cellMilliOhm: [0.5, 40],
    usableFraction: [0.3, 1], peukert: [1, 1.4], avionicsW: [0, 200],
    altitudeM: [0, 5000], tempC: [-30, 50], ct: [0.02, 0.25], cp: [0.01, 0.12], cpScale: [0.3, 3]
  };

  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

  /* Power in the unit a person would read aloud: kW once it is above 1000 W. */
  function fmtW(w) { return w >= 1000 ? (w / 1000).toFixed(1) + ' kW' : Math.round(w) + ' W'; }

  /* ISA standard atmosphere: air density (kg/m³) from altitude and temperature */
  function airDensity(altitudeM, tempC) {
    var T0 = 288.15, L = 0.0065, p0 = 101325, R = 287.058;
    var h = Math.max(0, Math.min(altitudeM, 11000));
    var T = T0 - L * h;
    var p = p0 * Math.pow(T / T0, G / (R * L));
    var tMeas = tempC + 273.15;
    return (p / (R * T)) * (T / tMeas);
  }

  function defaults() {
    return {
      massG: 650, motors: 4, diameterIn: 5.0, pitchIn: 4.3, ct: 0.100, cp: 0.060, cpScale: 1.0,
      kv: 1750, rmMilliOhm: 55, i0: 1.2, escEfficiency: 0.95,
      cells: 6, capacityMah: 1300, cellMilliOhm: 4.0, usableFraction: 0.80, peukert: 1.10,
      avionicsW: 3.0, altitudeM: 50, tempC: 5
    };
  }

  function normalize(raw) {
    var d = defaults(), out = {}, k;
    for (k in d) { out[k] = d[k]; }
    for (var key in raw) {
      if (Object.prototype.hasOwnProperty.call(raw, key) && raw[key] !== '' && raw[key] !== null &&
          typeof raw[key] !== 'undefined' && isFinite(Number(raw[key]))) {
        out[key] = Number(raw[key]);
      }
    }
    out.motors = clamp(Math.round(out.motors), 1, 12);
    out.cells = clamp(Math.round(out.cells), 1, 14);
    out.massG = clamp(out.massG, 20, 200000);
    out.kv = clamp(out.kv, 50, 12000);
    out.diameterIn = clamp(out.diameterIn, 1, 60);
    out.capacityMah = clamp(out.capacityMah, 50, 100000);
    out.usableFraction = clamp(out.usableFraction, 0.3, 1.0);
    out.escEfficiency = clamp(out.escEfficiency, 0.7, 1.0);
    out.peukert = clamp(out.peukert, 1.0, 1.4);
    out.cpScale = clamp(out.cpScale, 0.3, 3.0);
    out.ct = clamp(out.ct, 0.02, 0.25);
    out.cp = clamp(out.cp, 0.01, 0.12);
    /* 3.7 V average discharge voltage per cell */
    out.packVoltage = out.cells * 3.7;
    return out;
  }

  /* One field's problem, or null when the value is a number the model accepts. */
  function checkField(field, value) {
    var range = RULES[field];
    if (!range) { return null; }
    if (value === '' || value === null || typeof value === 'undefined') {
      return { field: field, issue: 'blank', lo: range[0], hi: range[1] };
    }
    if (!isFinite(Number(value))) { return { field: field, issue: 'not-a-number', lo: range[0], hi: range[1] }; }
    if (Number(value) < range[0] || Number(value) > range[1]) {
      return { field: field, issue: 'range', lo: range[0], hi: range[1] };
    }
    return null;
  }

  /* Which entered fields a person should look at again: blank, not a number, or out of range. */
  function validate(raw) {
    var out = [];
    for (var key in RULES) {
      if (!Object.prototype.hasOwnProperty.call(RULES, key)) { continue; }
      var v = raw ? raw[key] : undefined;
      var range = RULES[key];
      if (typeof v === 'undefined' || v === null || v === '') {
        out.push({ field: key, issue: 'blank', lo: range[0], hi: range[1] });
      } else if (!isFinite(Number(v))) {
        out.push({ field: key, issue: 'not-a-number', lo: range[0], hi: range[1] });
      } else if (Number(v) < range[0] || Number(v) > range[1]) {
        out.push({ field: key, issue: 'range', lo: range[0], hi: range[1] });
      }
    }
    return out;
  }

  /* One motor's state at a given angular speed */
  function atOmega(inp, rho, omega) {
    var D = inp.diameterIn * 0.0254;
    var n = omega / (2 * Math.PI);
    var thrust = inp.ct * rho * n * n * Math.pow(D, 4);
    var shaft = inp.cp * inp.cpScale * rho * Math.pow(n, 3) * Math.pow(D, 5);
    var kt = 60 / (2 * Math.PI * inp.kv);      /* N·m/A */
    var ke = kt;                                /* V·s/rad */
    var torque = omega > 1e-9 ? shaft / omega : 0;
    var current = torque / kt + inp.i0;
    var vMotor = ke * omega + current * (inp.rmMilliOhm / 1000);
    return { thrust: thrust, shaft: shaft, current: current, vMotor: vMotor,
             omega: omega, rpm: n * 60 };
  }

  /* Steady-state angular speed at a given throttle. V_motor = σ·η_esc·V_pack */
  function omegaAtThrottle(inp, rho, sigma, vPack) {
    var ke = 60 / (2 * Math.PI * inp.kv);
    var eta = inp.escEfficiency;
    var s = clamp(sigma, 0.001, 1.0);
    function f(omega) {
      var m = atOmega(inp, rho, omega);
      return s * eta * vPack - (ke * omega + m.current * (inp.rmMilliOhm / 1000));
    }
    var lo = 0, hi = vPack / ke;
    if (f(hi) > 0) { return hi; }
    for (var i = 0; i < 70; i++) {
      var mid = (lo + hi) / 2;
      if (f(mid) > 0) { lo = mid; } else { hi = mid; }
    }
    return (lo + hi) / 2;
  }

  /* Pack-side electrical power and pack current, including ESC loss and motor copper loss.
   * The pack feeds a constant-power load through R_pack: P = (V_oc − I·R_pack)·I, so the pack
   * current is the lower root of I²·R_pack − V_oc·I + P = 0. Past the pack's ceiling of
   * V_oc²/(4·R_pack) no voltage delivers that power, so there is no current to report and the
   * caller shows a dash instead of a diverging iteration's billions of amps. */
  function packLoad(inp, state, vOC) {
    var motorInputW = state.vMotor * state.current;            /* motor terminal input */
    var totalW = motorInputW / inp.escEfficiency * inp.motors + inp.avionicsW;
    var rPack = inp.cells * inp.cellMilliOhm / 1000;
    var ceilingW = rPack > 0 ? vOC * vOC / (4 * rPack) : Infinity;
    if (rPack <= 0) {
      return { watts: totalW, current: totalW / Math.max(vOC, 1e-6), vUnderLoad: vOC,
               motorInputW: motorInputW, ceilingW: ceilingW };
    }
    var disc = vOC * vOC - 4 * rPack * totalW;
    if (disc < 0) {
      return { watts: totalW, current: null, vUnderLoad: 0,
               motorInputW: motorInputW, ceilingW: ceilingW };
    }
    var current = (vOC - Math.sqrt(disc)) / (2 * rPack);
    return { watts: totalW, current: current, vUnderLoad: vOC - current * rPack,
             motorInputW: motorInputW, ceilingW: ceilingW };
  }

  /* Throttle needed for the target per-motor thrust. The pack sag is iterated to a fixed point. */
  function stateForThrust(inp, rho, thrustPerMotor) {
    var vOC = inp.packVoltage;
    var vGuess = vOC;
    var sigma = null, state = null;
    for (var pass = 0; pass < 3; pass++) {
      var top = atOmega(inp, rho, omegaAtThrottle(inp, rho, 1.0, vGuess));
      if (top.thrust < thrustPerMotor) {
        return { feasible: false, shortfall: thrustPerMotor - top.thrust, state: top, sigma: 1.0 };
      }
      var lo = 0.0, hi = 1.0;
      for (var i = 0; i < 55; i++) {
        var mid = (lo + hi) / 2;
        var m = atOmega(inp, rho, omegaAtThrottle(inp, rho, mid, vGuess));
        if (m.thrust < thrustPerMotor) { lo = mid; } else { hi = mid; }
      }
      sigma = (lo + hi) / 2;
      state = atOmega(inp, rho, omegaAtThrottle(inp, rho, sigma, vGuess));
      var load = packLoad(inp, state, vOC);
      if (load.current === null) {
        /* The pack cannot feed the hover this airframe asks for. */
        return { feasible: false, packLimited: true, shortfall: 0, state: state, sigma: sigma,
                 demandedW: load.watts, ceilingW: load.ceilingW };
      }
      vGuess = load.vUnderLoad;
    }
    return { feasible: true, shortfall: 0, state: state, sigma: sigma };
  }

  /* The full-throttle state. Thrust is quoted at nominal pack voltage (the same definition the
   * hover solve uses on its first pass); when the demand at full throttle is past what the pack
   * can deliver, the highest throttle the pack can still feed is what gets reported. */
  function maxState(inp, rho) {
    var nominal = stateForThrust(inp, rho, 1e9);
    var load = packLoad(inp, nominal.state, inp.packVoltage);
    if (load.current !== null) {
      return { state: nominal.state, load: load, sigma: 1.0, packLimited: false };
    }
    var lo = 0.02, hi = 1.0;
    for (var i = 0; i < 30; i++) {
      var mid = (lo + hi) / 2;
      var st = atOmega(inp, rho, omegaAtThrottle(inp, rho, mid, inp.packVoltage));
      if (packLoad(inp, st, inp.packVoltage).current === null) { hi = mid; } else { lo = mid; }
    }
    var state = atOmega(inp, rho, omegaAtThrottle(inp, rho, lo, inp.packVoltage));
    return { state: state, load: packLoad(inp, state, inp.packVoltage), sigma: lo,
             packLimited: true, demandedW: load.watts, ceilingW: load.ceilingW };
  }

  /* The heaviest takeoff mass whose hover the whole chain can hold: propeller, motor, pack
   * sag and the pack's deliverable power. Feasibility falls as mass rises, so it is a bisection. */
  function hoverLimitG(inp, rho) {
    function hovers(g) {
      return stateForThrust(inp, rho, (g / 1000 * G) / inp.motors).feasible;
    }
    if (!hovers(RULES.massG[0])) { return null; }
    var lo = RULES.massG[0], hi = RULES.massG[1];
    if (hovers(hi)) { return hi; }
    for (var i = 0; i < 20; i++) {
      var mid = (lo + hi) / 2;
      if (hovers(mid)) { lo = mid; } else { hi = mid; }
    }
    return lo;
  }

  /* Actual usable capacity when the pack is discharged above 1C */
  function usableCapacityAh(inp, packCurrentA) {
    var nominalAh = inp.capacityMah / 1000;
    var cRate = packCurrentA > 0 ? packCurrentA / nominalAh : 0;
    var penalty = cRate > 1 ? Math.pow(1 / cRate, inp.peukert - 1) : 1;
    return nominalAh * inp.usableFraction * penalty;
  }

  function summary(inp, rho, thrustPerMotor, hover, max) {
    var out = {
      inputs: inp,
      rho: rho,
      weightN: inp.massG / 1000 * G,
      thrustPerMotor: thrustPerMotor,
      feasible: hover.feasible,
      shortfallN: hover.shortfall || 0,
      warnings: [],
      notes: []
    };
    out.maxThrustPerMotor = max.state.thrust;
    out.twRatio = max.state.thrust * inp.motors / out.weightN;
    out.maxRpm = max.state.rpm;
    out.maxMotorCurrent = max.state.current;
    out.maxPackCurrent = max.packLimited ? null : max.load.current;
    out.maxPowerW = max.load.watts;
    out.packLimited = !!max.packLimited;
    out.maxThrottleDeliverable = max.sigma;
    out.fullThrottleDemandW = max.packLimited ? max.demandedW : max.load.watts;
    out.packCeilingW = max.load.ceilingW;

    var load = hover.feasible || hover.packLimited ? packLoad(inp, hover.state, inp.packVoltage) : null;
    var packTooSmall = hover.packLimited || (hover.feasible && load.current === null);

    if (!hover.feasible || packTooSmall) {
      out.feasible = false;
      out.hoverThrottle = null;
      out.hoverRpm = null;
      out.motorCurrent = null;
      out.packCurrent = null;
      out.enduranceMin = null;
      out.fom = null;
      if (packTooSmall) {
        out.packTooSmall = true;
        out.hoverDemandW = hover.demandedW;
        out.warnings.push('Hover needs ' + fmtW(hover.demandedW) + ' and this pack can only deliver ' +
          fmtW(hover.ceilingW) + ' — use a pack with lower cell resistance, add cells in parallel, or take mass out.');
      } else {
        out.warnings.push('Not enough thrust to hover even at full-charge voltage. Short by ' +
          (out.shortfallN * inp.motors).toFixed(2) + ' N of thrust — fit a bigger propeller, raise Kv, or take mass out.');
      }
      return out;
    }
    var area = Math.PI * Math.pow(inp.diameterIn * 0.0254 / 2, 2);
    var idealW = Math.pow(thrustPerMotor, 1.5) / Math.sqrt(2 * rho * area) * inp.motors;
    var shaftTotalW = hover.state.shaft * inp.motors;
    var capacityAh = usableCapacityAh(inp, load.current);
    var endurance = capacityAh / load.current * 60;

    out.hoverThrottle = hover.sigma;
    out.hoverRpm = hover.state.rpm;
    out.motorCurrent = hover.state.current;
    out.packCurrent = load.current;
    out.hoverPowerW = load.watts;
    out.shaftTotalW = shaftTotalW;
    out.enduranceMin = endurance;
    out.cRate = load.current / (inp.capacityMah / 1000);
    out.usableAh = capacityAh;
    out.fom = idealW / shaftTotalW;
    out.powerMargin = max.state.shaft / hover.state.shaft - 1;
    /* grams of thrust per watt of pack power, the number bench tests are quoted in */
    out.specificThrust = (thrustPerMotor * inp.motors / G * 1000) / load.watts;
    out.avionicsShare = inp.avionicsW / load.watts;

    if (out.hoverThrottle >= 0.75) {
      out.warnings.push('Hover throttle is ' + Math.round(out.hoverThrottle * 100) +
        '%. Almost nothing is left for climb and attitude control.');
    } else if (out.hoverThrottle >= 0.6) {
      out.warnings.push('Hover throttle ' + Math.round(out.hoverThrottle * 100) +
        '% — a gust will find the throttle limit first.');
    }
    if (out.cRate >= 20) {
      out.warnings.push('Discharge rate ' + out.cRate.toFixed(0) + 'C. Check pack temperature and cycle life before anything else.');
    } else if (out.cRate >= 12) {
      out.warnings.push('Discharge rate ' + out.cRate.toFixed(0) + 'C — check the continuous discharge rating of the cell.');
    }
    if (out.fom > 0.85 || out.fom < 0.35) {
      out.warnings.push('Figure of merit ' + out.fom.toFixed(2) +
        ' is hard to reach with these propeller coefficients. A measured calibration is recommended.');
    }
    if (out.packLimited) {
      out.warnings.push('Full throttle would ask ' + fmtW(out.fullThrottleDemandW) + ' and this pack can deliver at most ' +
        fmtW(out.packCeilingW) + ', so the pack runs out at ' +
        Math.round(out.maxThrottleDeliverable * 100) + '% throttle. There is no pack current worth quoting at full throttle, so that row stays blank.');
    }
    if (endurance < 4) {
      out.warnings.push('A hover of ' + endurance.toFixed(1) +
        ' minutes leaves one or two minutes of mission time once the landing reserve comes out.');
    }

    out.notes.push('Air density ' + rho.toFixed(3) + ' kg/m³ (altitude ' + inp.altitudeM + ' m, ' + inp.tempC + '°C)');
    out.notes.push('Hover ' + Math.round(out.hoverRpm) + ' rpm · per motor ' + out.motorCurrent.toFixed(2) +
      ' A · pack ' + out.packCurrent.toFixed(1) + ' A');
    out.notes.push('Shaft power ' + shaftTotalW.toFixed(0) + ' W · pack input ' + load.watts.toFixed(0) + ' W · pack voltage under load ' +
      load.vUnderLoad.toFixed(1) + ' V');
    out.notes.push('Usable capacity ' + Math.round(capacityAh * 1000) + ' mAh (rated ' + inp.capacityMah +
      ' mAh · usable fraction ' + Math.round(inp.usableFraction * 100) + '% · Peukert ' + inp.peukert.toFixed(2) + ')');
    return out;
  }

  function solve(raw) {
    var inp = normalize(raw || {});
    var rho = airDensity(inp.altitudeM, inp.tempC);
    var thrustPerMotor = (inp.massG / 1000 * G) / inp.motors;
    var hover = stateForThrust(inp, rho, thrustPerMotor);
    /* Ask for more thrust than the target to get the 100% throttle state */
    var max = maxState(inp, rho);
    return summary(inp, rho, thrustPerMotor, hover, max);
  }

  /* Everything the screen shows: the solve, the hover limit, the band the propeller
   * coefficients leave open, and which single change buys the most hover time. */
  function analysis(raw) {
    var result = solve(raw);
    var inp = result.inputs, rho = result.rho;
    var limit = hoverLimitG(inp, rho);

    result.hoverLimitG = limit;
    result.maxHoverMassG = limit;
    result.massOverLimitG = limit ? inp.massG - limit : null;

    /* C_P is a literature value until the user calibrates it. Running the solve a fifth and a
     * fifth again either way shows what that uncertainty does to the answer. */
    function atScale(s) {
      var probe = {}, k;
      for (k in inp) { if (Object.prototype.hasOwnProperty.call(inp, k)) { probe[k] = inp[k]; } }
      probe.cpScale = inp.cpScale * s;
      return solve(probe);
    }
    var low = atScale(0.8), high = atScale(1.2);
    result.band = {
      cpLow: inp.cpScale * 0.8,
      cpHigh: inp.cpScale * 1.2,
      enduranceLow: low.feasible ? low.enduranceMin : null,     /* optimistic coefficient */
      enduranceHigh: high.feasible ? high.enduranceMin : null,  /* pessimistic coefficient */
      throttleLow: low.feasible ? low.hoverThrottle : null,
      throttleHigh: high.feasible ? high.hoverThrottle : null
    };
    if (result.feasible) {
      result.enduranceLo = result.band.enduranceHigh;  /* the short end of the band */
      result.enduranceHi = result.band.enduranceLow;
    }
    result.levers = levers(inp, result);
    return result;
  }

  /* One change at a time, everything else held: which single swap buys the most hover time. */
  function levers(inp, base) {
    var variants = [
      { key: 'cells', label: 'One more cell in series', detail: 'same capacity and mass',
        apply: function (c) { c.cells = c.cells + 1; } },
      { key: 'capacity', label: 'A quarter more capacity', detail: 'same cell count, same mass',
        apply: function (c) { c.capacityMah = Math.round(c.capacityMah * 1.25); } },
      { key: 'mass', label: '10% less takeoff mass', detail: 'same hardware',
        apply: function (c) { c.massG = Math.round(c.massG * 0.9); } },
      { key: 'diameter', label: 'One inch more diameter', detail: 'same coefficients and pitch',
        apply: function (c) { c.diameterIn = Math.round((c.diameterIn + 1) * 10) / 10; } },
      { key: 'cellMilliOhm', label: 'A fresh pack, 1 mΩ less per cell', detail: 'same cell count and capacity',
        apply: function (c) { c.cellMilliOhm = Math.max(0.5, Math.round((c.cellMilliOhm - 1) * 10) / 10); } }
    ];
    var out = [];
    for (var i = 0; i < variants.length; i++) {
      var v = variants[i];
      var probe = {}, k;
      for (k in inp) { if (Object.prototype.hasOwnProperty.call(inp, k)) { probe[k] = inp[k]; } }
      v.apply(probe);
      var r = solve(probe);
      out.push({
        key: v.key,
        label: v.label,
        detail: v.detail,
        feasible: r.feasible,
        enduranceMin: r.feasible ? r.enduranceMin : null,
        deltaMin: (r.feasible && base.feasible) ? r.enduranceMin - base.enduranceMin : null,
        throttle: r.feasible ? r.hoverThrottle : null,
        deltaThrottle: (r.feasible && base.feasible) ? r.hoverThrottle - base.hoverThrottle : null
      });
    }
    out.sort(function (a, b) {
      /* With a flying baseline the ranking is the size of the change; without one it is
       * whichever variant gets the closest to flying at all. */
      function rank(r) {
        if (r.deltaMin !== null) { return 1e6 + Math.abs(r.deltaMin); }
        if (r.feasible) { return r.enduranceMin; }
        return -1;
      }
      return rank(b) - rank(a);
    });
    return out;
  }

  /* Fit the single C_P multiplier to a measured hover pack current */
  function calibrate(raw, measuredPackCurrent) {
    var lo = 0.3, hi = 3.0, found = false;
    for (var i = 0; i < 60; i++) {
      var mid = (lo + hi) / 2;
      var probe = {};
      for (var k in raw) { if (Object.prototype.hasOwnProperty.call(raw, k)) { probe[k] = raw[k]; } }
      probe.cpScale = mid;
      var r = solve(probe);
      if (!r.feasible || r.packCurrent === null) { lo = mid; continue; }
      found = true;
      if (r.packCurrent < measuredPackCurrent) { lo = mid; } else { hi = mid; }
    }
    if (!found) { return null; }
    var scaled = {};
    for (var j in raw) { if (Object.prototype.hasOwnProperty.call(raw, j)) { scaled[j] = raw[j]; } }
    scaled.cpScale = (lo + hi) / 2;
    var finalResult = solve(scaled);
    return { cpScale: scaled.cpScale, predictedCurrent: finalResult.packCurrent, result: finalResult };
  }

  function sweep(raw, key, from, to, steps) {
    var out = [];
    for (var i = 0; i <= steps; i++) {
      var v = from + (to - from) * i / steps;
      var probe = {};
      for (var k in raw) { if (Object.prototype.hasOwnProperty.call(raw, k)) { probe[k] = raw[k]; } }
      probe[key] = v;
      var r = solve(probe);
      out.push({ x: v, endurance: r.feasible ? r.enduranceMin : 0,
                 throttle: r.hoverThrottle, feasible: r.feasible,
                 packCurrent: r.packCurrent });
    }
    return out;
  }

  global.RM = {
    G: G,
    PROPS: PROPS,
    RULES: RULES,
    defaults: defaults,
    normalize: normalize,
    validate: validate,
    checkField: checkField,
    airDensity: airDensity,
    solve: solve,
    analysis: analysis,
    hoverLimitG: hoverLimitG,
    levers: levers,
    calibrate: calibrate,
    sweep: sweep,
    usableCapacityAh: usableCapacityAh
  };
})(typeof window !== 'undefined' ? window : globalThis);
