// Schematic preview. Juniper and Highland draw their light bars; other cars use their own lamps.

const RAMP = {
  25: { dir: -1, ms: 500 },
  51: { dir: -1, ms: 1000 },
  76: { dir: -1, ms: 2000 },
  178: { dir: 1, ms: 500 },
  204: { dir: 1, ms: 1000 },
  229: { dir: 1, ms: 2000 },
};

export function apparent(data, frame, ch, nCh, stepMs, kind) {
  if (!data || frame < 0) return 0;
  const n = data.length / nCh;
  const f = Math.max(0, Math.min(n - 1, frame | 0));
  const v = data[f * nCh + ch] || 0;
  if (kind === "level" || kind === "rgb") return v / 255;
  if (kind === "bool") return v >= 128 ? 1 : 0;
  if (v === 0) return 0;
  if (v === 255) return 1;
  const spec = RAMP[v];
  if (!spec) return v / 255;
  let start = f;
  while (start > 0 && data[(start - 1) * nCh + ch] === v) start--;
  const held = (f - start) * stepMs;
  const t = Math.min(1, held / spec.ms);
  let prev = 0;
  if (start > 0) {
    const pv = data[(start - 1) * nCh + ch];
    prev = pv >= 128 ? 1 : 0;
  }
  return spec.dir > 0 ? prev + (1 - prev) * t : prev * (1 - t);
}

function levelOf(show, frame, channels, kind) {
  if (!channels || !channels.length || !show) return 0;
  let m = 0;
  for (const ch of channels) {
    m = Math.max(m, apparent(show.data, frame, ch, show.channels, show.stepMs, kind));
  }
  return m;
}

export function stripBarLevels(car, show, frame, count) {
  const levels = new Array(count).fill(0);
  if (!car || !show || count < 1) return levels;
  const at = (id, index) => side(show, frame, ctrl(car, id), index);
  const peak = (id) => {
    const control = ctrl(car, id);
    if (!control) return 0;
    let m = 0;
    for (let i = 0; i < control.channels.length; i++) m = Math.max(m, at(id, i));
    return m;
  };
  // Model 3, older Y and Highland OR channels 4–6 into one lamp.
  const merged = peak("ch46");
  if (merged > 0.04) {
    levels.fill(merged);
    return levels;
  }
  // Juniper: channel 7 and 8 are the outer strips, 11 and 12 the center bar.
  const left = Math.max(at("ch4-l", 0), at("ch4", 0));
  const right = Math.max(at("ch4-r", 0), at("ch4", 1));
  const mid = Math.max(peak("ch6"), peak("ch5"));
  if (Math.max(left, right, mid) > 0.04) {
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      if (left < 0.04 && right < 0.04) levels[i] = t > 0.18 && t < 0.82 ? mid : 0;
      else if (t < 0.33) levels[i] = left;
      else if (t > 0.67) levels[i] = right;
      else levels[i] = mid;
    }
    return levels;
  }
  const front = ctrl(car, "front-bar");
  if (!front) return levels;
  const n = front.channels.length;
  for (let i = 0; i < count; i++) {
    const a = Math.floor((i * n) / count);
    const b = Math.max(a, Math.ceil(((i + 1) * n) / count) - 1);
    let m = 0;
    for (let k = a; k <= b && k < n; k++) {
      m = Math.max(m, apparent(show.data, frame, front.channels[k], show.channels, show.stepMs, "level"));
    }
    levels[i] = m;
  }
  return levels;
}

function side(show, frame, control, index) {
  if (!control || !show) return 0;
  const ch = control.channels[Math.min(index, control.channels.length - 1)];
  return apparent(show.data, frame, ch, show.channels, show.stepMs, control.kind);
}

function ctrl(car, id) {
  return car.controls.find((c) => c.id === id);
}

function glow(ctx, color, a) {
  ctx.shadowColor = color;
  ctx.shadowBlur = a > 0.04 ? 16 * Math.min(1, a) : 0;
}

function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

