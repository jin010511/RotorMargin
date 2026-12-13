/* RotorMargin — multirotor hover margin model
 * 단위: 질량 g, 길이 m, 전압 V, 전류 A, 전력 W, 시간 min
 * 모델: 블레이드 요소 계수(C_T, C_P) 근사 + 모터 정상상태 방정식 + 배터리 내부저항·Peukert.
 * 주의: ESC는 강압(buck)이므로 팩 전류와 모터 전류는 다르다. 배터리는 팩 쪽 전력으로 계산한다.
 */
(function (global) {
  'use strict';

  var G = 9.80665;

  /* 프로펠러 계수 근사값. 정지(제자리비행) 기준이며 제조사 공개 데이터가 아니라
   * 같은 등급 프로펠러의 문헌 값 범위에서 잡은 출발값이다. 실측 보정으로 대체한다. */
  var PROPS = [
    { id: '5x4.3x3', label: '5×4.3 3엽 (프리스타일)', diameterIn: 5.0, pitchIn: 4.3, ct: 0.100, cp: 0.060 },
    { id: '7x3.5x3', label: '7×3.5 3엽 (롱레인지)', diameterIn: 7.0, pitchIn: 3.5, ct: 0.108, cp: 0.058 },
    { id: '9.4x4.5', label: '9.4×4.5 2엽 (카메라 드론)', diameterIn: 9.4, pitchIn: 4.5, ct: 0.115, cp: 0.057 },
    { id: '12x3.8', label: '12×3.8 2엽 (장시간 정찰)', diameterIn: 12.0, pitchIn: 3.8, ct: 0.120, cp: 0.059 },
    { id: '15x5', label: '15×5 2엽 (농업용·대형)', diameterIn: 15.0, pitchIn: 5.0, ct: 0.118, cp: 0.060 },
    { id: 'custom', label: '직접 입력', diameterIn: 0, pitchIn: 0, ct: 0.100, cp: 0.045 }
  ];

  function clamp(x, lo, hi) { return x < lo ? lo : (x > hi ? hi : x); }

  /* ISA 표준대기: 고도와 기온에서 공기밀도(kg/m³) */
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
    /* 셀당 평균 방전 전압 3.7 V */
    out.packVoltage = out.cells * 3.7;
    return out;
  }

  /* 회전수에서 모터 한 개의 상태 */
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

  /* 주어진 스로틀에서 정상상태 회전수. V_motor = σ·η_esc·V_pack */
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

  /* 팩 쪽 전기 출력과 팩 전류. ESC 손실과 모터 동손을 포함한다. */
  function packLoad(inp, state, vOC) {
    var motorInputW = state.vMotor * state.current;            /* 모터 단자 입력 */
    var totalW = motorInputW / inp.escEfficiency * inp.motors + inp.avionicsW;
    var rPack = inp.cells * inp.cellMilliOhm / 1000;
    var current = totalW / Math.max(vOC, 1e-6);
    for (var i = 0; i < 4; i++) {                              /* 내부저항 강하 반영 */
      var vUnder = vOC - current * rPack;
      current = totalW / Math.max(vUnder, 1e-6);
    }
    var vUnderFinal = vOC - current * rPack;
    return { watts: totalW, current: current, vUnderLoad: vUnderFinal,
             motorInputW: motorInputW };
  }

  /* 목표 추력(모터 1개)까지의 스로틀. 팩 전압 강하를 2회 반복해 맞춘다. */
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
      vGuess = load.vUnderLoad;
    }
    return { feasible: true, shortfall: 0, state: state, sigma: sigma };
  }

  /* 1C보다 큰 전류로 뽑을 때의 실제 방전 용량 */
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
    out.maxPackCurrent = packLoad(inp, max.state, inp.packVoltage).current;
    out.maxPowerW = packLoad(inp, max.state, inp.packVoltage).watts;

    if (!hover.feasible) {
      out.hoverThrottle = null;
      out.hoverRpm = null;
      out.motorCurrent = null;
      out.packCurrent = null;
      out.enduranceMin = null;
      out.fom = null;
      out.climbCeiling = null;
      out.warnings.push('만충 전압으로도 정지비행 추력이 모자랍니다. 부족한 추력 ' +
        (out.shortfallN * inp.motors).toFixed(2) + ' N — 프로펠러를 키우거나 Kv를 높이거나 무게를 줄여야 합니다.');
      return out;
    }

    var load = packLoad(inp, hover.state, inp.packVoltage);
    var area = Math.PI * Math.pow(inp.diameterIn * 0.0254 / 2, 2);
    var idealW = Math.pow(thrustPerMotor, 1.5) / Math.sqrt(2 * rho * area) * inp.motors;
    var shaftTotalW = hover.state.shaft * inp.motors;
    var capacityAh = usableCapacityAh(inp, load.current);
    var endurance = capacityAh / load.current * 60;

    /* 동력 제한 상승 상한: 모멘텀 이론에서 필요 축동력이 최대 축동력과 같아지는 상승률.
     * 실제 상승률은 기체 항력·자세 한계로 이보다 낮으므로 UI에서도 '상한'으로 표기한다. */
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
      out.warnings.push('정지비행 스로틀이 ' + Math.round(out.hoverThrottle * 100) +
        '%입니다. 상승과 자세 제어에 쓸 몫이 거의 없습니다.');
    } else if (out.hoverThrottle >= 0.6) {
      out.warnings.push('정지비행 스로틀 ' + Math.round(out.hoverThrottle * 100) +
        '% — 바람이 불면 스로틀이 먼저 한계에 닿습니다.');
    }
    if (out.cRate >= 20) {
      out.warnings.push('방전율 ' + out.cRate.toFixed(0) + 'C. 배터리 온도와 수명을 먼저 보세요.');
    } else if (out.cRate >= 12) {
      out.warnings.push('방전율 ' + out.cRate.toFixed(0) + 'C — 셀의 연속 방전 한계를 확인하세요.');
    }
    if (out.fom > 0.85 || out.fom < 0.35) {
      out.warnings.push('효율 지수(FoM) ' + out.fom.toFixed(2) +
        '는 이 프로펠러 계수로는 나오기 어려운 값입니다. 실측 보정을 권합니다.');
    }
    if (endurance < 4) {
      out.warnings.push('정지비행 ' + endurance.toFixed(1) +
        '분은 착륙 예비를 빼면 임무 시간이 1~2분이라는 뜻입니다.');
    }

    out.notes.push('공기밀도 ' + rho.toFixed(3) + ' kg/m³ (고도 ' + inp.altitudeM + ' m, 기온 ' + inp.tempC + '°C)');
    out.notes.push('정지비행 ' + Math.round(out.hoverRpm) + ' rpm · 모터 1개 ' + out.motorCurrent.toFixed(2) +
      ' A · 팩 ' + out.packCurrent.toFixed(1) + ' A');
    out.notes.push('축동력 ' + shaftTotalW.toFixed(0) + ' W · 팩 입력 ' + load.watts.toFixed(0) + ' W · 부하 시 팩 전압 ' +
      load.vUnderLoad.toFixed(1) + ' V');
    out.notes.push('사용 가능 용량 ' + Math.round(capacityAh * 1000) + ' mAh (규격 ' + inp.capacityMah +
      ' mAh · 잔량 ' + Math.round(inp.usableFraction * 100) + '% · Peukert ' + inp.peukert.toFixed(2) + ')');
    return out;
  }

  function solve(raw) {
    var inp = normalize(raw || {});
    var rho = airDensity(inp.altitudeM, inp.tempC);
    var thrustPerMotor = (inp.massG / 1000 * G) / inp.motors;
    var hover = stateForThrust(inp, rho, thrustPerMotor);
    /* 목표 추력을 넘겨 100% 스로틀 상태를 얻는다 */
    var max = stateForThrust(inp, rho, 1e9);
    return summary(inp, rho, thrustPerMotor, hover, max);
  }

  /* 실측 정지비행 팩 전류에 C_P 배율 하나를 맞춘다 */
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
