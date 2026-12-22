/* itproga.ru — WebGL-сцены на Three.js r160:
   кристаллическая решётка портфеля и интерактивный куб риска p × L × E.
   OrbitControls (вращение, масштаб), raycast-подсказки, авто-орбита, сброс вида. */

import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const reduced = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/* ---------- общие текстуры и текст-спрайты ---------- */

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.65)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.18)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeTextSprite(text, opts) {
  opts = opts || {};
  const fontSize = opts.fontSize || 46;
  const weight = opts.weight || 600;
  const font = weight + ' ' + fontSize + 'px ui-monospace, Menlo, Consolas, monospace';
  const m = document.createElement('canvas').getContext('2d');
  m.font = font;
  const pad = 12;
  const w = Math.max(24, Math.ceil(m.measureText(text).width) + pad * 2);
  const h = Math.ceil(fontSize * 1.5);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.font = font; x.textBaseline = 'middle';
  x.fillStyle = opts.color || '#e7f2f4';
  x.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, depthTest: false });
  const sp = new THREE.Sprite(mat);
  const sc = opts.scale || 0.3;
  sp.scale.set(sc * w / h, sc, 1);
  sp.renderOrder = 30;
  return sp;
}

function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance' });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.setClearColor(0x000000, 0);
  return r;
}

