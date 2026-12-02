// Smooth studio preview. Bodies are lofted shells (Cybertruck is flat panels).
// Three.js and RoomEnvironment are vendored (MIT).
import * as THREE from "three";
import { OrbitControls } from "./vendor/three/OrbitControls.js";
import { RoomEnvironment } from "./vendor/three/RoomEnvironment.js";
import { GLTFLoader } from "./vendor/three/GLTFLoader.js";
import { MeshoptDecoder } from "./vendor/three/meshopt_decoder.module.js";
import { EffectComposer } from "./vendor/three/postprocessing/EffectComposer.js";
import { RenderPass } from "./vendor/three/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "./vendor/three/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "./vendor/three/postprocessing/OutputPass.js";
import { apparent, stripBarLevels } from "./preview.js";

// CC BY 4.0 meshes. Model Y / Juniper and Model X have no redistributable
// CC0 or CC BY file, so those three stay procedural (see the page credits).
const GLB_URL = {
  model3: "assets/models/model3-2018.glb",
  highland: "assets/models/model3-highland.glb",
  s: "assets/models/model-s.glb",
  cyber: "assets/models/cybertruck.glb",
};

function ctrl(car, id) {
  return car && car.controls.find((c) => c.id === id);
}
function chLevel(show, frame, control, index) {
  if (!show || !control || !control.channels.length) return 0;
  const ch = control.channels[Math.min(index, control.channels.length - 1)];
  return apparent(show.data, frame, ch, show.channels, show.stepMs, control.kind);
}
function maxLevel(show, frame, control) {
  if (!show || !control) return 0;
  let m = 0;
  for (let i = 0; i < control.channels.length; i++) m = Math.max(m, chLevel(show, frame, control, i));
  return m;
}
function closurePos(show, frame, id) {
  const arr = show && show.positions && show.positions[id];
  if (!arr || !arr.length) return 0;
  const f = Math.max(0, Math.min(arr.length - 1, frame | 0));
  return arr[f] / 255;
}

function smooth(a, b, t) {
  const s = t * t * (3 - 2 * t);
  return a + (b - a) * s;
}
function sampleStations(stations, zn, sharp) {
  let i = 0;
  while (i < stations.length - 2 && stations[i + 1][0] < zn) i++;
  const a = stations[i];
  const b = stations[i + 1];
  const t = Math.max(0, Math.min(1, (zn - a[0]) / ((b[0] - a[0]) || 1)));
  const m = (k) => sharp ? a[k] + (b[k] - a[k]) * t : smooth(a[k], b[k], t);
  return { rocker: m(1), belt: m(2), roof: m(3), halfW: m(4) };
}

// zNorm -1 rear … 1 front. Values: rocker, belt, roof, half-width in metres.
const MODELS = {
  juniper: {
    // 2025 Model Y: 4.80 m × 1.98 m × 1.62 m, wheelbase 2.89 m.
    len: 4.8,
    stations: [
      [-1, 0.32, 0.46, 0.52, 0.42],
      [-0.9, 0.28, 0.82, 1.12, 0.9],
      [-0.72, 0.26, 0.96, 1.5, 0.98],
      [-0.42, 0.26, 1.02, 1.58, 0.99],
      [0.02, 0.26, 1.02, 1.56, 0.99],
      [0.28, 0.26, 0.92, 1.22, 0.98],
      [0.48, 0.27, 0.72, 0.84, 0.97],
      [0.68, 0.28, 0.58, 0.64, 0.96],
      [0.84, 0.3, 0.52, 0.56, 0.94],
      [0.94, 0.32, 0.46, 0.5, 0.82],
      [1, 0.34, 0.42, 0.44, 0.5],
    ],
    wheelsZ: [-1.5, 1.39], arch: 0.52, round: 2.35,
    blackRoof: true, lightBar: true, wheel: "crossflow", plate: "SKIRNIR", handles: true,
  },
  y: {
    len: 4.75,
    stations: [
      [-1, 0.32, 0.5, 0.58, 0.36],
      [-0.88, 0.28, 0.86, 1.16, 0.88],
      [-0.66, 0.26, 0.98, 1.52, 0.97],
      [-0.28, 0.26, 1.02, 1.58, 0.99],
      [0.08, 0.26, 0.98, 1.42, 0.98],
      [0.36, 0.26, 0.8, 0.98, 0.97],
      [0.58, 0.27, 0.64, 0.74, 0.95],
      [0.8, 0.3, 0.52, 0.58, 0.88],
      [1, 0.34, 0.42, 0.46, 0.38],
    ],
    wheelsZ: [-1.48, 1.4], arch: 0.5, round: 2.25,
    lightBar: false, wheel: "spoke", handles: true,
  },
  model3: {
    len: 4.48,
    stations: [
      [-1, 0.3, 0.48, 0.52, 0.26],
      [-0.86, 0.26, 0.78, 0.98, 0.74],
      [-0.55, 0.24, 0.86, 1.12, 0.9],
      [-0.1, 0.24, 0.88, 1.16, 0.92],
      [0.28, 0.24, 0.8, 1.0, 0.91],
      [0.55, 0.24, 0.66, 0.74, 0.88],
      [0.8, 0.26, 0.52, 0.56, 0.74],
      [1, 0.3, 0.4, 0.42, 0.34],
    ],
    wheelsZ: [-1.4, 1.42], arch: 0.4, round: 2.25,
    wheel: "spoke",
  },
  highland: {
    len: 4.5,
    stations: [
      [-1, 0.3, 0.5, 0.54, 0.3],
      [-0.84, 0.26, 0.82, 1.02, 0.78],
      [-0.5, 0.24, 0.88, 1.14, 0.91],
      [-0.05, 0.24, 0.9, 1.18, 0.93],
      [0.3, 0.24, 0.82, 0.98, 0.92],
      [0.58, 0.24, 0.64, 0.7, 0.86],
      [0.82, 0.28, 0.5, 0.54, 0.7],
      [1, 0.32, 0.42, 0.44, 0.4],
    ],
    wheelsZ: [-1.4, 1.42], arch: 0.4, round: 2.3,
    band: true, wheel: "spoke",
  },
  s: {
    len: 5.02,
    stations: [
      [-1, 0.28, 0.46, 0.5, 0.24],
      [-0.88, 0.24, 0.78, 0.96, 0.76],
      [-0.62, 0.22, 0.86, 1.08, 0.92],
      [-0.2, 0.22, 0.88, 1.12, 0.95],
      [0.2, 0.22, 0.82, 1.02, 0.94],
      [0.5, 0.22, 0.66, 0.74, 0.9],
      [0.78, 0.24, 0.5, 0.54, 0.78],
      [1, 0.28, 0.38, 0.4, 0.32],
    ],
    wheelsZ: [-1.62, 1.58], arch: 0.4, round: 2.35,
    wheel: "spoke", handles: true,
  },
  x: {
    // Model X: 5.04 m × 2.00 m × 1.68 m, wheelbase 2.97 m.
    len: 5.04,
    stations: [
      [-1, 0.34, 0.52, 0.6, 0.4],
      [-0.9, 0.3, 0.9, 1.2, 0.9],
      [-0.7, 0.28, 1.05, 1.62, 0.99],
      [-0.35, 0.28, 1.1, 1.66, 1.0],
      [0.05, 0.28, 1.08, 1.6, 1.0],
      [0.32, 0.28, 0.9, 1.15, 0.98],
      [0.55, 0.29, 0.7, 0.82, 0.96],
      [0.78, 0.32, 0.56, 0.62, 0.9],
      [1, 0.36, 0.46, 0.5, 0.42],
    ],
    wheelsZ: [-1.55, 1.42], arch: 0.52, round: 2.15,
    falcon: true, wheel: "spoke", handles: true,
  },
  cyber: {
    len: 5.68,
    stations: [
      [-1, 0.42, 0.7, 1.18, 0.96],
      [-0.72, 0.4, 0.72, 1.18, 1.0],
      [-0.48, 0.4, 0.78, 1.22, 1.0],
      [-0.18, 0.4, 0.9, 1.58, 0.98],
      [0.12, 0.4, 0.95, 1.52, 0.96],
      [0.38, 0.4, 0.7, 0.78, 0.98],
      [0.85, 0.42, 0.62, 0.66, 0.94],
      [1, 0.46, 0.55, 0.56, 0.7],
    ],
    wheelsZ: [-1.85, 1.78], arch: 0.46, round: 5.2, sharp: true,
    lightBar: true, stainless: true, wheel: "geo",
  },
};

