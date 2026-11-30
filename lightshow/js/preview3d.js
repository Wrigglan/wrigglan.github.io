// Low-poly 3D preview. Procedural bodies, no network, Three.js (MIT) vendored locally.
import * as THREE from "three";
import { OrbitControls } from "./vendor/three/OrbitControls.js";
import { apparent } from "./preview.js";

const PEARL = 0xf4f1ea;
const INK = 0x141418;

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

function makeBody(top, bottom, width, bevel) {
  const shape = new THREE.Shape();
  shape.moveTo(top[0][0], bottom);
  for (const [x, y] of top) shape.lineTo(x, y);
  shape.lineTo(top[top.length - 1][0], bottom);
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel * 0.85,
    bevelSegments: 2,
    curveSegments: 1,
  });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

function lampMesh(w, h, d, color) {
  const mat = new THREE.MeshStandardMaterial({
    color: 0x1a1a1c,
    emissive: new THREE.Color(color),
    emissiveIntensity: 0,
    roughness: 0.4,
    metalness: 0.05,
  });
  mat.userData.owned = true;
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(w * 2.1, h * 2.4),
    new THREE.MeshBasicMaterial({
      color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      toneMapped: false,
    })
  );
  halo.material.userData.owned = true;
  halo.position.z = d * 0.55;
  mesh.add(halo);
  mesh.userData.halo = halo;
  return mesh;
}

function setGlow(mesh, level) {
  if (!mesh) return;
  mesh.material.emissiveIntensity = Math.max(0, level) * 3.1;
  if (mesh.userData.halo) mesh.userData.halo.material.opacity = Math.max(0, Math.min(0.7, level * 0.5));
}

function makeBar(count, span, thickness, depth, y, z) {
  const geo = new THREE.BoxGeometry((span / count) * 0.78, thickness, depth);
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  mat.userData.owned = true;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const x = -span / 2 + (i + 0.5) * (span / count);
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
    mesh.setColorAt(i, new THREE.Color(0.015, 0.015, 0.015));
  }
  mesh.userData.count = count;
  mesh.userData.tint = "white";
  return mesh;
}

