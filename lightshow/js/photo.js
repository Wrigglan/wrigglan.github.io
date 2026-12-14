// Photo preview for Model Y, Juniper and Model X.
// Coordinates are pixels on the cut-out pictures (skirnir-fram.webp 1600×920,
// skirnir-bak.webp 1600×887). t = 0 on a light bar is the car's left.
// In both photos the car's left side faces the camera, so the car's left
// is the right-hand side of the picture.
import { apparent, stripBarLevels } from "./preview.js";

export function isPhotoShape(shape) {
  return shape === "juniper" || shape === "y" || shape === "x";
}

const FRONT_BAR = [
  [770, 448],
  [690, 460],
  [610, 474],
  [510, 488],
  [410, 496],
  [300, 494],
  [200, 486],
  [115, 478],
  [62, 474],
];

const REAR_BAR = [
  [708, 352],
  [676, 348],
  [620, 336],
  [540, 320],
  [460, 314],
  [380, 306],
  [300, 294],
  [230, 286],
  [165, 278],
];

function ctrl(car, id) {
  return car && car.controls.find((c) => c.id === id);
}

function along(points, t) {
  const n = points.length - 1;
  const x = Math.max(0, Math.min(0.999, t)) * n;
  const i = Math.floor(x);
  const f = x - i;
  const a = points[i];
  const b = points[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function chLevel(show, frame, control, index) {
  if (!show || !control || !control.channels.length) return 0;
  const ch = control.channels[Math.min(index, control.channels.length - 1)];
  return apparent(show.data, frame, ch, show.channels, show.stepMs, control.kind);
}

function sideLevel(show, frame, car, id, index) {
  return chLevel(show, frame, ctrl(car, id), index);
}

function maxLevel(show, frame, control) {
  if (!show || !control) return 0;
  let m = 0;
  for (let i = 0; i < control.channels.length; i++) m = Math.max(m, chLevel(show, frame, control, i));
  return m;
}

function posOf(show, frame, id) {
  const arr = show && show.positions && show.positions[id];
  if (!arr || !arr.length) return 0;
  const f = Math.max(0, Math.min(arr.length - 1, frame | 0));
  return arr[f] / 255;
}

function rgbOf(show, frame, car, id) {
  const control = ctrl(car, id);
  if (!show || !control || control.channels.length < 3) return [0, 0, 0];
  const sample = (index) => chLevel(show, frame, { channels: [control.channels[index]], kind: "rgb" }, 0);
  return [sample(0), sample(1), sample(2)];
}

function frontBarLevels(car, show, frame, count, idle) {
  const levels = stripBarLevels(car, show, frame, count);
  if (!show) {
    levels.fill(idle);
    return levels;
  }
  const auxL = sideLevel(show, frame, car, "aux", 0);
  const auxR = sideLevel(show, frame, car, "aux", 1);
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    levels[i] = Math.max(levels[i], t < 0.5 ? auxL : auxR);
  }
  return levels;
}

function rearBarLevels(car, show, frame, count, idle) {
  const levels = new Array(count).fill(idle);
  if (!show) return levels;
  const bar = ctrl(car, "rear-bar");
  if (bar) {
    const n = bar.channels.length;
    for (let i = 0; i < count; i++) {
      const a = Math.floor((i * n) / count);
      const b = Math.max(a, Math.ceil(((i + 1) * n) / count) - 1);
      let m = 0;
      for (let k = a; k <= b && k < n; k++) {
        m = Math.max(m, apparent(show.data, frame, bar.channels[k], show.channels, show.stepMs, "level"));
      }
      levels[i] = m;
    }
  }
  const tailL = sideLevel(show, frame, car, "tail", 0);
  const tailR = sideLevel(show, frame, car, "tail", 1);
  const brake = maxLevel(show, frame, ctrl(car, "brake"));
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    let v = levels[i];
    if (t < 0.55) v = Math.max(v, tailL);
    if (t > 0.45) v = Math.max(v, tailR);
    v = Math.max(v, brake);
    levels[i] = v;
  }
  return levels;
}

// Where a single xLights channel is drawn. Null means that lamp is on the
// side facing away from the camera in this picture.
export function channelAnchor(view, channel) {
  if (view === "front") return frontAnchor(channel);
  if (view === "rear") return rearAnchor(channel);
  return null;
}