function archScale(x, y, z, wheels, radius) {
  let s = 1;
  for (const w of wheels) {
    const d = Math.hypot(z - w.z, y - w.y);
    // Cut only the lower flank, so the fender above the tyre stays full width.
    if (d < radius && y < w.y + radius * 0.55 && Math.abs(x) > 0.2) {
      const t = 1 - d / radius;
      s *= 1 - 0.52 * t * t;
    }
  }
  return Math.max(0.46, s);
}

function sectionAt(model, zn) {
  return sampleStations(model.stations, Math.max(-1, Math.min(1, zn)), model.sharp);
}
function widthAtY(sec, y) {
  if (y >= sec.roof + 0.03 || y <= sec.rocker - 0.05) return 0;
  if (y >= sec.belt) {
    const t = Math.max(0, Math.min(1, (y - sec.belt) / ((sec.roof - sec.belt) || 1)));
    return sec.halfW * (1 - 0.3 * t);
  }
  const t = Math.max(0, Math.min(1, (sec.belt - y) / ((sec.belt - sec.rocker) || 1)));
  return sec.halfW * (1 - 0.06 * t);
}
function bodyX(model, z, y) {
  const half = model.len / 2;
  const sec = sectionAt(model, z / half);
  const wheels = (model.wheelsZ || []).map((wz) => ({ z: wz, y: 0.345 }));
  return widthAtY(sec, y) * archScale(1, y, z, wheels, model.arch || 0.5);
}
function faceZ(model, x, y, fromFront) {
  const half = model.len / 2;
  const steps = 280;
  for (let i = 0; i <= steps; i++) {
    const zn = fromFront ? 1 - (i / steps) * 2 : -1 + (i / steps) * 2;
    const z = zn * half;
    if (Math.abs(x) <= bodyX(model, z, y) + 0.006) return z;
  }
  return (fromFront ? 0.8 : -0.8) * half;
}

function loftGeometry(model, opts = {}) {
  const nz = opts.nz || (model.sharp ? 28 : 72);
  const nphi = opts.nphi || (model.sharp ? 16 : 40);
  const z0 = opts.z0 ?? -1;
  const z1 = opts.z1 ?? 1;
  const phi0 = opts.phi0 ?? 0;
  const phi1 = opts.phi1 ?? Math.PI * 2;
  const half = model.len / 2;
  const wheels = (model.wheelsZ || []).map((z) => ({ z, y: 0.345 }));
  const positions = [];
  const indices = [];
  const rows = nz + 1;
  const cols = nphi + 1;
  for (let i = 0; i < rows; i++) {
    const u = i / nz;
    const zn = z0 + (z1 - z0) * u;
    const sec = sampleStations(model.stations, zn, model.sharp);
    const z = zn * half;
    for (let j = 0; j < cols; j++) {
      const v = j / nphi;
      const phi = phi0 + (phi1 - phi0) * v;
      const ay = Math.cos(phi);
      const ax = Math.sin(phi);
      const n = model.round || 2.2;
      const px = Math.sign(ax) * Math.pow(Math.abs(ax), 2 / n);
      const py = Math.sign(ay) * Math.pow(Math.abs(ay), 2 / n);
      let y;
      let x;
      if (py >= 0) {
        y = sec.belt + py * (sec.roof - sec.belt);
        x = px * sec.halfW * (1 - 0.22 * py);
      } else {
        y = sec.belt + py * (sec.belt - sec.rocker);
        x = px * sec.halfW * (1 - 0.12 * -py);
      }
      y += opts.lift || 0;
      x *= opts.inset || 1;
      if (opts.arch !== false) x *= archScale(x, y, z, wheels, model.arch || 0.42);
      positions.push(x, y, z);
    }
  }
  for (let i = 0; i < nz; i++) {
    for (let j = 0; j < nphi; j++) {
      const a = i * cols + j;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function canvasTex(draw, w, h) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function crossflowTexture() {
  return canvasTex((g, s) => {
    g.fillStyle = "#14161a";
    g.beginPath();
    g.arc(s / 2, s / 2, s / 2 - 1, 0, Math.PI * 2);
    g.fill();
    const cx = s / 2;
    const cy = s / 2;
    g.strokeStyle = "#3e434c";
    g.lineWidth = 22;
    g.lineCap = "round";
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 - 0.4;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 36, cy + Math.sin(a) * 36);
      g.quadraticCurveTo(
        cx + Math.cos(a + 0.55) * 150,
        cy + Math.sin(a + 0.55) * 150,
        cx + Math.cos(a + 1.15) * 228,
        cy + Math.sin(a + 1.15) * 228
      );
      g.stroke();
    }
    g.strokeStyle = "#0c0d10";
    g.lineWidth = 10;
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2 + 0.15;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 70, cy + Math.sin(a) * 70);
      g.quadraticCurveTo(
        cx + Math.cos(a + 0.7) * 140,
        cy + Math.sin(a + 0.7) * 140,
        cx + Math.cos(a + 1.25) * 210,
        cy + Math.sin(a + 1.25) * 210
      );
      g.stroke();
    }
    g.fillStyle = "#2c3036";
    g.beginPath();
    g.arc(cx, cy, 42, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#0a0a0c";
    g.lineWidth = 6;
    g.stroke();
  }, 512, 512);
}