function paintBar(mesh, levels, tint) {
  if (!mesh) return;
  const color = new THREE.Color();
  for (let i = 0; i < mesh.userData.count; i++) {
    const v = Math.max(0, Math.min(1, levels[i] || 0));
    if (tint === "red") color.setRGB(v, v * 0.07, v * 0.04);
    else if (tint === "amber") color.setRGB(v, v * 0.55, v * 0.08);
    else color.setRGB(v * 1.05, v * 0.98, v * 0.82);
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

const SPECS = {
  model3: {
    top: [[-2.05, 0.5], [-1.95, 0.86], [-1.25, 1.08], [-0.2, 1.16], [0.55, 1.08], [1.15, 0.74], [1.75, 0.58], [2.08, 0.42]],
    bottom: 0.3, width: 1.78, bevel: 0.05, wheelR: 0.34, wheelZ: 1.38,
    glass: { wind: [0, 0.92, 0.72, 1.35, 0.62, -0.62], roof: [0, 1.14, -0.15, 1.15, 0.85], rear: [0, 0.9, -1.35, 1.15, 0.48, 0.55] },
    nose: 2.02, tail: -1.98, lampY: 0.58,
  },
  highland: {
    top: [[-2.02, 0.5], [-1.92, 0.9], [-1.15, 1.12], [-0.1, 1.18], [0.7, 1.02], [1.35, 0.72], [1.85, 0.58], [2.02, 0.4]],
    bottom: 0.3, width: 1.8, bevel: 0.04, wheelR: 0.34, wheelZ: 1.36,
    glass: { wind: [0, 0.96, 0.85, 1.4, 0.58, -0.5], roof: [0, 1.16, -0.05, 1.2, 0.78], rear: [0, 0.92, -1.28, 1.2, 0.42, 0.42] },
    nose: 1.98, tail: -1.95, lampY: 0.62, band: true,
  },
  y: {
    top: [[-2.12, 0.58], [-2.0, 1.08], [-1.2, 1.48], [-0.15, 1.56], [0.55, 1.4], [1.05, 0.95], [1.6, 0.72], [2.08, 0.5]],
    bottom: 0.36, width: 1.86, bevel: 0.05, wheelR: 0.36, wheelZ: 1.4,
    glass: { wind: [0, 1.12, 0.62, 1.4, 0.72, -0.58], roof: [0, 1.5, -0.2, 1.25, 0.95], rear: [0, 1.12, -1.45, 1.2, 0.62, 0.62] },
    nose: 2.02, tail: -2.02, lampY: 0.7,
  },
  juniper: {
    top: [[-2.12, 0.56], [-2.02, 1.02], [-1.25, 1.46], [-0.2, 1.54], [0.4, 1.42], [0.95, 0.98], [1.55, 0.7], [2.1, 0.5]],
    bottom: 0.34, width: 1.88, bevel: 0.055, wheelR: 0.36, wheelZ: 1.42,
    glass: { wind: [0, 1.16, 0.95, 1.45, 0.62, -0.5], roof: [0, 1.52, -0.1, 1.2, 0.85], rear: [0, 1.18, -1.35, 1.2, 0.5, 0.48] },
    nose: 2.06, tail: -2.04, lampY: 0.62, lightBar: true,
  },
  s: {
    top: [[-2.35, 0.48], [-2.2, 0.92], [-1.4, 1.08], [-0.2, 1.12], [0.85, 0.95], [1.55, 0.66], [2.15, 0.5], [2.32, 0.38]],
    bottom: 0.28, width: 1.86, bevel: 0.05, wheelR: 0.34, wheelZ: 1.55,
    glass: { wind: [0, 0.9, 0.95, 1.45, 0.55, -0.7], roof: [0, 1.08, 0.05, 1.45, 0.7], rear: [0, 0.82, -1.55, 1.25, 0.4, 0.72] },
    nose: 2.25, tail: -2.22, lampY: 0.55,
  },
  x: {
    top: [[-2.32, 0.58], [-2.15, 1.15], [-1.35, 1.58], [-0.2, 1.66], [0.55, 1.5], [1.15, 1.05], [1.75, 0.75], [2.22, 0.52]],
    bottom: 0.36, width: 1.96, bevel: 0.045, wheelR: 0.37, wheelZ: 1.52,
    glass: { wind: [0, 1.2, 0.85, 1.5, 0.7, -0.48], roof: [0, 1.6, -0.15, 1.4, 1.05], rear: [0, 1.15, -1.5, 1.3, 0.55, 0.5] },
    nose: 2.15, tail: -2.2, lampY: 0.72, falcon: true,
  },
  cyber: {
    top: [[-2.7, 0.55], [-2.55, 1.2], [-1.15, 1.2], [-0.15, 1.62], [0.85, 0.95], [2.45, 0.78], [2.62, 0.48]],
    bottom: 0.4, width: 2.02, bevel: 0.012, wheelR: 0.4, wheelZ: 1.7,
    glass: { wind: [0, 1.15, 0.55, 1.7, 0.85, -0.42], roof: [0, 1.55, -0.55, 0.9, 0.7], rear: [0, 1.05, -1.7, 1.5, 0.35, 0.15] },
    nose: 2.55, tail: -2.6, lampY: 0.72, lightBar: true, angular: true,
  },
};

function buildCar(shape, mats) {
  const spec = SPECS[shape] || SPECS.y;
  const root = new THREE.Group();
  const body = new THREE.Mesh(makeBody(spec.top, spec.bottom, spec.width, spec.bevel), mats.pearl);
  body.castShadow = false;
  root.add(body);

  const glassMat = mats.glass;
  const g = spec.glass;
  const wind = new THREE.Mesh(new THREE.PlaneGeometry(g.wind[3], g.wind[4]), glassMat);
  wind.position.set(g.wind[0], g.wind[1], g.wind[2]);
  wind.rotation.x = g.wind[5];
  root.add(wind);
  const roof = new THREE.Mesh(new THREE.PlaneGeometry(g.roof[3], g.roof[4]), glassMat);
  roof.position.set(g.roof[0], g.roof[1], g.roof[2]);
  roof.rotation.x = -Math.PI / 2;
  if (!spec.falcon) root.add(roof);
  const rearG = new THREE.Mesh(new THREE.PlaneGeometry(g.rear[3], g.rear[4]), glassMat);
  rearG.position.set(g.rear[0], g.rear[1], g.rear[2]);
  rearG.rotation.x = g.rear[5];
  root.add(rearG);

  const skirt = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.92, 0.08, (spec.nose - spec.tail) * 0.72), mats.black);
  skirt.position.set(0, spec.bottom + 0.02, 0);
  root.add(skirt);

  const parts = { shape, spec };
  const addWheel = (x, z) => {
    const g = new THREE.Group();
    const tire = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelR, spec.wheelR, 0.22, 18), mats.rubber);
    tire.rotation.z = Math.PI / 2;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(spec.wheelR * 0.58, spec.wheelR * 0.58, 0.23, 12), mats.metal);
    cap.rotation.z = Math.PI / 2;
    g.add(tire, cap);
    g.position.set(x, spec.wheelR, z);
    root.add(g);
  };
  const wx = spec.width * 0.5 - 0.02;
  addWheel(-wx, spec.wheelZ);
  addWheel(wx, spec.wheelZ);
  addWheel(-wx, -spec.wheelZ);
  addWheel(wx, -spec.wheelZ);

  const yL = spec.lampY;
  const zF = spec.nose + 0.02;
  parts.headL = lampMesh(0.32, 0.1, 0.04, 0xfff4dc);
  parts.headR = lampMesh(0.32, 0.1, 0.04, 0xfff4dc);
  parts.headL.position.set(-0.55, yL, zF);
  parts.headR.position.set(0.55, yL, zF);
  if (!spec.lightBar) {
    root.add(parts.headL, parts.headR);
    parts.sigL = lampMesh(0.28, 0.025, 0.03, 0xfff6e8);
    parts.sigR = lampMesh(0.28, 0.025, 0.03, 0xfff6e8);
    parts.sigL.position.set(-0.55, yL - 0.1, zF);
    parts.sigR.position.set(0.55, yL - 0.1, zF);
    if (shape !== "highland") root.add(parts.sigL, parts.sigR);
  } else {
    parts.headL.scale.set(0.55, 0.7, 1);
    parts.headR.scale.set(0.55, 0.7, 1);
    parts.headL.position.x = -0.78;
    parts.headR.position.x = 0.78;
    root.add(parts.headL, parts.headR);
  }

  parts.fogL = lampMesh(0.16, 0.07, 0.03, 0xffe7b0);
  parts.fogR = lampMesh(0.16, 0.07, 0.03, 0xffe7b0);
  parts.fogL.position.set(-0.62, yL - 0.28, zF);
  parts.fogR.position.set(0.62, yL - 0.28, zF);
  root.add(parts.fogL, parts.fogR);

  parts.turnL = lampMesh(0.1, 0.06, 0.03, 0xffb020);
  parts.turnR = lampMesh(0.1, 0.06, 0.03, 0xffb020);
  parts.turnL.position.set(-0.82, yL - 0.02, zF);
  parts.turnR.position.set(0.82, yL - 0.02, zF);
  root.add(parts.turnL, parts.turnR);

  const repL = lampMesh(0.04, 0.08, 0.12, 0xffb020);
  const repR = lampMesh(0.04, 0.08, 0.12, 0xffb020);
  repL.rotation.y = Math.PI / 2;
  repR.rotation.y = -Math.PI / 2;
  repL.position.set(-spec.width / 2 - 0.01, yL, 0.2);
  repR.position.set(spec.width / 2 + 0.01, yL, 0.2);
  root.add(repL, repR);
  parts.repL = repL;
  parts.repR = repR;

  if (spec.lightBar || spec.band) {
    const span = spec.width * 0.86;
    parts.frontBar = makeBar(28, span, spec.lightBar ? 0.035 : 0.028, 0.025, spec.band ? yL - 0.12 : yL + 0.02, zF + 0.03);
    root.add(parts.frontBar);
    parts.frontHalo = new THREE.Mesh(
      new THREE.PlaneGeometry(span, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xfff6e4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })
    );
    parts.frontHalo.material.userData.owned = true;
    parts.frontHalo.position.set(0, parts.frontBar.position.y || (spec.band ? yL - 0.12 : yL + 0.02), zF + 0.04);
    root.add(parts.frontHalo);
  }

  const zB = spec.tail - 0.02;
  if (spec.lightBar || shape === "highland" || shape === "juniper") {
    parts.rearBar = makeBar(24, spec.width * 0.78, 0.04, 0.025, 0.72, zB);
    parts.rearBar.userData.tint = "red";
    root.add(parts.rearBar);
  }
  parts.tailL = lampMesh(0.38, 0.08, 0.03, 0xff2a2a);
  parts.tailR = lampMesh(0.38, 0.08, 0.03, 0xff2a2a);
  parts.tailL.position.set(-0.48, 0.7, zB);
  parts.tailR.position.set(0.48, 0.7, zB);
  parts.tailL.rotation.y = Math.PI;
  parts.tailR.rotation.y = Math.PI;
  if (!(spec.lightBar || shape === "highland" || shape === "juniper")) root.add(parts.tailL, parts.tailR);
  parts.brake = lampMesh(spec.width * 0.5, 0.045, 0.03, 0xff1c1c);
  parts.brake.position.set(0, 0.84, zB);
  parts.brake.rotation.y = Math.PI;
  root.add(parts.brake);
  parts.turnRL = lampMesh(0.1, 0.06, 0.03, 0xffb020);
  parts.turnRR = lampMesh(0.1, 0.06, 0.03, 0xffb020);
  parts.turnRL.position.set(-0.78, 0.62, zB);
  parts.turnRR.position.set(0.78, 0.62, zB);
  parts.turnRL.rotation.y = Math.PI;
  parts.turnRR.rotation.y = Math.PI;
  root.add(parts.turnRL, parts.turnRR);
  parts.plateLamp = lampMesh(0.22, 0.03, 0.02, 0xf4f7ff);
  parts.plateLamp.position.set(0, 0.5, zB);
  parts.plateLamp.rotation.y = Math.PI;
  root.add(parts.plateLamp);
  const plate = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.1, 0.012), mats.plate);
  plate.position.set(0, 0.42, zB - 0.01);
  root.add(plate);
  parts.reverse = lampMesh(0.2, 0.05, 0.02, 0xf7f7ff);
  parts.reverse.position.set(0, 0.32, zB);
  parts.reverse.rotation.y = Math.PI;
  root.add(parts.reverse);

  const cabin = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.08, 0.35),
    new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false })
  );
  cabin.material.userData.owned = true;
  cabin.position.set(0, 0.95, 0.35);
  root.add(cabin);
  parts.cabin = cabin;

  const mirrorPivot = (side) => {
    const p = new THREE.Group();
    p.position.set(side * (spec.width / 2 - 0.02), yL + 0.28, spec.nose * 0.35);
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.08, 0.08), mats.black);
    m.position.set(side * 0.1, 0, 0);
    p.add(m);
    root.add(p);
    return p;
  };
  parts.mirrorL = mirrorPivot(-1);
  parts.mirrorR = mirrorPivot(1);

  const win = (w, h, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), glassMat);
    mesh.position.set(x, y, z);
    mesh.userData.baseY = y;
    root.add(mesh);
    return mesh;
  };
  if (!spec.falcon) {
    parts.winLF = win(0.46, 0.32, -spec.width / 2 - 0.05, 1.02, 0.35);
    parts.winRF = win(0.46, 0.32, spec.width / 2 + 0.05, 1.02, 0.35);
    parts.winLR = win(0.42, 0.3, -spec.width / 2 - 0.05, 1.05, -0.55);
    parts.winRR = win(0.42, 0.3, spec.width / 2 + 0.05, 1.05, -0.55);
    parts.winLF.rotation.y = Math.PI / 2;
    parts.winRF.rotation.y = -Math.PI / 2;
    parts.winLR.rotation.y = Math.PI / 2;
    parts.winRR.rotation.y = -Math.PI / 2;
  }

  if (spec.falcon) {
    const mk = (side) => {
      const pivot = new THREE.Group();
      pivot.position.set(0, 1.58, -0.1);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 1.35), glassMat);
      panel.position.set(side * 0.42, -0.12, 0);
      panel.rotation.z = side * 0.35;
      pivot.add(panel);
      const skin = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 1.2), mats.pearl);
      skin.position.set(side * 0.55, -0.22, 0);
      skin.rotation.z = side * 0.55;
      pivot.add(skin);
      root.add(pivot);
      return pivot;
    };
    parts.falconL = mk(-1);
    parts.falconR = mk(1);
  }

  const hatchPivot = new THREE.Group();
  hatchPivot.position.set(0, 1.15, spec.tail + 0.15);
  const hatch = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.72, 0.5, 0.04), mats.pearl);
  hatch.position.set(0, -0.22, -0.08);
  hatchPivot.add(hatch);
  root.add(hatchPivot);
  parts.lift = hatchPivot;

  if (shape === "cyber") {
    const hoodPivot = new THREE.Group();
    hoodPivot.position.set(0, 0.85, 0.9);
    const hood = new THREE.Mesh(new THREE.BoxGeometry(spec.width * 0.9, 0.06, 1.3), mats.pearl);
    hood.position.set(0, 0, 0.55);
    hoodPivot.add(hood);
    root.add(hoodPivot);
    parts.frunk = hoodPivot;
  }

  const chargePivot = new THREE.Group();
  chargePivot.position.set(-spec.width / 2 + 0.02, 0.72, -0.85);
  const flap = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.12, 0.16), mats.pearl);
  flap.position.set(-0.01, 0, 0);
  const port = new THREE.Mesh(
    new THREE.CircleGeometry(0.035, 16),
    new THREE.MeshBasicMaterial({ color: 0x9ad7ff, toneMapped: false })
  );
  port.material.userData.owned = true;
  port.position.set(0.01, 0, 0);
  port.rotation.y = -Math.PI / 2;
  chargePivot.add(flap, port);
  root.add(chargePivot);
  parts.charge = chargePivot;
  parts.port = port;

  if (shape === "x") {
    const door = (side) => {
      const p = new THREE.Group();
      p.position.set(side * (spec.width / 2), 0.7, 0.35);
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.7), mats.pearl);
      panel.position.set(side * 0.02, 0, 0);
      p.add(panel);
      root.add(p);
      return p;
    };
    parts.doorL = door(-1);
    parts.doorR = door(1);
  }

  parts.handles = [];
  if (shape === "s") {
    const spots = [[-1, 0.55], [1, 0.55], [-1, -0.45], [1, -0.45]];
    for (const [side, z] of spots) {
      const h = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.03, 0.12), mats.metal);
      h.position.set(side * (spec.width / 2 + 0.01), 0.78, z);
      h.userData.baseX = h.position.x;
      h.userData.side = side;
      root.add(h);
      parts.handles.push(h);
    }
  }

  root.userData.parts = parts;
  return root;
}

