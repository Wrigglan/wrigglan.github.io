// Smooth studio preview. Bodies are lofted shells (Cybertruck is flat panels).
// Three.js and RoomEnvironment are vendored (MIT).
import * as THREE from "three";
import { OrbitControls } from "./vendor/three/OrbitControls.js";
import { RoomEnvironment } from "./vendor/three/RoomEnvironment.js";
import { apparent } from "./preview.js";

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
    len: 4.62,
    stations: [
      [-1, 0.34, 0.52, 0.58, 0.28],
      [-0.9, 0.3, 0.9, 1.16, 0.78],
      [-0.68, 0.28, 0.98, 1.46, 0.94],
      [-0.28, 0.28, 1.02, 1.54, 0.97],
      [0.08, 0.28, 1.0, 1.5, 0.97],
      [0.32, 0.28, 0.9, 1.22, 0.95],
      [0.52, 0.28, 0.72, 0.82, 0.92],
      [0.72, 0.3, 0.58, 0.62, 0.9],
      [0.9, 0.32, 0.5, 0.52, 0.84],
      [1, 0.34, 0.48, 0.5, 0.8],
    ],
    wheelsZ: [-1.46, 1.5], arch: 0.43, round: 2.15,
    blackRoof: true, lightBar: true, wheel: "crossflow", plate: "SKIRNIR",
  },
  y: {
    len: 4.58,
    stations: [
      [-1, 0.34, 0.55, 0.62, 0.3],
      [-0.88, 0.3, 0.92, 1.18, 0.8],
      [-0.6, 0.28, 1.0, 1.5, 0.95],
      [-0.15, 0.28, 1.02, 1.56, 0.97],
      [0.22, 0.28, 0.94, 1.28, 0.96],
      [0.5, 0.28, 0.78, 0.9, 0.92],
      [0.78, 0.3, 0.6, 0.66, 0.8],
      [1, 0.36, 0.48, 0.5, 0.4],
    ],
    wheelsZ: [-1.44, 1.48], arch: 0.42, round: 2.2,
    lightBar: false, wheel: "spoke",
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
    len: 5.02,
    stations: [
      [-1, 0.34, 0.58, 0.66, 0.3],
      [-0.86, 0.3, 0.98, 1.28, 0.82],
      [-0.55, 0.28, 1.08, 1.6, 0.98],
      [-0.1, 0.28, 1.1, 1.66, 1.0],
      [0.25, 0.28, 1.0, 1.4, 0.98],
      [0.52, 0.28, 0.82, 0.96, 0.94],
      [0.8, 0.3, 0.58, 0.64, 0.8],
      [1, 0.34, 0.46, 0.48, 0.36],
    ],
    wheelsZ: [-1.58, 1.55], arch: 0.42, round: 2.2,
    falcon: true, wheel: "spoke",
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
    if (d < radius && Math.abs(x) > 0.25) {
      const t = 1 - d / radius;
      s *= 1 - 0.55 * t * t;
    }
  }
  return Math.max(0.62, s);
}

