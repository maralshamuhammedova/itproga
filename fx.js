/* itproga.ru — 3D-сцены и микровзаимодействия: кристаллическая решётка,
   куб риска p × L × E, лёгкий 3D-наклон карточек. Без внешних библиотек. */
(function () {
  'use strict';

  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function getDetail() { return window.itprogaLast || null; }

  function monitor(canvas, cb) {
    const ctx = canvas.getContext('2d');
    let w = 0, h = 0, dpr = 1;
    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      const r = canvas.getBoundingClientRect();
      if (!r.width || !r.height) return;
      w = r.width; h = r.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (cb.onResize) cb.onResize();
    }
    resize();
    if (window.ResizeObserver) new ResizeObserver(resize).observe(canvas);
    return { ctx: ctx, size: function () { return { w: w, h: h }; } };
  }

  /* ------------------------------------------------------------------ */
  /* 1. Кристаллическая решётка портфеля (hero)                          */
  /* ------------------------------------------------------------------ */

  function initLattice() {
    const canvas = document.getElementById('lattice3d');
    if (!canvas) return;
    const scene = monitor(canvas, {});
    const ctx = scene.ctx;
    let yaw = -0.55, pitch = 0.34;
    let dragging = false, lastX = 0, lastY = 0;

    function nodes() {
      const detail = getDetail();
      const scored = (detail && detail.scored) || [];
      const chosen = new Set((detail && detail.chosen) || []);
      const n = Math.max(1, scored.length);
      return scored.map(function (p, i) {
        const cols = 3, layers = 2, levels = 2;
        const ix = i % cols;
        const iz = Math.floor(i / cols) % layers;
        const iy = Math.floor(i / (cols * layers)) % levels;
        const jx = 0.10 * Math.sin(i * 1.9);
        return {
          code: p.code, e: p.E, chosen: chosen.has(p.code),
          x: (ix - 1) * 1.08 + jx,
          y: (iy - 0.5) * 1.18 + 0.07 * Math.cos(i * 1.4),
          z: (iz - 0.5) * 1.25 + 0.10 * Math.sin(i * 1.1)
        };
      });
    }

    function edgesFor(list) {
      const n = list.length, edges = [];
      for (let i = 0; i < n; i++) {
        if (i % 3 < 2 && i + 1 < n) edges.push([i, i + 1]);
        if (i + 3 < n) edges.push([i, i + 3]);
        if (i + 6 < n) edges.push([i, i + 6]);
      }
      return edges;
    }

    function rotate(p) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const x1 = p.x * cy - p.z * sy;
      const z1 = p.x * sy + p.z * cy;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const y1 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      return { x: x1, y: y1, z: z2 };
    }

    function frame() {
      const sz = scene.size();
      if (!sz.w || !sz.h) return;
      const { w, h } = sz;
      ctx.clearRect(0, 0, w, h);
      const list = nodes();
      const rot = list.map(rotate);
      const cx = w / 2, cy = h / 2, S = Math.min(w, h) * 0.30, FOV = 3.4;

      function proj(r) { const persp = FOV / (FOV + r.z); return { x: cx + r.x * S * persp, y: cy - r.y * S * persp, s: persp, z: r.z }; }
      const pts = rot.map(proj);
      const edges = edgesFor(list);
      const edgeSeen = {};

      ctx.lineWidth = 1;
      edges.forEach(function (e) {
        const a = pts[e[0]], b = pts[e[1]];
        const key = Math.min(a.x, b.x).toFixed(0) + ':' + a.y.toFixed(0) + ':' + Math.max(a.x, b.x).toFixed(0) + ':' + b.y.toFixed(0);
        if (edgeSeen[key]) return; edgeSeen[key] = 1;
        const alpha = 0.10 + 0.20 * Math.max(0, Math.min(1, (a.s + b.s) / 2 - 0.7));
        ctx.strokeStyle = 'rgba(67, 224, 192, ' + alpha.toFixed(2) + ')';
        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
      });

      const order = pts.map(function (_, i) { return i; }).sort(function (i, j) { return pts[i].s - pts[j].s; });
      order.forEach(function (i) {
        const p = pts[i], node = list[i];
        const r = (5.5 + node.e * 15) * p.s;
        const g = ctx.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r);
        if (node.chosen) { g.addColorStop(0, '#e9fff9'); g.addColorStop(0.45, '#4ce7c7'); g.addColorStop(1, '#0c6d63'); }
        else { g.addColorStop(0, '#d8edf4'); g.addColorStop(0.5, '#6b95a8'); g.addColorStop(1, '#24414f'); }
        ctx.save();
        ctx.shadowColor = node.chosen ? 'rgba(67,224,192,.55)' : 'rgba(120,170,190,.2)';
        ctx.shadowBlur = node.chosen ? 18 : 7;
        ctx.beginPath(); ctx.arc(p.x, p.y, r, 0, Math.PI * 2); ctx.fillStyle = g; ctx.fill();
        ctx.restore();
        ctx.fillStyle = 'rgba(230, 250, 250, .82)';
        ctx.font = '600 ' + Math.max(8, Math.round(10.5 * p.s)) + 'px ui-monospace, Menlo, monospace';
        ctx.fillText(node.code, p.x + r + 3, p.y - r * 0.4);
      });

      if (!dragging && !reduced) yaw += 0.0022;
    }

    function tick() { frame(); window.requestAnimationFrame(tick); }

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      yaw += (e.clientX - lastX) * 0.007;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX; lastY = e.clientY;
    });
    function stop() { dragging = false; }
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    window.addEventListener('itproga:rendered', function () { if (reduced) frame(); });
    tick();
  }

  /* ------------------------------------------------------------------ */
  /* 2. Куб риска p × L × E (3D-лаборатория)                             */
  /* ------------------------------------------------------------------ */

  function initRiskCube() {
    const canvas = document.getElementById('riskCube');
    if (!canvas) return;
    const scene = monitor(canvas, {});
    const ctx = scene.ctx;
    let yaw = 0.62, pitch = 0.30;
    let dragging = false, lastX = 0, lastY = 0;

    function cubePoints() {
      const detail = getDetail();
      if (!detail || !detail.scored || !detail.scored.length) return null;
      const chosen = new Set(detail.chosen || []);
      const maxE = Math.max.apply(null, detail.scored.map(function (p) { return p.E; }).concat([0.001]));
      return detail.scored.map(function (p) {
        return {
          code: p.code, chosen: chosen.has(p.code), r: p.r, e: p.E,
          x: Math.max(-1.15, Math.min(1.15, p.p / 0.55 * 2 - 1)),
          y: Math.max(-1.15, Math.min(1.15, p.l / 0.65 * 2 - 1)),
          z: (p.E / maxE) * 1.8 - 0.9
        };
      });
    }

    function rotate(p) {
      const cy = Math.cos(yaw), sy = Math.sin(yaw);
      const x1 = p.x * cy - p.z * sy;
      const z1 = p.x * sy + p.z * cy;
      const cp = Math.cos(pitch), sp = Math.sin(pitch);
      const y1 = p.y * cp - z1 * sp;
      const z2 = p.y * sp + z1 * cp;
      return { x: x1, y: y1, z: z2 };
    }

    const CORNERS = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
    ];
    const EDGES = [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]];

    function frame() {
      const sz = scene.size();
      if (!sz.w || !sz.h) return;
      const { w, h } = sz;
      ctx.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, S = Math.min(w, h) * 0.27, FOV = 4.0;
      function proj(r) { const s = FOV / (FOV + r.z); return { x: cx + r.x * S * s, y: cy - r.y * S * s, s: s, z: r.z }; }

      const corners = CORNERS.map(function (c) { return proj(rotate({ x: c[0], y: c[1], z: c[2] })); });
      ctx.lineWidth = 1;
      ctx.strokeStyle = 'rgba(83, 150, 175, .28)';
      EDGES.forEach(function (e) {
        ctx.beginPath(); ctx.moveTo(corners[e[0]].x, corners[e[0]].y); ctx.lineTo(corners[e[1]].x, corners[e[1]].y); ctx.stroke();
      });

      ctx.font = '600 10.5px ui-monospace, Menlo, monospace';
      ctx.fillStyle = 'rgba(67, 224, 192, .85)';
      const lp = proj(rotate({ x: 1.28, y: -1, z: -1 })); ctx.fillText('p →', lp.x - 12, lp.y + 13);
      ctx.fillStyle = 'rgba(240, 195, 92, .85)';
      const ll = proj(rotate({ x: -1, y: 1.28, z: -1 })); ctx.fillText('L →', ll.x - 22, ll.y - 2);
      ctx.fillStyle = 'rgba(183, 210, 235, .85)';
      const le = proj(rotate({ x: -1, y: -1, z: 1.28 })); ctx.fillText('E →', le.x - 12, le.y + 13);

      const list = cubePoints();
      if (!list) { if (!dragging && !reduced) yaw += 0.0028; return; }
      const pts = list.map(function (p) { return proj(rotate(p)); });
      const order = pts.map(function (_, i) { return i; }).sort(function (i, j) { return pts[i].s - pts[j].s; });

      order.forEach(function (i) {
        const q = pts[i], p = list[i];
        const r = (3.8 + Math.sqrt(p.r) * 1.05) * q.s;
        ctx.beginPath(); ctx.arc(q.x, q.y, r, 0, Math.PI * 2);
        ctx.fillStyle = p.chosen ? 'rgba(67, 224, 192, .92)' : 'rgba(240, 195, 92, .58)';
        ctx.fill();
        if (p.chosen) { ctx.strokeStyle = 'rgba(214, 255, 245, .75)'; ctx.lineWidth = 1; ctx.stroke(); }
        ctx.fillStyle = 'rgba(231, 242, 244, .78)';
        ctx.font = '600 10px ui-monospace, Menlo, monospace';
        ctx.fillText(p.code, q.x + r + 2, q.y - 2);
      });

      if (!dragging && !reduced) yaw += 0.0026;
    }

    function tick() { frame(); window.requestAnimationFrame(tick); }

    canvas.addEventListener('pointerdown', function (e) {
      dragging = true; lastX = e.clientX; lastY = e.clientY;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      yaw += (e.clientX - lastX) * 0.007;
      pitch = Math.max(-1.2, Math.min(1.2, pitch + (e.clientY - lastY) * 0.005));
      lastX = e.clientX; lastY = e.clientY;
    });
    function stop() { dragging = false; }
    canvas.addEventListener('pointerup', stop);
    canvas.addEventListener('pointercancel', stop);

    window.addEventListener('itproga:rendered', function () { if (reduced) frame(); });
    tick();
  }

  /* ------------------------------------------------------------------ */
  /* 3. Лёгкий 3D-наклон карточек по указателю                           */
  /* ------------------------------------------------------------------ */

  function initTilt() {
    if (reduced) return;
    if (window.matchMedia && window.matchMedia('(hover: none)').matches) return;
    let active = null;
    document.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch') return;
      const el = e.target.closest ? e.target.closest('.kpi, .method-card, .hero__facts > div') : null;
      if (active && active !== el) active.style.transform = '';
      active = el;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const rx = ((e.clientY - r.top) / r.height - 0.5) * -5;
      const ry = ((e.clientX - r.left) / r.width - 0.5) * 7;
      el.style.transform = 'perspective(800px) rotateX(' + rx.toFixed(2) + 'deg) rotateY(' + ry.toFixed(2) + 'deg)';
    });
    document.addEventListener('pointerout', function (e) {
      if (active && !e.relatedTarget) { active.style.transform = ''; active = null; }
    });
  }

  function init() { initTilt(); /* 3D-сцены — в fx3d.js (WebGL/Three.js); 2D-функции оставлены как резервный код */ }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