export function drawPreview(ctx, w, h, car, show, frame) {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, "#101114");
  g.addColorStop(1, "#070708");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const cx = w * 0.5;
  const top = h * 0.1;
  const carH = h * 0.72;
  const carW = Math.min(w * 0.46, carH * 0.48);
  const x = cx - carW / 2;
  const y = top;

  ctx.save();
  ctx.translate(0, 0);
  drawBody(ctx, car.shape, x, y, carW, carH);
  drawLamps(ctx, car, show, frame, x, y, carW, carH);
  drawClosures(ctx, car, show, frame, x, y, carW, carH);
  ctx.restore();

  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.45)";
  ctx.font = "500 12px Montserrat, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(car.name, cx, h - 16);
}

function drawBody(ctx, shape, x, y, w, h) {
  ctx.fillStyle = "#14161b";
  ctx.strokeStyle = "rgba(255,255,255,0.16)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  if (shape === "cyber") {
    ctx.moveTo(x + w * 0.18, y + h * 0.08);
    ctx.lineTo(x + w * 0.82, y + h * 0.08);
    ctx.lineTo(x + w * 0.96, y + h * 0.22);
    ctx.lineTo(x + w * 0.96, y + h * 0.9);
    ctx.lineTo(x + w * 0.04, y + h * 0.9);
    ctx.lineTo(x + w * 0.04, y + h * 0.22);
  } else {
    const nose = shape === "juniper" || shape === "highland" ? 0.1 : 0.14;
    ctx.moveTo(x + w * 0.2, y + h * nose);
    ctx.quadraticCurveTo(x + w * 0.5, y, x + w * 0.8, y + h * nose);
    ctx.lineTo(x + w * 0.94, y + h * 0.28);
    ctx.lineTo(x + w * 0.94, y + h * 0.78);
    ctx.quadraticCurveTo(x + w * 0.5, y + h, x + w * 0.06, y + h * 0.78);
    ctx.lineTo(x + w * 0.06, y + h * 0.28);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = "#0c0d11";
  ctx.beginPath();
  if (shape === "cyber") {
    ctx.rect(x + w * 0.22, y + h * 0.24, w * 0.56, h * 0.36);
  } else {
    roundRect(ctx, x + w * 0.24, y + h * 0.22, w * 0.52, h * 0.34, 10);
  }
  ctx.fill();

  ctx.fillStyle = "#0a0b0e";
  const wheels = [
    [0.08, 0.24], [0.78, 0.24], [0.08, 0.7], [0.78, 0.7],
  ];
  for (const [wx, wy] of wheels) {
    roundRect(ctx, x + w * wx, y + h * wy, w * 0.14, h * 0.12, 6);
    ctx.fill();
  }
}

function lamp(ctx, x, y, w, h, amount, color) {
  if (amount <= 0.012) return;
  ctx.save();
  glow(ctx, color, amount);
  ctx.globalAlpha = 0.25 + 0.75 * amount;
  ctx.fillStyle = color;
  roundRect(ctx, x, y, w, h, Math.min(w, h) / 2);
  ctx.fill();
  ctx.restore();
}

function barRow(ctx, x, y, w, h, values, color) {
  const n = values.length;
  const gap = Math.max(1, w * 0.004);
  const cw = (w - gap * (n - 1)) / n;
  for (let i = 0; i < n; i++) {
    lamp(ctx, x + i * (cw + gap), y, cw, h, values[i], color);
  }
}