function loftGeometry(model, opts = {}) {
  const nz = opts.nz || (model.sharp ? 28 : 72);
  const nphi = opts.nphi || (model.sharp ? 16 : 40);
  const z0 = opts.z0 ?? -1;
  const z1 = opts.z1 ?? 1;
  const phi0 = opts.phi0 ?? 0;
  const phi1 = opts.phi1 ?? Math.PI * 2;
  const half = model.len / 2;
  const wheels = (model.wheelsZ || []).map((z) => ({ z, y: 0.34 }));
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
function setGlow(mesh, level) {
  if (!mesh) return;
  mesh.material.emissiveIntensity = Math.max(0, level) * 3.4;
  if (mesh.userData.halo) mesh.userData.halo.material.opacity = Math.max(0, Math.min(0.65, level * 0.55));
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

function buildCar(shape, mats) {
  const model = MODELS[shape] || MODELS.juniper;
  const root = new THREE.Group();
  const body = new THREE.Mesh(loftGeometry(model), shape === "cyber" ? mats.steel : mats.pearl);
  body.castShadow = true;
  body.receiveShadow = true;
  root.add(body);

  const glassGeo = loftGeometry(model, { z0: -0.72, z1: 0.42, phi0: -1.15, phi1: 1.15, nz: 28, nphi: 16, lift: 0.012, inset: 0.985, arch: false });
  const glass = new THREE.Mesh(glassGeo, mats.glass);
  root.add(glass);

  if (model.blackRoof || model.falcon) {
    const roofGeo = loftGeometry(model, { z0: -0.62, z1: 0.22, phi0: -0.42, phi1: 0.42, nz: 16, nphi: 8, lift: 0.02, inset: 0.97, arch: false });
    if (model.falcon) {
      roofGeo.translate(0, 0, 0);
      const left = new THREE.Group();
      const right = new THREE.Group();
      const panelL = new THREE.Mesh(roofGeo, mats.blackRoof);
      const panelR = new THREE.Mesh(roofGeo.clone(), mats.blackRoof);
      left.add(panelL);
      right.add(panelR);
      left.position.set(0, 1.55, -0.15);
      right.position.set(0, 1.55, -0.15);
      panelL.position.y = -1.55;
      panelL.position.z = 0.15;
      panelR.position.y = -1.55;
      panelR.position.z = 0.15;
      root.add(left, right);
      root.userData.falconL = left;
      root.userData.falconR = right;
    } else {
      root.add(new THREE.Mesh(roofGeo, mats.blackRoof));
    }
  }

  const nose = model.len / 2;
  const tail = -model.len / 2;
  const parts = { shape };
  const yLamp = shape === "cyber" ? 0.62 : shape === "juniper" || shape === "y" || shape === "x" ? 0.58 : 0.52;

  if (model.lightBar || model.band) {
    const span = shape === "cyber" ? 1.72 : 1.62;
    parts.frontBar = makeBar(36, Math.min(span, 1.42), model.band ? 0.02 : 0.026, 0.56, nose - 0.08, 0.04);
    root.add(parts.frontBar);
  }
  if (!model.lightBar) {
    parts.headL = lampMesh(0.42, 0.07, 0.03, 0xfff6e2);
    parts.headR = lampMesh(0.42, 0.07, 0.03, 0xfff6e2);
    parts.headL.position.set(-0.48, yLamp + 0.06, nose - 0.04);
    parts.headR.position.set(0.48, yLamp + 0.06, nose - 0.04);
    root.add(parts.headL, parts.headR);
    parts.sigL = lampMesh(0.36, 0.02, 0.02, 0xfff8ee);
    parts.sigR = lampMesh(0.36, 0.02, 0.02, 0xfff8ee);
    parts.sigL.position.set(-0.48, yLamp - 0.06, nose - 0.02);
    parts.sigR.position.set(0.48, yLamp - 0.06, nose - 0.02);
    if (shape !== "highland") root.add(parts.sigL, parts.sigR);
  } else {
    parts.headL = lampMesh(0.16, 0.05, 0.02, 0xfff6e2);
    parts.headR = lampMesh(0.16, 0.05, 0.02, 0xfff6e2);
    parts.headL.position.set(-0.78, yLamp - 0.02, nose - 0.04);
    parts.headR.position.set(0.78, yLamp - 0.02, nose - 0.04);
    root.add(parts.headL, parts.headR);
  }

  parts.fogL = lampMesh(0.14, 0.05, 0.02, 0xffe6b0);
  parts.fogR = lampMesh(0.14, 0.05, 0.02, 0xffe6b0);
  parts.fogL.position.set(-0.55, 0.36, nose - 0.08);
  parts.fogR.position.set(0.55, 0.36, nose - 0.08);
  root.add(parts.fogL, parts.fogR);
  parts.turnL = lampMesh(0.07, 0.045, 0.02, 0xffb020);
  parts.turnR = lampMesh(0.07, 0.045, 0.02, 0xffb020);
  parts.turnL.position.set(-0.82, yLamp, nose - 0.1);
  parts.turnR.position.set(0.82, yLamp, nose - 0.1);
  root.add(parts.turnL, parts.turnR);

  parts.rearBar = makeBar(28, shape === "cyber" ? 1.5 : 1.35, 0.03, 0.7, tail + 0.1, 0.02);
  parts.rearBar.userData.tint = "red";
  root.add(parts.rearBar);
  parts.tailL = lampMesh(0.34, 0.045, 0.02, 0xff2a2a);
  parts.tailR = lampMesh(0.34, 0.045, 0.02, 0xff2a2a);
  parts.tailL.position.set(-0.42, 0.7, tail + 0.02);
  parts.tailR.position.set(0.42, 0.7, tail + 0.02);
  parts.tailL.rotation.y = Math.PI;
  parts.tailR.rotation.y = Math.PI;
  if (!model.lightBar && shape !== "highland" && shape !== "juniper") root.add(parts.tailL, parts.tailR);
  parts.brake = lampMesh(1.1, 0.03, 0.02, 0xff1a1a);
  parts.brake.position.set(0, 0.9, tail + 0.02);
  parts.brake.rotation.y = Math.PI;
  root.add(parts.brake);
  parts.turnRL = lampMesh(0.08, 0.04, 0.02, 0xffb020);
  parts.turnRR = lampMesh(0.08, 0.04, 0.02, 0xffb020);
  parts.turnRL.position.set(-0.72, 0.62, tail + 0.02);
  parts.turnRR.position.set(0.72, 0.62, tail + 0.02);
  parts.turnRL.rotation.y = Math.PI;
  parts.turnRR.rotation.y = Math.PI;
  root.add(parts.turnRL, parts.turnRR);
  parts.plateLamp = lampMesh(0.28, 0.025, 0.015, 0xf7f7ff);
  parts.plateLamp.position.set(0, 0.62, tail + 0.03);
  parts.plateLamp.rotation.y = Math.PI;
  root.add(parts.plateLamp);
  parts.reverse = lampMesh(0.18, 0.04, 0.015, 0xf4f6ff);
  parts.reverse.position.set(0, 0.32, tail + 0.02);
  parts.reverse.rotation.y = Math.PI;
  root.add(parts.reverse);

  const plateMat = model.plate ? mats.skirnirPlate : mats.plainPlate;
  const frontPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), plateMat);
  frontPlate.position.set(0, 0.42, nose - 0.08);
  const rearPlate = new THREE.Mesh(new THREE.PlaneGeometry(0.52, 0.112), plateMat);
  rearPlate.position.set(0, 0.58, tail + 0.02);
  rearPlate.rotation.y = Math.PI;
  root.add(frontPlate, rearPlate);

  const rep = (side) => {
    const m = lampMesh(0.035, 0.07, 0.1, 0xffb020);
    m.rotation.y = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    m.position.set(side * 0.98, 0.85, 0.15);
    return m;
  };
  parts.repL = rep(-1);
  parts.repR = rep(1);
  root.add(parts.repL, parts.repR);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(0.55, 0.05, 0.28),
    new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
  );
  cabin.material.userData.owned = true;
  cabin.position.set(0, 1.05, 0.2);
  root.add(cabin);
  parts.cabin = cabin;

  const wx = (model.stainless ? 0.86 : 0.8);
  for (const z of model.wheelsZ) {
    const left = makeWheel(-1, model.wheel, mats);
    const right = makeWheel(1, model.wheel, mats);
    left.position.set(-wx, left.userData.radius, z);
    right.position.set(wx, right.userData.radius, z);
    root.add(left, right);
  }

  const mirror = (side) => {
    const p = new THREE.Group();
    p.position.set(side * 0.9, 1.02, nose * 0.28);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.08), mats.trim);
    head.position.x = side * 0.1;
    p.add(head);
    root.add(p);
    return p;
  };
  parts.mirrorL = mirror(-1);
  parts.mirrorR = mirror(1);

  const sideGlass = (side, z, h) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.32), mats.glass);
    m.position.set(side * 0.9, h, z);
    m.rotation.y = side > 0 ? Math.PI / 2 : -Math.PI / 2;
    m.userData.baseY = h;
    root.add(m);
    return m;
  };
  if (!model.falcon) {
    parts.winLF = sideGlass(-1, 0.35, 1.05);
    parts.winRF = sideGlass(1, 0.35, 1.05);
    parts.winLR = sideGlass(-1, -0.55, 1.08);
    parts.winRR = sideGlass(1, -0.55, 1.08);
  } else {
    parts.falconL = root.userData.falconL;
    parts.falconR = root.userData.falconR;
  }

  const hatch = new THREE.Group();
  hatch.position.set(0, 1.15, tail + 0.2);
  const lid = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.42, 0.03), shape === "cyber" ? mats.steel : mats.pearl);
  lid.position.set(0, -0.18, -0.02);
  hatch.add(lid);
  root.add(hatch);
  parts.lift = hatch;
  if (shape === "cyber") {
    const frunk = new THREE.Group();
    frunk.position.set(0, 0.7, nose * 0.45);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.04, 1.15), mats.steel);
    hood.position.set(0, 0, 0.4);
    frunk.add(hood);
    root.add(frunk);
    parts.frunk = frunk;
  }

  const charge = new THREE.Group();
  charge.position.set(-0.9, 0.75, -0.7);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.015, 0.1, 0.14), mats.trim);
  const port = new THREE.Mesh(new THREE.CircleGeometry(0.03, 16), new THREE.MeshBasicMaterial({ color: 0x9ad7ff, toneMapped: false }));
  port.material.userData.owned = true;
  port.rotation.y = -Math.PI / 2;
  charge.add(flap, port);
  root.add(charge);
  parts.charge = charge;

  parts.handles = [];
  const handleZs = [0.55, -0.45];
  for (const z of handleZs) {
    for (const side of [-1, 1]) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.012, 0.025, 0.1), mats.trim);
      h.position.set(side * 0.93, 0.92, z);
      h.userData.baseX = h.position.x;
      h.userData.side = side;
      root.add(h);
      if (model.handles) parts.handles.push(h);
    }
  }
  if (model.handles) {
    while (parts.handles.length < 4) parts.handles.push(parts.handles[0]);
  }

  if (shape === "x") {
    const door = (side) => {
      const p = new THREE.Group();
      p.position.set(side * 0.95, 0.7, 0.4);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.4, 0.75), mats.pearl);
      p.add(panel);
      root.add(p);
      return p;
    };
    parts.doorL = door(-1);
    parts.doorR = door(1);
    parts.falconL = root.userData.falconL;
    parts.falconR = root.userData.falconR;
  }

  root.userData.parts = parts;
  return root;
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
  renderer.toneMappingExposure = 1.05;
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
  const key = new THREE.DirectionalLight(0xfff7ee, 2.6);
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
  const color = new THREE.Color();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(2, rect.width);
    const h = Math.max(2, rect.height);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }
  function useShape(shape) {
    if (carGroup) {
      scene.remove(carGroup);
      disposeCar(carGroup);
    }
    carGroup = buildCar(shape, mats);
    scene.add(carGroup);
    currentShape = shape;
  }
  function sync(car, show, frame) {
    const shape = (car && car.shape) || "juniper";
    if (shape !== currentShape) useShape(shape);
    const parts = carGroup.userData.parts;
    const idle = show ? 0 : 0.35;
    setGlow(parts.headL, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 0), chLevel(show, frame, ctrl(car, "inner"), 0)) : idle * 0.7);
    setGlow(parts.headR, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 1), chLevel(show, frame, ctrl(car, "inner"), 1)) : idle * 0.7);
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
    const band = Math.max(
      maxLevel(show, frame, ctrl(car, "ch46")),
      chLevel(show, frame, ctrl(car, "ch4-l"), 0),
      chLevel(show, frame, ctrl(car, "ch4-r"), 0),
      chLevel(show, frame, ctrl(car, "ch6"), 0),
      maxLevel(show, frame, ctrl(car, "ch4"))
    );
    if (parts.frontBar) {
      const count = parts.frontBar.userData.count;
      let levels = barFromChannels(frontCtrl, show, frame, count);
      if (levels.reduce((a, b) => Math.max(a, b), 0) < 0.04) {
        const l = show ? Math.max(chLevel(show, frame, ctrl(car, "ch4-l"), 0), chLevel(show, frame, ctrl(car, "ch4"), 0), band) : idle;
        const r = show ? Math.max(chLevel(show, frame, ctrl(car, "ch4-r"), 0), chLevel(show, frame, ctrl(car, "ch4"), 1), band) : idle;
        const c = show ? Math.max(chLevel(show, frame, ctrl(car, "ch6"), 0), maxLevel(show, frame, ctrl(car, "ch46")), band) : idle;
        levels = levels.map((_, i) => (i / (count - 1) < 0.3 ? l : i / (count - 1) > 0.7 ? r : c));
      }
      paintBar(parts.frontBar, levels, "white");
    }
    if (parts.rearBar) {
      const count = parts.rearBar.userData.count;
      let levels = barFromChannels(ctrl(car, "rear-bar"), show, frame, count);
      const tail = show ? Math.max(maxLevel(show, frame, ctrl(car, "tail")), maxLevel(show, frame, ctrl(car, "brake"))) : idle * 0.45;
      if (levels.reduce((a, b) => Math.max(a, b), 0) < 0.04) levels = levels.map(() => tail);
      paintBar(parts.rearBar, levels, "red");
    }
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
    renderer.render(scene, camera);
  }
  useShape("juniper");
  resize();
  render();
  return { ok: true, resize, sync, render, reset };
}