function spokeTexture() {
  return canvasTex((g, s) => {
    const cx = s / 2;
    g.fillStyle = "#1a1c20";
    g.beginPath();
    g.arc(cx, cx, s / 2 - 1, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#8d929a";
    g.lineWidth = 14;
    g.lineCap = "round";
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      g.beginPath();
      g.moveTo(cx + Math.cos(a) * 40, cx + Math.sin(a) * 40);
      g.lineTo(cx + Math.cos(a + 0.18) * 210, cx + Math.sin(a + 0.18) * 210);
      g.stroke();
    }
    g.fillStyle = "#c5c8ce";
    g.beginPath();
    g.arc(cx, cx, 36, 0, Math.PI * 2);
    g.fill();
  }, 512, 512);
}

function plateTexture(text) {
  return canvasTex((g, w, h) => {
    g.fillStyle = "#f3f3f3";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#003399";
    g.fillRect(0, 0, 52, h);
    g.fillStyle = "#ffcc00";
    g.font = "700 22px Arial, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText("S", 26, h / 2 + 2);
    if (text) {
      g.fillStyle = "#141414";
      g.font = "700 68px Montserrat, Arial, sans-serif";
      g.fillText(text, (w + 40) / 2, h / 2 + 2);
    }
    g.strokeStyle = "#222";
    g.lineWidth = 6;
    g.strokeRect(3, 3, w - 6, h - 6);
  }, 520, 112);
}

function lampMesh(w, h, d, color) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x111113,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0,
    roughness: 0.35,
    metalness: 0.05,
  });
  mat.userData.owned = true;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 1.8, h * 2.2),
    new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    })
  );
  halo.material.userData.owned = true;
  halo.position.z = d * 0.6;
  mesh.add(halo);
  mesh.userData.halo = halo;
  return mesh;
}
const LAMP_COLOR = {
  white: new THREE.Color(1, 0.97, 0.88),
  amber: new THREE.Color(1, 0.48, 0.05),
  red: new THREE.Color(1, 0.04, 0.015),
};
let glowMap = null;
function getGlowMap() {
  if (glowMap) return glowMap;
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 128;
  const g = c.getContext("2d");
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, "rgba(255,255,255,1)");
  grd.addColorStop(0.22, "rgba(255,255,255,0.85)");
  grd.addColorStop(0.5, "rgba(255,255,255,0.28)");
  grd.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowMap = new THREE.CanvasTexture(c);
  glowMap.colorSpace = THREE.SRGBColorSpace;
  return glowMap;
}
function makeDecal(w, h, kind) {
  const color = LAMP_COLOR[kind] || LAMP_COLOR.white;
  const backing = new THREE.MeshBasicMaterial({
    color: 0x05060a,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  backing.userData.owned = true;
  const coreMat = new THREE.MeshBasicMaterial({
    color: color.clone(),
    transparent: true,
    opacity: 0,
    depthWrite: false,
    toneMapped: false,
    side: THREE.DoubleSide,
  });
  coreMat.userData.owned = true;
  coreMat.userData.lamp = kind;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), backing);
  const core = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.78, h * 0.62), coreMat);
  core.position.z = 0.002;
  mesh.add(core);
  const spriteMat = new THREE.SpriteMaterial({
    map: getGlowMap(),
    color: color.clone(),
    transparent: true,
    opacity: 0,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  spriteMat.userData.owned = true;
  spriteMat.userData.lamp = kind;
  const sprite = new THREE.Sprite(spriteMat);
  const span = Math.max(w, h);
  const haloScale = kind === "white" ? 1.45 : 1.7;
  sprite.scale.set(span * haloScale, span * haloScale * 0.55, 1);
  sprite.position.z = 0.035;
  mesh.add(sprite);
  mesh.userData.core = core;
  mesh.userData.halo = sprite;
  mesh.userData.backing = backing;
  return mesh;
}
function setGlow(mesh, level) {
  if (!mesh) return;
  if (Array.isArray(mesh)) {
    for (const item of mesh) setGlow(item, level);
    return;
  }
  const a = Math.max(0, Math.min(1.4, level));
  const mats = [].concat(mesh.material || []);
  for (const mat of mats) {
    if (!mat) continue;
    if ("emissiveIntensity" in mat) {
      const gain = mat.userData && mat.userData.driven ? 18 : 2;
      mat.emissiveIntensity = a * gain;
    }
  }
  if (mesh.userData && mesh.userData.backing) {
    mesh.userData.backing.opacity = a > 0.04 ? 1 : 0;
  }
  if (mesh.userData && mesh.userData.core) {
    const core = mesh.userData.core;
    const kind = core.material.userData.lamp || "white";
    core.material.color.copy(LAMP_COLOR[kind]).multiplyScalar(a > 0.03 ? 1.15 + a * 0.7 : 1);
    core.material.opacity = a > 0.03 ? 1 : 0;
  }
  if (mesh.userData && mesh.userData.halo) {
    const halo = mesh.userData.halo;
    if (halo.material && halo.material.userData && halo.material.userData.lamp) {
      halo.material.opacity = Math.min(0.7, a * 0.62);
    } else if (halo.material) {
      halo.material.opacity = Math.max(0, Math.min(0.85, a * 0.7));
    }
  }
}
function makeBar(count, span, thickness, y, z, curve) {
  const geo = new THREE.BoxGeometry((span / count) * 0.86, thickness, 0.02);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mat.userData.owned = true;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + (i + 0.5) * (span / count);
    dummy.position.set(x, y, z - Math.abs(x) * (curve || 0));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(0.02, 0.02, 0.02));
  }
  mesh.userData.count = count;
  return mesh;
}
function paintLampBar(bar, levelsFn, tint) {
  if (!bar) return;
  if (bar.userData && bar.userData.segments) {
    const segs = bar.userData.segments;
    const levels = levelsFn();
    segs.forEach((decal, i) => setGlow(decal, levels[i] || 0));
    return;
  }
  paintBar(bar, levelsFn(), tint);
}
function paintBar(mesh, levels, tint) {
  if (!mesh) return;
  const color = new THREE.Color();
  for (let i = 0; i < mesh.userData.count; i++) {
    const v = Math.max(0, Math.min(1, levels[i] || 0));
    if (tint === "red") color.setRGB(v, v * 0.06, v * 0.03);
    else color.setRGB(v * 1.05, v, v * 0.86);
    mesh.setColorAt(i, color);
  }
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
}
function barFromChannels(control, show, frame, count) {
  const levels = new Array(count).fill(0);
  if (!control || !show) return levels;
  const n = control.channels.length;
  for (let i = 0; i < count; i++) {
    const a = Math.floor((i * n) / count);
    const b = Math.max(a, Math.ceil(((i + 1) * n) / count) - 1);
    let m = 0;
    for (let k = a; k <= b && k < n; k++) m = Math.max(m, chLevel(show, frame, control, k));
    levels[i] = m;
  }
  return levels;
}

function makeWheel(side, style, mats) {
  const g = new THREE.Group();
  const R = 0.345;
  const tire = new THREE.Mesh(new THREE.CylinderGeometry(R, R, 0.18, 36), mats.rubber);
  tire.rotation.z = Math.PI / 2;
  tire.castShadow = true;
  g.add(tire);
  const face = side > 0 ? 1 : -1;
  const rim = new THREE.Mesh(
    new THREE.CylinderGeometry(R * 0.74, R * 0.74, 0.022, 36),
    style === "crossflow" ? mats.crossflow : mats.spoke
  );
  rim.rotation.z = Math.PI / 2;
  rim.position.x = face * 0.095;
  g.add(rim);
  g.userData.radius = R;
  return g;
}

