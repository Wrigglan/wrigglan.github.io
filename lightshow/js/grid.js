// Beat grid. One column is one beat. Labels stay put while the beats scroll.

import { closureCell, lightCell } from "./edit.js";
import { beatAtFrame } from "./tempo.js";

const HEADER = 52;
const ROW = 28;

function ellipsis(ctx, text, max) {
  if (ctx.measureText(text).width <= max) return text;
  let out = text;
  while (out.length > 1 && ctx.measureText(out + "…").width > max) out = out.slice(0, -1);
  return out + "…";
}

function dotColor(control) {
  const id = control.id || "";
  if (id.includes("turn") || id === "repeater") return "#e2b657";
  if (id.includes("fog")) return "#e6c35c";
  if (id === "tail" || id === "brake" || id === "rear-bar") return "#e31937";
  if (control.kind === "closure") return "#8eb4ff";
  if (control.kind === "rgb") return "#c084fc";
  return "#f5f5f7";
}

function closureInk(type) {
  if (type === "open") return { fill: "#1c4d36", text: "#d9ffe8", mark: "Ö" };
  if (type === "close") return { fill: "#243656", text: "#d7e6ff", mark: "S" };
  if (type === "dance") return { fill: "#53284f", text: "#ffd6f6", mark: "D" };
  return { fill: "#5c2430", text: "#ffd5dc", mark: "■" };
}

export function mountGrid(nodes, hooks) {
  return new BeatGrid(nodes, hooks);
}