function frontAnchor(channel) {
  const barAt = (t) => {
    const [x, y] = along(FRONT_BAR, t);
    return { x, y };
  };
  if (channel >= 46 && channel <= 105) return barAt((channel - 46) / 59);
  const fixed = {
    0: { x: 690, y: 582 },
    2: { x: 600, y: 598 },
    4: { x: 660, y: 548 },
    6: barAt(0.16),
    7: barAt(0.84),
    8: barAt(0.5),
    9: barAt(0.5),
    10: barAt(0.5),
    11: barAt(0.5),
    12: { x: 718, y: 568 },
    14: { x: 650, y: 600 },
    16: barAt(0.28),
    17: barAt(0.72),
    18: { x: 800, y: 660 },
    20: { x: 990, y: 430 },
    175: { x: 930, y: 270 },
    176: { x: 930, y: 270 },
    177: { x: 930, y: 270 },
    184: { x: 860, y: 250 },
    185: { x: 860, y: 250 },
    186: { x: 860, y: 250 },
    187: { x: 1280, y: 330 },
    188: { x: 1280, y: 330 },
    189: { x: 1280, y: 330 },
    34: { x: 1188, y: 268 },
    36: { x: 1340, y: 330 },
    37: { x: 1510, y: 390 },
  };
  return fixed[channel] || null;
}

function rearAnchor(channel) {
  const barAt = (t) => {
    const [x, y] = along(REAR_BAR, t);
    return { x, y };
  };
  if (channel >= 110 && channel <= 161) return barAt((channel - 110) / 51);
  const fixed = {
    22: barAt(0.06),
    23: barAt(0.94),
    24: barAt(0.5),
    25: barAt(0.18),
    26: barAt(0.78),
    27: { x: 676, y: 372 },
    28: barAt(0.32),
    29: { x: 210, y: 590 },
    34: { x: 1476, y: 250 },
    36: { x: 1290, y: 250 },
    37: { x: 980, y: 230 },
    40: { x: 420, y: 230 },
    45: { x: 790, y: 400 },
    175: { x: 1260, y: 270 },
    176: { x: 1260, y: 270 },
    177: { x: 1260, y: 270 },
    187: { x: 1290, y: 250 },
    188: { x: 1290, y: 250 },
    189: { x: 1290, y: 250 },
    184: { x: 1180, y: 260 },
    185: { x: 1180, y: 260 },
    186: { x: 1180, y: 260 },
    190: { x: 980, y: 230 },
    191: { x: 980, y: 230 },
    192: { x: 980, y: 230 },
  };
  return fixed[channel] || null;
}