function fitRenderer(renderer, camera, canvas) {
  const b = canvas.getBoundingClientRect();
  const w = Math.max(1, Math.round(b.width));
  const h = Math.max(1, Math.round(b.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

function clearGroup(group) {
  // общие geometry/material не диспозим: они переиспользуются при пересборке сцены
  group.clear();
}

const glowTex = makeGlowTexture();

/* ================================================================== */
/* 1. Кристаллическая решётка портфеля (hero)                         */
/* ================================================================== */

function initHero() {
  const canvas = document.getElementById('lattice3d');
  if (!canvas) return null;

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 100);
  camera.position.set(0.2, 0.35, 5.6);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.55;
  controls.rotateSpeed = 0.62;
  controls.target.set(0, 0, 0);
  controls.update();
  controls.saveState();

  scene.add(new THREE.AmbientLight(0x7da9bb, 1.6));
  const key = new THREE.DirectionalLight(0xc7fff5, 2.4);
  key.position.set(4, 5, 6); scene.add(key);
  const pt = new THREE.PointLight(0x3fe0c3, 22, 12); pt.position.set(-2.5, 1.5, 3); scene.add(pt);

  const group = new THREE.Group();
  scene.add(group);
  const geo = new THREE.SphereGeometry(1, 24, 18);
  const matIn = new THREE.MeshStandardMaterial({ color: 0x3fe0c3, emissive: 0x1a8f7e, emissiveIntensity: 0.75, roughness: 0.32, metalness: 0.15 });
  const matOut = new THREE.MeshStandardMaterial({ color: 0x6f97aa, emissive: 0x1b3c4e, emissiveIntensity: 0.45, roughness: 0.45, metalness: 0.1 });
  let nodes = [];
  let codeSig = '';

  function layout(i) {
    const ix = i % 3, iz = Math.floor(i / 3) % 2, iy = Math.floor(i / 6) % 2;
    return new THREE.Vector3(
      (ix - 1) * 1.08 + 0.10 * Math.sin(i * 1.9),
      (iy - 0.5) * 1.18 + 0.07 * Math.cos(i * 1.4),
      (iz - 0.5) * 1.25 + 0.10 * Math.sin(i * 1.1)
    );
  }

  function edgesFor(n) {
    const e = [];
    for (let i = 0; i < n; i++) {
      if (i % 3 < 2 && i + 1 < n) e.push([i, i + 1]);
      if (i + 6 < n) e.push([i, i + 6]);
      if (i + 3 < n) e.push([i, i + 3]);
    }
    return e;
  }

  function build(detail) {
    clearGroup(group);
    nodes = [];
    const scored = detail.scored || [];
    codeSig = scored.map(function (p) { return p.code; }).join('|');
    if (!scored.length) return;

    const pts = scored.map(function (_, i) { return layout(i); });
    const ep = [];
    edgesFor(scored.length).forEach(function (e) {
      ep.push(pts[e[0]], pts[e[1]]);
    });
    const lg = new THREE.BufferGeometry().setFromPoints(ep);
    group.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: 0x2ac9ae, transparent: true, opacity: 0.32 })));

    const chosen = new Set(detail.chosen || []);
    scored.forEach(function (p, i) {
      const mesh = new THREE.Mesh(geo, chosen.has(p.code) ? matIn : matOut);
      mesh.position.copy(pts[i]);
      group.add(mesh);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({
        map: glowTex, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, opacity: chosen.has(p.code) ? 0.7 : 0.28,
        color: chosen.has(p.code) ? 0x44e4c4 : 0x648a9d
      }));
      glow.position.copy(pts[i]);
      group.add(glow);
      const labScale = chosen.has(p.code) ? 0.20 : 0.16;
      const label = makeTextSprite(p.code, { fontSize: 44, scale: labScale, color: chosen.has(p.code) ? '#d7fff5' : '#b6cfd9' });
      const up = Math.floor(i / 6) % 2 === 1;
      label.position.copy(pts[i]).add(new THREE.Vector3(0.10, up ? 0.22 : -0.22, 0));
      group.add(label);
      nodes.push({ mesh: mesh, glow: glow, label: label, pos: pts[i] });
    });

    // звёздная пыль для глубины
    const starGeo = new THREE.BufferGeometry();
    const arr = [];
    for (let i = 0; i < 220; i++) {
      const a = i * 2.39996323, r = 2.8 + (i % 7) * 0.35, z = (i % 11) * 0.5 - 2.5;
      arr.push(Math.cos(a) * r, Math.sin(a) * r * 0.55, z);
    }
    starGeo.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3));
    group.add(new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x3d8a9b, size: 0.025, transparent: true, opacity: 0.5, depthWrite: false })));
    update(detail);
  }

  function update(detail) {
    const scored = detail.scored || [];
    const sig = scored.map(function (p) { return p.code; }).join('|');
    if (sig !== codeSig) { build(detail); return; }
    const chosen = new Set(detail.chosen || []);
    nodes.forEach(function (n, i) {
      const p = scored[i]; if (!p) return;
      const inP = chosen.has(p.code);
      n.mesh.material = inP ? matIn : matOut;
      n.mesh.scale.setScalar(0.060 + p.E * 0.16);
      n.glow.material.color.set(inP ? 0x44e4c4 : 0x648a9d);
      n.glow.material.opacity = inP ? 0.7 : 0.28;
      n.glow.scale.setScalar(0.40 + p.E * 0.68);
    });
  }

  function onResize() { fitRenderer(renderer, camera, canvas); }

  if (!nodes.length && window.itprogaLast) build(window.itprogaLast);
  onResize();
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(canvas);

  renderer.setAnimationLoop(function () { controls.update(); renderer.render(scene, camera); });

  return { update: update, build: build };
}

/* ================================================================== */
/* 2. Куб риска p × L × E                                              */
/* ================================================================== */

