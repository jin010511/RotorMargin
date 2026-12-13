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
      massG: 650,
      motors: 4,
      diameterIn: 5.0,
      pitchIn: 4.3,
      ct: 0.100,
      cp: 0.060,
      cpScale: 1.0,
      kv: 1750,
      rmMilliOhm: 55,
      i0: 1.2,
      escEfficiency: 0.95,
      cells: 6,
      capacityMah: 1300,
      cellMilliOhm: 4.0,
      usableFraction: 0.80,
      peukert: 1.10,
      avionicsW: 3.0,
      altitudeM: 50,
      tempC: 5
    };
  }

  function normalize(raw) {
    var d = defaults();
    var out = {};
    for (var k in d) { out[k] = d[k]; }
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
   * current is the lower root of I²·R_pack − V_oc·I + P = 0. The repeated substitution this
   * replaces diverged once the demand passed the pack's ceiling of V_oc²/(4·R_pack) and printed
   * billions of amps; past that ceiling the pack cannot deliver the power at any voltage, so
   * there is no current to report and the caller shows a dash instead. */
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
      if (load.current === null) { break; }   /* beyond the pack's ceiling: keep the last solvable point */
      vGuess = load.vUnderLoad;
    }
    return { feasible: true, shortfall: 0, state: state, sigma: sigma };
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
    var maxLoad = packLoad(inp, max.state, inp.packVoltage);
    out.maxPackCurrent = maxLoad.current;
    out.maxPowerW = maxLoad.watts;

    var load = hover.feasible ? packLoad(inp, hover.state, inp.packVoltage) : null;
    var packTooSmall = hover.feasible && load.current === null;

    if (!hover.feasible || packTooSmall) {
      out.feasible = false;
      out.hoverThrottle = null;
      out.hoverRpm = null;
      out.motorCurrent = null;
      out.packCurrent = null;
      out.enduranceMin = null;
      out.fom = null;
      out.climbCeiling = null;
      if (packTooSmall) {
        out.warnings.push('Hover needs ' + fmtW(load.watts) + ' and this pack can only deliver ' +
          fmtW(load.ceilingW) + ' — use a pack with lower cell resistance, add cells in parallel, or take mass out.');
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

    /* Power-limited climb ceiling: the climb rate at which the shaft power that momentum
     * theory needs equals the maximum shaft power. Real climb is lower, limited by airframe
     * drag and attitude, so the UI calls it a ceiling. */
    var areaOne = Math.PI * Math.pow(inp.diameterIn * 0.0254 / 2, 2);
    var vi0 = Math.sqrt(thrustPerMotor / (2 * rho * areaOne));
    var profileW = Math.max(0, hover.state.shaft - thrustPerMotor * vi0);
    function requiredShaft(vc) {
      var vi = 0.5 * (-vc + Math.sqrt(vc * vc + 2 * thrustPerMotor / (rho * areaOne)));
      return thrustPerMotor * (vi + vc) + profileW;
    }
    var vcLo = 0, vcHi = 30;
    for (var c = 0; c < 50; c++) {
      var vcMid = (vcLo + vcHi) / 2;
      if (requiredShaft(vcMid) < max.state.shaft) { vcLo = vcMid; } else { vcHi = vcMid; }
    }
    var climb = (vcLo + vcHi) / 2;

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
    out.climbCeiling = climb;
    out.excessShaftW = Math.max(0, (max.state.shaft - hover.state.shaft) * inp.motors);
    out.powerMargin = max.state.shaft / hover.state.shaft - 1;
    out.maxHoverMassG = max.state.thrust * inp.motors / G * 1000;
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
    if (out.maxPackCurrent === null) {
      out.warnings.push('Full throttle asks for ' + fmtW(out.maxPowerW) + ' and this pack can only deliver ' +
        fmtW(maxLoad.ceilingW) + ', so there is no full-throttle pack current to show.');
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
    var max = stateForThrust(inp, rho, 1e9);
    return summary(inp, rho, thrustPerMotor, hover, max);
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
    defaults: defaults,
    normalize: normalize,
    airDensity: airDensity,
    solve: solve,
    calibrate: calibrate,
    sweep: sweep,
    usableCapacityAh: usableCapacityAh
  };
})(typeof window !== 'undefined' ? window : globalThis);