function drawLamps(ctx, car, show, frame, x, y, w, h) {
  const C = (id) => ctrl(car, id);
  const L = (id, kind) => {
    const c = C(id);
    return c ? levelOf(show, frame, c.channels, kind || c.kind) : 0;
  };
  const white = "#fff6e4";
  const amber = "#ffb020";
  const red = "#ff2a2a";

  const outerL = Math.max(side(show, frame, C("outer"), 0), side(show, frame, C("inner"), 0) * 0.8);
  const outerR = Math.max(side(show, frame, C("outer"), 1), side(show, frame, C("inner"), 1) * 0.8);
  const sigL = side(show, frame, C("signature"), 0);
  const sigR = side(show, frame, C("signature"), 1);
  const fogL = side(show, frame, C("fog"), 0);
  const fogR = side(show, frame, C("fog"), 1);
  const turnL = side(show, frame, C("turn"), 0);
  const turnR = side(show, frame, C("turn"), 1);
  const bandL = Math.max(L("ch46"), side(show, frame, C("ch4"), 0), L("ch4-l"), L("ch6"), L("ch5"));
  const bandR = Math.max(L("ch46"), side(show, frame, C("ch4"), 1), L("ch4-r"), L("ch6"));
  const frontBar = C("front-bar");
  const rearBar = C("rear-bar");

  if (show && (frontBar || car.shape === "highland" || car.shape === "juniper" || car.shape === "cyber")) {
    barRow(ctx, x + w * 0.12, y + h * 0.075, w * 0.76, h * 0.028, stripBarLevels(car, show, frame, 24), white);
  } else if (car.shape === "highland" || car.shape === "juniper") {
    lamp(ctx, x + w * 0.14, y + h * 0.08, w * 0.72, h * 0.026, Math.max(bandL, bandR, sigL, sigR), white);
  }

  lamp(ctx, x + w * 0.12, y + h * 0.13, w * 0.22, h * 0.045, outerL, white);
  lamp(ctx, x + w * 0.66, y + h * 0.13, w * 0.22, h * 0.045, outerR, white);
  if (car.shape !== "highland" && car.shape !== "cyber") {
    lamp(ctx, x + w * 0.16, y + h * 0.185, w * 0.16, h * 0.018, sigL || bandL * 0.7, white);
    lamp(ctx, x + w * 0.68, y + h * 0.185, w * 0.16, h * 0.018, sigR || bandR * 0.7, white);
  }
  lamp(ctx, x + w * 0.1, y + h * 0.2, w * 0.08, h * 0.03, turnL, amber);
  lamp(ctx, x + w * 0.82, y + h * 0.2, w * 0.08, h * 0.03, turnR, amber);
  lamp(ctx, x + w * 0.18, y + h * 0.24, w * 0.1, h * 0.02, fogL, "#ffe3a3");
  lamp(ctx, x + w * 0.72, y + h * 0.24, w * 0.1, h * 0.02, fogR, "#ffe3a3");

  const park = Math.max(L("aux"), L("marker"));
  lamp(ctx, x + w * 0.02, y + h * 0.3, w * 0.035, h * 0.05, park, white);
  lamp(ctx, x + w * 0.945, y + h * 0.3, w * 0.035, h * 0.05, park, white);
  lamp(ctx, x + w * 0.0, y + h * 0.46, w * 0.03, h * 0.04, L("repeater"), amber);
  lamp(ctx, x + w * 0.97, y + h * 0.46, w * 0.03, h * 0.04, L("repeater"), amber);

  const tail = L("tail");
  const brake = L("brake");
  const rearTurn = L("rear-turn");
  if (rearBar && show) {
    const vals = rearBar.channels.map((ch) => apparent(show.data, frame, ch, show.channels, show.stepMs, "level"));
    const shown = vals.filter((_, i) => i % 2 === 0);
    barRow(ctx, x + w * 0.14, y + h * 0.9, w * 0.72, h * 0.03, shown, red);
  } else if (car.shape === "juniper" || car.shape === "highland") {
    lamp(ctx, x + w * 0.16, y + h * 0.9, w * 0.68, h * 0.028, Math.max(tail, brake), red);
  } else {
    lamp(ctx, x + w * 0.12, y + h * 0.88, w * 0.24, h * 0.04, Math.max(tail, brake), red);
    lamp(ctx, x + w * 0.64, y + h * 0.88, w * 0.24, h * 0.04, Math.max(tail, brake), red);
  }
  lamp(ctx, x + w * 0.08, y + h * 0.9, w * 0.08, h * 0.03, rearTurn, amber);
  lamp(ctx, x + w * 0.84, y + h * 0.9, w * 0.08, h * 0.03, rearTurn, amber);
  lamp(ctx, x + w * 0.4, y + h * 0.94, w * 0.2, h * 0.02, Math.max(L("reverse"), L("plate")), "#f7f7ff");

  const rgb = C("rgb-display");
  if (rgb && show) {
    const ch = rgb.channels;
    const r = apparent(show.data, frame, ch[0], show.channels, show.stepMs, "rgb");
    const gch = apparent(show.data, frame, ch[1], show.channels, show.stepMs, "rgb");
    const b = apparent(show.data, frame, ch[2], show.channels, show.stepMs, "rgb");
    if (r + gch + b > 0.02) {
      ctx.save();
      ctx.globalAlpha = 0.85;
      ctx.fillStyle = `rgb(${Math.round(r * 255)},${Math.round(gch * 255)},${Math.round(b * 255)})`;
      roundRect(ctx, x + w * 0.38, y + h * 0.34, w * 0.24, h * 0.06, 4);
      ctx.fill();
      ctx.restore();
    }
  }
}

