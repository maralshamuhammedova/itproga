/* itproga.ru — WebGL-лаборатория на Three.js r160.
   Hero: кристаллическая решётка портфеля (ранги по E, три статуса).
   Лаборатория: куб риска p × L × E с PBR-материалами и инспектором проекта.
   Без внешних ассетов: окружение и текстуры генерируются в браузере. */

import * as THREE from 'three';
import { OrbitControls } from './vendor/OrbitControls.js';

const reducedMotion = window.matchMedia
  ? window.matchMedia('(prefers-reduced-motion: reduce)')
  : { matches: false, addEventListener: function () {} };

const TAU = Math.PI * 2;
const UP = new THREE.Vector3(0, 1, 0);

const STATUS_RU = { in: 'в портфеле', reserve: 'резерв', out: 'отсеян' };

const nf2 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nf3 = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 3, maximumFractionDigits: 3 });
const nf0 = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 });

function statusOf(p, detail) {
  if (detail.chosen && detail.chosen.indexOf(p.code) !== -1) return 'in';
  if (Number.isFinite(Number(detail.vmin)) && Number(p.v) < Number(detail.vmin)) return 'out';
  return 'reserve';
}

function niceMax(values) {
  const m = Math.max.apply(null, values.concat([0.001]));
  return Math.max(0.05, Math.ceil(m / 0.05 - 1e-9) * 0.05);
}

function byRankE(scored) {
  return scored.slice().sort(function (a, b) {
    return (b.E - a.E) || String(a.code).localeCompare(String(b.code), 'ru');
  });
}

function updateCounters(detail) {
  const counts = { in: 0, reserve: 0, out: 0 };
  (detail.scored || []).forEach(function (p) { counts[statusOf(p, detail)] += 1; });
  document.querySelectorAll('[data-gl-count]').forEach(function (el) {
    el.textContent = String(counts[el.getAttribute('data-gl-count')] || 0);
  });
}

/* ---------- окружение, свет и общие ресурсы ---------- */

function makeEnvironment(renderer) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 512;
  const g = c.getContext('2d');

  const bg = g.createLinearGradient(0, 0, 0, 512);
  bg.addColorStop(0, '#a5d6df');
  bg.addColorStop(0.20, '#2e6175');
  bg.addColorStop(0.48, '#0a2230');
  bg.addColorStop(0.72, '#04101a');
  bg.addColorStop(1, '#02060a');
  g.fillStyle = bg; g.fillRect(0, 0, 1024, 512);

  function blob(cx, cy, rx, ry, rgb, alpha) {
    g.save();
    g.translate(cx, cy); g.scale(1, ry / rx);
    const rad = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    rad.addColorStop(0, 'rgba(' + rgb + ',' + alpha + ')');
    rad.addColorStop(0.5, 'rgba(' + rgb + ',' + (alpha * 0.5).toFixed(3) + ')');
    rad.addColorStop(1, 'rgba(' + rgb + ',0)');
    g.fillStyle = rad;
    g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill();
    g.restore();
  }

  blob(236, 96, 205, 76, '255,244,220', 1);     // тёплый софтбокс
  blob(770, 122, 138, 168, '74,230,205', 0.9);  // бирюзовый контровой
  blob(520, 26, 300, 54, '214,244,255', 0.95);  // холодная полоса сверху
  blob(84, 330, 130, 86, '55,130,168', 0.42);   // слабый синий снизу
  blob(880, 345, 100, 70, '240,185,95', 0.38);  // тёплый отсвет

  const tex = new THREE.CanvasTexture(c);
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  const pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromEquirectangular(tex);
  tex.dispose(); pmrem.dispose();
  return rt;
}

function makeGlowTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  const g = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.22, 'rgba(255,255,255,0.48)');
  g.addColorStop(0.55, 'rgba(255,255,255,0.11)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = g; x.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeRingTexture() {
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.strokeStyle = 'rgba(255,255,255,0.98)';
  x.lineWidth = 5.5;
  x.beginPath(); x.arc(64, 64, 49, 0, TAU); x.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.minFilter = THREE.LinearFilter;
  return t;
}

