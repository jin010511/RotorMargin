/* RotorMargin UI */
(function () {
  'use strict';

  var FIELD_IDS = ['massG', 'motors', 'diameterIn', 'pitchIn', 'kv', 'rmMilliOhm', 'i0', 'escEfficiency',
    'cells', 'capacityMah', 'cellMilliOhm', 'usableFraction', 'peukert', 'avionicsW', 'altitudeM', 'tempC'];

  var PRESETS = {
    freestyle: { massG: 650, motors: 4, diameterIn: 5.0, pitchIn: 4.3, ct: 0.100, cp: 0.060, kv: 1750,
      rmMilliOhm: 55, i0: 1.2, escEfficiency: 0.95, cells: 6, capacityMah: 1300, cellMilliOhm: 4.0,
      usableFraction: 0.8, peukert: 1.10, avionicsW: 3.0, altitudeM: 50, tempC: 5, cpScale: 1.0 },
    camera: { massG: 1400, motors: 4, diameterIn: 9.4, pitchIn: 4.5, ct: 0.115, cp: 0.057, kv: 920,
      rmMilliOhm: 120, i0: 0.9, escEfficiency: 0.95, cells: 4, capacityMah: 5200, cellMilliOhm: 6.0,
      usableFraction: 0.8, peukert: 1.08, avionicsW: 6.0, altitudeM: 50, tempC: 5, cpScale: 1.0 },
    heavy: { massG: 4200, motors: 4, diameterIn: 15.0, pitchIn: 5.0, ct: 0.118, cp: 0.060, kv: 400,
      rmMilliOhm: 90, i0: 1.6, escEfficiency: 0.95, cells: 12, capacityMah: 16000, cellMilliOhm: 3.0,
      usableFraction: 0.8, peukert: 1.06, avionicsW: 15.0, altitudeM: 50, tempC: 5, cpScale: 1.0 }
  };

  function $(id) { return document.getElementById(id); }

  function readInputs() {
    var out = {};
    FIELD_IDS.forEach(function (id) {
      var el = $(id);
      if (el) { out[id] = el.value === '' ? undefined : Number(el.value); }
    });
    var prop = $('propSelect').value;
    var match = RM.PROPS.filter(function (p) { return p.id === prop; })[0];
    if (match && prop !== 'custom') {
      out.ct = match.ct;
      out.cp = match.cp;
      if (!$('diameterIn').value) { out.diameterIn = match.diameterIn; }
    }
    out.ct = Number($('ct').value);
    out.cp = Number($('cp').value);
    out.cpScale = Number($('cpScale').value);
    return out;
  }

  function writeInputs(obj) {
    FIELD_IDS.forEach(function (id) {
      if (typeof obj[id] !== 'undefined' && $(id)) { $(id).value = obj[id]; }
    });
    $('ct').value = obj.ct != null ? obj.ct : 0.1;
    $('cp').value = obj.cp != null ? obj.cp : 0.060;
    $('cpScale').value = obj.cpScale != null ? obj.cpScale : 1.0;
  }

  function fmt(x, digits) {
    if (x === null || typeof x === 'undefined' || !isFinite(x)) { return '—'; }
    return x.toFixed(digits);
  }

  function render() {
    var inputs = readInputs();
    var r = RM.solve(inputs);
    var verdict = $('verdict');
    var box = $('verdictBox');

    var cls = 'is-no', title = 'No Hover With This Configuration', tag = 'NO HOVER';
    if (r.feasible) {
      var thr = r.hoverThrottle;
      if (thr < 0.6 && r.enduranceMin >= 4) { cls = 'is-ok'; title = 'Hover Margin Sufficient'; tag = 'FLY'; }
      else { cls = 'is-warn'; title = 'Hover Possible — Thin Margin'; tag = 'WATCH'; }
    }
    verdict.className = 'verdict ' + cls;
    box.textContent = title;
    $('verdictTag').textContent = tag;

    $('mEndurance').innerHTML = r.feasible ? fmt(r.enduranceMin, 1) + '<span>min</span>' : '—';
    $('mThrottle').innerHTML = r.feasible ? Math.round(r.hoverThrottle * 100) + '<span>%</span>' : '—';
    $('mTw').innerHTML = fmt(r.twRatio, 2) + '<span>×</span>';
    $('mMargin').innerHTML = r.maxHoverMassG ? fmt(r.maxHoverMassG / 1000, 2) + '<span>kg</span>' : '—';

    var rows = [
      ['Hover RPM', r.hoverRpm ? Math.round(r.hoverRpm) + ' rpm' : '—'],
      ['Per-motor current', r.motorCurrent !== null ? fmt(r.motorCurrent, 2) + ' A' : '—'],
      ['Pack current (under load)', r.packCurrent !== null ? fmt(r.packCurrent, 1) + ' A' : '—'],
      ['Discharge rate', r.cRate !== undefined ? fmt(r.cRate, 1) + ' C' : '—'],
      ['Shaft power, total', r.shaftTotalW ? fmt(r.shaftTotalW, 0) + ' W' : '—'],
      ['Pack input', r.hoverPowerW ? fmt(r.hoverPowerW, 0) + ' W' : '—'],
      ['Figure of merit (FoM)', r.fom ? fmt(r.fom, 2) : '—'],
      ['Usable capacity', r.usableAh ? Math.round(r.usableAh * 1000) + ' mAh' : '—'],
      ['Max thrust-to-weight', fmt(r.twRatio, 2) + ' : 1'],
      ['Pack current at full throttle', r.maxPackCurrent ? fmt(r.maxPackCurrent, 1) + ' A' : '—'],
      ['Avionics share', r.avionicsShare !== undefined ? Math.round(r.avionicsShare * 100) + '%' : '—'],
      ['Air density', fmt(r.rho, 3) + ' kg/m³']
    ];
    var detail = $('detailRows');
    detail.innerHTML = rows.map(function (row) {
      return '<div><dt>' + row[0] + '</dt><dd>' + row[1] + '</dd></div>';
    }).join('');

    var alerts = $('alerts');
    var list = r.warnings.slice();
    if (r.feasible && r.powerMargin !== undefined && r.powerMargin < 0.25) {
      list.push('Only ' + Math.round(r.powerMargin * 100) + '% of the power headroom to max thrust is left. Watch for throttle saturation in the climb.');
    }
    alerts.innerHTML = list.map(function (w) {
      var bad = /no hover|not enough|short by|almost nothing/i.test(w);
      return '<li' + (bad ? ' class="bad"' : '') + '>' + w + '</li>';
    }).join('');

    drawChart(r);
    return r;
  }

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
    var series = RM.sweep(base, 'massG', from, to, 48);
    var maxY = 0;
    series.forEach(function (p) { if (p.endurance > maxY) { maxY = p.endurance; } });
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

    /* Curve: solid while it flies, broken once hover is impossible */
    ctx.lineWidth = 2.4;
    ctx.strokeStyle = '#0e7c6b';
    ctx.beginPath();
    var started = false;
    series.forEach(function (p) {
      if (!p.feasible) { started = false; return; }
      var px = x(p.x), py = y(p.endurance);
      if (!started) { ctx.moveTo(px, py); started = true; } else { ctx.lineTo(px, py); }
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
      var lx = Math.min(mx + 10, w - padR - ctx.measureText(label).width);
      ctx.fillText(label, Math.max(padL + 4, mx - 10 - ctx.measureText(label).width), my - 10);
    }

    /* hover limit line */
    var boundary = series.filter(function (p) { return p.feasible; });
    if (boundary.length && boundary.length < series.length) {
      var last = boundary[boundary.length - 1].x;
      ctx.strokeStyle = '#a8411c';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x(last), padT); ctx.lineTo(x(last), h - padB); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#a8411c';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText('Hover limit ' + Math.round(last) + 'g', Math.min(x(last) + 6, w - 110), padT + 12);
    }
  }

  function applyPreset(name) {
    writeInputs(PRESETS[name]);
    /* A preset propeller may not match a list entry, so it is shown as Custom */
    $('propSelect').value = 'custom';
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
    $('cpScale').value = res.cpScale.toFixed(3);
    var r = render();
    out.textContent = 'C_P scale set to ' + res.cpScale.toFixed(3) + '. Predicted pack current ' +
      res.predictedCurrent.toFixed(1) + ' A → hover ' + (r.feasible ? r.enduranceMin.toFixed(1) : '—') +
      ' min. The scale is not saved anywhere, so write the value down if you want to keep it.';
  }

  function init() {
    RM.PROPS.forEach(function (p) {
      var opt = document.createElement('option');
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
      }
      render();
    });

    FIELD_IDS.concat(['ct', 'cp', 'cpScale']).forEach(function (id) {
      var el = $(id);
      if (el) { el.addEventListener('input', render); el.addEventListener('change', render); }
    });

    document.querySelectorAll('[data-preset]').forEach(function (btn) {
      btn.addEventListener('click', function () { applyPreset(this.getAttribute('data-preset')); });
    });
    $('calibrateBtn').addEventListener('click', calibrate);
    window.addEventListener('resize', function () { render(); });

    writeInputs(PRESETS.freestyle);
    $('propSelect').value = '5x4.3x3';
    render();
  }

  window.RMApp = { render: render, readInputs: readInputs, writeInputs: writeInputs, presets: PRESETS };
  document.addEventListener('DOMContentLoaded', init);
})();