class BeatGrid {
  constructor(nodes, hooks) {
    this.canvas = nodes.canvas;
    this.xs = nodes.scrollX;
    this.ys = nodes.scrollY;
    this.sizerX = nodes.sizerX;
    this.sizerY = nodes.sizerY;
    this.hooks = hooks;
    this.ctx = nodes.canvas.getContext("2d");
    this.x = 0;
    this.y = 0;
    this.label = 176;
    this.cell = 24;
    this.visible = [];
    this.spans = [];
    this.dragging = null;
    this.headerDrag = null;
    this.lock = false;
    this.viewW = 0;
    this.viewH = 0;

    this.onScrollX = () => {
      if (this.lock) return;
      this.x = this.xs.scrollLeft;
      this.draw();
    };
    this.onScrollY = () => {
      if (this.lock) return;
      this.y = this.ys.scrollTop;
      this.draw();
    };
    this.xs.addEventListener("scroll", this.onScrollX, { passive: true });
    this.ys.addEventListener("scroll", this.onScrollY, { passive: true });
    this.canvas.addEventListener("pointerdown", (event) => this.down(event));
    this.canvas.addEventListener("pointermove", (event) => this.move(event));
    this.canvas.addEventListener("pointerup", (event) => this.up(event));
    this.canvas.addEventListener("pointercancel", (event) => this.up(event));
    this.canvas.addEventListener("contextmenu", (event) => event.preventDefault());
    this.canvas.addEventListener("wheel", (event) => this.wheel(event), { passive: false });
    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.canvas);
  }

  resize() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = this.canvas.getBoundingClientRect();
    this.viewW = Math.max(10, rect.width);
    this.viewH = Math.max(10, rect.height);
    this.canvas.width = Math.round(this.viewW * dpr);
    this.canvas.height = Math.round(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const state = this.hooks.get();
    this.label = state.label || 176;
    this.cell = state.cell || 24;
    this.syncSizers(state);
    this.draw();
  }

  syncSizers(state) {
    const spans = state.spans || [];
    const rows = this.layout(state);
    const cellView = Math.max(1, this.xs.clientWidth || (this.viewW - this.label));
    const contentW = Math.max(cellView, spans.length * this.cell);
    const contentH = HEADER + rows.length * ROW;
    this.sizerX.style.width = contentW + "px";
    this.sizerX.style.height = "1px";
    this.sizerY.style.width = "1px";
    this.sizerY.style.height = contentH + "px";
    const maxX = Math.max(0, spans.length * this.cell - cellView);
    const maxY = Math.max(0, contentH - this.viewH);
    this.x = Math.min(this.x, maxX);
    this.y = Math.min(this.y, maxY);
    this.lock = true;
    this.xs.scrollLeft = this.x;
    this.ys.scrollTop = this.y;
    this.lock = false;
  }

  layout(state) {
    const out = [];
    let hidden = false;
    for (const row of state.rows || []) {
      if (row.type === "group") {
        hidden = state.collapsed && state.collapsed.has(row.id);
        out.push({ kind: "group", id: row.id, title: row.title, open: !hidden });
      } else if (!hidden) {
        out.push({ kind: row.type, row });
      }
    }
    this.visible = out;
    this.spans = state.spans || [];
    return out;
  }

  hit(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;
    if (y < HEADER) {
      const beat = Math.floor((x - this.label + this.x) / this.cell);
      return { zone: "header", beat, x, y };
    }
    const index = Math.floor((y - HEADER + this.y) / ROW);
    const item = this.visible[index];
    if (!item) return { zone: "empty", x, y };
    if (item.kind === "group" || x < this.label) return { zone: "label", item, x, y };
    const beat = Math.floor((x - this.label + this.x) / this.cell);
    if (beat < 0 || beat >= this.spans.length) return { zone: "empty", x, y };
    return { zone: "cell", item, beat, x, y };
  }

  down(event) {
    if (!this.spans.length) return;
    this.canvas.setPointerCapture(event.pointerId);
    const hit = this.hit(event.clientX, event.clientY);
    if (hit.zone === "header") {
      this.headerDrag = { x: event.clientX, y: event.clientY, scrollX: this.x, scrollY: this.y, moved: false, beat: hit.beat };
      return;
    }
    if (!hit.item) return;
    if (hit.item.kind === "group" || hit.zone === "label" && hit.item.kind === "group") {
      this.hooks.toggle(hit.item.id);
      return;
    }
    if (hit.zone !== "cell") return;
    if (hit.item.kind === "closure") {
      if (event.button === 0) this.hooks.closure(hit.item.row, hit.beat);
      return;
    }
    const erase = event.button === 2 || event.altKey || this.hooks.get().mode === "erase";
    this.dragging = { value: erase ? 0 : 1, seen: new Set() };
    this.hooks.begin();
    this.paint(hit.item.row, hit.beat);
  }

  paint(row, beat) {
    if (!this.dragging || !row) return;
    const key = row.id + ":" + beat;
    if (this.dragging.seen.has(key)) return;
    this.dragging.seen.add(key);
    this.hooks.paint(row, beat, this.dragging.value);
  }

  move(event) {
    if (this.headerDrag) {
      const dx = event.clientX - this.headerDrag.x;
      const dy = event.clientY - this.headerDrag.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) this.headerDrag.moved = true;
      if (this.headerDrag.moved) this.scrollTo(this.headerDrag.scrollX - dx, this.headerDrag.scrollY - dy);
      return;
    }
    if (!this.dragging) return;
    const hit = this.hit(event.clientX, event.clientY);
    if (hit.zone === "cell" && hit.item && hit.item.kind === "light") this.paint(hit.item.row, hit.beat);
  }

  up(event) {
    if (this.headerDrag && !this.headerDrag.moved && this.headerDrag.beat >= 0 && this.headerDrag.beat < this.spans.length) {
      this.hooks.seek(this.spans[this.headerDrag.beat].start);
    }
    this.headerDrag = null;
    if (this.dragging) this.hooks.end();
    this.dragging = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
  }

  wheel(event) {
    event.preventDefault();
    const dx = event.deltaX || (event.shiftKey ? event.deltaY : 0);
    const dy = event.shiftKey ? 0 : event.deltaY;
    this.scrollTo(this.x + dx, this.y + dy);
  }

  scrollTo(x, y) {
    const cellView = Math.max(1, this.xs.clientWidth || 1);
    const maxX = Math.max(0, this.spans.length * this.cell - cellView);
    const maxY = Math.max(0, HEADER + this.visible.length * ROW - this.viewH);
    this.x = Math.max(0, Math.min(maxX, x));
    this.y = Math.max(0, Math.min(maxY, y));
    this.lock = true;
    this.xs.scrollLeft = this.x;
    this.ys.scrollTop = this.y;
    this.lock = false;
    this.draw();
  }

  page(direction) {
    const cellView = Math.max(1, this.xs.clientWidth || 1);
    this.scrollTo(this.x + direction * cellView * 0.8, this.y);
  }

  reveal(frame) {
    if (this.dragging || this.headerDrag) return;
    const beat = beatAtFrame(this.spans, frame);
    if (beat < 0) return;
    const left = beat * this.cell;
    const view = Math.max(1, this.xs.clientWidth || 1);
    if (left < this.x || left > this.x + view - this.cell) {
      this.scrollTo(left - view * 0.35, this.y);
    }
  }

  draw() {
    const state = this.hooks.get();
    const prevRows = this.visible.length;
    const prevSpans = this.spans.length;
    const prevCell = this.cell;
    this.label = state.label || this.label;
    this.cell = state.cell || this.cell;
    this.layout(state);
    if (this.visible.length !== prevRows || this.spans.length !== prevSpans || this.cell !== prevCell) {
      this.syncSizers(state);
    }
    const ctx = this.ctx;
    const w = this.viewW;
    const h = this.viewH;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = "#101114";
    ctx.fillRect(0, 0, w, h);
    if (!this.spans.length || !state.show) {
      ctx.fillStyle = "#a0a0a8";
      ctx.font = "400 13px Montserrat, Segoe UI, sans-serif";
      ctx.fillText("Rutorna kommer när en ljudfil är inläst.", 16, 32);
      return;
    }

    const first = Math.max(0, Math.floor(this.x / this.cell) - 1);
    const last = Math.min(this.spans.length - 1, Math.ceil((this.x + (w - this.label)) / this.cell) + 1);
    const env = state.analysis && state.analysis.env;

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.label, 0, Math.max(0, w - this.label), h);
    ctx.clip();
    for (let beat = first; beat <= last; beat++) {
      const x = this.label + beat * this.cell - this.x;
      if (beat % 4 === 0) {
        ctx.fillStyle = "rgba(255,255,255,0.035)";
        ctx.fillRect(x, HEADER, this.cell, h);
      }
      const level = env ? env[this.spans[beat].start] || 0 : 0;
      const bh = Math.max(1, Math.min(26, level * 26));
      ctx.fillStyle = "rgba(255,255,255,0.45)";
      ctx.fillRect(x + 2, 30 - bh, Math.max(1, this.cell - 4), bh);
    }
    ctx.restore();

    ctx.fillStyle = "#6e6e76";
    ctx.font = "500 10px Montserrat, Segoe UI, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let beat = first; beat <= last; beat++) {
      if (beat % 4 !== 0 && this.cell < 28) continue;
      const x = this.label + beat * this.cell - this.x + this.cell / 2;
      if (x < this.label) continue;
      ctx.fillText(String(beat + 1), x, 42);
    }
    ctx.textAlign = "left";

    const rowTop = (index) => HEADER + index * ROW - this.y;
    for (let index = 0; index < this.visible.length; index++) {
      const y = rowTop(index);
      if (y > h || y + ROW < HEADER) continue;
      const item = this.visible[index];
      if (item.kind === "group") {
        ctx.fillStyle = "#16171c";
        ctx.fillRect(0, y, w, ROW - 1);
        ctx.fillStyle = "#a0a0a8";
        ctx.font = "500 11px Montserrat, Segoe UI, sans-serif";
        ctx.textBaseline = "middle";
        ctx.fillText((item.open ? "▾ " : "▸ ") + item.title.toUpperCase(), 10, y + ROW / 2);
        continue;
      }
      ctx.fillStyle = index % 2 ? "rgba(255,255,255,0.015)" : "transparent";
      ctx.fillRect(this.label, y, w, ROW - 1);
      this.drawCells(state, item, y, first, last);
    }

    ctx.fillStyle = "#101114";
    ctx.fillRect(0, 0, this.label, h);
    ctx.fillStyle = "#101114";
    ctx.fillRect(0, 0, w, HEADER);
    ctx.fillStyle = "rgba(255,255,255,0.08)";
    ctx.fillRect(0, HEADER - 1, w, 1);
    ctx.fillRect(this.label - 1, 0, 1, h);

    ctx.save();
    ctx.beginPath();
    ctx.rect(this.label, 0, Math.max(0, w - this.label), HEADER);
    ctx.clip();
    for (let beat = first; beat <= last; beat++) {
      const x = this.label + beat * this.cell - this.x;
      const level = env ? env[this.spans[beat].start] || 0 : 0;
      const bh = Math.max(1, Math.min(26, level * 26));
      ctx.fillStyle = "rgba(255,255,255,0.5)";
      ctx.fillRect(x + 2, 30 - bh, Math.max(1, this.cell - 4), bh);
      if (beat % 4 === 0 || this.cell >= 28) {
        ctx.fillStyle = "#8d8d96";
        ctx.font = "500 10px Montserrat, Segoe UI, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(beat + 1), x + this.cell / 2, 42);
      }
    }
    ctx.restore();

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, HEADER, this.label, Math.max(0, h - HEADER));
    ctx.clip();
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    for (let index = 0; index < this.visible.length; index++) {
      const y = rowTop(index);
      if (y > h || y + ROW <= HEADER) continue;
      const item = this.visible[index];
      if (item.kind === "group") {
        ctx.fillStyle = "#16171c";
        ctx.fillRect(0, y, this.label, ROW - 1);
        ctx.fillStyle = "#c8c8d0";
        ctx.font = "500 11px Montserrat, Segoe UI, sans-serif";
        ctx.fillText((item.open ? "▾ " : "▸ ") + item.title.toUpperCase(), 10, y + (ROW - 1) / 2);
        continue;
      }
      ctx.fillStyle = "#101114";
      ctx.fillRect(0, y, this.label, ROW - 1);
      const control = item.row.control;
      ctx.fillStyle = dotColor(control);
      ctx.beginPath();
      ctx.arc(16, y + (ROW - 1) / 2, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f5f5f7";
      ctx.font = "400 12px Montserrat, Segoe UI, sans-serif";
      ctx.fillText(ellipsis(ctx, item.row.label, this.label - 32), 26, y + (ROW - 1) / 2);
    }
    ctx.restore();

    ctx.fillStyle = "#6e6e76";
    ctx.font = "500 10px Montserrat, Segoe UI, sans-serif";
    ctx.fillText("SLAG", 12, 42);

    const play = beatAtFrame(this.spans, state.frame || 0);
    if (play >= 0) {
      const x = this.label + play * this.cell - this.x;
      if (x >= this.label && x <= w) {
        ctx.fillStyle = "#e31937";
        ctx.fillRect(x, 0, 2, h);
      }
    }
  }

  drawCells(state, item, y, first, last) {
    const ctx = this.ctx;
    const show = state.show;
    for (let beat = first; beat <= last; beat++) {
      const x = this.label + beat * this.cell - this.x;
      const pad = 2;
      if (item.kind === "light") {
        const map = state.edits && state.edits.lights && state.edits.lights[item.row.id];
        const manual = map && map[beat] != null ? map[beat] : undefined;
        const cell = lightCell(show, item.row, this.spans[beat], manual);
        ctx.fillStyle = cell.on ? "rgba(245,245,247,0.88)" : "#1a1b20";
        ctx.fillRect(x + pad, y + 4, this.cell - pad * 2, ROW - 9);
        if (cell.manual) {
          ctx.fillStyle = "#e31937";
          ctx.fillRect(x + pad, y + 4, 2, ROW - 9);
        }
      } else {
        const closures = state.edits && state.edits.closures;
        const type = closureCell(show, item.row.control, this.spans[beat], beat, closures && closures[item.row.id]);
        const ink = type ? closureInk(type) : null;
        ctx.fillStyle = ink ? ink.fill : "#1a1b20";
        ctx.fillRect(x + pad, y + 4, this.cell - pad * 2, ROW - 9);
        if (closures && closures[item.row.id] && closures[item.row.id].beats[beat]) {
          ctx.fillStyle = "#e31937";
          ctx.fillRect(x + pad, y + 4, 2, ROW - 9);
        }
        if (ink && this.cell >= 18) {
          ctx.fillStyle = ink.text;
          ctx.font = "600 11px Montserrat, Segoe UI, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(ink.mark, x + this.cell / 2 + 1, y + ROW / 2);
          ctx.textAlign = "left";
        }
      }
    }
  }
}