function offsetShell(geo, material, push) {
  geo.computeVertexNormals();
  const pos = geo.attributes.position;
  const nrm = geo.attributes.normal;
  for (let i = 0; i < pos.count; i++) {
    pos.setXYZ(
      i,
      pos.getX(i) + nrm.getX(i) * push,
      pos.getY(i) + nrm.getY(i) * push,
      pos.getZ(i) + nrm.getZ(i) * push
    );
  }
  pos.needsUpdate = true;
  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = false;
  return mesh;
}

function stickLamp(model, x, y, w, h, d, color, front) {
  const zFace = faceZ(model, x, y, front);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x0c0c0e,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0,
    roughness: 0.4,
  });
  mat.userData.owned = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  mesh.position.set(x, y, zFace + (front ? 0.008 : -0.008));
  if (!front) mesh.rotation.y = Math.PI;
  return mesh;
}

function makeFlushBar(model, count, y, front) {
  const probe = sectionAt(model, front ? 0.82 : -0.86);
  const span = Math.max(0.4, probe.halfW * 1.72);
  const geo = new THREE.BoxGeometry((span / count) * 0.8, front ? 0.028 : 0.034, 0.01);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mat.userData.owned = true;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + (i + 0.5) * (span / count);
    const zFace = faceZ(model, x, y, front);
    dummy.position.set(x, y, zFace + (front ? -0.006 : 0.006));
    dummy.rotation.set(0, front ? 0 : Math.PI, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(0.02, 0.02, 0.02));
  }
  mesh.userData.count = count;
  mesh.instanceMatrix.needsUpdate = true;
  return mesh;
}

function buildCar(shape, mats) {
  const model = MODELS[shape] || MODELS.juniper;
  const root = new THREE.Group();
  const paint = shape === "cyber" ? mats.steel : mats.pearl;
  const body = new THREE.Mesh(loftGeometry(model), paint);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const half = model.len / 2;
  const parts = { shape };
  const fascia = sectionAt(model, 0.84);
  const yLamp = fascia.belt - 0.02;
  const yTail = sectionAt(model, -0.86).belt;

  // Glass and mirrors stay out of the loft. A second shell pokes through the
  // body and reads as floating black blocks. The licensed meshes carry those parts.

  if (model.lightBar || model.band) {
    parts.frontBar = makeFlushBar(model, 36, yLamp, true);
    root.add(parts.frontBar);
  } else {
    const hx = fascia.halfW * 0.46;
    parts.headL = stickLamp(model, -hx, yLamp, 0.38, 0.055, 0.012, 0xfff6e2, true);
    parts.headR = stickLamp(model, hx, yLamp, 0.38, 0.055, 0.012, 0xfff6e2, true);
    parts.sigL = stickLamp(model, -hx, yLamp - 0.07, 0.32, 0.018, 0.01, 0xfff8ee, true);
    parts.sigR = stickLamp(model, hx, yLamp - 0.07, 0.32, 0.018, 0.01, 0xfff8ee, true);
    root.add(parts.headL, parts.headR, parts.sigL, parts.sigR);
  }

  parts.rearBar = makeFlushBar(model, 28, yTail + 0.06, false);
  root.add(parts.rearBar);
  parts.plateLamp = stickLamp(model, 0, yTail - 0.08, 0.22, 0.018, 0.008, 0xf7f7ff, false);
  root.add(parts.plateLamp);

  const plateMat = model.plate ? mats.skirnirPlate : mats.plainPlate;
  const plateY = sectionAt(model, 0.9).rocker + 0.14;
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), plateMat);
  frontPlate.position.set(0, plateY, faceZ(model, 0, plateY, true) + 0.004);
  const rearPlateY = sectionAt(model, -0.9).rocker + 0.16;
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.11), plateMat);
  rearPlate.position.set(0, rearPlateY, faceZ(model, 0, rearPlateY, false) - 0.004);
  rearPlate.rotation.y = Math.PI;
  if (model.plate) root.add(frontPlate, rearPlate);

  parts.repL = null;
  parts.repR = null;

  parts.cabin = null;

  body.updateMatrixWorld(true);
  const wheelRay = new THREE.Raycaster();
  const wheelHit = (y, z) => {
    wheelRay.set(new THREE.Vector3(2.6, y, z), new THREE.Vector3(-1, 0, 0));
    const hits = wheelRay.intersectObject(body, false);
    return hits.length ? hits[0].point.x : null;
  };
  for (const z of model.wheelsZ) {
    const R = 0.345;
    const lip = wheelHit(R + 0.22, z);
    const well = wheelHit(R, z);
    const cx = lip != null && well != null
      ? Math.min(lip - 0.03, Math.max(well + 0.08, (well + lip) * 0.5))
      : (lip != null ? lip - 0.08 : 0.72);
    const left = makeWheel(-1, model.wheel, mats);
    const right = makeWheel(1, model.wheel, mats);
    left.position.set(-cx, R, z);
    right.position.set(cx, R, z);
    root.add(left, right);
  }

  parts.mirrorL = null;
  parts.mirrorR = null;

  if (!model.falcon) {
    const win = (zn, side) => {
      const z = zn * half;
      const sec = sectionAt(model, zn);
      const y = sec.belt + (sec.roof - sec.belt) * 0.42;
      const x = bodyX(model, z, y);
      const m = new THREE.Object3D();
      m.position.set(side * x, y, z);
      m.userData.baseY = y;
      root.add(m);
      return m;
    };
    parts.winLF = win(0.2, -1);
    parts.winRF = win(0.2, 1);
    parts.winLR = win(-0.28, -1);
    parts.winRR = win(-0.28, 1);
  }

  const hingeZn = -0.7;
  const hingeY = sectionAt(model, hingeZn).roof * 0.92;
  const hingeZ = hingeZn * half;
  const cap = loftGeometry(model, {
    z0: -1, z1: -0.7, phi0: -1.15, phi1: 1.15, nz: 10, nphi: 12, lift: 0.008, inset: 0.985, arch: false,
  });
  cap.translate(0, -hingeY, -hingeZ);
  const hatch = new THREE.Group();
  hatch.position.set(0, hingeY, hingeZ);
  hatch.add(new THREE.Mesh(cap, paint));
  root.add(hatch);
  parts.lift = hatch;

  const portZ = -0.35;
  const portY = sectionAt(model, portZ / half).belt * 0.72;
  const charge = new THREE.Group();
  charge.position.set(-bodyX(model, portZ, portY), portY, portZ);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.09, 0.12), mats.trim);
  const port = new THREE.Mesh(
    new THREE.CircleGeometry(0.028, 16),
    new THREE.MeshBasicMaterial({ color: 0x9ad7ff, toneMapped: false })
  );
  port.material.userData.owned = true;
  port.rotation.y = -Math.PI / 2;
  port.position.x = -0.01;
  charge.add(flap, port);
  root.add(charge);
  parts.charge = charge;

  parts.handles = [];

  root.userData.parts = parts;
  return root;
}