function glow(ctx, x, y, rx, ry, rot, rgb, amount) {
  if (amount < 0.04) return;
  const a = Math.max(0, Math.min(1, amount));
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0.02, 0, 0, 1);
  g.addColorStop(0, `rgba(255,255,255, ${0.95 * a})`);
  g.addColorStop(0.18, `rgba(${rgb}, ${0.9 * a})`);
  g.addColorStop(0.45, `rgba(${rgb}, ${0.4 * a})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function strokeSpan(ctx, points, t0, t1, width, rgb, amount) {
  if (amount < 0.04 || t1 <= t0) return;
  const a = Math.max(0, Math.min(1, amount));
  const samples = 10;
  const path = () => {
    ctx.beginPath();
    for (let i = 0; i <= samples; i++) {
      const t = t0 + ((t1 - t0) * i) / samples;
      const [x, y] = along(points, t);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
  };
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  path();
  ctx.strokeStyle = `rgba(${rgb}, ${0.45 * a})`;
  ctx.lineWidth = width * 2.4;
  ctx.shadowColor = `rgb(${rgb})`;
  ctx.shadowBlur = width * 1.7;
  ctx.stroke();
  path();
  ctx.shadowBlur = width * 0.3;
  ctx.strokeStyle = `rgba(255,255,255, ${0.92 * a})`;
  ctx.lineWidth = Math.max(1.5, width * 0.34);
  ctx.stroke();
  ctx.restore();
}

function paintBar(ctx, points, levels, rgb, widthAt) {
  const n = levels.length;
  for (let i = 0; i < n; i++) {
    if (levels[i] < 0.04) continue;
    const t0 = i / n;
    const t1 = (i + 1) / n;
    const t = (t0 + t1) / 2;
    strokeSpan(ctx, points, Math.max(0, t0 - 0.006), Math.min(1, t1 + 0.006), widthAt(t), rgb, levels[i]);
  }
}

function paintClosures(ctx, car, show, frame, view) {
  if (!show) return;
  const mirror = posOf(show, frame, "mirror-l");
  const winF = posOf(show, frame, "win-lf");
  const winR = posOf(show, frame, "win-lr");
  ctx.save();
  ctx.lineCap = "round";
  if (view === "front") {
    if (mirror > 0.02) foldMirror(ctx, 1188, 268, mirror, -0.6);
    if (winF > 0.02) dropWindow(ctx, 1288, 250, 1460, 430, winF);
    if (winR > 0.02) dropWindow(ctx, 1488, 300, 1560, 460, winR);
  } else {
    if (mirror > 0.02) foldMirror(ctx, 1476, 250, mirror, 0.4);
    if (winF > 0.02) dropWindow(ctx, 1220, 175, 1380, 330, winF);
    if (winR > 0.02) dropWindow(ctx, 900, 155, 1120, 310, winR);
    const lift = posOf(show, frame, "lift");
    if (lift > 0.02) openHatch(ctx, lift);
    const charge = posOf(show, frame, "charge");
    if (charge > 0.02) openCharge(ctx, show, frame, car, charge);
  }
  ctx.restore();
}

function foldMirror(ctx, x, y, amount, dir) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(dir * amount);
  ctx.strokeStyle = `rgba(255,255,255, ${0.35 + 0.6 * amount})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(36, -8);
  ctx.stroke();
  ctx.fillStyle = `rgba(230, 240, 255, ${0.35 + 0.5 * amount})`;
  ctx.beginPath();
  ctx.ellipse(40, -10, 16, 10, -0.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function dropWindow(ctx, x0, y0, x1, y1, amount) {
  const y = y0 + (y1 - y0) * amount;
  ctx.strokeStyle = `rgba(180, 220, 255, ${0.35 + 0.55 * amount})`;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(x0, y);
  ctx.lineTo(x1, y + (y1 - y0) * 0.05);
  ctx.stroke();
}

function openHatch(ctx, amount) {
  ctx.save();
  ctx.translate(420, 210);
  ctx.rotate(-0.55 * amount);
  ctx.strokeStyle = `rgba(255,255,255, ${0.4 + 0.5 * amount})`;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-280, 20);
  ctx.quadraticCurveTo(0, -10, 300, 50);
  ctx.stroke();
  ctx.restore();
}

function openCharge(ctx, show, frame, car, amount) {
  const control = ctrl(car, "charge");
  const byte = control && show.data ? show.data[frame * show.channels + control.channels[0]] || 0 : 0;
  let rgb = "80, 210, 255";
  if (byte === 127) {
    const hue = (frame * 24) % 360;
    rgb = hsl(hue);
  }
  glow(ctx, 790, 400, 28 + 18 * amount, 18 + 10 * amount, -0.4, rgb, 0.45 + 0.55 * amount);
  ctx.save();
  ctx.translate(790, 400);
  ctx.rotate(-0.9 * amount);
  ctx.strokeStyle = `rgba(255,255,255, ${0.7 * amount})`;
  ctx.lineWidth = 3;
  ctx.strokeRect(8, -16, 26, 32);
  ctx.restore();
}

function hsl(h) {
  const s = 0.85;
  const l = 0.55;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => {
    const k = (n + h / 30) % 12;
    return l - a * Math.max(Math.min(k - 3, 9 - k, 1), -1);
  };
  return `${Math.round(f(0) * 255)}, ${Math.round(f(8) * 255)}, ${Math.round(f(4) * 255)}`;
}

function paintRgb(ctx, x, y, rx, ry, rot, rgb) {
  const amount = Math.max(rgb[0], rgb[1], rgb[2]);
  if (amount < 0.04) return;
  glow(ctx, x, y, rx, ry, rot, `${Math.round(rgb[0] * 255)}, ${Math.round(rgb[1] * 255)}, ${Math.round(rgb[2] * 255)}`, amount * 0.85);
}

export function drawPhoto(ctx, car, show, frame, view) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  const idle = show ? 0 : 0.62;
  if (view === "rear") drawRear(ctx, car, show, frame, idle);
  else drawFront(ctx, car, show, frame, idle);
  paintClosures(ctx, car, show, frame, view === "rear" ? "rear" : "front");
}

