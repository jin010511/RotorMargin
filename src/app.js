/* RotorMargin UI */
(function () {
  'use strict';

  var FIELD_IDS = ['massG', 'motors', 'diameterIn', 'pitchIn', 'kv', 'rmMilliOhm', 'i0', 'escEfficiency',
    'cells', 'capacityMah', 'cellMilliOhm', 'usableFraction', 'peukert', 'avionicsW', 'altitudeM', 'tempC'];

  /* Short names for the address bar, so a shared link stays readable. */
  var HASH_KEYS = {
    massG: 'm', motors: 'n', diameterIn: 'd', pitchIn: 'p', kv: 'kv', rmMilliOhm: 'rm', i0: 'i0',
    escEfficiency: 'ef', cells: 's', capacityMah: 'c', cellMilliOhm: 'cr', usableFraction: 'uf',
    peukert: 'pk', avionicsW: 'av', altitudeM: 'al', tempC: 't', ct: 'ct', cp: 'cp', cpScale: 'cs'
  };

  var PRESETS = {
    freestyle: { massG: 650, motors: 4, diameterIn: 5.0, pitchIn: 4.3, ct: 0.100, cp: 0.060, kv: 1750,
      rmMilliOhm: 55, i0: 1.2, escEfficiency: 0.95, cells: 6, capacityMah: 1300, cellMilliOhm: 4.0,
      usableFraction: 0.8, peukert: 1.10, avionicsW: 3.0, altitudeM: 50, tempC: 5, cpScale: 1.0 },
    longrange: { massG: 800, motors: 4, diameterIn: 7.0, pitchIn: 3.5, ct: 0.108, cp: 0.058, kv: 1300,
      rmMilliOhm: 85, i0: 1.1, escEfficiency: 0.95, cells: 6, capacityMah: 2200, cellMilliOhm: 5.0,
      usableFraction: 0.8, peukert: 1.08, avionicsW: 5.0, altitudeM: 50, tempC: 5, cpScale: 1.0 },
    camera: { massG: 1400, motors: 4, diameterIn: 9.4, pitchIn: 4.5, ct: 0.115, cp: 0.057, kv: 920,
      rmMilliOhm: 120, i0: 0.9, escEfficiency: 0.95, cells: 4, capacityMah: 5200, cellMilliOhm: 6.0,
      usableFraction: 0.8, peukert: 1.08, avionicsW: 6.0, altitudeM: 50, tempC: 5, cpScale: 1.0 },
    /* A 12-inch endurance quad: the class where a small change in cell count moves the
     * verdict, so it is the preset that shows the margin most clearly. */
    heavy: { massG: 2800, motors: 4, diameterIn: 12.0, pitchIn: 3.8, ct: 0.120, cp: 0.059, kv: 380,
      rmMilliOhm: 110, i0: 1.0, escEfficiency: 0.95, cells: 6, capacityMah: 6000, cellMilliOhm: 4.0,
      usableFraction: 0.8, peukert: 1.06, avionicsW: 8.0, altitudeM: 50, tempC: 5, cpScale: 1.0 }
  };

  var lastValid = {};
  var lastSpoken = '';

  function $(id) { return document.getElementById(id); }

  function fmt(x, digits) {
    if (x === null || typeof x === 'undefined' || !isFinite(x)) { return '—'; }
    return x.toFixed(digits);
  }

  /* ── inputs ─────────────────────────────────────────── */

  /* A blank or out-of-range field keeps the last value it had, and says so.
   * Silently substituting the model default is how a person computes the wrong aircraft. */
  function checkFields() {
    var raw = {}, bad = [];
    FIELD_IDS.concat(['ct', 'cp', 'cpScale']).forEach(function (id) {
      var el = $(id);
      if (!el) { return; }
      var text = el.value.trim();
      raw[id] = text;
      var issue = RM.checkField(id, text);
      var err = $(id + 'Err');
      if (!issue) {
        el.classList.remove('is-bad');
        el.removeAttribute('aria-invalid');
        if (err) { err.textContent = ''; }
        lastValid[id] = Number(text);
        return;
      }
      bad.push(id);
      el.classList.add('is-bad');
      el.setAttribute('aria-invalid', 'true');
      if (err) {
        var held = typeof lastValid[id] !== 'undefined' ? lastValid[id] : RM.defaults()[id];
        err.textContent = issue.issue === 'blank'
          ? 'Needs a number (' + issue.lo + '–' + issue.hi + '); still using ' + held + '.'
          : issue.issue === 'range'
            ? 'Outside ' + issue.lo + '–' + issue.hi + '; still using ' + held + '.'
            : 'Not a number; still using ' + held + '.';
      }
    });
    return bad;
  }

  function readInputs() {
    checkFields();
    var out = {};
    FIELD_IDS.forEach(function (id) {
      var v = typeof lastValid[id] !== 'undefined' ? lastValid[id] : RM.defaults()[id];
      out[id] = Number(v);
    });
    var prop = $('propSelect').value;
    var match = RM.PROPS.filter(function (p) { return p.id === prop; })[0];
    if (match && prop !== 'custom') {
      out.ct = match.ct;
      out.cp = match.cp;
      if (!lastValid.diameterIn) { out.diameterIn = match.diameterIn; }
    }
    out.ct = Number(lastValid.ct);
    out.cp = Number(lastValid.cp);
    out.cpScale = Number(lastValid.cpScale);
    return out;
  }

  function writeInputs(obj) {
    FIELD_IDS.concat(['ct', 'cp', 'cpScale']).forEach(function (id) {
      if (typeof obj[id] !== 'undefined' && $(id)) {
        $(id).value = obj[id];
        lastValid[id] = Number(obj[id]);
        var err = $(id + 'Err');
        if (err) { err.textContent = ''; }
        $(id).classList.remove('is-bad');
        $(id).removeAttribute('aria-invalid');
      }
    });
  }

  /* ── screen ─────────────────────────────────────────── */

  /* One solve per animation frame: typing in a field should not queue six of them. */
  var queued = false;
  function scheduleRender() {
    if (queued) { return; }
    queued = true;
    var run = function () { queued = false; render(); };
    if (window.requestAnimationFrame) { window.requestAnimationFrame(run); } else { setTimeout(run, 16); }
  }

  function render() {
    var inputs = readInputs();
    var r = RM.analysis(inputs);

    var cls = 'is-no', title = 'No Hover With This Configuration', tag = 'NO HOVER';
    if (r.feasible) {
      var thr = r.hoverThrottle;
      if (thr < 0.6 && r.enduranceMin >= 4) { cls = 'is-ok'; title = 'Hover Margin Sufficient'; tag = 'FLY'; }
      else { cls = 'is-warn'; title = 'Hover Possible — Thin Margin'; tag = 'WATCH'; }
    }
    $('verdict').className = 'verdict ' + cls;
    $('verdictBox').textContent = title;
    $('verdictTag').textContent = tag;

    $('mEndurance').innerHTML = r.feasible ? fmt(r.enduranceMin, 1) + '<span>min</span>' : '—';
    $('mThrottle').innerHTML = r.feasible ? Math.round(r.hoverThrottle * 100) + '<span>%</span>' : '—';
    $('mTw').innerHTML = fmt(r.twRatio, 2) + '<span>×</span>';
    $('mMargin').innerHTML = r.maxHoverMassG ? fmt(r.maxHoverMassG / 1000, 2) + '<span>kg</span>' : '—';

    /* The band and the over-limit line: what the coefficients leave open, and how far
     * this build sits from the mass where hover stops. */
    var band = [];
    if (r.feasible && r.enduranceHi && r.enduranceLo) {
      band.push('If C<sub>P</sub> is 20% off in either direction, hover is <b>' +
        r.enduranceLo.toFixed(1) + '–' + r.enduranceHi.toFixed(1) + ' min</b>.');
    }    if (r.maxHoverMassG) {
      if (r.feasible) {
        band.push('This build is <b>' + ((r.maxHoverMassG - r.inputs.massG) / 1000).toFixed(2) +
          ' kg</b> below the mass where hover stops.');
      } else if (r.massOverLimitG !== null) {
        band.push('Hover stops at <b>' + (r.maxHoverMassG / 1000).toFixed(2) + ' kg</b>: this build is ' +
          (r.massOverLimitG / 1000).toFixed(2) + ' kg above it.');
      }
    }
    $('bandNote').innerHTML = band.join(' ');

    /* The gauge: this build against the mass where hover stops. */
    if (r.maxHoverMassG) {
      var share = Math.min(1, r.inputs.massG / r.maxHoverMassG);
      $('gaugeFill').style.width = (share * 100).toFixed(1) + '%';
      $('gaugeNow').textContent = 'this build ' + (r.inputs.massG / 1000).toFixed(2) + ' kg (' +
        Math.round(share * 100) + '% of the limit)';
      $('gaugeLimit').textContent = 'limit ' + (r.maxHoverMassG / 1000).toFixed(2) + ' kg';
    } else {
      $('gaugeFill').style.width = '0%';
      $('gaugeNow').textContent = 'this build ' + (r.inputs.massG / 1000).toFixed(2) + ' kg';
      $('gaugeLimit').textContent = 'no hover at any mass';
    }

    var rows = [
      ['Hover RPM', r.hoverRpm ? Math.round(r.hoverRpm) + ' rpm' : '—'],
      ['Per-motor current', r.motorCurrent !== null ? fmt(r.motorCurrent, 2) + ' A' : '—'],
      ['Pack current (under load)', r.packCurrent !== null ? fmt(r.packCurrent, 1) + ' A' : '—'],
      ['Discharge rate', r.cRate !== undefined ? fmt(r.cRate, 1) + ' C' : '—'],
      ['Shaft power, total', r.shaftTotalW ? fmt(r.shaftTotalW, 0) + ' W' : '—'],
      ['Pack input', r.hoverPowerW ? fmt(r.hoverPowerW, 0) + ' W' : '—'],
      ['Specific thrust', r.specificThrust ? fmt(r.specificThrust, 2) + ' g/W' : '—'],
      ['Figure of merit (FoM)', r.fom ? fmt(r.fom, 2) : '—'],
      ['Usable capacity', r.usableAh ? Math.round(r.usableAh * 1000) + ' mAh' : '—'],
      ['Max thrust-to-weight (nominal pack)', fmt(r.twRatio, 2) + ' : 1'],
      ['Max thrust per motor', fmt(r.maxThrustPerMotor, 2) + ' N'],
      ['Pack current at maximum', r.maxPackCurrent !== null ? fmt(r.maxPackCurrent, 1) + ' A' : '—'],
      ['Pack ceiling', r.packCeilingW ? Math.round(r.packCeilingW) + ' W' : '—'],
      ['Hover limit (with pack sag)', r.maxHoverMassG ? Math.round(r.maxHoverMassG) + ' g' : '—'],
      ['Avionics share', r.avionicsShare !== undefined ? Math.round(r.avionicsShare * 100) + '%' : '—'],
      ['Air density', fmt(r.rho, 3) + ' kg/m³']
    ];
    $('detailRows').innerHTML = rows.map(function (row) {
      return '<div><dt>' + row[0] + '</dt><dd>' + row[1] + '</dd></div>';
    }).join('');

    var alerts = $('alerts');
    var list = r.warnings.slice();
    if (r.feasible && r.powerMargin !== undefined && r.powerMargin < 0.25) {
      list.push('Only ' + Math.round(r.powerMargin * 100) + '% of the power headroom to max thrust is left. Watch for throttle saturation in the climb.');
    }
    alerts.innerHTML = list.map(function (w) {
      var bad = /no hover|not enough|short by|almost nothing|cannot deliver/i.test(w);
      return '<li' + (bad ? ' class="bad"' : '') + '>' + w + '</li>';
    }).join('');

    $('verdictHint').textContent = r.feasible
      ? 'FLY below 60% hover throttle and four minutes; WATCH in between; NO HOVER when the chain cannot hold the mass.'
      : 'Change one field and the verdict moves: the levers below show which one buys the most.';

    drawChart(r);
    drawLevers(r);
    drawCurveTable(r);
    drawPrintInputs(r);
    updatePhoneBar(r);
    var spoken = tag + ' · ' + (r.feasible ? r.enduranceMin.toFixed(1) + ' minutes at ' +
      Math.round(r.hoverThrottle * 100) + ' percent throttle' : 'no hover');
    if (spoken !== lastSpoken) {
      lastSpoken = spoken;
      $('statusLine').textContent = spoken;
    }
    return r;
  }

  function updatePhoneBar(r) {
    var feasible = r.feasible;
    $('pbTag').textContent = feasible ? ($('verdictTag').textContent) : 'NO HOVER';
    $('pbNum').textContent = feasible ? r.enduranceMin.toFixed(1) + ' min' : '—';
    $('pbSub').textContent = feasible ? Math.round(r.hoverThrottle * 100) + '% throttle · limit ' +
      (r.maxHoverMassG / 1000).toFixed(2) + ' kg' : 'hover limit ' + (r.maxHoverMassG ? (r.maxHoverMassG / 1000).toFixed(2) + ' kg' : '—');
    $('phoneBar').dataset.verdict = $('verdict').className.replace('verdict ', '');
  }

  /* ── chart ──────────────────────────────────────────── */

  function drawChart(r) {
    var canvas = $('chart');
    var dpr = window.devicePixelRatio || 1;
    var w = canvas.clientWidth || 640, h = canvas.clientHeight || 260;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    var ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    var base = r.inputs;
    var from = Math.max(50, base.massG * 0.55), to = base.massG * 1.45;
    var STEPS = 24;
    function seriesAt(scale) {
      var probe = {}, k;
      for (k in base) { if (Object.prototype.hasOwnProperty.call(base, k)) { probe[k] = base[k]; } }
      probe.cpScale = base.cpScale * scale;
      return RM.sweep(probe, 'massG', from, to, STEPS);
    }
    var series = seriesAt(1);
    var longSeries = seriesAt(0.8);    /* a lower power coefficient flies longer */
    var shortSeries = seriesAt(1.2);

    var maxY = 0;
    [series, longSeries, shortSeries].forEach(function (set) {
      set.forEach(function (p) { if (p.endurance > maxY) { maxY = p.endurance; } });
    });
    maxY = Math.max(maxY, 4) * 1.15;

    var padL = 46, padR = 16, padT = 18, padB = 34;
    var x = function (v) { return padL + (v - from) / (to - from) * (w - padL - padR); };
    var y = function (v) { return h - padB - (v / maxY) * (h - padT - padB); };

    ctx.font = '11px ui-monospace, monospace';
    ctx.strokeStyle = '#ded9cf';
    ctx.fillStyle = '#4a5854';
    ctx.lineWidth = 1;
    for (var i = 0; i <= 4; i++) {
      var val = maxY * i / 4;
      var yy = y(val);
      ctx.beginPath(); ctx.moveTo(padL, yy); ctx.lineTo(w - padR, yy); ctx.stroke();
      ctx.fillText(val.toFixed(1), 6, yy + 4);
    }
    ctx.fillText('min', padL - 22, padT - 6);
    ctx.fillText(Math.round(from) + ' g', padL, h - 12);
    ctx.fillText(Math.round(to) + ' g', w - padR - 40, h - 12);

    /* The band: everything between the two coefficient cases, where both still fly */
    ctx.fillStyle = 'rgba(14, 124, 107, 0.14)';
    ctx.beginPath();
    var started = false;
    for (var j = 0; j < longSeries.length; j++) {
      var up = longSeries[j], dn = shortSeries[j];
      if (!up.feasible || !dn.feasible) { continue; }
      var px = x(up.x);
      if (!started) { ctx.moveTo(px, y(up.endurance)); started = true; } else { ctx.lineTo(px, y(up.endurance)); }
    }
    for (var k2 = shortSeries.length - 1; k2 >= 0; k2--) {
      var dn2 = shortSeries[k2], up2 = longSeries[k2];
      if (!up2.feasible || !dn2.feasible) { continue; }
      ctx.lineTo(x(dn2.x), y(dn2.endurance));
    }
    if (started) { ctx.closePath(); ctx.fill(); }

    /* Curve: solid while it flies, broken once hover is impossible */
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#0e7c6b';
    ctx.beginPath();
    started = false;
    series.forEach(function (p) {
      if (!p.feasible) { started = false; return; }
      var px2 = x(p.x), py = y(p.endurance);
      if (!started) { ctx.moveTo(px2, py); started = true; } else { ctx.lineTo(px2, py); }
    });
    ctx.stroke();

    /* current mass marker */
    if (r.feasible) {
      var mx = x(base.massG), my = y(r.enduranceMin);
      ctx.fillStyle = '#a8411c';
      ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#17211f';
      ctx.font = '600 12px ui-monospace, monospace';
      var label = fmt(r.enduranceMin, 1) + ' min @ ' + Math.round(base.massG) + 'g';
      ctx.fillText(label, Math.max(padL + 4, mx - 10 - ctx.measureText(label).width), my - 10);
    }

    /* hover limit line, from the same bisection the tile reports */
    if (r.maxHoverMassG && r.maxHoverMassG < to) {
      var lx = x(r.maxHoverMassG);
      ctx.strokeStyle = '#a8411c';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(lx, padT); ctx.lineTo(lx, h - padB); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#a8411c';
      ctx.font = '11px ui-monospace, monospace';
      var llabel = 'Hover limit ' + Math.round(r.maxHoverMassG) + 'g';
      ctx.fillText(llabel, Math.min(lx + 6, w - padR - ctx.measureText(llabel).width), padT + 12);
    }

    var note = $('chartNote');
    if (r.maxHoverMassG && r.maxHoverMassG >= to) {
      note.textContent = 'The hover limit (' + (r.maxHoverMassG / 1000).toFixed(2) +
        ' kg) sits to the right of this window; the bar above shows how far this build is from it.';
    } else if (!r.maxHoverMassG) {
      note.textContent = 'No mass in the model\u2019s range hovers with this chain.';
    } else {
      note.textContent = '';
    }
  }

  /* ── tables ─────────────────────────────────────────── */

  function drawLevers(r) {
    var table = $('levers');
    var head = '<thead><tr><th scope="col">Change one field</th><th scope="col">Hover time</th>' +
      '<th scope="col">Change</th><th scope="col">Hover throttle</th></tr></thead>';
    var body = r.levers.map(function (row) {
      var delta;
      if (!row.feasible) { delta = '<span class="flat">no hover</span>'; }
      else if (row.deltaMin === null) { delta = '<span class="flat">—</span>'; }
      else if (Math.abs(row.deltaMin) < 0.05) { delta = '<span class="flat">±0.0 min</span>'; }
      else {
        delta = '<span class="' + (row.deltaMin > 0 ? 'up' : 'down') + '">' +
          (row.deltaMin > 0 ? '+' : '−') + Math.abs(row.deltaMin).toFixed(1) + ' min</span>';
      }
      var time = row.feasible ? row.enduranceMin.toFixed(1) + ' min' : '—';
      var thr = row.feasible ? Math.round(row.throttle * 100) + '%' : '—';
      return '<tr><th scope="row">' + row.label + '<small>' + row.detail + '</small></th>' +
        '<td>' + time + '</td><td>' + delta + '</td><td>' + thr + '</td></tr>';
    }).join('');
    table.innerHTML = head + '<tbody>' + body + '</tbody>';
  }

  /* The print sheet carries the entered fields as a table, because the live form is
   * hidden on paper and a build log needs the numbers it was computed from. */
  function drawPrintInputs(r) {
    var i = r.inputs;
    var prop = $('propSelect').value;
    var propLabel = (RM.PROPS.filter(function (p) { return p.id === prop; })[0] || {}).label || 'Custom';
    var rows = [
      ['Takeoff mass', i.massG + ' g'], ['Motors', i.motors], ['Avionics draw', i.avionicsW + ' W'],
      ['Propeller', propLabel], ['Diameter', i.diameterIn.toFixed(1) + ' in'], ['Pitch', i.pitchIn.toFixed(1) + ' in'],
      ['C_T / C_P / scale', i.ct.toFixed(3) + ' / ' + i.cp.toFixed(3) + ' / ' + i.cpScale.toFixed(3)],
      ['Motor Kv', i.kv + ' rpm/V'], ['Motor resistance', i.rmMilliOhm + ' mΩ'], ['No-load current', i.i0 + ' A'],
      ['ESC efficiency', i.escEfficiency], ['Cells in series', i.cells + 'S'], ['Capacity', i.capacityMah + ' mAh'],
      ['Cell resistance', i.cellMilliOhm + ' mΩ'], ['Usable fraction', i.usableFraction], ['Peukert', i.peukert],
      ['Altitude / temperature', i.altitudeM + ' m / ' + i.tempC + ' °C']
    ];
    $('printInputs').innerHTML = rows.map(function (row) {
      return '<div><dt>' + row[0] + '</dt><dd>' + row[1] + '</dd></div>';
    }).join('');
    var now = new Date();
    $('printMeta').textContent = 'RotorMargin · printed ' + now.toISOString().slice(0, 10) +
      ' · jin010511.github.io/RotorMargin · every field above is in the shared link, so this sheet can be reproduced.';
  }

  function drawCurveTable(r) {
    var base = r.inputs;
    var from = Math.max(50, base.massG * 0.55), to = base.massG * 1.45;
    var series = RM.sweep(base, 'massG', from, to, 10);
    var head = '<thead><tr><th scope="col">Takeoff mass</th><th scope="col">Hover time</th>' +
      '<th scope="col">Hover throttle</th><th scope="col">Pack current</th></tr></thead>';
    var body = series.map(function (p) {
      return '<tr><th scope="row">' + Math.round(p.x) + ' g</th><td>' +
        (p.feasible ? p.endurance.toFixed(1) + ' min' : 'no hover') + '</td><td>' +
        (p.feasible ? Math.round(p.throttle * 100) + '%' : '—') + '</td><td>' +
        (p.feasible && p.packCurrent !== null ? p.packCurrent.toFixed(1) + ' A' : '—') + '</td></tr>';
    }).join('');
    $('curveTable').innerHTML = '<caption>Hover time against takeoff mass for this hardware</caption>' + head +
      '<tbody>' + body + '</tbody>';
  }

  /* ── presets, calibration, sharing ──────────────────── */

  function applyPreset(name) {
    writeInputs(PRESETS[name]);
    /* Show the propeller by name when the preset is one of the listed props. */
    var preset = PRESETS[name];
    var match = RM.PROPS.filter(function (p) {
      return p.id !== 'custom' && p.diameterIn === preset.diameterIn && p.pitchIn === preset.pitchIn;
    })[0];
    $('propSelect').value = match ? match.id : 'custom';
    document.querySelectorAll('[data-preset]').forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-preset') === name ? 'true' : 'false');
    });
    render();
  }

  function calibrate() {
    var measured = Number($('measuredCurrent').value);
    var out = $('calibOut');
    if (!isFinite(measured) || measured <= 0) {
      out.textContent = 'Enter the measured pack current in amps.';
      return;
    }
    var res = RM.calibrate(readInputs(), measured);
    if (!res) { out.textContent = 'These specs cannot be fitted. Adjust the coefficients by hand.'; return; }
    lastValid.cpScale = Number(res.cpScale.toFixed(3));
    $('cpScale').value = res.cpScale.toFixed(3);
    var r = render();
    out.textContent = 'C_P scale set to ' + res.cpScale.toFixed(3) + '. Predicted pack current ' +
      res.predictedCurrent.toFixed(1) + ' A → hover ' + (r.feasible ? r.enduranceMin.toFixed(1) : '—') +
      ' min. The scale goes into the shared link below, so it survives a reload if you copy that link.';
  }

  function buildHash() {
    var inputs = readInputs();
    var parts = [];
    Object.keys(HASH_KEYS).forEach(function (key) {
      var v = inputs[key];
      if (typeof v === 'undefined' || v === null || !isFinite(v)) { return; }
      parts.push(HASH_KEYS[key] + '=' + Number(v));
    });
    return '#v=1&' + parts.join('&');
  }

  function readHash() {
    var raw = (location.hash || '').replace(/^#/, '');
    if (!raw || raw.indexOf('v=1') < 0) { return false; }
    var params = {};
    raw.split('&').forEach(function (pair) {
      var bits = pair.split('=');
      if (bits.length === 2) { params[bits[0]] = bits[1]; }
    });
    var obj = {}, found = false;
    Object.keys(HASH_KEYS).forEach(function (key) {
      var v = params[HASH_KEYS[key]];
      if (typeof v !== 'undefined' && isFinite(Number(v))) { obj[key] = Number(v); found = true; }
    });
    if (!found) { return false; }
    writeInputs(obj);
    $('propSelect').value = 'custom';
    return true;
  }

  function summaryText(r) {
    var i = r.inputs;
    var lines = [];
    lines.push('RotorMargin — hover margin sheet');
    lines.push('Verdict: ' + $('verdictTag').textContent + ' · ' +
      (r.feasible ? r.enduranceMin.toFixed(1) + ' min at ' + Math.round(r.hoverThrottle * 100) + '% hover throttle' : 'no hover at this mass') +
      ' · max thrust-to-weight ' + r.twRatio.toFixed(2) + ' ×');
    if (r.enduranceLo && r.enduranceHi) {
      lines.push('Hover time with C_P ±20%: ' + r.enduranceLo.toFixed(1) + '–' + r.enduranceHi.toFixed(1) + ' min');
    }
    lines.push('Hover limit (heaviest mass this chain holds): ' + (r.maxHoverMassG ? (r.maxHoverMassG / 1000).toFixed(2) + ' kg' : '—'));
    lines.push('');
    lines.push('Airframe: ' + i.massG + ' g, ' + i.motors + ' motors, avionics ' + i.avionicsW + ' W');
    lines.push('Propeller: ' + i.diameterIn.toFixed(1) + 'x' + i.pitchIn.toFixed(1) + ' in, C_T ' + i.ct.toFixed(3) +
      ', C_P ' + i.cp.toFixed(3) + ' × ' + i.cpScale.toFixed(3));
    lines.push('Motor: ' + i.kv + ' Kv, ' + i.rmMilliOhm + ' mΩ, no-load ' + i.i0 + ' A, ESC ' + Math.round(i.escEfficiency * 100) + '%');
    lines.push('Pack: ' + i.cells + 'S ' + i.capacityMah + ' mAh, ' + i.cellMilliOhm + ' mΩ/cell, usable ' +
      Math.round(i.usableFraction * 100) + '%, Peukert ' + i.peukert.toFixed(2));
    lines.push('Air: ' + r.rho.toFixed(3) + ' kg/m3 at ' + i.altitudeM + ' m, ' + i.tempC + ' C');
    if (r.feasible) {
      lines.push('Hover: ' + Math.round(r.hoverRpm) + ' rpm, ' + r.motorCurrent.toFixed(2) + ' A per motor, ' +
        r.packCurrent.toFixed(1) + ' A pack, ' + Math.round(r.hoverPowerW) + ' W, ' + r.specificThrust.toFixed(2) + ' g/W');
    }
    var notes = r.warnings.length ? ['Warnings: ' + r.warnings.join(' | ')] : [];
    return lines.concat(notes).join('\n');
  }

  function copyText(text) {
    function fallback() {
      try {
        var ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.top = '-1000px';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch (e) { return false; }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text).then(function () { return true; }, fallback);
    }
    return Promise.resolve(fallback());
  }

  function note(msg) {
    var el = $('shareNote');
    el.textContent = msg;
  }

  function init() {
    RM.PROPS.forEach(function (p) {      var opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.label;
      $('propSelect').appendChild(opt);
    });

    $('propSelect').addEventListener('change', function () {
      var id = this.value;
      var p = RM.PROPS.filter(function (q) { return q.id === id; })[0];
      if (p && id !== 'custom') {
        $('diameterIn').value = p.diameterIn.toFixed(1);
        $('pitchIn').value = p.pitchIn.toFixed(1);
        $('ct').value = p.ct;
        $('cp').value = p.cp;
        lastValid.diameterIn = p.diameterIn;
        lastValid.pitchIn = p.pitchIn;
        lastValid.ct = p.ct;
        lastValid.cp = p.cp;
      }
      render();
    });

    FIELD_IDS.concat(['ct', 'cp', 'cpScale']).forEach(function (id) {
      var el = $(id);
      if (el) {
        el.addEventListener('input', scheduleRender);
        el.addEventListener('change', scheduleRender);
      }
    });

    document.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyPreset(this.getAttribute('data-preset')); });
    });
    $('calibrateBtn').addEventListener('click', calibrate);

    $('btnLink').addEventListener('click', function () {
      var hash = buildHash();
      try { history.replaceState(null, '', hash); } catch (e) { location.hash = hash; }
      copyText(location.href).then(function (ok) {
        note(ok ? 'Link copied. It reopens this build with every field as it is now.'
                : 'Clipboard blocked — the address bar now holds the link; copy it from there.');
      });
    });
    $('btnSummary').addEventListener('click', function () {
      var r = render();
      copyText(summaryText(r)).then(function (ok) {
        note(ok ? 'Summary copied as plain text.' : 'Clipboard blocked — select the numbers above and copy by hand.');
      });
    });
    $('btnPrint').addEventListener('click', function () {
      note('Opening the print sheet: verdict, numbers, curve and levers.');
      window.print();
    });
    $('btnReset').addEventListener('click', function () {
      applyPreset('freestyle');
      $('calibOut').textContent = '';
      try { history.replaceState(null, '', location.pathname); } catch (e) { /* file:// keeps the hash */ }
      note('Back to the 5-inch freestyle build.');
    });

    window.addEventListener('resize', scheduleRender);

    /* A print sheet shows what a closed <details> would hide, and puts the built-in
     * input table in place of the live form. */
    window.addEventListener('beforeprint', function () {
      document.querySelectorAll('details').forEach(function (d) { d.open = true; });
      render();
    });

    if (!readHash()) {
      writeInputs(PRESETS.freestyle);
      $('propSelect').value = '5x4.3x3';
      document.querySelector('[data-preset="freestyle"]').setAttribute('aria-pressed', 'true');
    }
    render();
  }

  window.RMApp = { render: render, readInputs: readInputs, writeInputs: writeInputs,
    presets: PRESETS, summary: summaryText, hash: buildHash };  document.addEventListener('DOMContentLoaded', init);
})();