function disposeCar(group) {
  group.traverse((child) => {
    if (child.geometry) child.geometry.dispose();
    const mats = Array.isArray(child.material) ? child.material : [child.material];
    for (const m of mats) if (m && m.userData && m.userData.owned) m.dispose();
  });
}

export function createStage(canvas) {
  let gl = null;
  try {
    gl = canvas.getContext("webgl2", { antialias: true, alpha: false, powerPreference: "default" })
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
  renderer.toneMappingExposure = 1.12;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x070708);
  scene.fog = new THREE.Fog(0x070708, 12, 22);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 40);
  const homePos = new THREE.Vector3(2.7, 1.15, 5.1);
  const homeTarget = new THREE.Vector3(0, 0.55, 0.35);
  camera.position.copy(homePos);

  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(homeTarget);
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.enablePan = false;
  controls.minDistance = 3.1;
  controls.maxDistance = 8.5;
  controls.minPolarAngle = 0.45;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.rotateSpeed = 0.7;
  controls.update();

  scene.add(new THREE.HemisphereLight(0x9eb0c8, 0x0c0c0e, 0.7));
  const key = new THREE.DirectionalLight(0xfff6ee, 2.4);
  key.position.set(4.5, 6.5, 5);
  scene.add(key);
  const fill = new THREE.DirectionalLight(0xb7c4d6, 0.45);
  fill.position.set(-4, 2.5, -2);
  scene.add(fill);

  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(7, 48),
    new THREE.MeshStandardMaterial({ color: 0x101114, roughness: 0.92, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.7, 32),
    new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.4 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.012;
  scene.add(shadow);

  const mats = {
    pearl: new THREE.MeshStandardMaterial({ color: PEARL, roughness: 0.32, metalness: 0.16 }),
    black: new THREE.MeshStandardMaterial({ color: INK, roughness: 0.6, metalness: 0.15 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x0b1016, roughness: 0.06, metalness: 0.55, transparent: true, opacity: 0.78 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.85, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.35, metalness: 0.7 }),
    plate: new THREE.MeshStandardMaterial({ color: 0xe8e8ea, roughness: 0.45, metalness: 0.05 }),
  };

  let carGroup = null;
  let currentShape = "";
  const color = new THREE.Color();

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(2, rect.width);
    const h = Math.max(2, rect.height);
    const pr = Math.min(window.devicePixelRatio || 1, 1.6);
    renderer.setPixelRatio(pr);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  function useShape(shape) {
    if (carGroup) {
      scene.remove(carGroup);
      disposeCar(carGroup);
      carGroup = null;
    }
    carGroup = buildCar(shape, mats);
    scene.add(carGroup);
    currentShape = shape;
  }

  function sync(car, show, frame) {
    const shape = (car && car.shape) || "juniper";
    if (shape !== currentShape) useShape(shape);
    const parts = carGroup.userData.parts;
    const idle = show ? 0 : 0.28;

    setGlow(parts.headL, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 0), chLevel(show, frame, ctrl(car, "inner"), 0)) : idle);
    setGlow(parts.headR, show ? Math.max(chLevel(show, frame, ctrl(car, "outer"), 1), chLevel(show, frame, ctrl(car, "inner"), 1)) : idle);
    setGlow(parts.sigL, show ? chLevel(show, frame, ctrl(car, "signature"), 0) : (shape === "highland" ? 0 : idle * 0.6));
    setGlow(parts.sigR, show ? chLevel(show, frame, ctrl(car, "signature"), 1) : (shape === "highland" ? 0 : idle * 0.6));
    setGlow(parts.fogL, show ? chLevel(show, frame, ctrl(car, "fog"), 0) : 0);
    setGlow(parts.fogR, show ? chLevel(show, frame, ctrl(car, "fog"), 1) : 0);
    setGlow(parts.turnL, show ? chLevel(show, frame, ctrl(car, "turn"), 0) : 0);
    setGlow(parts.turnR, show ? chLevel(show, frame, ctrl(car, "turn"), 1) : 0);
    setGlow(parts.repL, show ? chLevel(show, frame, ctrl(car, "repeater"), 0) : 0);
    setGlow(parts.repR, show ? chLevel(show, frame, ctrl(car, "repeater"), 1) : 0);
    setGlow(parts.tailL, show ? Math.max(chLevel(show, frame, ctrl(car, "tail"), 0), maxLevel(show, frame, ctrl(car, "brake")) * 0.85) : idle * 0.45);
    setGlow(parts.tailR, show ? Math.max(chLevel(show, frame, ctrl(car, "tail"), 1), maxLevel(show, frame, ctrl(car, "brake")) * 0.85) : idle * 0.45);
    setGlow(parts.brake, show ? maxLevel(show, frame, ctrl(car, "brake")) : 0);
    setGlow(parts.turnRL, show ? chLevel(show, frame, ctrl(car, "rear-turn"), 0) : 0);
    setGlow(parts.turnRR, show ? chLevel(show, frame, ctrl(car, "rear-turn"), 1) : 0);
    setGlow(parts.plateLamp, show ? maxLevel(show, frame, ctrl(car, "plate")) : 0);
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
      const peak = levels.reduce((a, b) => Math.max(a, b), 0);
      if (peak < 0.04) {
        const l = show ? Math.max(chLevel(show, frame, ctrl(car, "ch4-l"), 0), chLevel(show, frame, ctrl(car, "ch4"), 0), band) : idle;
        const r = show ? Math.max(chLevel(show, frame, ctrl(car, "ch4-r"), 0), chLevel(show, frame, ctrl(car, "ch4"), 1), band) : idle;
        const c = show ? Math.max(chLevel(show, frame, ctrl(car, "ch6"), 0), maxLevel(show, frame, ctrl(car, "ch46")), band * 0.9) : idle;
        levels = levels.map((_, i) => {
          const t = i / (count - 1);
          if (t < 0.28) return l;
          if (t > 0.72) return r;
          return c;
        });
      }
      paintBar(parts.frontBar, levels, "white");
      if (parts.frontHalo) parts.frontHalo.material.opacity = (levels.reduce((a, b) => a + b, 0) / count) * 0.45;
    }
    if (parts.rearBar) {
      const count = parts.rearBar.userData.count;
      let levels = barFromChannels(ctrl(car, "rear-bar"), show, frame, count);
      const peak = levels.reduce((a, b) => Math.max(a, b), 0);
      const tail = show ? Math.max(maxLevel(show, frame, ctrl(car, "tail")), maxLevel(show, frame, ctrl(car, "brake"))) : idle * 0.5;
      if (peak < 0.04) levels = levels.map(() => tail);
      paintBar(parts.rearBar, levels, "red");
    }

    if (parts.cabin) {
      const rgb = ctrl(car, "rgb-display");
      if (show && rgb) {
        const r = chLevel(show, frame, { channels: [rgb.channels[0]], kind: "rgb" }, 0);
        const g = chLevel(show, frame, { channels: [rgb.channels[1]], kind: "rgb" }, 0);
        const b = chLevel(show, frame, { channels: [rgb.channels[2]], kind: "rgb" }, 0);
        color.setRGB(r, g, b);
      } else color.setRGB(0, 0, 0);
      parts.cabin.material.color.copy(color);
    }

    const drop = (mesh, pos) => {
      if (!mesh) return;
      mesh.position.y = mesh.userData.baseY - pos * 0.22;
    };
    drop(parts.winLF, show ? closurePos(show, frame, "win-lf") : 0);
    drop(parts.winRF, show ? closurePos(show, frame, "win-rf") : 0);
    drop(parts.winLR, show ? closurePos(show, frame, "win-lr") : 0);
    drop(parts.winRR, show ? closurePos(show, frame, "win-rr") : 0);

    if (parts.mirrorL) parts.mirrorL.rotation.y = (show ? closurePos(show, frame, "mirror-l") : 0) * 1.15;
    if (parts.mirrorR) parts.mirrorR.rotation.y = -(show ? closurePos(show, frame, "mirror-r") : 0) * 1.15;
    if (parts.lift && shape !== "cyber") parts.lift.rotation.x = -(show ? closurePos(show, frame, "lift") : 0) * 1.15;
    if (parts.frunk) parts.frunk.rotation.x = -(show ? closurePos(show, frame, "lift") : 0) * 0.7;
    if (parts.charge) parts.charge.rotation.y = (show ? closurePos(show, frame, "charge") : 0) * 1.4;
    if (parts.falconL) parts.falconL.rotation.z = (show ? closurePos(show, frame, "falcon-l") : 0) * 1.15;
    if (parts.falconR) parts.falconR.rotation.z = -(show ? closurePos(show, frame, "falcon-r") : 0) * 1.15;
    if (parts.doorL) parts.doorL.rotation.y = (show ? closurePos(show, frame, "door-l") : 0) * 0.9;
    if (parts.doorR) parts.doorR.rotation.y = -(show ? closurePos(show, frame, "door-r") : 0) * 0.9;
    if (parts.handles) {
      const ids = ["handle-lf", "handle-rf", "handle-lr", "handle-rr"];
      parts.handles.forEach((h, i) => {
        const p = show ? closurePos(show, frame, ids[i]) : 0;
        h.position.x = h.userData.baseX + h.userData.side * p * 0.05;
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