function initCube() {
  const canvas = document.getElementById('riskCube');
  if (!canvas) return null;

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  camera.position.set(2.45, 1.85, 4.15);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.minDistance = 2.6;
  controls.maxDistance = 9;
  controls.autoRotate = !reduced;
  controls.autoRotateSpeed = 0.55;
  controls.rotateSpeed = 0.62;
  controls.target.set(0, 0, 0);
  controls.update();
  controls.saveState();

  scene.add(new THREE.AmbientLight(0x7ba5b8, 1.5));
  const key = new THREE.DirectionalLight(0xc9fff4, 2.3); key.position.set(3, 4, 5); scene.add(key);
  const warm = new THREE.PointLight(0xf0c35c, 12, 10); warm.position.set(2, 2.5, -2); scene.add(warm);

  // рама куба
  const boxEdges = [];
  const C = [-1, -1, -1];
  const CORNERS = [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]
  ];
  [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(function (e) {
    boxEdges.push(new THREE.Vector3(...CORNERS[e[0]]), new THREE.Vector3(...CORNERS[e[1]]));
  });
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(boxEdges), new THREE.LineBasicMaterial({ color: 0x28526a, transparent: true, opacity: 0.55 })));

  // сетка на полу
  const grid = [];
  for (let i = -1; i <= 1; i += 0.5) {
    grid.push(new THREE.Vector3(i, -1, -1), new THREE.Vector3(i, -1, 1));
    grid.push(new THREE.Vector3(-1, -1, i), new THREE.Vector3(1, -1, i));
  }
  scene.add(new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(grid), new THREE.LineBasicMaterial({ color: 0x1d4358, transparent: true, opacity: 0.55 })));

  // оси
  const axisCol = { p: 0x43e0c0, L: 0xf0c35c, E: 0xa9c7d8 };
  function axisLabel(text, pos, color, scale) {
    const sp = makeTextSprite(text, { fontSize: 46, scale: scale || 0.34, color: color });
    sp.position.copy(pos); scene.add(sp); return sp;
  }
  axisLabel('p →', new THREE.Vector3(1.28, -1, -1), '#43e0c0');
  axisLabel('L →', new THREE.Vector3(-1, 1.30, -1), '#f0c35c');
  axisLabel('E →', new THREE.Vector3(-1, -1, 1.30), '#a9c7d8');
  // подписи осей словами
  axisLabel('вероятность', new THREE.Vector3(0.55, -1.30, -1), 'rgba(67,224,192,.7)', 0.22);
  axisLabel('тяжесть', new THREE.Vector3(-1.35, 0.55, -1), 'rgba(240,195,92,.7)', 0.22);
  axisLabel('приоритет', new THREE.Vector3(-1, -1.32, 0.55), 'rgba(169,199,216,.7)', 0.22);

  const pointsGroup = new THREE.Group(); scene.add(pointsGroup);
  const geo = new THREE.SphereGeometry(1, 22, 16);
  const matIn = new THREE.MeshStandardMaterial({ color: 0x43e0c0, emissive: 0x1b8d7c, emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.15 });
  const matOut = new THREE.MeshStandardMaterial({ color: 0xe3b64f, emissive: 0x6b4f16, emissiveIntensity: 0.5, roughness: 0.5, metalness: 0.1 });
  let items = [];
  let dataSig = '';
  let current = [];
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const tip = document.getElementById('cubeTip');

  function posFrom(p, maxE) {
    return new THREE.Vector3(
      Math.max(-1.15, Math.min(1.15, p.p / 0.55 * 2 - 1)),
      Math.max(-1.15, Math.min(1.15, p.l / 0.65 * 2 - 1)),
      (p.E / maxE) * 1.8 - 0.9
    );
  }

  function build(detail) {
    clearGroup(pointsGroup);
    items = [];
    current = detail.scored || [];
    dataSig = current.map(function (p) { return p.code; }).join('|');
    if (!current.length) return;
    const maxE = Math.max.apply(null, current.map(function (p) { return p.E; }).concat([0.001]));
    const chosen = new Set(detail.chosen || []);
    current.forEach(function (p, i) {
      const v = posFrom(p, maxE);
      const mesh = new THREE.Mesh(geo, chosen.has(p.code) ? matIn : matOut);
      mesh.position.copy(v);
      mesh.scale.setScalar(0.045 + Math.sqrt(p.r) * 0.011);
      mesh.userData.idx = i;
      pointsGroup.add(mesh);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, color: chosen.has(p.code) ? 0x43e0c0 : 0xe3b64f, opacity: chosen.has(p.code) ? 0.55 : 0.22 }));
      glow.position.copy(v); pointsGroup.add(glow);
      const label = makeTextSprite(p.code, { fontSize: 42, scale: 0.20, color: chosen.has(p.code) ? '#d8fff6' : '#e9d59e' });
      label.position.copy(v).add(new THREE.Vector3(0.12, 0.14, 0));
      label.visible = false;
      pointsGroup.add(label);
      items.push({ mesh: mesh, glow: glow, label: label });
    });
  }

  function update(detail) {
    const scored = detail.scored || [];
    const sig = scored.map(function (p) { return p.code; }).join('|');
    if (sig !== dataSig) { build(detail); return; }
    current = scored;
    const chosen = new Set(detail.chosen || []);
    const maxE = Math.max.apply(null, scored.map(function (p) { return p.E; }).concat([0.001]));
    items.forEach(function (it, i) {
      const p = scored[i]; if (!p) return;
      const v = posFrom(p, maxE);
      const inP = chosen.has(p.code);
      it.mesh.position.copy(v);
      it.mesh.scale.setScalar(0.045 + Math.sqrt(p.r) * 0.011);
      it.mesh.material = inP ? matIn : matOut;
      it.glow.position.copy(v);
      it.glow.material.color.set(inP ? 0x43e0c0 : 0xe3b64f);
      it.glow.material.opacity = inP ? 0.55 : 0.22;
      it.label.position.copy(v).add(new THREE.Vector3(0.12, 0.14, 0));
      it.label.visible = false;
    });
  }

  function onResize() { fitRenderer(renderer, camera, canvas); }
  onResize();
  if (window.ResizeObserver) new ResizeObserver(onResize).observe(canvas);

  function hideTip() { if (tip) tip.hidden = true; }

  canvas.addEventListener('pointermove', function (e) {
    if (!tip || !items.length) return;
    const r = canvas.getBoundingClientRect();
    mouse.x = ((e.clientX - r.left) / r.width) * 2 - 1;
    mouse.y = -((e.clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(mouse, camera);
    const hits = raycaster.intersectObjects(items.map(function (x) { return x.mesh; }), false);
    if (!hits.length) { hideTip(); return; }
    const idx = hits[0].object.userData.idx;
    const p = current[idx]; if (!p) return;
    tip.textContent = p.code + '   E ' + p.E.toFixed(3) + '\nV ' + p.v + ' · T ' + p.t + ' · R ' + p.r + '\n p ' + p.p.toFixed(2) + ' · L ' + p.l.toFixed(2) + ' · TRL ' + p.trl + '\n S ' + p.S.toFixed(3);
    tip.style.left = Math.min(window.innerWidth - 300, e.clientX + 16) + 'px';
    tip.style.top = Math.min(window.innerHeight - 130, e.clientY + 16) + 'px';
    tip.hidden = false;
  });
  canvas.addEventListener('pointerleave', hideTip);
  canvas.addEventListener('pointerdown', hideTip);

  const resetBtn = document.getElementById('cubeResetBtn');
  if (resetBtn) resetBtn.addEventListener('click', function () { controls.reset(); hideTip(); });
  const autoBtn = document.getElementById('cubeAutoBtn');
  function syncAuto() { if (autoBtn) { autoBtn.textContent = 'Автовращение: ' + (controls.autoRotate ? 'вкл' : 'выкл'); autoBtn.setAttribute('aria-pressed', controls.autoRotate ? 'true' : 'false'); } }
  if (autoBtn) autoBtn.addEventListener('click', function () { controls.autoRotate = !controls.autoRotate; syncAuto(); });
  syncAuto();

  if (window.itprogaLast) build(window.itprogaLast);
  renderer.setAnimationLoop(function () { controls.update(); renderer.render(scene, camera); });

  return { update: update, build: build, hideTip: hideTip };
}

/* ================================================================== */

function boot() {
  try {
    if (typeof WebGLRenderingContext === 'undefined') return;
    const test = document.createElement('canvas');
    if (!(test.getContext('webgl2') || test.getContext('webgl'))) return;
  } catch (e) { return; }

  try {
    const hero = initHero();
    const cube = initCube();
    if (!hero && !cube) return;
    window.itprogaWebGL = true;

    window.addEventListener('itproga:rendered', function (e) {
      const detail = e.detail || window.itprogaLast;
      if (!detail) return;
      if (hero) hero.update(detail);
      if (cube) cube.update(detail);
    });
    if (!window.itprogaLast) {
      window.addEventListener('DOMContentLoaded', function () {
        if (window.itprogaLast) { if (hero) hero.update(window.itprogaLast); if (cube) cube.update(window.itprogaLast); }
      });
    }
  } catch (err) {
    window.itprogaWebGL = false;
    console.warn('itproga WebGL init failed:', err && err.message ? err.message : err);
  }
}

boot();