function makeRenderer(canvas) {
  const r = new THREE.WebGLRenderer({
    canvas: canvas, antialias: true, alpha: true, powerPreference: 'high-performance'
  });
  r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  r.outputColorSpace = THREE.SRGBColorSpace;
  r.toneMapping = THREE.ACESFilmicToneMapping;
  r.toneMappingExposure = 1.08;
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

function makeNodeMaterials() {
  const physical = {
    flatShading: true,
    clearcoat: 1,
    clearcoatRoughness: 0.12,
    envMapIntensity: 1.6
  };
  const inMat = new THREE.MeshPhysicalMaterial(Object.assign({}, physical, {
    color: 0x1dcbb0,
    roughness: 0.17,
    metalness: 0.28,
    emissive: 0x0a5f53,
    emissiveIntensity: 0.65
  }));
  const reserveMat = new THREE.MeshPhysicalMaterial(Object.assign({}, physical, {
    color: 0xd9a54e,
    roughness: 0.23,
    metalness: 0.34,
    emissive: 0x5a390b,
    emissiveIntensity: 0.36,
    envMapIntensity: 1.25
  }));
  const outMat = new THREE.MeshPhysicalMaterial(Object.assign({}, physical, {
    color: 0x5e8496,
    roughness: 0.3,
    metalness: 0.4,
    emissive: 0x071b25,
    emissiveIntensity: 0.28,
    envMapIntensity: 0.8
  }));
  return { in: inMat, reserve: reserveMat, out: outMat };
}

function makeHaloTexture() { return makeGlowTexture(); }

function makeGlyphSprite(text, size, color) {
  const px = 96;
  const font = '600 ' + px + 'px ui-monospace, Menlo, Consolas, monospace';
  const m = document.createElement('canvas').getContext('2d');
  m.font = font;
  const pad = 20;
  const w = Math.max(32, Math.ceil(m.measureText(text).width) + pad * 2);
  const h = px + pad * 2;
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const x = c.getContext('2d');
  x.font = font; x.textBaseline = 'middle';
  x.fillStyle = color || '#c1d7e3';
  x.fillText(text, pad, h / 2);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  const mat = new THREE.SpriteMaterial({
    map: tex, transparent: true, depthWrite: false, depthTest: false
  });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(size * w / h, size, 1);
  sp.renderOrder = 20;
  return sp;
}

/* ---------- 1. Hero: кристаллическая решётка портфеля ---------- */

function initHero() {
  const canvas = document.getElementById('lattice3d');
  if (!canvas) return null;

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  try { scene.userData.env = makeEnvironment(renderer); scene.environment = scene.userData.env.texture; }
  catch (err) { console.warn('itproga: environment skipped', err); }

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 60);
  camera.position.set(0.35, 1.18, 5.15);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.065;
  controls.enablePan = false;
  controls.enableZoom = false;
  controls.rotateSpeed = 0.62;
  controls.autoRotate = !reducedMotion.matches;
  controls.autoRotateSpeed = 0.45;
  controls.minPolarAngle = Math.PI * 0.22;
  controls.maxPolarAngle = Math.PI * 0.64;
  controls.target.set(0, 0, 0);
  controls.update();
  controls.saveState();

  scene.add(new THREE.HemisphereLight(0x9bd8e6, 0x17110b, 0.5));
  const key = new THREE.DirectionalLight(0xe8fbff, 2.25);
  key.position.set(4.5, 6, 5.5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x4ddcc3, 1.35);
  rim.position.set(-4, 1.2, -3.5); scene.add(rim);
  const amber = new THREE.DirectionalLight(0xffc778, 0.6);
  amber.position.set(4.5, -2.6, 1.5); scene.add(amber);

  const root = new THREE.Group();
  scene.add(root);

  const materials = makeNodeMaterials();
  const geometry = new THREE.IcosahedronGeometry(1, 2);
  const haloTexture = makeHaloTexture();
  const ringTexture = makeRingTexture();

  const layer = document.getElementById('heroLabels');
  const readout = document.getElementById('heroReadout');

  let items = [];
  let byCode = new Map();
  let slotItems = [];
  let slots = [];
  let edges = [];
  let bonds = null;
  let bondRadii = [];
  let builtSig = '';
  let detail = null;

  let hoverCode = null;
  let pinnedCode = null;
  let pointerDown = null;
  let interacting = false;
  let resumeTimer = 0;
  let onScreen = true;

  const tmpV = new THREE.Vector3();
  const tmpA = new THREE.Vector3();
  const tmpB = new THREE.Vector3();
  const tmpMid = new THREE.Vector3();
  const tmpDir = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  function radiusFor(p) {
    return 0.052 + Math.sqrt(Math.max(0, Number(p.r) || 0)) * 0.0108;
  }

  /* Плотнейшая упаковка: два ряда со сдвигом в каждом ранговом слое.
     Ранг 0..n-1: верхний слой — лидеры по E. В демо-портфеле это 6 проектов. */
  function latticeFor(n) {
    const cols = Math.max(3, Math.ceil(Math.sqrt(Math.max(1, n) / 2)));
    const depth = 2;
    const layers = Math.max(1, Math.ceil(n / (cols * depth)));
    const sx = 0.86, sy = 1.2, sz = 1.05;
    const raw = new Array(n);
    const cx = (cols - 1) / 2, cz = (depth - 1) / 2, cy = (layers - 1) / 2;
    for (let i = 0; i < n; i++) {
      const perLayer = cols * depth;
      const layer = Math.floor(i / perLayer);
      const inLayer = i % perLayer;
      const col = inLayer % cols;
      const row = Math.floor(inLayer / cols);
      raw[i] = new THREE.Vector3(
        ((col - cx) + (row - cz) * 0.5) * sx,
        (cy - layer) * sy,
        (row - cz) * sz
      );
    }
    const ed = [];
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = Math.abs(raw[i].x - raw[j].x);
        const dy = Math.abs(raw[i].y - raw[j].y);
        const dz = Math.abs(raw[i].z - raw[j].z);
        const sameLayer = dy < 0.01;
        const rowBond = sameLayer && dz < 0.01 && dx > sx * 0.5 && dx < sx * 1.05;
        const zigzagBond = sameLayer && dz > sz * 0.5 && dz < sz * 1.2 && dx > sx * 0.3 && dx < sx * 0.58;
        const layerBond = dx < 0.01 && dz < 0.01 && dy > sy * 0.5 && dy < sy * 1.2;
        if (rowBond || zigzagBond || layerBond) ed.push([i, j]);
      }
    }
    const fit = Math.min(1, Math.sqrt(12 / Math.max(1, n)));
    const pts = raw.map(function (p) { return p.multiplyScalar(fit); });
    return { pts: pts, edges: ed };
  }

  function disposeBonds() {
    if (!bonds) return;
    root.remove(bonds);
    bonds.geometry.dispose();
    bonds.material.dispose();
    if (bonds.dispose) bonds.dispose();
    bonds = null;
  }

  function rebuild(scored) {
    items.forEach(function (it) {
      root.remove(it.mesh);
      it.mesh.geometry = geometry;
      if (it.halo && it.halo.material) it.halo.material.dispose();
      if (it.ring && it.ring.material) it.ring.material.dispose();
      if (it.labelEl && it.labelEl.parentNode) it.labelEl.parentNode.removeChild(it.labelEl);
    });
    items = []; byCode = new Map();
    disposeBonds();

    const lat = latticeFor(scored.length);
    slots = lat.pts; edges = lat.edges;

    scored.forEach(function (p) {
      const mesh = new THREE.Mesh(geometry, materials.reserve);
      mesh.frustumCulled = false;
      mesh.userData.code = p.code;
      const haloMat = new THREE.SpriteMaterial({
        map: haloTexture, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, color: 0x48e0c5, opacity: 0.25
      });
      const halo = new THREE.Sprite(haloMat);
      halo.scale.setScalar(3.6);
      halo.renderOrder = 3;
      mesh.add(halo);
      const ring = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ringTexture, transparent: true, depthWrite: false, depthTest: false,
        color: 0xd9fff5, opacity: 0.9
      }));
      ring.scale.setScalar(3.15);
      ring.renderOrder = 12;
      ring.visible = false;
      mesh.add(ring);

      let labelEl = null;
      if (layer) {
        labelEl = document.createElement('span');
        labelEl.className = 'node-label';
        labelEl.textContent = p.code;
        labelEl.dataset.status = 'reserve';
        layer.appendChild(labelEl);
      }
      const it = {
        code: p.code, mesh: mesh, halo: halo, ring: ring, labelEl: labelEl,
        haloTexture: haloTexture, target: new THREE.Vector3(),
        scaleBase: 0.1, status: 'reserve', rank: 0,
        labelW: labelEl ? Math.max(28, (labelEl.offsetWidth || 28)) : 28,
        labelH: labelEl ? Math.max(18, (labelEl.offsetHeight || 18)) : 18
      };
      root.add(mesh);
      items.push(it);
      byCode.set(p.code, it);
    });

    if (edges.length) {
      bonds = new THREE.InstancedMesh(
        new THREE.CylinderGeometry(1, 1, 1, 6, 1, true),
        new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.78, toneMapped: false }),
        edges.length
      );
      bonds.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      bonds.frustumCulled = false;
      bonds.renderOrder = 1;
      root.add(bonds);
      bondRadii = new Array(edges.length).fill(0.006);
    }
    builtSig = scored.map(function (p) { return p.code; }).join('|');
  }

  function applyDetail(d) {
    detail = d;
    const scored = d.scored || [];
    const sig = scored.map(function (p) { return p.code; }).join('|');
    let fresh = false;
    if (sig !== builtSig) { rebuild(scored); fresh = true; }
    if (!items.length) return;

    const ranked = byRankE(scored);
    const chosen = new Set(d.chosen || []);
    slotItems = ranked.map(function (p) { return byCode.get(p.code); });

    ranked.forEach(function (p, rank) {
      const it = byCode.get(p.code);
      if (!it) return;
      it.status = statusOf(p, d);
      it.rank = rank;
      it.target.copy(slots[rank] || new THREE.Vector3());
      it.scaleBase = radiusFor(p);
      it.mesh.material = materials[it.status];
      if (it.labelEl) it.labelEl.dataset.status = it.status;

      const haloColor = it.status === 'in' ? 0x42e2c5 : (it.status === 'reserve' ? 0xe4ad51 : 0x67889b);
      it.halo.material.color.setHex(haloColor);
      it.ring.material.color.setHex(it.status === 'in' ? 0xc8fff4 : (it.status === 'reserve' ? 0xffe0a2 : 0xd3e0e8));
      it.haloBaseOpacity = it.status === 'in' ? 0.26 : (it.status === 'reserve' ? 0.1 : 0.03);
      it.halo.material.opacity = it.haloBaseOpacity;
    });

    // светящиеся связи только между вошедшими в портфель проектами
    if (bonds && slotItems.length) {
      const cIn = new THREE.Color(0x55e2c8);
      const cTouch = new THREE.Color(0x286c78);
      const cDim = new THREE.Color(0x1b3f50);
      const cTmp = new THREE.Color();
      edges.forEach(function (e, j) {
        const a = slotItems[e[0]], b = slotItems[e[1]];
        const inA = a && a.status === 'in', inB = b && b.status === 'in';
        cTmp.copy(inA && inB ? cIn : (inA || inB ? cTouch : cDim));
        bonds.setColorAt(j, cTmp);
        bondRadii[j] = inA && inB ? 0.013 : (inA || inB ? 0.008 : 0.0062);
      });
      if (bonds.instanceColor) bonds.instanceColor.needsUpdate = true;
    }

    if (hoverCode && !chosen.has(hoverCode) && !byCode.has(hoverCode)) hoverCode = null;
    if (pinnedCode && !byCode.has(pinnedCode)) pinnedCode = null;
    syncHighlight();
    paintReadout();
    updateCounters(d);

    if (fresh || reducedMotion.matches) {
      items.forEach(function (it) {
        it.mesh.position.copy(it.target);
        it.mesh.scale.setScalar(it.scaleBase);
      });
    }
  }

  function syncHighlight() {
    items.forEach(function (it) {
      const on = it.code === hoverCode || it.code === pinnedCode;
      it.halo.material.opacity = on ? Math.max(it.haloBaseOpacity * 1.7, 0.32) : it.haloBaseOpacity;
      it.ring.visible = on;
    });
  }

  function paintReadout() {
    if (!readout) return;
    const code = hoverCode || pinnedCode;
    const p = code && detail ? (detail.scored || []).find(function (x) { return x.code === code; }) : null;
    if (!p) {
      readout.textContent = 'E = S·(1 − L)';
      delete readout.dataset.status;
      return;
    }
    const st = statusOf(p, detail);
    readout.textContent = p.code + ' · E ' + nf3.format(p.E) + ' · ' + STATUS_RU[st];
    readout.dataset.status = st;
  }

  function pickCode(clientX, clientY) {
    if (!items.length) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const lx = clientX - rect.left, ly = clientY - rect.top;
    const focal = rect.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    let best = null, bestScore = Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      tmpV.copy(it.mesh.position).project(camera);
      if (tmpV.z < -1 || tmpV.z > 1) continue;
      const px = (tmpV.x * 0.5 + 0.5) * rect.width;
      const py = (-tmpV.y * 0.5 + 0.5) * rect.height;
      const dist = camera.position.distanceTo(it.mesh.position);
      const rpx = it.mesh.scale.x / Math.max(0.001, dist) * focal;
      const d = Math.hypot(lx - px, ly - py);
      const reach = Math.max(17, Math.min(70, rpx + 9));
      if (d <= reach) {
        const score = d / Math.max(4, rpx);
        if (score < bestScore) { bestScore = score; best = it.code; }
      }
    }
    return best;
  }

  function pauseAuto() {
    controls.autoRotate = false;
    clearTimeout(resumeTimer);
  }
  function wakeAuto(ms) {
    if (reducedMotion.matches) return;
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(function () {
      if (!interacting && !hoverCode && !pointerDown) controls.autoRotate = true;
    }, ms || 1600);
  }
  function setHover(code) {
    if (code === hoverCode) return;
    hoverCode = code;
    if (code) pauseAuto(); else wakeAuto(1200);
    syncHighlight();
    paintReadout();
    canvas.classList.toggle('is-hovering', !!code);
  }

  canvas.addEventListener('pointerdown', function (e) {
    pointerDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
    interacting = true; pauseAuto();
    if (hoverCode) setHover(null);
  });
  window.addEventListener('pointerup', function (e) {
    if (!pointerDown || e.pointerId !== pointerDown.id) return;
    const dx = e.clientX - pointerDown.x, dy = e.clientY - pointerDown.y;
    const moved = Math.hypot(dx, dy) > 6;
    pointerDown = null; interacting = false;
    if (!moved) {
      const code = pickCode(e.clientX, e.clientY);
      pinnedCode = code || null;
      syncHighlight(); paintReadout();
    }
    wakeAuto(1500);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (pointerDown || (e.pointerType === 'mouse' && e.buttons)) return;
    if (e.pointerType === 'touch') return;
    setHover(pickCode(e.clientX, e.clientY));
  });
  canvas.addEventListener('pointerleave', function (e) {
    if (e.pointerType === 'touch' || pointerDown) return;
    setHover(null);
  });
  canvas.addEventListener('pointercancel', function () { pointerDown = null; interacting = false; wakeAuto(800); });

  function updateLabels() {
    if (!layer || !items.length) return;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width, h = rect.height;
    if (!w || !h) return;
    const focal = h / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    const candidates = [];
    const nodes = [];
    const isLabeled = new Set();
    items.forEach(function (it) {
      tmpV.copy(it.mesh.position).project(camera);
      if (tmpV.z < -1 || tmpV.z > 1) return;
      const sx = (tmpV.x * 0.5 + 0.5) * w;
      const sy = (-tmpV.y * 0.5 + 0.5) * h;
      const dist = camera.position.distanceTo(it.mesh.position);
      const rpx = it.mesh.scale.x / Math.max(0.001, dist) * focal;
      it._sx = sx; it._sy = sy; it._rpx = rpx;
      nodes.push({ x: sx, y: sy, r: rpx });
      const show = it.status === 'in' || it.code === hoverCode || it.code === pinnedCode;
      if (!show) return;
      isLabeled.add(it);
      candidates.push({
        it: it, sx: sx, sy: sy, rpx: rpx,
        priority: (it.code === hoverCode || it.code === pinnedCode ? 0 : 1) * 100 + it.rank
      });
    });
    items.forEach(function (it) {
      if (it.labelEl && !isLabeled.has(it)) it.labelEl.style.visibility = 'hidden';
    });
    candidates.sort(function (a, b) { return a.priority - b.priority; });
    const placed = [];
    candidates.forEach(function (c) {
      const el = c.it.labelEl; if (!el) return;
      const lw = c.it.labelW, lh = c.it.labelH;
      let dx = c.sx - w / 2, dy = c.sy - h / 2;
      let len = Math.hypot(dx, dy);
      if (len < 1) { dx = 0; dy = -1; len = 1; }
      dx /= len; dy /= len;
      const dirs = [
        [dx, dy], [0, -1], [1, -0.45], [1, 0.3], [0, 1], [-1, 0.3], [-1, -0.45],
        [0.7, -0.7], [-0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]
      ];
      let found = false, cx = 0, cy = 0, box = null;
      for (let d = 0; d < dirs.length; d++) {
        let ux = dirs[d][0], uy = dirs[d][1];
        const ul = Math.hypot(ux, uy) || 1; ux /= ul; uy /= ul;
        const half = Math.abs(ux) * lw / 2 + Math.abs(uy) * lh / 2;
        const gap = c.rpx + 7 + half;
        cx = c.sx + ux * gap; cy = c.sy + uy * gap;
        box = { l: cx - lw / 2 - 2, t: cy - lh / 2 - 1, r: cx + lw / 2 + 2, b: cy + lh / 2 + 1 };
        const outside = box.l < 2 || box.t < 2 || box.r > w - 2 || box.b > h - 2;
        const overlaps = placed.some(function (q) {
          return box.l < q.r && box.r > q.l && box.t < q.b && box.b > q.t;
        });
        if (outside || overlaps) continue;
        const hitsNode = nodes.some(function (n) {
          const px = Math.max(box.l, Math.min(n.x, box.r));
          const py = Math.max(box.t, Math.min(n.y, box.b));
          const ddx = n.x - px, ddy = n.y - py;
          return ddx * ddx + ddy * ddy < (n.r + 2) * (n.r + 2);
        });
        if (hitsNode) continue;
        found = true;
        break;
      }
      if (!found) { el.style.visibility = 'hidden'; return; }
      placed.push(box);
      el.style.visibility = 'visible';
      el.style.transform = 'translate3d(' + cx.toFixed(1) + 'px,' + cy.toFixed(1) + 'px,0) translate(-50%,-50%)';
    });
  }

  function updateBonds() {
    if (!bonds || !slotItems.length) return;
    for (let j = 0; j < edges.length; j++) {
      const a = slotItems[edges[j][0]], b = slotItems[edges[j][1]];
      if (!a || !b) continue;
      tmpA.copy(a.mesh.position); tmpB.copy(b.mesh.position);
      tmpDir.subVectors(tmpB, tmpA);
      const len = Math.max(0.0001, tmpDir.length());
      tmpDir.multiplyScalar(1 / len);
      tmpQuat.setFromUnitVectors(UP, tmpDir);
      tmpMid.addVectors(tmpA, tmpB).multiplyScalar(0.5);
      tmpScale.set(bondRadii[j], len, bondRadii[j]);
      tmpMat.compose(tmpMid, tmpQuat, tmpScale);
      bonds.setMatrixAt(j, tmpMat);
    }
    bonds.instanceMatrix.needsUpdate = true;
  }

  function frame(t) {
    if (!onScreen || document.hidden) return;
    controls.update();
    camera.updateMatrixWorld();
    const k = reducedMotion.matches ? 1 : 0.14;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.mesh.position.lerp(it.target, k);
      const on = it.code === hoverCode || it.code === pinnedCode;
      const ts = it.scaleBase * (on ? 1.17 : 1);
      const cur = it.mesh.scale.x + (ts - it.mesh.scale.x) * k;
      it.mesh.scale.setScalar(cur);
    }
    updateBonds();
    updateLabels();
    renderer.render(scene, camera);
  }

  const ro = window.ResizeObserver ? new ResizeObserver(function () { fitRenderer(renderer, camera, canvas); }) : null;
  if (ro) ro.observe(canvas);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; }, { rootMargin: '120px' }).observe(canvas);
  }
  fitRenderer(renderer, camera, canvas);

  if (window.itprogaLast) applyDetail(window.itprogaLast);
  renderer.setAnimationLoop(frame);

  return { update: applyDetail, camera: camera, controls: controls, scene: scene };
}

