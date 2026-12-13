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

    var cls = 'is-no', title = '이 조합으로는 정지비행이 안 됩니다', tag = 'NO HOVER';
    if (r.feasible) {
      var thr = r.hoverThrottle;
      if (thr < 0.6 && r.enduranceMin >= 4) { cls = 'is-ok'; title = '정지비행 여유 있음'; tag = 'FLY'; }
      else { cls = 'is-warn'; title = '정지비행은 되지만 여유가 얇음'; tag = 'WATCH'; }
    }
    verdict.className = 'verdict ' + cls;
    box.textContent = title;
    $('verdictTag').textContent = tag;

    $('mEndurance').innerHTML = r.feasible ? fmt(r.enduranceMin, 1) + '<span>분</span>' : '—';
    $('mThrottle').innerHTML = r.feasible ? Math.round(r.hoverThrottle * 100) + '<span>%</span>' : '—';
    $('mTw').innerHTML = fmt(r.twRatio, 2) + '<span>배</span>';
    $('mMargin').innerHTML = r.maxHoverMassG ? fmt(r.maxHoverMassG / 1000, 2) + '<span>kg</span>' : '—';

    var rows = [
      ['정지비행 회전수', r.hoverRpm ? Math.round(r.hoverRpm) + ' rpm' : '—'],
      ['모터 1개 전류', r.motorCurrent !== null ? fmt(r.motorCurrent, 2) + ' A' : '—'],
      ['팩 전류(부하 시)', r.packCurrent !== null ? fmt(r.packCurrent, 1) + ' A' : '—'],
      ['방전율', r.cRate !== undefined ? fmt(r.cRate, 1) + ' C' : '—'],
      ['축동력 합계', r.shaftTotalW ? fmt(r.shaftTotalW, 0) + ' W' : '—'],
      ['팩 입력', r.hoverPowerW ? fmt(r.hoverPowerW, 0) + ' W' : '—'],
      ['효율 지수 FoM', r.fom ? fmt(r.fom, 2) : '—'],
      ['사용 가능 용량', r.usableAh ? Math.round(r.usableAh * 1000) + ' mAh' : '—'],
      ['최대 추력비', fmt(r.twRatio, 2) + ' : 1'],
      ['최대 스로틀 팩 전류', r.maxPackCurrent ? fmt(r.maxPackCurrent, 1) + ' A' : '—'],
      ['항전장비 비중', r.avionicsShare !== undefined ? Math.round(r.avionicsShare * 100) + '%' : '—'],
      ['공기밀도', fmt(r.rho, 3) + ' kg/m³']
    ];
    var detail = $('detailRows');
    detail.innerHTML = rows.map(function (row) {
      return '<div><dt>' + row[0] + '</dt><dd>' + row[1] + '</dd></div>';
    }).join('');

    var alerts = $('alerts');
    var list = r.warnings.slice();
    if (r.feasible && r.powerMargin !== undefined && r.powerMargin < 0.25) {
      list.push('최대 추력까지의 동력 여유가 ' + Math.round(r.powerMargin * 100) + '%뿐입니다. 상승 중 스로틀 포화를 확인하세요.');
    }
    alerts.innerHTML = list.map(function (w) {
      var bad = /불가|모자랍|거의 없|먹통/.test(w);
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
    ctx.fillText('분', padL - 18, padT - 6);
    ctx.fillText(Math.round(from) + ' g', padL, h - 12);
    ctx.fillText(Math.round(to) + ' g', w - padR - 40, h - 12);

    /* 곡선: 비행 가능 구간은 실선, 불가 구간은 점선 */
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

    /* 현재 무게 지점 */
    if (r.feasible) {
      var mx = x(base.massG), my = y(r.enduranceMin);
      ctx.fillStyle = '#a8411c';
      ctx.beginPath(); ctx.arc(mx, my, 5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#17211f';
      ctx.font = '600 12px ui-monospace, monospace';
      var label = fmt(r.enduranceMin, 1) + '분 @ ' + Math.round(base.massG) + 'g';
      var lx = Math.min(mx + 10, w - padR - ctx.measureText(label).width);
      ctx.fillText(label, Math.max(padL + 4, mx - 10 - ctx.measureText(label).width), my - 10);
    }

    /* 호버 불가 경계선 */
    var boundary = series.filter(function (p) { return p.feasible; });
    if (boundary.length && boundary.length < series.length) {
      var last = boundary[boundary.length - 1].x;
      ctx.strokeStyle = '#a8411c';
      ctx.setLineDash([4, 4]);
      ctx.beginPath(); ctx.moveTo(x(last), padT); ctx.lineTo(x(last), h - padB); ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#a8411c';
      ctx.font = '11px ui-monospace, monospace';
      ctx.fillText('호버 한계 ' + Math.round(last) + 'g', Math.min(x(last) + 6, w - 110), padT + 12);
    }
  }

  function applyPreset(name) {
    writeInputs(PRESETS[name]);
    /* 프리셋의 프로펠러는 목록의 값과 다를 수 있으므로 직접 입력으로 표시한다 */
    $('propSelect').value = 'custom';
    render();
  }

  function calibrate() {
    var measured = Number($('measuredCurrent').value);
    var out = $('calibOut');
    if (!isFinite(measured) || measured <= 0) {
      out.textContent = '실측 팩 전류를 A 단위로 적어 주세요.';
      return;
    }
    var res = RM.calibrate(readInputs(), measured);
    if (!res) { out.textContent = '이 제원으로는 맞출 수 없습니다. 계수를 직접 조정해 보세요.'; return; }
    $('cpScale').value = res.cpScale.toFixed(3);
    var r = render();
    out.textContent = 'C_P 배율을 ' + res.cpScale.toFixed(3) + '로 맞췄습니다. 예측 팩 전류 ' +
      res.predictedCurrent.toFixed(1) + ' A → 정지비행 ' + (r.feasible ? r.enduranceMin.toFixed(1) : '—') +
      '분. 이 배율은 메모리에 남지 않으니, 쓸 때는 값을 적어 두세요.';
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
