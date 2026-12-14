// Top-down formation. Each sprite is the cut-out photo, front or rear,
// and the glow is drawPhoto of that car's own show data.

import { drawPhoto } from "./photo.js";

const hits = [];
let glowFront = null;
let glowRear = null;

function scratch(which) {
  if (which === "rear") {
    if (!glowRear) {
      glowRear = document.createElement("canvas");
      glowRear.width = 1600;
      glowRear.height = 887;
    }
    return glowRear;
  }
  if (!glowFront) {
    glowFront = document.createElement("canvas");
    glowFront.width = 1600;
    glowFront.height = 920;
  }
  return glowFront;
}

export function hitCar(x, y) {
  for (let i = hits.length - 1; i >= 0; i--) {
    const hit = hits[i];
    if (x >= hit.x && y >= hit.y && x <= hit.x + hit.w && y <= hit.y + hit.h) return hit.index;
  }
  return -1;
}

export function drawFleet(ctx, w, h, images, fleet, model, frame) {
  hits.length = 0;
  ctx.clearRect(0, 0, w, h);
  const sky = ctx.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, "#12141a");
  sky.addColorStop(1, "#070708");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = "rgba(255,255,255,0.08)";
  ctx.lineWidth = 1;
  for (let i = 1; i < 4; i++) {
    const y = h * (0.18 + i * 0.16);
    ctx.beginPath();
    ctx.moveTo(w * 0.08, y);
    ctx.lineTo(w * 0.92, y);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(255,255,255,0.55)";
  ctx.font = "600 13px Montserrat, Segoe UI, sans-serif";
  ctx.textAlign = "right";
  ctx.fillText("Publik", w - 16, h - 18);
  ctx.beginPath();
  ctx.moveTo(w - 108, h - 32);
  ctx.lineTo(w - 78, h - 20);
  ctx.lineTo(w - 48, h - 32);
  ctx.strokeStyle = "rgba(227,25,55,0.8)";
  ctx.stroke();

  if (!fleet || !fleet.cars) return;
  const cars = fleet.cars.slice().sort((a, b) => a.y - b.y);
  const count = fleet.cars.length;
  for (const slot of cars) {
    const depth = 0.78 + slot.y * 0.28;
    const bw = Math.min(w * 0.26, (w * 0.78) / Math.max(2.4, count * 0.85)) * depth;
    const bh = bw * 0.56;
    const cx = slot.x * w;
    const cy = 28 + slot.y * (h - 78);
    drawCar(ctx, images, slot, model, frame, cx, cy, bw, bh);
    hits.push({ index: slot.index, x: cx - bw / 2, y: cy - bh / 2, w: bw, h: bh + 18 });
  }
}

function drawCar(ctx, images, slot, model, frame, cx, cy, bw, bh) {
  const facing = slot.facing === "rear" ? "rear" : "front";
  const photo = facing === "rear" ? images.rear : images.front;
  const glow = scratch(facing);
  const gctx = glow.getContext("2d");
  const show = slot.data ? slot : null;
  if (show && model) drawPhoto(gctx, model, show, frame || 0, facing);
  else gctx.clearRect(0, 0, glow.width, glow.height);

  ctx.save();
  ctx.translate(cx, cy);
  if (slot.rot) ctx.rotate(slot.rot);
  ctx.fillStyle = "rgba(0,0,0,0.35)";
  ctx.beginPath();
  ctx.ellipse(0, bh * 0.42, bw * 0.42, bh * 0.12, 0, 0, Math.PI * 2);
  ctx.fill();
  if (photo && photo.complete && photo.naturalWidth) {
    ctx.drawImage(photo, -bw / 2, -bh / 2, bw, bh);
  } else {
    ctx.fillStyle = "#d8d8dc";
    ctx.fillRect(-bw / 2, -bh / 2, bw, bh);
  }
  ctx.drawImage(glow, -bw / 2, -bh / 2, bw, bh);
  const lit = (channels) => {
    if (!show || !show.data) return false;
    const f = Math.max(0, Math.min((show.frames || 1) - 1, frame || 0));
    const base = f * show.channels;
    return channels.some((ch) => (show.data[base + ch] || 0) >= 128);
  };
  if (facing === "front" && lit([0, 6, 10])) {
    ctx.fillStyle = "rgba(255, 220, 150, 0.72)";
    ctx.beginPath();
    ctx.ellipse(-bw * 0.2, bh * 0.06, bw * 0.2, bh * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  if (facing === "rear" && lit([24, 25, 26])) {
    ctx.fillStyle = "rgba(255, 36, 42, 0.78)";
    ctx.beginPath();
    ctx.ellipse(-bw * 0.18, -bh * 0.02, bw * 0.22, bh * 0.07, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  ctx.fillStyle = "#e31937";
  ctx.beginPath();
  ctx.arc(cx - bw * 0.42, cy - bh * 0.42, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = "600 12px Montserrat, Segoe UI, sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(String(slot.number), cx - bw * 0.42, cy - bh * 0.42 + 1);
  ctx.textBaseline = "alphabetic";
}