/* ---------- 2. Куб риска p × L × E ---------- */

function buildCubeShell(scene) {
  const glass = new THREE.Mesh(
    new THREE.BoxGeometry(2, 2, 2),
    new THREE.MeshBasicMaterial({
      color: 0x4a7f94, transparent: true, opacity: 0.055,
      side: THREE.BackSide, depthWrite: false
    })
  );
  glass.renderOrder = -5;
  scene.add(glass);

  const edgePts = [];
  const corners = [
    [-1,-1,-1],[1,-1,-1],[1,1,-1],[-1,1,-1],
    [-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]
  ];
  [[0,1],[1,2],[2,3],[3,0],[4,5],[5,6],[6,7],[7,4],[0,4],[1,5],[2,6],[3,7]].forEach(function (e) {
    edgePts.push(new THREE.Vector3().fromArray(corners[e[0]]));
    edgePts.push(new THREE.Vector3().fromArray(corners[e[1]]));
  });
  scene.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(edgePts),
    new THREE.LineBasicMaterial({ color: 0x4a7c94, transparent: true, opacity: 0.64 })
  ));

  // сетка на трёх внутренних плоскостях: задняя стена, левая стена, пол
  const gp = [];
  const steps = [-1, -0.5, 0, 0.5, 1];
  for (let i = 0; i < steps.length; i++) {
    const s = steps[i];
    gp.push(new THREE.Vector3(s, -1, -1), new THREE.Vector3(s, 1, -1));
    gp.push(new THREE.Vector3(-1, s, -1), new THREE.Vector3(1, s, -1));
    gp.push(new THREE.Vector3(-1, -1, s), new THREE.Vector3(1, -1, s));
    gp.push(new THREE.Vector3(s, -1, -1), new THREE.Vector3(s, -1, 1));
    gp.push(new THREE.Vector3(-1, s, -1), new THREE.Vector3(-1, s, 1));
    gp.push(new THREE.Vector3(-1, -1, s), new THREE.Vector3(-1, 1, s));
  }
  scene.add(new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(gp),
    new THREE.LineBasicMaterial({ color: 0x2a566b, transparent: true, opacity: 0.43 })
  ));

  const axisMat = new THREE.MeshBasicMaterial({ color: 0x82acbe, toneMapped: false });
  const axisGeo = new THREE.CylinderGeometry(0.012, 0.012, 1, 8);
  function axis(a, b) {
    const va = new THREE.Vector3().fromArray(a);
    const vb = new THREE.Vector3().fromArray(b);
    const dir = new THREE.Vector3().subVectors(vb, va);
    const len = dir.length();
    const mesh = new THREE.Mesh(axisGeo, axisMat);
    mesh.position.copy(va).addScaledVector(dir, 0.5);
    mesh.quaternion.setFromUnitVectors(UP, dir.normalize());
    mesh.scale.set(1, len, 1);
    scene.add(mesh);
  }
  axis([-1,-1,-1], [1.13,-1,-1]); // p
  axis([-1,-1,-1], [-1,1.13,-1]); // L
  axis([-1,-1,-1], [-1,-1,1.13]); // E
  axis([-1,-1,-1], [-1,-1,1]);    // подложка

  // маленькие стрелки на концах осей
  const coneGeo = new THREE.ConeGeometry(0.048, 0.14, 10);
  function arrow(pos, dir) {
    const m = new THREE.Mesh(coneGeo, axisMat);
    m.position.fromArray(pos);
    m.quaternion.setFromUnitVectors(UP, new THREE.Vector3().fromArray(dir).normalize());
    scene.add(m);
  }
  arrow([1.175, -1, -1], [1,0,0]);
  arrow([-1, 1.175, -1], [0,1,0]);
  arrow([-1, -1, 1.175], [0,0,1]);

  const pLab = makeGlyphSprite('p', 0.235, '#cfe3ec'); pLab.position.set(1.31, -1.02, -1); scene.add(pLab);
  const lLab = makeGlyphSprite('L', 0.235, '#cfe3ec'); lLab.position.set(-1.02, 1.31, -1); scene.add(lLab);
  const eLab = makeGlyphSprite('E', 0.235, '#cfe3ec'); eLab.position.set(-1, -1.02, 1.31); scene.add(eLab);
}