function fitGlb(source, shape) {
  source.position.set(0, 0, 0);
  source.rotation.set(0, 0, 0);
  source.scale.set(1, 1, 1);
  const drop = [];
  source.traverse((o) => {
    const n = (o.name || "").toLowerCase();
    if (/lod1|crack/.test(n)) drop.push(o);
  });
  for (const o of drop) o.removeFromParent();
  const holder = new THREE.Group();
  holder.add(source);
  const measure = () => {
    holder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(holder);
    return { box, size: box.getSize(new THREE.Vector3()) };
  };
  const worldX = new THREE.Vector3(1, 0, 0);
  const worldY = new THREE.Vector3(0, 1, 0);
  const worldZ = new THREE.Vector3(0, 0, 1);
  let { size } = measure();
  const up = ["x", "y", "z"].sort((a, b) => size[a] - size[b])[0];
  if (up === "x") holder.rotateOnWorldAxis(worldZ, Math.PI / 2);
  else if (up === "z") holder.rotateOnWorldAxis(worldX, -Math.PI / 2);
  ({ size } = measure());
  if (size.x > size.z) holder.rotateOnWorldAxis(worldY, Math.PI / 2);
  holder.updateMatrixWorld(true);
  let front = 0;
  let rear = 0;
  let fn = 0;
  let rn = 0;
  holder.traverse((o) => {
    const n = (o.name || "").toLowerCase();
    if (!n) return;
    const p = new THREE.Vector3();
    o.getWorldPosition(p);
    if (/head|foglight|light_f|indicator/.test(n) && !/rear|back|boot|brake/.test(n)) {
      front += p.z;
      fn++;
    } else if (/rear|tail|boot|back_chrome|breake|brake/.test(n)) {
      rear += p.z;
      rn++;
    }
  });
  if (fn && rn && front / fn < rear / rn) holder.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), Math.PI);
  // The simplified Highland file has no lamp names, and its nose points to -Z.
  if (shape === "highland" && !(fn && rn)) holder.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), Math.PI);
  holder.scale.setScalar(4.55 / measure().size.z);
  holder.position.set(0, 0, 0);
  const fitted = measure().box;
  const center = fitted.getCenter(new THREE.Vector3());
  holder.position.set(-center.x, -fitted.min.y, -center.z);
  holder.updateMatrixWorld(true);
  return holder;
}

function pushSide(parts, leftKey, rightKey, mesh) {
  const p = new THREE.Vector3();
  mesh.getWorldPosition(p);
  const key = p.x < -0.05 ? leftKey : rightKey;
  if (!Array.isArray(parts[key])) parts[key] = [];
  parts[key].push(mesh);
}

function rayBar(root, front) {
  const meshes = [];
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (o.isMesh && o.visible) meshes.push(o);
  });
  const ray = new THREE.Raycaster();
  const count = 28;
  const geo = new THREE.BoxGeometry(0.05, 0.022, 0.008);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mat.userData.owned = true;
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  const y = front ? 0.62 : 0.7;
  let placed = 0;
  for (let i = 0; i < count; i++) {
    const x = -0.78 + (i + 0.5) * (1.56 / count);
    ray.set(new THREE.Vector3(x, y, front ? 5 : -5), new THREE.Vector3(0, 0, front ? -1 : 1));
    const hits = ray.intersectObjects(meshes, false);
    if (!hits.length || Math.abs(hits[0].point.y - y) > 0.15) continue;
    if (front && hits[0].point.z < 1.35) continue;
    if (!front && hits[0].point.z > -1.35) continue;
    dummy.position.copy(hits[0].point);
    dummy.position.z += front ? 0.012 : -0.012;
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    inst.setMatrixAt(placed, dummy.matrix);
    inst.setColorAt(placed, new THREE.Color(0.02, 0.02, 0.02));
    placed++;
  }
  inst.count = Math.max(1, placed);
  inst.userData.count = inst.count;
  inst.instanceMatrix.needsUpdate = true;
  root.add(inst);
  return inst;
}

function prepareGlb(source, shape) {
  const holder = fitGlb(source, shape);
  const parts = { shape };
  holder.traverse((o) => {
    const n = (o.name || "").toLowerCase();
    if (/lod1|(^|_)crack($|_)/.test(n)) o.visible = false;
    if (!o.isMesh) return;
    const mats = [].concat(o.material || []);
    const matName = mats.map((m) => (m && m.name) || "").join(" ").toLowerCase();
    const label = `${n} ${matName}`;
    for (const m of mats) if (m) m.userData.owned = true;
    const glassy = /glass|window|windscreen/.test(label) || mats.some((m) => m && m.transparent && m.opacity < 0.9);
    if (glassy && !/light/.test(label)) {
      for (const m of mats) {
        if (!m) continue;
        m.transparent = true;
        m.opacity = Math.min(m.opacity == null ? 0.45 : m.opacity, 0.55);
        m.color = new THREE.Color(0x071018);
        m.metalness = 0.9;
        m.roughness = 0.05;
        m.envMapIntensity = 1.5;
      }
      return;
    }
    if (/tire|rubber/.test(label) && !/light/.test(label)) return;
    if (/wheel|rim/.test(label) && !/light/.test(label)) return;
    const lamp = /head|light_f|foglight|indicator|turn|rear_light|back_chrome|breake|brake|reverse|revlight|light_bar|tail/.test(label);
    if (lamp) {
      const color = /rear|tail|brake|breake|back_chrome/.test(label) ? 0xff2a2a : /turn|indicator/.test(label) ? 0xffb020 : 0xfff4d2;
      if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
      const small = o.geometry.boundingSphere && o.geometry.boundingSphere.radius < 0.45;
      if (small) {
        for (const m of mats) {
          if (!m || !("emissive" in m)) continue;
          m.emissiveMap = null;
          m.emissive = new THREE.Color(color);
          m.emissiveIntensity = 0;
          m.userData.driven = true;
        }
      }
      if (/fog/.test(label)) pushSide(parts, "fogL", "fogR", o);
      else if (/turn|indicator/.test(label) && /rear|boot|rr|lr/.test(label)) pushSide(parts, "turnRL", "turnRR", o);
      else if (/turn|indicator/.test(label)) pushSide(parts, "turnL", "turnR", o);
      else if (/brake|breake/.test(label)) {
        parts.brake = parts.brake || [];
        parts.brake.push(o);
      } else if (/reverse|revlight/.test(label)) {
        parts.reverse = parts.reverse || [];
        parts.reverse.push(o);
      } else if (/rear|tail|back_chrome/.test(label)) pushSide(parts, "tailL", "tailR", o);
      else pushSide(parts, "headL", "headR", o);
      return;
    }
    const body = /pearl|paint|primary|putih|body_body|palette|chassis/.test(label)
      || (shape === "cyber" && /body/.test(label));
    if (!body) return;
    for (const m of mats) {
      if (!m || !m.color) continue;
      if (shape === "cyber") {
        m.map = null;
        m.color.set(0xd8dce3);
        m.metalness = 1;
        m.roughness = 0.28;
      } else {
        if (shape === "highland") m.map = null;
        m.color.set(shape === "highland" ? 0xd4cfc4 : 0xf4f1ea);
        m.metalness = Math.max(m.metalness || 0, 0.16);
        m.roughness = Math.min(m.roughness == null ? 0.25 : m.roughness, 0.32);
        if ("clearcoat" in m) {
          m.clearcoat = 1;
          m.clearcoatRoughness = 0.08;
        }
      }
      m.envMapIntensity = 1.2;
    }
    if (o.geometry && o.geometry.boundingSphere === null) o.geometry.computeBoundingSphere();
    const radius = o.geometry && o.geometry.boundingSphere ? o.geometry.boundingSphere.radius : 0;
    if (radius > 0.25) o.castShadow = true;
    const box = new THREE.Box3().setFromObject(o);
    const stray = box.getSize(new THREE.Vector3());
    if (box.max.y < 0.2 && stray.x < 0.45 && stray.y < 0.2 && stray.z < 0.45) o.visible = false;
  });
  const root = new THREE.Group();
  root.add(holder);
  const lamps = new THREE.Group();
  root.add(lamps);
  placeShowLamps(holder, lamps, shape, parts);
  root.userData.parts = parts;
  return root;
}