function pos(show, frame, id) {
  const arr = show && show.positions && show.positions[id];
  if (!arr) return 0;
  const f = Math.max(0, Math.min(arr.length - 1, frame | 0));
  return arr[f] / 255;
}

function drawClosures(ctx, car, show, frame, x, y, w, h) {
  if (!show) return;
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(255,255,255,0.55)";
  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.lineWidth = 1.5;
  const mirror = Math.max(pos(show, frame, "mirror-l"), pos(show, frame, "mirror-r"));
  if (mirror > 0.02) {
    ctx.globalAlpha = 0.4 + 0.6 * mirror;
    ctx.beginPath();
    ctx.moveTo(x + w * 0.06, y + h * 0.32);
    ctx.lineTo(x - w * 0.06 * mirror, y + h * 0.3);
    ctx.moveTo(x + w * 0.94, y + h * 0.32);
    ctx.lineTo(x + w + w * 0.06 * mirror, y + h * 0.3);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const hatch = pos(show, frame, "lift");
  if (hatch > 0.02) {
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = "#e31937";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + h * 0.86);
    ctx.lineTo(x + w * 0.5, y + h * 0.86 - h * 0.08 * hatch);
    ctx.lineTo(x + w * 0.7, y + h * 0.86);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
  const charge = pos(show, frame, "charge");
  if (charge > 0.02) {
    ctx.beginPath();
    ctx.fillStyle = `rgba(120, 220, 255, ${0.3 + 0.7 * charge})`;
    ctx.arc(x + w * 0.08, y + h * 0.62, 5 + 3 * charge, 0, Math.PI * 2);
    ctx.fill();
  }
  const door = Math.max(pos(show, frame, "door-l"), pos(show, frame, "door-r"), pos(show, frame, "falcon-l"), pos(show, frame, "falcon-r"));
  if (door > 0.02) {
    ctx.globalAlpha = 0.8;
    ctx.strokeStyle = "#f5f5f7";
    ctx.beginPath();
    ctx.moveTo(x + w * 0.08, y + h * 0.4);
    ctx.lineTo(x - w * 0.12 * door, y + h * 0.36);
    ctx.moveTo(x + w * 0.92, y + h * 0.4);
    ctx.lineTo(x + w + w * 0.12 * door, y + h * 0.36);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }
}

export function drawTimeline(ctx, w, h, env, frame, frames, beats) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#101114";
  ctx.fillRect(0, 0, w, h);
  if (!env || !env.length) return;
  const step = Math.max(1, Math.floor(env.length / w));
  ctx.fillStyle = "rgba(255,255,255,0.28)";
  for (let x = 0; x < w; x++) {
    const i = Math.min(env.length - 1, x * step);
    const v = env[i];
    const bh = Math.max(1, v * (h - 4));
    ctx.fillRect(x, h - bh, 1, bh);
  }
  if (beats && frames > 0) {
    ctx.fillStyle = "rgba(227, 25, 55, 0.85)";
    let last = -10;
    for (let i = 0; i < beats.length; i++) {
      const x = (beats[i] / frames) * w;
      if (x - last < 3) continue;
      last = x;
      ctx.fillRect(x, 0, 1, 5);
    }
  }
  if (frames > 0) {
    const x = (frame / frames) * w;
    ctx.fillStyle = "#e31937";
    ctx.fillRect(x, 0, 2, h);
  }
}