function initCube() {
  const canvas = document.getElementById('riskCube');
  if (!canvas) return null;

  const renderer = makeRenderer(canvas);
  const scene = new THREE.Scene();
  try { scene.userData.env = makeEnvironment(renderer); scene.environment = scene.userData.env.texture; }
  catch (err) { console.warn('itproga: environment skipped', err); }

  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 80);
  camera.position.set(0.95, 1.75, 5.25);

  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.enablePan = false;
  controls.enableZoom = true;
  controls.minDistance = 3.2;
  controls.maxDistance = 9.5;
  controls.rotateSpeed = 0.58;
  controls.zoomSpeed = 0.7;
  controls.autoRotate = !reducedMotion.matches;
  controls.autoRotateSpeed = 0.42;
  controls.minPolarAngle = Math.PI * 0.16;
  controls.maxPolarAngle = Math.PI * 0.64;
  controls.target.set(0, 0, 0);
  controls.update();
  controls.saveState();

  scene.add(new THREE.HemisphereLight(0x9bd8e6, 0x17110b, 0.5));
  const key = new THREE.DirectionalLight(0xe7fbff, 2.4);
  key.position.set(4.5, 6.2, 5.2); scene.add(key);
  const rim = new THREE.DirectionalLight(0x48d9c1, 1.25);
  rim.position.set(-4.5, 1.5, -3.4); scene.add(rim);
  const warm = new THREE.DirectionalLight(0xffc778, 0.58);
  warm.position.set(4, -2, 1.5); scene.add(warm);

  buildCubeShell(scene);

  const materials = makeNodeMaterials();
  const geometry = new THREE.IcosahedronGeometry(1, 3);
  const haloTexture = makeHaloTexture();
  const ringTexture = makeRingTexture();
  const HALO_IN = 0.25, HALO_RESERVE = 0.09, HALO_OUT = 0.02;

  const pointsGroup = new THREE.Group(); scene.add(pointsGroup);
  const liftsGroup = new THREE.Group(); scene.add(liftsGroup);

  const el = function (id) { return document.getElementById(id); };
  const insp = {
    code: el('inspCode'), status: el('inspStatus'), rank: el('inspRank'),
    E: el('inspE'), S: el('inspS'), p: el('inspP'), l: el('inspL'), r: el('inspR'), trl: el('inspTRL')
  };
  const inspector = el('labInspector');

  let items = [];
  let byCode = new Map();
  let builtSig = '';
  let detail = null;
  let domains = { p: 0.5, L: 0.6, E: 0.75 };
  let hoverCode = null;
  let pinnedCode = null;
  let pointerDown = null;
  let suppressHover = false;
  let onScreen = true;

  const tmpV = new THREE.Vector3();

  function radiusFor(p) {
    return 0.024 + Math.sqrt(Math.max(0, Number(p.r) || 0)) * 0.0064;
  }

  function toWorld(p) {
    const ext = 0.93;
    return new THREE.Vector3(
      ((Number(p.p) || 0) / domains.p * 2 - 1) * ext,
      ((Number(p.l) || 0) / domains.L * 2 - 1) * ext,
      ((Number(p.E) || 0) / domains.E * 2 - 1) * ext
    );
  }

  function rebuild(scored) {
    items.forEach(function (it) {
      pointsGroup.remove(it.mesh);
      liftsGroup.remove(it.line);
      if (it.halo && it.halo.material) it.halo.material.dispose();
      if (it.ring && it.ring.material) it.ring.material.dispose();
      it.line.geometry.dispose();
      it.line.material.dispose();
    });
    items = []; byCode = new Map();
    scored.forEach(function (p) {
      const mesh = new THREE.Mesh(geometry, materials.reserve);
      mesh.frustumCulled = false;
      mesh.userData.code = p.code;
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: haloTexture, transparent: true, depthWrite: false,
        blending: THREE.AdditiveBlending, color: 0x4ae2c5, opacity: HALO_IN
      }));
      halo.scale.setScalar(3.1);
      halo.renderOrder = 4;
      mesh.add(halo);
      const ring = new THREE.Sprite(new THREE.SpriteMaterial({
        map: ringTexture, transparent: true, depthWrite: false, depthTest: false,
        color: 0xd9fff5, opacity: 0.9
      }));
      ring.scale.setScalar(3.05);
      ring.renderOrder = 12;
      ring.visible = false;
      mesh.add(ring);

      const lineGeo = new THREE.BufferGeometry();
      lineGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({
        color: 0x4ae2c5, transparent: true, opacity: 0.24, depthWrite: false
      }));
      line.frustumCulled = false;
      line.renderOrder = 0;
      liftsGroup.add(line);

      const it = {
        code: p.code, mesh: mesh, halo: halo, ring: ring, line: line, target: new THREE.Vector3(), scaleBase: 0.1,
        status: 'reserve', haloBaseOpacity: 0.1
      };
      pointsGroup.add(mesh);
      items.push(it); byCode.set(p.code, it);
    });
    builtSig = scored.map(function (p) { return p.code; }).join('|');
  }

  function paintInspector() {
    if (!detail || !detail.scored || !detail.scored.length) return;
    const scored = detail.scored;
    const ranked = byRankE(scored);
    let p = null;
    if (hoverCode) p = scored.find(function (x) { return x.code === hoverCode; });
    if (!p && pinnedCode) p = scored.find(function (x) { return x.code === pinnedCode; });
    if (!p) p = ranked.find(function (x) { return (detail.chosen || []).indexOf(x.code) !== -1; }) || ranked[0];
    if (!p) return;
    const st = statusOf(p, detail);
    const rank = ranked.findIndex(function (x) { return x.code === p.code; }) + 1;
    if (insp.code) insp.code.textContent = p.code;
    if (insp.status) {
      insp.status.textContent = STATUS_RU[st];
      insp.status.dataset.status = st;
    }
    if (insp.rank) insp.rank.textContent = 'ранг по E · ' + rank + ' из ' + scored.length;
    if (insp.E) insp.E.textContent = nf3.format(p.E);
    if (insp.S) insp.S.textContent = nf3.format(p.S);
    if (insp.p) insp.p.textContent = nf2.format(p.p);
    if (insp.l) insp.l.textContent = nf2.format(p.l);
    if (insp.r) insp.r.textContent = nf0.format(p.r);
    if (insp.trl) insp.trl.textContent = String(p.trl);
    if (inspector) inspector.dataset.status = st;
  }

  function paintDomains() {
    document.querySelectorAll('[data-gl-domain]').forEach(function (node) {
      const k = node.getAttribute('data-gl-domain');
      if (Object.prototype.hasOwnProperty.call(domains, k)) node.textContent = nf2.format(domains[k]);
    });
  }

  function applyDetail(d) {
    detail = d;
    const scored = d.scored || [];
    const sig = scored.map(function (p) { return p.code; }).join('|');
    let fresh = false;
    if (sig !== builtSig) { rebuild(scored); fresh = true; }
    if (!items.length) return;

    domains.p = niceMax(scored.map(function (p) { return Number(p.p) || 0; }));
    domains.L = niceMax(scored.map(function (p) { return Number(p.l) || 0; }));
    domains.E = niceMax(scored.map(function (p) { return Number(p.E) || 0; }));
    paintDomains();

    scored.forEach(function (p) {
      const it = byCode.get(p.code); if (!it) return;
      it.status = statusOf(p, d);
      it.target.copy(toWorld(p));
      it.scaleBase = radiusFor(p);
      it.mesh.material = materials[it.status];
      const haloColor = it.status === 'in' ? 0x42e2c5 : (it.status === 'reserve' ? 0xe4ad51 : 0x66889b);
      it.halo.material.color.setHex(haloColor);
      it.ring.material.color.setHex(it.status === 'in' ? 0xc8fff4 : (it.status === 'reserve' ? 0xffe0a2 : 0xd3e0e8));
      it.haloBaseOpacity = it.status === 'in' ? HALO_IN : (it.status === 'reserve' ? HALO_RESERVE : HALO_OUT);
      it.halo.material.opacity = it.haloBaseOpacity;
      const lc = it.status === 'in' ? 0x45dec2 : (it.status === 'reserve' ? 0xd8ad5c : 0x5d7f92);
      it.line.material.color.setHex(lc);
      it.line.material.opacity = it.status === 'in' ? 0.34 : (it.status === 'reserve' ? 0.19 : 0.09);
    });

    if (hoverCode && !byCode.has(hoverCode)) hoverCode = null;
    if (pinnedCode && !byCode.has(pinnedCode)) pinnedCode = null;
    syncHighlight();
    paintInspector();
    updateCounters(d);

    if (fresh || reducedMotion.matches) {
      items.forEach(function (it) {
        it.mesh.position.copy(it.target);
        it.mesh.scale.setScalar(it.scaleBase);
      });
    }
  }

  function syncHighlight() {
    items.forEach(function (it) {
      const on = it.code === hoverCode || it.code === pinnedCode;
      it.halo.material.opacity = on ? Math.max(it.haloBaseOpacity * 1.65, 0.32) : it.haloBaseOpacity;
      it.ring.visible = on;
      it.line.material.opacity = (it.status === 'in' ? 0.34 : (it.status === 'reserve' ? 0.19 : 0.09)) * (on ? 1.5 : 1);
    });
  }

  function pickCode(clientX, clientY) {
    if (!items.length) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    const lx = clientX - rect.left, ly = clientY - rect.top;
    const focal = rect.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov * 0.5)));
    let best = null, bestScore = Infinity;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      tmpV.copy(it.mesh.position).project(camera);
      if (tmpV.z < -1 || tmpV.z > 1) continue;
      const px = (tmpV.x * 0.5 + 0.5) * rect.width;
      const py = (-tmpV.y * 0.5 + 0.5) * rect.height;
      const dist = camera.position.distanceTo(it.mesh.position);
      const rpx = it.mesh.scale.x / Math.max(0.001, dist) * focal;
      const d = Math.hypot(lx - px, ly - py);
      const reach = Math.max(16, Math.min(64, rpx + 9));
      if (d <= reach) {
        const score = d / Math.max(4, rpx);
        if (score < bestScore) { bestScore = score; best = it.code; }
      }
    }
    return best;
  }

  function setHover(code) {
    if (code === hoverCode) return;
    hoverCode = code;
    canvas.classList.toggle('is-hovering', !!code);
    syncHighlight();
    paintInspector();
  }

  canvas.addEventListener('pointerdown', function (e) {
    pointerDown = { x: e.clientX, y: e.clientY, id: e.pointerId };
    suppressHover = true;
    setHover(null);
  });
  window.addEventListener('pointerup', function (e) {
    if (!pointerDown || e.pointerId !== pointerDown.id) return;
    const dx = e.clientX - pointerDown.x, dy = e.clientY - pointerDown.y;
    const moved = Math.hypot(dx, dy) > 6;
    pointerDown = null;
    if (!moved) {
      pinnedCode = pickCode(e.clientX, e.clientY);
      syncHighlight();
      paintInspector();
    }
    setTimeout(function () { suppressHover = false; }, 0);
  });
  canvas.addEventListener('pointermove', function (e) {
    if (pointerDown || suppressHover || e.pointerType === 'touch') return;
    if (e.pointerType === 'mouse' && e.buttons) return;
    setHover(pickCode(e.clientX, e.clientY));
  });
  canvas.addEventListener('pointerleave', function (e) {
    if (e.pointerType === 'touch' || pointerDown) return;
    setHover(null);
  });
  canvas.addEventListener('pointercancel', function () { pointerDown = null; suppressHover = false; });

  const resetBtn = el('cubeResetBtn');
  if (resetBtn) resetBtn.addEventListener('click', function () {
    const damp = controls.enableDamping;
    controls.enableDamping = false;
    controls.reset();                // первый reset применяет остаточный сдвиг и обнуляет инерцию
    controls.reset();                // второй — ставит сохранённый ракурс точно
    controls.enableDamping = damp;
  });
  const autoBtn = el('cubeAutoBtn');
  function syncAuto() {
    if (!autoBtn) return;
    autoBtn.textContent = 'Автовращение: ' + (controls.autoRotate ? 'вкл' : 'выкл');
    autoBtn.setAttribute('aria-pressed', controls.autoRotate ? 'true' : 'false');
  }
  if (autoBtn) autoBtn.addEventListener('click', function () {
    controls.autoRotate = !controls.autoRotate;
    syncAuto();
  });
  syncAuto();

  function frame() {
    if (!onScreen || document.hidden) return;
    controls.update();
    camera.updateMatrixWorld();
    const k = reducedMotion.matches ? 1 : 0.14;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      it.mesh.position.lerp(it.target, k);
      const on = it.code === hoverCode || it.code === pinnedCode;
      const ts = it.scaleBase * (on ? 1.17 : 1);
      const cur = it.mesh.scale.x + (ts - it.mesh.scale.x) * k;
      it.mesh.scale.setScalar(cur);
      const pa = it.line.geometry.attributes.position;
      const p = it.mesh.position;
      pa.setXYZ(0, p.x, p.y, p.z);
      pa.setXYZ(1, p.x, -1, p.z);
      pa.needsUpdate = true;
    }
    renderer.render(scene, camera);
  }

  if (window.ResizeObserver) new ResizeObserver(function () { fitRenderer(renderer, camera, canvas); }).observe(canvas);
  if (window.IntersectionObserver) {
    new IntersectionObserver(function (entries) { onScreen = entries[0].isIntersecting; }, { rootMargin: '120px' }).observe(canvas);
  }
  fitRenderer(renderer, camera, canvas);
  if (window.itprogaLast) applyDetail(window.itprogaLast);
  renderer.setAnimationLoop(frame);

  return { update: applyDetail, camera: camera, controls: controls, scene: scene };
}

