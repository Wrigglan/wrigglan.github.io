// Photo preview for Model Y, Juniper and Model X. The picture is Skirnir
// (1280×720). Glows are drawn in that pixel space, over the real lamps.
import { apparent, stripBarLevels } from "./preview.js";

export function isPhotoShape(shape) {
  return shape === "juniper" || shape === "y" || shape === "x";
}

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
function sideLevel(show, frame, car, id, index) {
  return chLevel(show, frame, ctrl(car, id), index);
}

// Light-bar slit, measured on skirnir.jpg (1280×720).
// The photo is a front-left view: the right side of the picture is the
// car's left (driver side, the near lamp). Points run from the far tip
// (car's right) to the near tip (car's left).
const BAR = [
  [545, 418],
  [580, 425],
  [620, 429],
  [680, 426],
  [740, 422],
  [800, 412],
  [840, 405],
];

function along(points, t) {
  const n = points.length - 1;
  const x = Math.max(0, Math.min(0.999, t)) * n;
  const i = Math.floor(x);
  const f = x - i;
  const a = points[i];
  const b = points[i + 1];
  return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
}

function glow(ctx, x, y, rx, ry, rot, rgb, amount) {
  if (amount < 0.04) return;
  const a = Math.max(0, Math.min(1, amount));
  ctx.save();
  ctx.translate(x, y);
  if (rot) ctx.rotate(rot);
  ctx.scale(rx, ry);
  const g = ctx.createRadialGradient(0, 0, 0.04, 0, 0, 1);
  g.addColorStop(0, `rgba(${rgb}, ${0.98 * a})`);
  g.addColorStop(0.14, `rgba(${rgb}, ${0.86 * a})`);
  g.addColorStop(0.4, `rgba(${rgb}, ${0.42 * a})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, 1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function headLevel(show, frame, car, index, idle) {
  if (!show) return idle;
  return Math.max(
    sideLevel(show, frame, car, "outer", index),
    sideLevel(show, frame, car, "inner", index),
    sideLevel(show, frame, car, "aux", index) * 0.7,
    maxLevel(show, frame, ctrl(car, "aux")) * 0.35
  );
}

export function drawPhoto(ctx, car, show, frame) {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  const idle = show ? 0 : 0.72;
  const count = 28;
  const levels = stripBarLevels(car, show, frame, count);
  if (!show) levels.fill(0.85);
  // stripBarLevels t=0 is the car's left. The polyline starts at the far
  // (car's right) tip, so the photo walks the line backwards.
  for (let i = 0; i < count; i++) {
    const [x, y] = along(BAR, 1 - i / (count - 1));
    glow(ctx, x, y, 16, 5, -0.12, "255, 248, 220", levels[i]);
  }
  const sigL = show ? sideLevel(show, frame, car, "signature", 0) : 0;
  const sigR = show ? sideLevel(show, frame, car, "signature", 1) : 0;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const [x, y] = along(BAR, 1 - t);
    glow(ctx, x, y, 14, 4, -0.12, "255, 250, 230", t < 0.5 ? sigL : sigR);
  }

  // Lower bumper housings, under the light bar. Index 0 is the car's left,
  // the large near lamp on the right of this picture.
  const near = headLevel(show, frame, car, 0, idle);
  const far = headLevel(show, frame, car, 1, idle * 0.7);
  glow(ctx, 808, 471, 46, 12, -0.08, "255, 244, 210", near);
  glow(ctx, 590, 452, 22, 8, -0.02, "255, 244, 210", far);

  const fogN = show ? sideLevel(show, frame, car, "fog", 0) : 0;
  const fogF = show ? sideLevel(show, frame, car, "fog", 1) : 0;
  glow(ctx, 800, 484, 28, 8, -0.06, "255, 214, 140", fogN);
  glow(ctx, 600, 458, 16, 6, 0, "255, 214, 140", fogF);

  const turnN = show ? sideLevel(show, frame, car, "turn", 0) : 0;
  const turnF = show ? sideLevel(show, frame, car, "turn", 1) : 0;
  glow(ctx, 820, 466, 14, 8, -0.15, "255, 140, 20", turnN);
  glow(ctx, 548, 436, 12, 6, 0.1, "255, 140, 20", turnF);

  // Only the near repeater, the camera on the front fender, is in the photo.
  const repL = show ? sideLevel(show, frame, car, "repeater", 0) : 0;
  glow(ctx, 966, 388, 11, 8, -0.5, "255, 160, 40", repL);

  const rgb = ctrl(car, "rgb-display");
  if (show && rgb && rgb.channels.length >= 3) {
    const r = chLevel(show, frame, { channels: [rgb.channels[0]], kind: "rgb" }, 0);
    const g = chLevel(show, frame, { channels: [rgb.channels[1]], kind: "rgb" }, 0);
    const b = chLevel(show, frame, { channels: [rgb.channels[2]], kind: "rgb" }, 0);
    const a = Math.max(r, g, b);
    if (a > 0.04) glow(ctx, 860, 325, 46, 22, -0.2, `${Math.round(r * 255)}, ${Math.round(g * 255)}, ${Math.round(b * 255)}`, a * 0.7);
  }
}

const REAR = [
  { id: "tail", label: "Bakljus", color: "#ff3b3b" },
  { id: "brake", label: "Broms", color: "#ff2a2a" },
  { id: "rear-turn", label: "Blink bak", color: "#ffb020" },
  { id: "reverse", label: "Back", color: "#f2f4ff" },
  { id: "rear-fog", label: "Dim bak", color: "#ff4d4d" },
  { id: "plate", label: "Skylt", color: "#fff4dd" },
  { id: "rear-bar", label: "List bak", color: "#ff2a2a", bar: true },
];

let legendKey = "";

export function syncLegend(list, car, show, frame) {
  const items = REAR.filter((item) => ctrl(car, item.id)).map((item) => ({
    ...item,
    level: item.bar ? maxLevel(show, frame, ctrl(car, item.id)) : Math.max(
      maxLevel(show, frame, ctrl(car, item.id)),
      sideLevel(show, frame, car, item.id, 0),
      sideLevel(show, frame, car, item.id, 1)
    ),
  }));
  const key = items.map((item) => item.id).join(",");
  if (key !== legendKey) {
    legendKey = key;
    list.replaceChildren();
    for (const item of items) {
      const li = document.createElement("li");
      const dot = document.createElement("i");
      const name = document.createElement("span");
      name.textContent = item.label;
      li.append(dot, name);
      list.appendChild(li);
    }
  }
  const rows = list.children;
  for (let i = 0; i < items.length; i++) {
    const dot = rows[i].querySelector("i");
    const a = items[i].level;
    dot.style.background = items[i].color;
    dot.style.boxShadow = a > 0.04 ? `0 0 ${8 + 16 * a}px ${items[i].color}` : "none";
    dot.style.opacity = String(0.35 + 0.65 * a);
    rows[i].style.opacity = String(0.55 + 0.45 * Math.min(1, a));
  }
}