function drawFront(ctx, car, show, frame, idle) {
  const count = 60;
  const levels = frontBarLevels(car, show, frame, count, idle);
  paintBar(ctx, FRONT_BAR, levels, "255, 248, 220", () => 11);

  const sigL = show ? sideLevel(show, frame, car, "signature", 0) : idle * 0.35;
  strokeSpan(ctx, [[575, 552], [660, 544], [735, 536]], 0, 1, 6, "255, 250, 235", sigL);

  glow(ctx, 690, 582, 96, 24, -0.18, "255, 244, 210", show ? sideLevel(show, frame, car, "outer", 0) : idle);
  glow(ctx, 600, 598, 58, 16, -0.12, "255, 244, 210", show ? sideLevel(show, frame, car, "inner", 0) : idle * 0.75);

  const fog = show ? sideLevel(show, frame, car, "fog", 0) : 0;
  glow(ctx, 650, 600, 64, 12, -0.14, "255, 186, 80", fog);
  const turn = show ? sideLevel(show, frame, car, "turn", 0) : 0;
  glow(ctx, 718, 568, 32, 13, -0.35, "255, 120, 0", turn);

  const rep = show ? sideLevel(show, frame, car, "repeater", 0) : 0;
  glow(ctx, 990, 430, 18, 12, -0.5, "255, 120, 0", rep);
  const marker = show ? sideLevel(show, frame, car, "marker", 0) : 0;
  glow(ctx, 800, 660, 16, 11, -0.2, "255, 220, 140", marker);

  paintRgb(ctx, 930, 270, 80, 40, -0.25, show ? rgbOf(show, frame, car, "rgb-display") : [0, 0, 0]);
  paintRgb(ctx, 860, 250, 54, 26, -0.2, show ? rgbOf(show, frame, car, "rgb-fc") : [0, 0, 0]);
  paintRgb(ctx, 1280, 330, 56, 30, -0.15, show ? rgbOf(show, frame, car, "rgb-fl") : [0, 0, 0]);
}

function drawRear(ctx, car, show, frame, idle) {
  const count = 52;
  const levels = rearBarLevels(car, show, frame, count, idle);
  paintBar(ctx, REAR_BAR, levels, "255, 36, 42", (t) => 14 + (1 - t) * 16);

  const turnL = show ? sideLevel(show, frame, car, "rear-turn", 0) : 0;
  const turnR = show ? sideLevel(show, frame, car, "rear-turn", 1) : 0;
  const [tlx, tly] = along(REAR_BAR, 0.04);
  const [trx, try_] = along(REAR_BAR, 0.96);
  glow(ctx, tlx, tly + 6, 42, 16, -0.15, "255, 150, 20", turnL);
  glow(ctx, trx, try_, 22, 10, 0.1, "255, 150, 20", turnR);

  const fog = show ? sideLevel(show, frame, car, "rear-fog", 0) : 0;
  const [fx, fy] = along(REAR_BAR, 0.32);
  glow(ctx, fx, fy + 4, 48, 16, -0.08, "255, 40, 40", fog);

  const reverse = show ? maxLevel(show, frame, ctrl(car, "reverse")) : 0;
  glow(ctx, 676, 372, 40, 14, -0.12, "230, 240, 255", reverse);
  glow(ctx, 230, 304, 22, 9, 0.08, "230, 240, 255", reverse);

  const plate = show ? maxLevel(show, frame, ctrl(car, "plate")) : 0;
  strokeSpan(ctx, [[140, 582], [220, 590], [310, 600]], 0, 1, 9, "255, 250, 230", plate);

  paintRgb(ctx, 1260, 270, 50, 28, 0.05, show ? rgbOf(show, frame, car, "rgb-display") : [0, 0, 0]);
  paintRgb(ctx, 1290, 250, 46, 26, 0.1, show ? rgbOf(show, frame, car, "rgb-fl") : [0, 0, 0]);
  paintRgb(ctx, 1180, 260, 40, 22, 0.05, show ? rgbOf(show, frame, car, "rgb-fc") : [0, 0, 0]);
  paintRgb(ctx, 980, 230, 55, 28, -0.05, show ? rgbOf(show, frame, car, "rgb-rl") : [0, 0, 0]);
}

export function viewLevel(car, show, frame, view) {
  if (!show) return 0;
  let m = 0;
  for (let ch = 0; ch < 200; ch++) {
    const anchor = channelAnchor(view, ch);
    if (!anchor) continue;
    const byte = show.data[frame * show.channels + ch] || 0;
    if (byte > 0) m = Math.max(m, 1);
  }
  for (const id of ["mirror-l", "win-lf", "win-lr", "lift", "charge"]) {
    if (view === "front" && (id === "lift" || id === "charge")) continue;
    m = Math.max(m, posOf(show, frame, id));
  }
  return m;
}