function placeShowLamps(holder, lamps, shape, parts) {
  holder.updateMatrixWorld(true);
  const meshes = [];
  holder.traverse((o) => {
    if (o.isMesh && o.visible) meshes.push(o);
  });
  const box = new THREE.Box3().setFromObject(holder);
  const size = box.getSize(new THREE.Vector3());
  const ray = new THREE.Raycaster();
  function facing(origin, dir, accept) {
    ray.set(origin, dir.clone().normalize());
    const hits = ray.intersectObjects(meshes, false);
    const ok = [];
    for (const h of hits) {
      if (!h.face) continue;
      const n = h.face.normal.clone().transformDirection(h.object.matrixWorld);
      if (accept(h, n)) ok.push(h);
    }
    return ok;
  }
  function front(x, yFrac) {
    const y = box.min.y + size.y * yFrac;
    const nz = shape === "cyber" ? 0.78 : shape === "highland" ? 0.28 : 0.5;
    const ny = shape === "cyber" ? 0.22 : 0.55;
    const hits = facing(new THREE.Vector3(x, y, box.max.z + 1.2), new THREE.Vector3(0, 0, -1), (h, n) => n.z > nz && n.y < ny && h.point.z > box.max.z - size.z * 0.14);
    hits.sort((a, b) => b.point.z - a.point.z);
    return hits[0] || null;
  }
  function rear(x, yFrac) {
    const y = box.min.y + size.y * yFrac;
    const hits = facing(new THREE.Vector3(x, y, box.min.z - 1.2), new THREE.Vector3(0, 0, 1), (h, n) => n.z < -0.45 && h.point.z < box.min.z + size.z * 0.07 && h.point.y > box.min.y + size.y * 0.38);
    hits.sort((a, b) => a.point.z - b.point.z);
    return hits[0] || null;
  }
  function side(sign, zFrac, yFrac) {
    const y = box.min.y + size.y * yFrac;
    const z = box.min.z + size.z * zFrac;
    const x = sign > 0 ? box.max.x + 0.8 : box.min.x - 0.8;
    const hits = facing(new THREE.Vector3(x, y, z), new THREE.Vector3(-sign, 0, 0), (h, n) => n.x * sign > 0.45 && h.point.y > box.min.y + size.y * 0.4);
    hits.sort((a, b) => Math.abs(b.point.x) - Math.abs(a.point.x));
    return hits[0] || null;
  }
  function orient(decal, hit, dir) {
    decal.position.copy(hit.point).add(dir.clone().multiplyScalar(0.025));
    decal.lookAt(decal.position.clone().add(dir));
    lamps.add(decal);
  }
  function pushPart(key, decal) {
    if (!parts[key]) parts[key] = [];
    else if (!Array.isArray(parts[key])) parts[key] = [parts[key]];
    parts[key].push(decal);
  }
  function add(hit, kind, w, h, key) {
    if (!hit) return null;
    const decal = makeDecal(w, h, kind);
    const dir = hit.point.z > 0 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 0, -1);
    orient(decal, hit, dir);
    if (key) pushPart(key, decal);
    return decal;
  }
  const named = (key) => Array.isArray(parts[key]) && parts[key].length > 0;
  const headY = shape === "cyber" ? 0.58 : shape === "highland" ? 0.355 : shape === "s" ? 0.34 : 0.36;
  const barY = shape === "cyber" ? 0.58 : shape === "s" ? 0.4 : 0.42;
  const fogY = shape === "cyber" ? 0.4 : 0.27;
  const headW = shape === "highland" ? 0.16 : 0.32;
  const headX = shape === "cyber" ? 0.1 : shape === "highland" ? 0.13 : 0.2;
  if (!named("headL")) add(front(-size.x * headX, headY), "white", headW, shape === "highland" ? 0.035 : 0.08, "headL");
  if (!named("headR")) add(front(size.x * headX, headY), "white", headW, shape === "highland" ? 0.035 : 0.08, "headR");
  if (!named("fogL")) add(front(-size.x * 0.32, fogY), "white", 0.16, 0.045, "fogL");
  if (!named("fogR")) add(front(size.x * 0.32, fogY), "white", 0.16, 0.045, "fogR");
  if (!named("turnL")) add(front(-size.x * 0.4, headY), "amber", 0.1, 0.045, "turnL");
  if (!named("turnR")) add(front(size.x * 0.4, headY), "amber", 0.1, 0.045, "turnR");
  add(side(-1, 0.62, 0.52), "amber", 0.09, 0.045, "repL");
  add(side(1, 0.62, 0.52), "amber", 0.09, 0.045, "repR");
  const tailY = shape === "cyber" ? 0.72 : shape === "highland" ? 0.64 : shape === "s" ? 0.55 : 0.5;
  if (shape === "highland") {
    const onRear = (x) => {
      const hit = rear(x, tailY);
      if (!hit) return null;
      if (hit.point.z > box.min.z + size.z * 0.06) return null;
      if (Math.abs(hit.point.x) > size.x * 0.46) return null;
      return hit;
    };
    for (const sign of [-1, 1]) {
      let hit = null;
      for (const frac of [0.24, 0.2, 0.28]) {
        hit = onRear(sign * size.x * frac);
        if (hit) break;
      }
      add(hit, "red", 0.07, 0.04, sign < 0 ? "tailL" : "tailR");
    }
  } else if (shape !== "cyber") {
    if (!named("tailL")) add(rear(-size.x * 0.28, tailY), "red", 0.22, 0.06, "tailL");
    if (!named("tailR")) add(rear(size.x * 0.28, tailY), "red", 0.22, 0.06, "tailR");
    if (!named("brake")) add(rear(0, tailY + 0.04), "red", 0.55, 0.035, "brake");
  }
  if (!named("turnRL")) add(rear(-size.x * 0.38, tailY), "amber", 0.08, 0.04, "turnRL");
  if (!named("turnRR")) add(rear(size.x * 0.38, tailY), "amber", 0.08, 0.04, "turnRR");
  if (!named("reverse")) add(rear(0, shape === "cyber" ? 0.42 : tailY - 0.08), "white", 0.14, 0.035, "reverse");
  if (!named("plateLamp")) add(rear(0, 0.34), "white", 0.12, 0.028, "plateLamp");
  const wantFrontBar = shape === "cyber" || shape === "s";
  const wantRearBar = shape === "cyber" || shape === "s";
  if (wantFrontBar || wantRearBar) {
    const count = 18;
    if (wantFrontBar) {
      const span = size.x * (shape === "cyber" ? 0.55 : 0.62);
      const segs = [];
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) / count - 0.5) * span;
        const hit = front(x, barY);
        if (!hit || Math.abs(hit.point.x) > span * 0.52) continue;
        const decal = add(hit, "white", (span / count) * 0.9, 0.03, null);
        if (decal) segs.push(decal);
      }
      parts.frontBar = { userData: { segments: segs, count: segs.length } };
    }
    if (wantRearBar) {
      const span = size.x * (shape === "cyber" ? 0.5 : 0.48);
      const rearSegs = [];
      for (let i = 0; i < count; i++) {
        const x = ((i + 0.5) / count - 0.5) * span;
        const hit = rear(x, tailY);
        if (!hit || hit.point.z > box.min.z + size.z * 0.04 || Math.abs(hit.point.x) > span * 0.52) continue;
        const decal = add(hit, "red", (span / count) * 0.88, 0.028, null);
        if (decal) rearSegs.push(decal);
      }
      parts.rearBar = { userData: { segments: rearSegs, count: rearSegs.length } };
    }
  }
}

