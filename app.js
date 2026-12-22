/* itproga.ru — информационная система приоритизации портфеля проектов.
   Модель: Шамухаммедова М. Б., Дворников Д. В., 2026.
   Чистый JavaScript, без зависимостей. Состояние — в localStorage. */
(function () {
  'use strict';

  const KEY = 'itproga.portfolio.v1';

  const SEED = {
    budget: 260,
    vmin: 5,
    method: 'greedy',
    weights: [32, 15, 15, 25, 13],
    bounds: { tmin: 6, tmax: 36, rmin: 20, rmax: 110 },
    projects: [
      { code: 'П1',  v: 9,  t: 18, r: 60,  p: 0.10, l: 0.15, trl: 7 },
      { code: 'П2',  v: 8,  t: 24, r: 75,  p: 0.35, l: 0.40, trl: 5 },
      { code: 'П3',  v: 6,  t: 12, r: 35,  p: 0.05, l: 0.10, trl: 9 },
      { code: 'П4',  v: 7,  t: 30, r: 90,  p: 0.45, l: 0.55, trl: 4 },
      { code: 'П5',  v: 9,  t: 20, r: 55,  p: 0.20, l: 0.25, trl: 6 },
      { code: 'П6',  v: 5,  t: 9,  r: 25,  p: 0.08, l: 0.12, trl: 8 },
      { code: 'П7',  v: 10, t: 36, r: 110, p: 0.50, l: 0.60, trl: 3 },
      { code: 'П8',  v: 6,  t: 15, r: 45,  p: 0.12, l: 0.20, trl: 7 },
      { code: 'П9',  v: 8,  t: 27, r: 80,  p: 0.30, l: 0.45, trl: 5 },
      { code: 'П10', v: 7,  t: 21, r: 50,  p: 0.15, l: 0.18, trl: 6 },
      { code: 'П11', v: 4,  t: 8,  r: 20,  p: 0.03, l: 0.08, trl: 9 },
      { code: 'П12', v: 9,  t: 33, r: 100, p: 0.40, l: 0.50, trl: 4 }
    ]
  };

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const clamp01 = (x) => Math.max(0, Math.min(1, x));
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (v, d) => Number(v).toLocaleString('ru-RU', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');

  function loadState() {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return null;
      const s = JSON.parse(raw);
      if (!s || !Array.isArray(s.projects) || !Array.isArray(s.weights) || s.weights.length !== 5) return null;
      if (!s.projects.length) return null;
      if (!s.bounds || !['tmin', 'tmax', 'rmin', 'rmax'].every((k) => Number.isFinite(s.bounds[k]))) return null;
      return s;
    } catch (e) { return null; }
  }

  const restoredState = loadState();
  let state = restoredState || clone(SEED);
  let editingCode = null;
  let storageAvailable = true;

  /* ---------- расчёт ---------- */

  function normalizedWeights(ws) {
    const nums = ws.map((x) => Math.max(0, Number(x) || 0));
    const sum = nums.reduce((a, b) => a + b, 0);
    if (!sum) return [0.2, 0.2, 0.2, 0.2, 0.2];
    return nums.map((x) => x / sum);
  }

  function scoreWith(projects, weights, bounds) {
    const w = normalizedWeights(weights);
    return projects.map((p) => {
      const x = [
        p.v / 10,
        clamp01(1 - (p.t - bounds.tmin) / (bounds.tmax - bounds.tmin)),
        clamp01(1 - (p.r - bounds.rmin) / (bounds.rmax - bounds.rmin)),
        1 - p.p,
        p.trl / 9
      ];
      const S = x.reduce((acc, xi, i) => acc + xi * w[i], 0);
      return Object.assign({}, p, { x: x, S: S, E: S * (1 - p.l) });
    });
  }

  function rankMap(items, field) {
    const sorted = items.slice().sort((a, b) => b[field] - a[field] || a.code.localeCompare(b.code, 'ru'));
    const m = {};
    sorted.forEach((p, i) => { m[p.code] = i + 1; });
    return m;
  }

  function greedySelection(eligible, budget) {
    let used = 0;
    const chosen = new Set();
    eligible.forEach((p) => {
      if (used + p.r <= budget + 1e-9) { chosen.add(p.code); used += p.r; }
    });
    return chosen;
  }

  function exactSelection(eligible, budget) {
    const cap = Math.max(0, Math.floor(budget));
    const n = eligible.length;
    const dp = new Array(cap + 1).fill(0);
    const take = eligible.map(() => new Uint8Array(cap + 1));
    for (let i = 0; i < n; i++) {
      const w = Math.round(eligible[i].r);
      const v = eligible[i].E;
      if (w > cap) continue;
      for (let c = cap; c >= w; c--) {
        if (dp[c - w] + v > dp[c] + 1e-12) { dp[c] = dp[c - w] + v; take[i][c] = 1; }
      }
    }
    let c = cap;
    const chosen = new Set();
    for (let i = n - 1; i >= 0; i--) {
      if (take[i][c]) { chosen.add(eligible[i].code); c -= Math.round(eligible[i].r); }
    }
    return { chosen: chosen, value: dp[cap] };
  }

  function evaluate(s) {
    const w = normalizedWeights(s.weights);
    const scored = scoreWith(s.projects, s.weights, s.bounds);
    const byCode = {};
    scored.forEach((p) => { byCode[p.code] = p; });
    const rankE = rankMap(scored, 'E');
    const rankS = rankMap(scored, 'S');
    scored.forEach((p) => { p.rankE = rankE[p.code]; p.rankS = rankS[p.code]; });

    const eligible = scored.filter((p) => p.v >= s.vmin).sort((a, b) => b.E - a.E || a.code.localeCompare(b.code, 'ru'));
    const greedy = greedySelection(eligible, s.budget);
    const exact = exactSelection(eligible, s.budget);
    const chosen = s.method === 'exact' ? exact.chosen : greedy;
    let used = 0, sumE = 0;
    scored.forEach((p) => { if (chosen.has(p.code)) { used += p.r; sumE += p.E; } });

    const greedyValue = scored.reduce((acc, p) => acc + (greedy.has(p.code) ? p.E : 0), 0);
    const exactValue = exact.value;

    return { w: w, scored: scored, byCode: byCode, eligible: eligible,
      greedy: greedy, exact: exact.chosen, chosen: chosen, used: used, sumE: sumE,
      greedyValue: greedyValue, exactValue: exactValue };
  }

  /* ---------- статистика ---------- */

  function avgRanks(vals) {
    const n = vals.length;
    const idx = Array.from(vals.keys()).sort((i, j) => vals[i] - vals[j]);
    const r = new Array(n);
    let i = 0;
    while (i < n) {
      let j = i;
      while (j + 1 < n && vals[idx[j + 1]] === vals[idx[i]]) j++;
      const avg = (i + j) / 2 + 1;
      for (let k = i; k <= j; k++) r[idx[k]] = avg;
      i = j + 1;
    }
    return r;
  }

  function spearman(a, b) {
    const ra = avgRanks(a), rb = avgRanks(b), n = a.length;
    if (n < 2) return 0;
    const ma = ra.reduce((s, x) => s + x, 0) / n;
    const mb = rb.reduce((s, x) => s + x, 0) / n;
    let num = 0, da = 0, db = 0;
    for (let i = 0; i < n; i++) { num += (ra[i] - ma) * (rb[i] - mb); da += (ra[i] - ma) ** 2; db += (rb[i] - mb) ** 2; }
    const den = Math.sqrt(da * db);
    return den ? num / den : 0;
  }

  /* ---------- отрисовка ---------- */

  function syncControls() {
    $('#budgetInput').value = state.budget;
    $('#vminInput').value = state.vmin;
    $('#methodSelect').value = state.method;
    const ids = ['w-v', 'w-t', 'w-r', 'w-p', 'w-trl'];
    ids.forEach((id, i) => {
      const el = $('#' + id);
      el.value = state.weights[i];
      $('#' + id + '-out').textContent = Math.round(state.weights[i]) + ' %';
    });
  }

  function renderWeights(ev) {
    const rawSum = state.weights.reduce((s, x) => s + Number(x), 0);
    const shares = ev.w.map((x, i) => `${['K1', 'K2', 'K3', 'K4', 'K5'][i]} ${fmt(x, 2)}`);
    $('#weightsSum').textContent = (Math.abs(rawSum - 100) < 0.5
      ? 'Сумма 100 % — веса в расчёте: '
      : `Сумма ${fmt(rawSum, 0)} % → нормировано: `) + shares.join(' · ');
  }

  function renderKpis(ev) {
    const n = state.projects.length;
    const selected = ev.chosen.size;
    const pct = state.budget > 0 ? Math.min(100, ev.used / state.budget * 100) : 0;
    const wMeanP = ev.used ? ev.scored.reduce((s, p) => s + (ev.chosen.has(p.code) ? p.p * p.r : 0), 0) / ev.used : 0;
    const maxP = ev.scored.reduce((m, p) => ev.chosen.has(p.code) ? Math.max(m, p.p) : m, 0);
    const optMatch = Math.abs(ev.greedyValue - ev.exactValue) < 1e-9;
    const methodName = state.method === 'exact' ? 'точный отбор' : 'жадное правило';

    const cards = [
      { label: 'Отобрано в портфель', value: `${selected} <small>/ ${n}</small>`, sub: `порог V ≥ ${fmt(state.vmin, 0)} · ${methodName}` },
      { label: 'Занято бюджета', value: `${fmt(ev.used, 0)} <small>чел.-мес.</small>`, sub: `из ${fmt(state.budget, 0)} · остаток ${fmt(Math.max(0, state.budget - ev.used), 0)}`, bar: pct },
      { label: 'Σ приоритета портфеля', value: fmt(ev.sumE, 3), sub: optMatch ? `точный оптимум ${fmt(ev.exactValue, 3)} — совпадает ✓` : `точный оптимум ${fmt(ev.exactValue, 3)} — расхождение` },
      { label: 'Средняя вероятность p', value: fmt(wMeanP, 2), sub: `в портфеле · максимум ${fmt(maxP, 2)}` }
    ];

    $('#kpis').innerHTML = cards.map((c, i) =>
      `<div class="kpi${i === 2 ? ' kpi--accent' : ''}">` +
      `<span class="kpi__label">${c.label}</span>` +
      `<span class="kpi__value">${c.value}</span>` +
      `<span class="kpi__sub">${c.sub}</span>` +
      (c.bar !== undefined ? `<span class="kpi__bar" aria-hidden="true"><i style="width:${c.bar.toFixed(1)}%"></i></span>` : '') +
      '</div>').join('');
  }

  function renderTable(ev) {
    const order = ev.scored.slice().sort((a, b) => b.E - a.E || a.code.localeCompare(b.code, 'ru'));
    const rows = order.map((p) => {
      const isIn = ev.chosen.has(p.code);
      const isOut = p.v < state.vmin;
      const cls = isIn ? 'is-in' : (isOut ? 'is-out' : 'is-reserve');
      const badge = isIn ? '<span class="badge badge--in">в портфеле</span>'
        : isOut ? '<span class="badge badge--out">отсеян · V &lt; Vmin</span>'
        : '<span class="badge badge--reserve">резерв</span>';
      return `<tr class="${cls}">` +
        `<td>${p.rankE}</td>` +
        `<td><button class="proj-link" type="button" data-edit="${esc(p.code)}" title="Изменить проект ${esc(p.code)}">${esc(p.code)}</button></td>` +
        `<td>${fmt(p.v, 0)}</td><td>${fmt(p.t, 0)}</td><td>${fmt(p.r, 0)}</td>` +
        `<td>${fmt(p.p, 2)}</td><td>${fmt(p.l, 2)}</td><td>${fmt(p.trl, 0)}</td>` +
        `<td>${fmt(p.S, 3)}</td><td><strong>${fmt(p.E, 3)}</strong></td>` +
        `<td>${badge}</td>` +
        `</tr>`;
    }).join('');
    $('#projectRows').innerHTML = rows;

    const sel = ev.scored.filter((p) => ev.chosen.has(p.code));
    const sumS = sel.reduce((s, p) => s + p.S, 0);
    const sumR = sel.reduce((s, p) => s + p.r, 0);
    $('#projectsFoot').innerHTML =
      `<td colspan="4" class="projects__label">В портфеле: ${sel.length} из ${state.projects.length} проектов · ΣR ${fmt(sumR, 0)} · ΣS ${fmt(sumS, 3)}</td>` +
      `<td colspan="5"></td>` +
      `<td>${fmt(ev.sumE, 3)}</td><td>ΣE</td>`;
  }

  function renderSensitivity(ev) {
    const base = ev.scored.slice().sort((a, b) => b.E - a.E || a.code.localeCompare(b.code, 'ru')).map((p) => p.code);
    const top = (arr, n) => arr.slice(0, n).join(' · ');
    const scenarios = [
      { code: 'base', label: 'База — веса статьи', weights: state.weights.slice() },
      { code: 'risk-', label: 'Вес риска K4 −20 %', weights: state.weights.slice() },
      { code: 'risk+', label: 'Вес риска K4 +20 %', weights: state.weights.slice() },
      { code: 'value-', label: 'Вес ценности K1 −20 %', weights: state.weights.slice() },
      { code: 'value+', label: 'Вес ценности K1 +20 %', weights: state.weights.slice() }
    ];
    scenarios[1].weights[3] = state.weights[3] * 0.8;
    scenarios[2].weights[3] = state.weights[3] * 1.2;
    scenarios[3].weights[0] = state.weights[0] * 0.8;
    scenarios[4].weights[0] = state.weights[0] * 1.2;

    const rows = scenarios.map((sc) => {
      const scored = scoreWith(state.projects, sc.weights, state.bounds).sort((a, b) => b.E - a.E || a.code.localeCompare(b.code, 'ru'));
      const codes = scored.map((p) => p.code);
      let shift = '—';
      if (sc.code !== 'base') {
        const same3 = codes.slice(0, 3).join() === base.slice(0, 3).join();
        const sameSet = codes.slice(0, 3).every((c) => base.slice(0, 3).includes(c));
        shift = same3 ? 'без изменений' : (sameSet ? 'то же множество, порядок другой' : 'изменён состав топ-3');
      }
      return `<tr${sc.code === 'base' ? ' class="sens--base"' : ''}><td>${sc.label}</td><td>${top(codes, 3)}</td><td>${shift}</td></tr>`;
    });
    $('#sensitivityBody').innerHTML = rows.join('');

    const riskMinus = scoreWith(state.projects, scenarios[1].weights, state.bounds).sort((a, b) => b.E - a.E).map((p) => p.code).slice(0, 5).join(' · ');
    const riskPlus = scoreWith(state.projects, scenarios[2].weights, state.bounds).sort((a, b) => b.E - a.E).map((p) => p.code).slice(0, 5).join(' · ');
    const base5 = base.slice(0, 5).join(' · ');
    $('#sensitivityNote').textContent = (riskMinus === base5 && riskPlus === base5)
      ? `Первая пятёрка при весе риска ±20 % не меняется: ${base5}.`
      : `Первая пятёрка при весе риска ±20 % меняется: база ${base5}; −20 % — ${riskMinus}; +20 % — ${riskPlus}.`;
  }

  function renderBars(ev) {
    const top = ev.scored.slice().sort((a, b) => b.E - a.E || a.code.localeCompare(b.code, 'ru')).slice(0, 8);
    const max = Math.max.apply(null, top.map((p) => p.E)) || 1;
    $('#rankingBars').innerHTML = top.map((p) => {
      const cls = ev.chosen.has(p.code) ? '' : (p.v < state.vmin ? ' bar--out' : ' bar--reserve');
      return `<div class="bar${cls}"><span class="bar__label">${esc(p.code)}</span>` +
        `<span class="bar__track"><span class="bar__fill" style="width:${(p.E / max * 100).toFixed(1)}%"></span></span>` +
        `<span class="bar__value">${fmt(p.E, 3)}</span></div>`;
    }).join('');

    const rV = ev.scored.map((p) => p.v), rE = ev.scored.map((p) => p.E), rS = ev.scored.map((p) => p.S);
    const rhoV = spearman(rV, rE), rhoS = spearman(rS, rE);
    const mostValuable = ev.scored.slice().sort((a, b) => b.v - a.v || b.E - a.E)[0];
    $('#comparisonNote').textContent = `Спирмен: ценность ↔ E — ${fmt(rhoV, 2)}, S ↔ E — ${fmt(rhoS, 2)}. Самый ценный проект (${mostValuable.code}) по E получает ранг ${ev.scored.find((p) => p.code === mostValuable.code).rankE} из ${ev.scored.length}.`;
  }

  function renderMap(ev) {
    const W = 880, H = 430, ml = 46, mr = 22, mt = 22, mb = 44;
    const xmax = 0.55, ymax = 0.65;
    const X = (p) => ml + (p / xmax) * (W - ml - mr);
    const Y = (l) => H - mb - (l / ymax) * (H - mt - mb);
    const offsets = {
      'П1': [10, -10], 'П2': [10, -4], 'П3': [-8, 18], 'П4': [-8, -8], 'П5': [10, -8], 'П6': [10, -10],
      'П7': [-10, -10], 'П8': [10, 4], 'П9': [-12, -8], 'П10': [10, 16], 'П11': [-14, 4], 'П12': [-14, -8]
    };
    const parts = [];
    for (let i = 0; i <= 5; i++) {
      const xv = i * 0.1;
      parts.push(`<line class="grid" x1="${X(xv)}" y1="${Y(0)}" x2="${X(xv)}" y2="${Y(ymax)}"/>`);
      parts.push(`<text class="tick" x="${X(xv)}" y="${H - mb + 16}" text-anchor="middle">${fmt(xv, 1)}</text>`);
    }
    for (let i = 0; i <= 6; i++) {
      const yv = i * 0.1;
      parts.push(`<line class="grid" x1="${X(0)}" y1="${Y(yv)}" x2="${X(xmax)}" y2="${Y(yv)}"/>`);
      parts.push(`<text class="tick" x="${ml - 8}" y="${Y(yv) + 3}" text-anchor="end">${fmt(yv, 1)}</text>`);
    }
    parts.push(`<line class="axis" x1="${X(0)}" y1="${Y(0)}" x2="${X(xmax)}" y2="${Y(0)}"/>`);
    parts.push(`<line class="axis" x1="${X(0)}" y1="${Y(0)}" x2="${X(0)}" y2="${Y(ymax)}"/>`);
    parts.push(`<text class="axis-title" x="${(X(0) + X(xmax)) / 2}" y="${H - 6}" text-anchor="middle">ВЕРОЯТНОСТЬ ДЕГРАДАЦИИ p →</text>`);
    parts.push(`<text class="axis-title" transform="translate(14 ${(Y(0) + Y(ymax)) / 2}) rotate(-90)" text-anchor="middle">ТЯЖЕСТЬ ПОСЛЕДСТВИЙ L →</text>`);
    ev.scored.slice().sort((a, b) => b.r - a.r).forEach((p) => {
      const isIn = ev.chosen.has(p.code);
      const cls = isIn ? 'pt pt--in' : (p.v < state.vmin ? 'pt' : 'pt pt--reserve');
      const r = 5 + Math.sqrt(p.r / 110) * 14;
      const off = offsets[p.code] || [10, -8];
      parts.push(`<g><title>${esc(p.code)} · p=${fmt(p.p, 2)} · L=${fmt(p.l, 2)} · R=${fmt(p.r, 0)} · E=${fmt(p.E, 3)}</title>` +
        `<circle class="${cls}" cx="${X(p.p).toFixed(1)}" cy="${Y(p.l).toFixed(1)}" r="${r.toFixed(1)}"/>` +
        `<text class="pt-label" x="${(X(p.p) + off[0]).toFixed(1)}" y="${(Y(p.l) + off[1]).toFixed(1)}" text-anchor="${off[0] < 0 ? 'end' : 'start'}">${esc(p.code)}</text></g>`);
    });
    const svg = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Карта риска проектов: вероятность деградации и тяжесть последствий">${parts.join('')}</svg>`;
    $('#riskMap').innerHTML = svg;
  }

  function renderAll() {
    const ev = evaluate(state);
    window.itprogaLast = { scored: ev.scored.map(function (p) { return { code: p.code, v: p.v, t: p.t, r: p.r, p: p.p, l: p.l, trl: p.trl, S: p.S, E: p.E }; }), chosen: Array.from(ev.chosen), vmin: state.vmin };
    try { window.dispatchEvent(new CustomEvent('itproga:rendered')); } catch (e) {}
    const labPortfolio = document.getElementById('labPortfolio');
    if (labPortfolio) labPortfolio.textContent = 'В портфеле: ' + Array.from(ev.chosen).join(' · ');
    renderWeights(ev);
    renderKpis(ev);
    renderTable(ev);
    renderSensitivity(ev);
    renderBars(ev);
    renderMap(ev);
    renderProtocol(ev);
    return ev;
  }

  /* ---------- сохранение ---------- */

  function saveState(note) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      storageAvailable = true;
    } catch (e) { storageAvailable = false; }
    const el = $('#saveState');
    if (el) {
      const now = new Date().toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      el.textContent = (storageAvailable ? 'Автосохранение · ' + now + ' · ' : 'Сохранение недоступно · ') + (note || 'состояние сохранено в браузере');
    }
  }

  function update(note) {
    saveState(note);
    renderAll();
  }

  /* ---------- диалог проекта ---------- */

  function openDialog(code) {
    const dlg = $('#projectDialog');
    const err = $('#dialogError');
    err.hidden = true;
    const p = code ? state.projects.find((x) => x.code === code) : null;
    editingCode = p ? p.code : null;
    $('#dialogTitle').textContent = p ? 'Проект ' + p.code : 'Новый проект';
    if (p) {
      $('#f-code').value = p.code; $('#f-v').value = p.v; $('#f-t').value = p.t; $('#f-r').value = p.r;
      $('#f-p').value = p.p; $('#f-l').value = p.l; $('#f-trl').value = p.trl;
    } else {
      const nums = state.projects.map((x) => parseInt(String(x.code).replace(/\D/g, ''), 10)).filter(Number.isFinite);
      $('#f-code').value = 'П' + (Math.max(0, ...nums) + 1);
      $('#f-v').value = ''; $('#f-t').value = ''; $('#f-r').value = ''; $('#f-p').value = ''; $('#f-l').value = ''; $('#f-trl').value = '';
    }
    $('#dialogDelete').style.display = p ? '' : 'none';
    dlg.showModal();
    $('#f-code').focus();
  }

  function readNum(name) {
    const v = Number($(name).value.replace(',', '.'));
    return Number.isFinite(v) ? v : NaN;
  }

  function closeDialog() { $('#projectDialog').close(); editingCode = null; }

  /* ---------- события ---------- */

  function init() {
    syncControls();
    renderAll();
    if (restoredState) $('#saveState').textContent = 'Восстановлено из автосохранения';
    else $('#saveState').textContent = 'Демонстрационные данные статьи · автосохранение включено';

    $('#budgetInput').addEventListener('change', function () {
      state.budget = Math.max(0, Math.min(600, Math.round(Number(this.value) || 0)));
      this.value = state.budget;
      update('бюджет изменён');
    });
    $('#vminInput').addEventListener('change', function () {
      state.vmin = Math.max(0, Math.min(10, Number(this.value) || 0));
      this.value = state.vmin;
      update('порог ценности изменён');
    });
    $('#methodSelect').addEventListener('change', function () { state.method = this.value; update('правило отбора изменено'); });

    ['w-v', 'w-t', 'w-r', 'w-p', 'w-trl'].forEach((id, i) => {
      $('#' + id).addEventListener('input', function () {
        state.weights[i] = Math.max(0, Number(this.value) || 0);
        $('#' + id + '-out').textContent = Math.round(state.weights[i]) + ' %';
        update('веса изменены');
      });
    });

    $('#normalizeBtn').addEventListener('click', function () {
      const w = normalizedWeights(state.weights);
      state.weights = w.map((x) => Math.round(x * 100));
      syncControls();
      update('веса нормированы');
    });

    $('#resetBtn').addEventListener('click', function () {
      if (window.confirm('Вернуть демонстрационные данные статьи (12 проектов, исходные веса и бюджет)?')) {
        state = clone(SEED);
        syncControls();
        update('исходные данные статьи');
      }
    });

    $('#addProjectBtn').addEventListener('click', function () { openDialog(null); });

    $('#projectRows').addEventListener('click', function (e) {
      const btn = e.target.closest('[data-edit]');
      if (btn) openDialog(btn.getAttribute('data-edit'));
    });

    $('#dialogCancel').addEventListener('click', closeDialog);

    $('#dialogDelete').addEventListener('click', function () {
      if (!editingCode) return;
      if (window.confirm('Удалить проект ' + editingCode + '?')) {
        state.projects = state.projects.filter((p) => p.code !== editingCode);
        closeDialog();
        update('проект удалён');
      }
    });

    $('#projectForm').addEventListener('submit', function (e) {
      e.preventDefault();
      const err = $('#dialogError');
      const code = $('#f-code').value.trim();
      const v = readNum('#f-v'), t = readNum('#f-t'), r = readNum('#f-r'), p = readNum('#f-p'), l = readNum('#f-l'), trl = readNum('#f-trl');
      const problems = [];
      if (!code) problems.push('нужен код проекта');
      if (!(v >= 0 && v <= 10)) problems.push('V — от 0 до 10');
      if (!(t >= 1 && t <= 120)) problems.push('T — от 1 до 120');
      if (!(r >= 1 && r <= 1000)) problems.push('R — от 1 до 1000');
      if (!(p >= 0 && p <= 1)) problems.push('p — от 0 до 1');
      if (!(l >= 0 && l <= 1)) problems.push('L — от 0 до 1');
      if (!(trl >= 1 && trl <= 9)) problems.push('TRL — от 1 до 9');
      if (!editingCode && state.projects.some((x) => x.code === code)) problems.push('такой код уже есть');
      if (editingCode && code !== editingCode && state.projects.some((x) => x.code === code)) problems.push('такой код уже есть');
      if (problems.length) { err.textContent = problems.join('; '); err.hidden = false; return; }

      const obj = { code: code, v: v, t: t, r: r, p: p, l: l, trl: trl };
      if (editingCode) {
        const i = state.projects.findIndex((x) => x.code === editingCode);
        state.projects[i] = obj;
      } else {
        state.projects.push(obj);
      }
      closeDialog();
      update('проект сохранён');
    });

    $('#exportBtn').addEventListener('click', function () {
      const data = { app: 'itproga.ru', version: 1, savedAt: new Date().toISOString(), state: state };
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'itproga-portfolio-' + new Date().toISOString().slice(0, 10) + '.json';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });

    $('#importBtn').addEventListener('click', function () { $('#importFile').click(); });
    $('#importFile').addEventListener('change', function () {
      const f = this.files && this.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(String(reader.result));
          const candidate = parsed && parsed.state ? parsed.state : parsed;
          if (!candidate || !Array.isArray(candidate.projects) || !Array.isArray(candidate.weights) || candidate.weights.length !== 5 || !candidate.projects.length) throw new Error('не формат');
          candidate.budget = Number(candidate.budget) || 0;
          candidate.vmin = Number(candidate.vmin) || 0;
          candidate.method = candidate.method === 'exact' ? 'exact' : 'greedy';
          candidate.weights = candidate.weights.map(Number);
          candidate.projects = candidate.projects.map((p) => ({ code: String(p.code), v: Number(p.v), t: Number(p.t), r: Number(p.r), p: Number(p.p), l: Number(p.l), trl: Number(p.trl) }));
          if (!candidate.bounds) candidate.bounds = clone(SEED.bounds);
          state = candidate;
          syncControls();
          update('импортировано из файла');
        } catch (err) { window.alert('Не удалось прочитать JSON: ' + err.message); }
        $('#importFile').value = '';
      };
      reader.readAsText(f);
    });

    $('#projectDialog').addEventListener('click', function (e) {
      if (e.target === this) closeDialog();
    });

    initCloud();
  }


  /* ---------- Supabase: вход, облачные сценарии, отчёты ---------- */

  const SUPABASE_URL = 'https://xeujqqgrfaztikuzoqug.supabase.co';
  const SUPABASE_KEY = 'sb_publishable_I6WSgVRrl48LXAC0mW19mw_CZBsLzUz';
  const AUTH_KEY = 'itproga.auth.v1';
  let auth = null;
  try { auth = JSON.parse(localStorage.getItem(AUTH_KEY) || 'null'); } catch (e) { auth = null; }
  let cloudItems = [];

  function authMessage(text, bad) {
    const el = $('#authMessage');
    if (!el) return;
    el.textContent = text || '';
    el.style.color = bad ? 'var(--warn)' : 'var(--accent)';
  }

  async function sbFetch(path, opts) {
    opts = opts || {};
    const headers = { apikey: SUPABASE_KEY };
    if (opts.token) headers.Authorization = 'Bearer ' + opts.token;
    if (opts.body !== undefined) headers['Content-Type'] = 'application/json';
    const res = await fetch(SUPABASE_URL + path, {
      method: opts.method || 'GET', headers: headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined
    });
    const txt = await res.text();
    let data = null;
    try { data = txt ? JSON.parse(txt) : null; } catch (e) { data = txt; }
    if (!res.ok) {
      const msg = (data && (data.msg || data.message || data.error_description || data.error)) || ('HTTP ' + res.status);
      const err = new Error(msg); err.status = res.status; throw err;
    }
    return data;
  }

  function saveAuth(s) {
    auth = s;
    try { if (s) localStorage.setItem(AUTH_KEY, JSON.stringify(s)); else localStorage.removeItem(AUTH_KEY); } catch (e) {}
    renderAuth();
  }

  function renderAuth() {
    const f = $('#authForm'), si = $('#authSignedIn');
    if (!f || !si) return;
    f.hidden = !!auth;
    si.hidden = !auth;
    if (auth) $('#userEmail').textContent = (auth.user && auth.user.email) || 'пользователь';
  }

  async function refreshAuth() {
    if (!auth || !auth.refresh_token) return false;
    try {
      const d = await sbFetch('/auth/v1/token?grant_type=refresh_token', { method: 'POST', body: { refresh_token: auth.refresh_token } });
      saveAuth(d); return true;
    } catch (e) { saveAuth(null); return false; }
  }

  async function authFetch(path, opts) {
    opts = opts || {};
    if (auth && auth.expires_at && (auth.expires_at - 30) * 1000 < Date.now()) await refreshAuth();
    if (!auth) throw new Error('Требуется вход');
    try { return await sbFetch(path, Object.assign({}, opts, { token: auth.access_token })); }
    catch (e) {
      if (e.status === 401) { await refreshAuth(); return await sbFetch(path, Object.assign({}, opts, { token: auth.access_token })); }
      throw e;
    }
  }

  function renderCloud() {
    const ul = $('#cloudList');
    if (!ul) return;
    if (!cloudItems.length) { ul.innerHTML = '<li class="cloud-empty">Сценариев пока нет.</li>'; return; }
    ul.innerHTML = cloudItems.map(function (it) {
      const when = new Date(it.updated_at).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
      return '<li><button class="cloud-load" type="button" data-load="' + esc(it.id) + '">' + esc(it.name || 'Сценарий') + '</button>' +
        '<span class="cloud-date">' + when + '</span>' +
        '<button class="cloud-del" type="button" data-del="' + esc(it.id) + '" aria-label="Удалить сценарий">×</button></li>';
    }).join('');
  }

  async function loadCloud() {
    if (!auth) return;
    try {
      cloudItems = await authFetch('/rest/v1/scenarios?select=id,name,state,updated_at&order=updated_at.desc&limit=50');
      renderCloud();
    } catch (e) { authMessage('Облако: ' + e.message, true); }
  }

  async function saveCloud() {
    if (!auth) return;
    const name = ($('#cloudName').value || '').trim() || 'Сценарий';
    const btn = $('#cloudSaveBtn'); btn.disabled = true;
    try {
      await authFetch('/rest/v1/scenarios', { method: 'POST', body: { name: name, state: state } });
      try { await authFetch('/rest/v1/audit_log', { method: 'POST', body: { action: 'scenario_save', detail: { name: name } } }); } catch (e) {}
      await loadCloud();
      authMessage('Сценарий «' + name + '» сохранён в облако');
    } catch (e) { authMessage('Не удалось сохранить: ' + e.message, true); }
    finally { btn.disabled = false; }
  }

  function protocolHTML(ev) {
    const chosen = ev.scored.filter(function (p) { return ev.chosen.has(p.code); }).sort(function (a, b) { return b.E - a.E; });
    const rows = chosen.map(function (p) {
      return '<tr><td>' + esc(p.code) + '</td><td>' + fmt(p.v, 0) + '</td><td>' + fmt(p.t, 0) + '</td><td>' + fmt(p.r, 0) +
        '</td><td>' + fmt(p.p, 2) + '</td><td>' + fmt(p.l, 2) + '</td><td>' + fmt(p.trl, 0) + '</td><td>' + fmt(p.S, 3) + '</td><td><strong>' + fmt(p.E, 3) + '</strong></td></tr>';
    }).join('');
    const rule = state.method === 'exact' ? 'точный отбор (0/1 knapsack)' : 'жадное правило по E';
    return '<h4>Протокол портфельного комитета</h4>' +
      '<p class="protocol__date">' + new Date().toLocaleDateString('ru-RU') + ' · itproga.ru · демонстрационный набор из ' + state.projects.length + ' проектов</p>' +
      '<p><strong>Параметры:</strong> бюджет ' + fmt(state.budget, 0) + ' чел.-мес.; порог ценности V ≥ ' + fmt(state.vmin, 0) + '; правило — ' + rule + '.</p>' +
      '<p><strong>Веса:</strong> ' + ev.w.map(function (x) { return fmt(x, 2); }).join(' / ') + ' (K1–K5).</p>' +
      '<table><thead><tr><th>Проект</th><th>V</th><th>T</th><th>R</th><th>p</th><th>L</th><th>TRL</th><th>S</th><th>E</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="protocol__sum">Отобрано ' + chosen.length + ' из ' + state.projects.length + ' · ΣE = ' + fmt(ev.sumE, 3) + ' · ΣR = ' + fmt(ev.used, 0) +
      ' · остаток ' + fmt(Math.max(0, state.budget - ev.used), 0) + ' чел.-мес. · оптимум перебора ' + fmt(ev.exactValue, 3) + '</p>' +
      '<p><strong>Вывод:</strong> портфель сформирован по правилу статьи; значения S и E пересчитаны по текущим весам. Полный перебор подтверждает ' +
      (Math.abs(ev.greedyValue - ev.exactValue) < 1e-9 ? 'совпадение жадного отбора с оптимумом.' : 'расхождение жадного отбора с оптимумом — используйте точный отбор.') + '</p>' +
      '<p>Председатель портфельного комитета ____________________ / ____________________</p>';
  }

  function reportDocument(ev) {
    return '<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Протокол портфельного комитета — itproga.ru</title>' +
      '<style>body{font:13px/1.5 Georgia,serif;max-width:900px;margin:24px auto;color:#1c2733}h4{font-size:22px;margin:0 0 6px}table{border-collapse:collapse;width:100%;margin:10px 0}th,td{border-bottom:1px solid #ccc;padding:4px 6px;text-align:right;font-size:11px}th:first-child,td:first-child{text-align:left}.protocol__date,.protocol__sum{font-family:monospace;font-size:11px;color:#555}</style></head><body>' +
      protocolHTML(ev) + '</body></html>';
  }

  function downloadFile(name, content, mime) {
    const blob = new Blob([content], { type: mime || 'text/plain;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }

  function csvReport(ev) {
    const order = ev.scored.slice().sort(function (a, b) { return b.E - a.E || a.code.localeCompare(b.code, 'ru'); });
    const lines = ['Ранг;Проект;V;T;R;p;L;TRL;S;E;Статус'];
    order.forEach(function (p) {
      const st = ev.chosen.has(p.code) ? 'в портфеле' : (p.v < state.vmin ? 'отсеян' : 'резерв');
      lines.push([p.rankE, p.code, p.v, p.t, p.r, p.p.toFixed(2).replace('.', ','), p.l.toFixed(2).replace('.', ','), p.trl, p.S.toFixed(3).replace('.', ','), p.E.toFixed(3).replace('.', ','), st].join(';'));
    });
    return '\ufeff' + lines.join('\r\n');
  }

  function renderProtocol(ev) {
    const el = $('#protocol'); if (!el) return;
    el.innerHTML = protocolHTML(ev);
  }

  function initCloud() {
    renderAuth(); renderCloud();
    $('#authForm').addEventListener('submit', async function (e) {
      e.preventDefault();
      const email = $('#authEmail').value.trim(), password = $('#authPassword').value;
      authMessage('Вход…');
      try {
        const d = await sbFetch('/auth/v1/token?grant_type=password', { method: 'POST', body: { email: email, password: password } });
        saveAuth(d);
        authMessage('Вход выполнен');
        await loadCloud();
      } catch (err) { authMessage('Не удалось войти: ' + err.message, true); }
    });
    $('#authSignupBtn').addEventListener('click', async function () {
      const email = $('#authEmail').value.trim(), password = $('#authPassword').value;
      if (!email || password.length < 6) { authMessage('Укажите email и пароль (не короче 6 символов)', true); return; }
      authMessage('Регистрация…');
      try {
        const d = await sbFetch('/auth/v1/signup', { method: 'POST', body: { email: email, password: password } });
        if (d && d.access_token) { saveAuth(d); await loadCloud(); authMessage('Аккаунт создан, вход выполнен'); }
        else authMessage('Аккаунт создан. Проверьте почту и перейдите по ссылке подтверждения, затем войдите.');
      } catch (err) { authMessage('Не удалось зарегистрироваться: ' + err.message, true); }
    });
    $('#logoutBtn').addEventListener('click', async function () {
      try { if (auth) await authFetch('/auth/v1/logout', { method: 'POST' }); } catch (e) {}
      saveAuth(null); cloudItems = []; renderCloud(); authMessage('Вы вышли из кабинета');
    });
    $('#cloudSaveBtn').addEventListener('click', saveCloud);
    $('#cloudRefreshBtn').addEventListener('click', loadCloud);
    $('#cloudList').addEventListener('click', async function (e) {
      const loadB = e.target.closest('[data-load]');
      const delB = e.target.closest('[data-del]');
      if (loadB) {
        const it = cloudItems.find(function (x) { return x.id === loadB.getAttribute('data-load'); });
        if (it && it.state) {
          state = it.state; syncControls(); renderAll();
          saveState('загружен облачный сценарий «' + (it.name || '') + '»');
          authMessage('Загружен сценарий «' + (it.name || '') + '»');
          const ws = document.getElementById('workspace'); if (ws) ws.scrollIntoView({ behavior: 'smooth' });
        }
      } else if (delB) {
        if (!window.confirm('Удалить этот сценарий из облака?')) return;
        try {
          await authFetch('/rest/v1/scenarios?id=eq.' + encodeURIComponent(delB.getAttribute('data-del')), { method: 'DELETE' });
          await loadCloud(); authMessage('Сценарий удалён');
        } catch (err) { authMessage('Не удалось удалить: ' + err.message, true); }
      }
    });
    $('#reportPrintBtn').addEventListener('click', function () {
      const w = window.open('', '_blank');
      if (!w) { window.alert('Разрешите всплывающие окна для печати'); return; }
      w.document.write(reportDocument(evaluate(state))); w.document.close(); w.focus();
      setTimeout(function () { w.print(); }, 300);
    });
    $('#reportHtmlBtn').addEventListener('click', function () { downloadFile('Протокол_портфельного_комитета_' + new Date().toISOString().slice(0, 10) + '.html', reportDocument(evaluate(state)), 'text/html;charset=utf-8'); });
    $('#reportCsvBtn').addEventListener('click', function () { downloadFile('itproga-портфель-' + new Date().toISOString().slice(0, 10) + '.csv', csvReport(evaluate(state)), 'text/csv;charset=utf-8'); });
    if (auth) loadCloud();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