/* ---------- запуск и fallback ---------- */

function hasWebGL() {
  try {
    const test = document.createElement('canvas');
    return !!(test.getContext('webgl2') || test.getContext('webgl'));
  } catch (e) { return false; }
}

function failScene(canvas, err) {
  try {
    const box = canvas.closest('.hero__viewport, .lab-stage');
    const fb = box && box.querySelector('[data-gl-fallback]');
    if (fb) fb.hidden = false;
    canvas.style.display = 'none';
    const hero = canvas.closest('.hero__stage');
    const panel = canvas.closest('.panel--lab');
    if (hero) hero.classList.add('scene-failed');
    if (panel) panel.classList.add('scene-failed');
  } catch (e) {}
  if (err) console.warn('itproga WebGL scene unavailable:', err && err.message ? err.message : err);
}

function boot() {
  let hero = null, cube = null;
  if (!hasWebGL()) {
    const hc = document.getElementById('lattice3d');
    const cc = document.getElementById('riskCube');
    if (hc) failScene(hc);
    if (cc) failScene(cc);
    window.itprogaWebGL = false;
    return;
  }
  try { hero = initHero(); } catch (err) { failScene(document.getElementById('lattice3d') || document.createElement('canvas'), err); }
  try { cube = initCube(); } catch (err) { failScene(document.getElementById('riskCube') || document.createElement('canvas'), err); }

  if (!hero && !cube) { window.itprogaWebGL = false; return; }
  window.itprogaWebGL = true;
  window.itprogaScenes = { hero: hero, cube: cube };

  function applyAll(detail) {
    if (!detail) return;
    if (hero) hero.update(detail);
    if (cube) cube.update(detail);
  }
  window.addEventListener('itproga:rendered', function (e) {
    applyAll(e.detail || window.itprogaLast);
  });
  if (window.itprogaLast) applyAll(window.itprogaLast);
  else window.addEventListener('DOMContentLoaded', function () { applyAll(window.itprogaLast); });
}

boot();