function disposeCar(group) {
  group.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    const mats = [].concat(child.material || []);
    for (const m of mats) if (m && m.userData && m.userData.owned) m.dispose();
  });
}

export function createStage(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext("webgl2", { antialias: true, alpha: false })
      || canvas.getContext("webgl", { antialias: true, alpha: false });
  } catch (err) {
    gl = null;
  }
  if (!gl) return null;

  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true, alpha: false });
  } catch (err) {
    return null;
  }
  renderer.setClearColor(0x070708, 1);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.82;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070708);

  let envMap = null;
  try {
    const pmrem = new THREE.PMREMGenerator(renderer);
    envMap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envMap;
    pmrem.dispose();
  } catch (err) {
    envMap = null;
  }

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  const homePos = new THREE.Vector3(2.85, 1.05, 5.35);
  const homeTarget = new THREE.Vector3(0, 0.62, 0.15);
  camera.position.copy(homePos);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(homeTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 3.2;
  controls.maxDistance = 9;
  controls.minPolarAngle = 0.4;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.rotateSpeed = 0.65;
  controls.update();

  scene.add(new THREE.HemisphereLight(0xd5deea, 0x1a1a1c, 0.35));
  const key = new THREE.DirectionalLight(0xfff7ee, 1.45);
  key.position.set(4.2, 7.2, 5.4);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.near = 1;
  key.shadow.camera.far = 22;
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  scene.add(key);
  scene.add(new THREE.DirectionalLight(0xb9c6d8, 0.55).translateX(-5).translateY(3).translateZ(-2));

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(9, 64),
    new THREE.MeshStandardMaterial({ color: 0x0b0b0d, roughness: 0.88, metalness: 0.04, envMapIntensity: 0.4 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  const skirnirPlate = new THREE.MeshPhysicalMaterial({
    map: plateTexture("SKIRNIR"),
    roughness: 0.45,
    metalness: 0.02,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
  });
  skirnirPlate.userData.owned = true;
  skirnirPlate.map.colorSpace = THREE.SRGBColorSpace;
  const plainPlate = new THREE.MeshPhysicalMaterial({
    map: plateTexture(""),
    roughness: 0.45,
    metalness: 0.02,
  });
  plainPlate.userData.owned = true;

  const mats = {
    pearl: new THREE.MeshPhysicalMaterial({
      color: 0xf4f1ea,
      metalness: 0.12,
      roughness: 0.22,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      envMapIntensity: 1.15,
    }),
    steel: new THREE.MeshPhysicalMaterial({
      color: 0xd5d8de,
      metalness: 1,
      roughness: 0.28,
      clearcoat: 0.35,
      clearcoatRoughness: 0.15,
      envMapIntensity: 1.2,
      flatShading: true,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: 0x070a10,
      metalness: 0.92,
      roughness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.7,
      transparent: true,
      opacity: 0.94,
    }),
    blackRoof: new THREE.MeshPhysicalMaterial({
      color: 0x050608,
      metalness: 1,
      roughness: 0.08,
      clearcoat: 1,
      clearcoatRoughness: 0.03,
      envMapIntensity: 1.5,
    }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x121212, roughness: 0.9, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0xcfd2d6, roughness: 0.3, metalness: 0.85 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x1a1b1e, roughness: 0.5, metalness: 0.2 }),
    crossflow: new THREE.MeshStandardMaterial({ map: crossflowTexture(), roughness: 0.45, metalness: 0.35 }),
    spoke: new THREE.MeshStandardMaterial({ map: spokeTexture(), roughness: 0.4, metalness: 0.55 }),
    skirnirPlate,
    plainPlate,
  };
  mats.crossflow.userData.owned = true;
  mats.spoke.userData.owned = true;

  let carGroup = null;
  let currentShape = "";
  let loadToken = 0;
  const color = new THREE.Color();
  const loader = new GLTFLoader();
  loader.setMeshoptDecoder(MeshoptDecoder);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const bloomPass = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.28, 0.32, 1.25);
  bloomPass.enabled = true;
  composer.addPass(bloomPass);
  composer.addPass(new OutputPass());
  let bloomOk = true;

  function resize() {
    const host = canvas.parentElement || canvas;
    const rect = host.getBoundingClientRect();
    const w = Math.max(2, rect.width);
    const h = Math.max(2, rect.height);
    const pr = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(pr);
    composer.setSize(w, h);
    camera.aspect = w / Math.max(2, h);
    camera.updateProjectionMatrix();
  }
  function mount(group, shape) {
    if (carGroup) {
      scene.remove(carGroup);
      disposeCar(carGroup);
    }
    carGroup = group;
    scene.add(carGroup);
    currentShape = shape;
    canvas.dataset.model = shape;
    canvas.dataset.ready = "1";
  }
  function useShape(shape) {
    const token = ++loadToken;
    currentShape = shape;
    canvas.dataset.model = shape;
    if (shape === "juniper" || shape === "y" || shape === "x") {
      canvas.dataset.ready = "1";
      return;
    }
    if (!GLB_URL[shape]) {
      mount(buildCar(shape, mats), shape);
      return;
    }
    canvas.dataset.ready = "0";
    loader.load(GLB_URL[shape], (gltf) => {
      if (token !== loadToken) {
        disposeCar(gltf.scene);
        return;
      }
      mount(prepareGlb(gltf.scene, shape), shape);
    }, undefined, () => {
      if (token !== loadToken) return;
      mount(buildCar(shape, mats), shape);
    });
  }
  function sync(car, show, frame) {
    const shape = (car && car.shape) || "juniper";
    if (shape !== currentShape) useShape(shape);
    if (!carGroup || !carGroup.userData.parts || carGroup.userData.parts.shape !== shape) return;
    const parts = carGroup.userData.parts;
    const idle = show ? 0 : 0.35;
    const band = shape === "highland" ? maxLevel(show, frame, ctrl(car, "ch46")) : 0;
    setGlow(parts.headL, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 0), chLevel(show, frame, ctrl(car, "inner"), 0), band) : idle * 0.7);
    setGlow(parts.headR, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 1), chLevel(show, frame, ctrl(car, "inner"), 1), band) : idle * 0.7);
    setGlow(parts.sigL, show ? chLevel(show, frame, ctrl(car, "signature"), 0) : (shape === "highland" ? 0 : idle * 0.4));
    setGlow(parts.sigR, show ? chLevel(show, frame, ctrl(car, "signature"), 1) : (shape === "highland" ? 0 : idle * 0.4));
    setGlow(parts.fogL, show ? chLevel(show, frame, ctrl(car, "fog"), 0) : 0);
    setGlow(parts.fogR, show ? chLevel(show, frame, ctrl(car, "fog"), 1) : 0);
    setGlow(parts.turnL, show ? chLevel(show, frame, ctrl(car, "turn"), 0) : 0);
    setGlow(parts.turnR, show ? chLevel(show, frame, ctrl(car, "turn"), 1) : 0);
    setGlow(parts.repL, show ? chLevel(show, frame, ctrl(car, "repeater"), 0) : 0);
    setGlow(parts.repR, show ? chLevel(show, frame, ctrl(car, "repeater"), 1) : 0);
    setGlow(parts.tailL, show ? Math.max(chLevel(show, frame, ctrl(car, "tail"), 0), maxLevel(show, frame, ctrl(car, "brake"))) : idle * 0.35);
    setGlow(parts.tailR, show ? Math.max(chLevel(show, frame, ctrl(car, "tail"), 1), maxLevel(show, frame, ctrl(car, "brake"))) : idle * 0.35);
    setGlow(parts.brake, show ? maxLevel(show, frame, ctrl(car, "brake")) : 0);
    setGlow(parts.turnRL, show ? chLevel(show, frame, ctrl(car, "rear-turn"), 0) : 0);
    setGlow(parts.turnRR, show ? chLevel(show, frame, ctrl(car, "rear-turn"), 1) : 0);
    setGlow(parts.plateLamp, show ? maxLevel(show, frame, ctrl(car, "plate")) : idle * 0.2);
    setGlow(parts.reverse, show ? maxLevel(show, frame, ctrl(car, "reverse")) : 0);

    const frontCtrl = ctrl(car, "front-bar");
    paintLampBar(parts.frontBar, () => {
      const count = parts.frontBar.userData.count;
      if (!show) return new Array(count).fill(idle * 0.8);
      const strips = stripBarLevels(car, show, frame, count);
      if (strips.some((v) => v > 0.04)) return strips;
      return barFromChannels(frontCtrl, show, frame, count);
    }, "white");
    paintLampBar(parts.rearBar, () => {
      const count = parts.rearBar.userData.count;
      let levels = barFromChannels(ctrl(car, "rear-bar"), show, frame, count);
      const tail = show ? Math.max(maxLevel(show, frame, ctrl(car, "tail")), maxLevel(show, frame, ctrl(car, "brake"))) : idle * 0.45;
      if (levels.reduce((a, b) => Math.max(a, b), 0) < 0.04) levels = levels.map(() => tail);
      return levels;
    }, "red");
    if (parts.cabin) {
      const rgb = ctrl(car, "rgb-display");
      if (show && rgb) {
        color.setRGB(
          chLevel(show, frame, { channels: [rgb.channels[0]], kind: "rgb" }, 0),
          chLevel(show, frame, { channels: [rgb.channels[1]], kind: "rgb" }, 0),
          chLevel(show, frame, { channels: [rgb.channels[2]], kind: "rgb" }, 0)
        );
      } else color.setRGB(0, 0, 0);
      parts.cabin.material.color.copy(color);
    }
    const dropWin = (mesh, id) => {
      if (!mesh) return;
      mesh.position.y = mesh.userData.baseY - (show ? closurePos(show, frame, id) : 0) * 0.2;
    };
    dropWin(parts.winLF, "win-lf");
    dropWin(parts.winRF, "win-rf");
    dropWin(parts.winLR, "win-lr");
    dropWin(parts.winRR, "win-rr");
    if (parts.mirrorL) parts.mirrorL.rotation.y = (show ? closurePos(show, frame, "mirror-l") : 0) * 1.1;
    if (parts.mirrorR) parts.mirrorR.rotation.y = -(show ? closurePos(show, frame, "mirror-r") : 0) * 1.1;
    if (parts.lift && shape !== "cyber") parts.lift.rotation.x = -(show ? closurePos(show, frame, "lift") : 0) * 1.05;
    if (parts.frunk) parts.frunk.rotation.x = -(show ? closurePos(show, frame, "lift") : 0) * 0.65;
    if (parts.charge) parts.charge.rotation.y = (show ? closurePos(show, frame, "charge") : 0) * 1.3;
    if (parts.falconL) parts.falconL.rotation.z = (show ? closurePos(show, frame, "falcon-l") : 0) * 1.05;
    if (parts.falconR) parts.falconR.rotation.z = -(show ? closurePos(show, frame, "falcon-r") : 0) * 1.05;
    if (parts.doorL) parts.doorL.rotation.y = (show ? closurePos(show, frame, "door-l") : 0) * 0.85;
    if (parts.doorR) parts.doorR.rotation.y = -(show ? closurePos(show, frame, "door-r") : 0) * 0.85;
    if (parts.handles && parts.handles.length) {
      ["handle-lf", "handle-rf", "handle-lr", "handle-rr"].forEach((id, i) => {
        const h = parts.handles[i];
        if (!h) return;
        const p = show ? closurePos(show, frame, id) : 0;
        h.position.x = h.userData.baseX + h.userData.side * p * 0.04;
      });
    }
  }
  function reset() {
    camera.position.copy(homePos);
    controls.target.copy(homeTarget);
    controls.update();
  }
  function render() {
    controls.update();
    if (bloomOk) {
      try {
        composer.render();
        return;
      } catch (err) {
        bloomOk = false;
      }
    }
    renderer.render(scene, camera);
  }
  useShape("juniper");
  resize();
  render();
  return { ok: true, resize, sync, render, reset };
}
