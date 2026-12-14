import { CHANNELS, CLOSE, DANCE, ON, OPEN, STEP_MS, STYLES } from "./spec.js";

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hsvToRgb(h, s, v) {
  const hh = ((h % 1) + 1) % 1;
  const i = Math.floor(hh * 6);
  const f = hh * 6 - i;
  const p = v * (1 - s);
  const q = v * (1 - f * s);
  const t = v * (1 - (1 - f) * s);
  const map = [
    [v, t, p],
    [q, v, p],
    [p, v, t],
    [p, q, v],
    [t, p, v],
    [v, p, q],
  ];
  return map[i % 6];
}

class Show {
  constructor(n) {
    this.n = n;
    this.ch = CHANNELS;
    this.data = new Uint8Array(n * CHANNELS);
    this.free = new Int32Array(CHANNELS);
  }
  get(frame, ch) {
    return this.data[frame * CHANNELS + ch];
  }
  set(frame, ch, value) {
    if (frame >= 0 && frame < this.n) this.data[frame * CHANNELS + ch] = value;
  }
  fill(ch, start, len, value) {
    const end = Math.min(this.n, start + len);
    for (let i = Math.max(0, start); i < end; i++) this.data[i * CHANNELS + ch] = value;
  }
}

function trigger(a, i, role, style) {
  if (a.drop[i] && (role === "bass" || role === "mid" || role === "high")) return "drop";
  if (role === "bass" && a.isBeat[i] && a.bass[i] > 0.32) return "beat";
  if (role === "mid" && a.isBeat[i] && a.mid[i] > 0.28) return "beat";
  if (role === "mid" && style.useSub && a.isSub[i] && a.mid[i] > 0.34) return "sub";
  if (role === "high" && a.isOnset[i] && a.high[i] > 0.38) return "hat";
  return "";
}

function paintBar(show, a, control, style, seed, rear) {
  const leds = control.channels.length;
  const start = control.channels[0];
  const phase = (seed % 97) / 97;
  const period = Math.max(8, a.beatPeriod || 25);
  const dropLen = style.hold * 2;
  for (let i = 0; i < a.n; i++) {
    let dropping = false;
    for (let d = 0; d < dropLen && i - d >= 0; d++) {
      if (a.drop[i - d]) dropping = true;
    }
    for (let k = 0; k < leds; k++) {
      const x = leds === 1 ? 0.5 : k / (leds - 1);
      let level;
      if (dropping) {
        level = 1;
      } else if (!style.chase) {
        const pos = 0.5 + 0.42 * Math.sin(i * 0.035 + phase * 6);
        level = Math.max(0, 1 - Math.abs(x - pos) * (rear ? 2.4 : 3.1));
        level *= 0.28 + 0.72 * (rear ? a.mid[i] : a.env[i]);
      } else {
        const tri = ((i / period) + phase) % 2;
        const pos = tri < 1 ? tri : 2 - tri;
        const d = Math.abs(x - pos);
        const chase = Math.max(0, 1 - d * (rear ? 6 : 8));
        const glow = rear ? a.mid[i] : a.bass[i];
        const beat = a.isBeat[i] || (style.useSub && a.isSub[i]) ? 0.45 : 0;
        level = Math.min(1, glow * (0.4 + 0.4 * (1 - Math.abs(x - 0.5))) + chase * 0.9 + beat);
      }
      // Cars without per-LED brightness treat anything at or below 50% as off.
      show.set(i, start + k, level >= 0.5 ? 255 : 0);
    }
  }
}

function flashOnBeats(show, analysis, channels) {
  const unique = [...new Set(channels)];
  if (!unique.length) return;
  for (const ch of unique) show.fill(ch, 0, analysis.n, 0);
  const onLen = 20;
  const gap = 14;
  let next = 0;
  for (let i = 0; i < analysis.n; i++) {
    if (!analysis.isBeat[i] || i < next || i + onLen > analysis.n) continue;
    for (const ch of unique) show.fill(ch, i, onLen, ON);
    next = i + onLen + gap;
  }
}

function gatePixels(show, targets, sources) {
  let driven = false;
  for (let i = 0; i < show.n && !driven; i++) {
    for (const ch of sources) if (show.get(i, ch) >= 128) driven = true;
  }
  if (!driven) return;
  for (let i = 0; i < show.n; i++) {
    let on = false;
    for (const ch of sources) if (show.get(i, ch) >= 128) on = true;
    const v = on ? 255 : 0;
    for (const ch of targets) show.set(i, ch, v);
  }
}

function paintRgb(show, a, controls, style, seed) {
  const cap = style.id === "lugn" ? 0.42 : style.id === "max" ? 1 : 0.78;
  const base = (seed % 360) / 360;
  const enabled = controls.filter((c) => c.kind === "rgb");
  for (let i = 0; i < a.n; i++) {
    const drop = a.drop[i] ? 1 : 0;
    const val = Math.min(cap, (0.12 + a.env[i] * 0.9) * (drop ? 1 : 1)) * (drop ? 1 : 1);
    const sat = drop ? 0.15 : 0.82;
    enabled.forEach((control, idx) => {
      const hue = base + i / Math.max(1, a.n) * 0.65 + idx * 0.07 + a.bass[i] * 0.04;
      const v = control.id === "rgb-display" ? Math.min(1, val * 1.15) : val * 0.85;
      const [r, g, b] = hsvToRgb(hue, sat, Math.max(0, Math.min(1, v)));
      const ch = control.channels;
      show.set(i, ch[0], Math.round(r * 255));
      show.set(i, ch[1], Math.round(g * 255));
      show.set(i, ch[2], Math.round(b * 255));
    });
  }
}

export function simulateClosure(n, events, openMs, closeMs, stepMs) {
  const pos = new Uint8Array(n);
  const openFrames = Math.max(1, Math.round(openMs / stepMs));
  const closeFrames = Math.max(1, Math.round(closeMs / stepMs));
  const at = new Map();
  for (const e of events) at.set(e.frame, e.type);
  let cur = 0;
  let mode = "idle";
  let dance = 0;
  for (let i = 0; i < n; i++) {
    const ev = at.get(i);
    if (ev === "open") mode = "open";
    else if (ev === "close") mode = "close";
    else if (ev === "dance") { mode = "dance"; dance = 0; }
    else if (ev === "dance-end") mode = "idle";
    else if (ev === "stop") mode = "stop";
    if (mode === "open") cur = Math.min(1, cur + 1 / openFrames);
    else if (mode === "close") cur = Math.max(0, cur - 1 / closeFrames);
    else if (mode === "dance") {
      dance++;
      cur = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(dance / 7));
    }
    pos[i] = Math.round(cur * 255);
  }
  return pos;
}

function placeClosures(show, a, controls, style, rng) {
  const stats = [];
  const positions = {};
  const step = a.stepMs;
  const peaks = [];
  const score = (i) => a.env[i] + (a.drop[i] ? 1.2 : 0);
  const gap = Math.round(6000 / step);
  for (let k = 0; k < 8; k++) {
    let best = -1;
    let bs = 0.35;
    const from = Math.floor(a.n * 0.08);
    const to = Math.floor(a.n * 0.9);
    for (let i = from; i < to; i++) {
      if (score(i) <= bs) continue;
      if (peaks.some((p) => Math.abs(p - i) < gap)) continue;
      bs = score(i);
      best = i;
    }
    if (best < 0) break;
    peaks.push(best);
  }
  peaks.sort((x, y) => x - y);
  if (peaks.length > 1) {
    const rot = Math.floor(rng() * peaks.length);
    peaks.push(...peaks.splice(0, rot));
  }

  const seconds = a.n * step / 1000;
  let stagger = 0;

  for (const control of controls) {
    const events = [];
    const ch = control.channels[0];
    let used = 0;
    const limit = control.limit;
    const can = (n) => used + n <= limit;
    const pulse = (frame, value) => {
      show.fill(ch, frame, 5, value);
    };
    const mark = (frame, type) => events.push({ frame, type });

    const waitOpen = Math.round(control.openMs / step) + 2;
    const waitClose = Math.round(control.closeMs / step) + 2;

    if (control.id.startsWith("mirror")) {
      const cycles = Math.min(style.closureCycles, Math.max(0, Math.floor(seconds / 8)));
      const span = Math.max(1, a.n - waitOpen * 2);
      for (let c = 0; c < cycles && can(2); c++) {
        const frame = Math.min(a.n - 5, Math.floor(span * (c + 1) / (cycles + 1)));
        pulse(frame, CLOSE);
        mark(frame, "close");
        used++;
        const back = frame + waitClose;
        if (back < a.n - 5 && can(1)) {
          pulse(back, OPEN);
          mark(back, "open");
          used++;
        }
      }
    } else if (control.id.startsWith("handle")) {
      const cycles = Math.min(style.closureCycles, 3, Math.max(0, Math.floor(seconds / 6)));
      for (let c = 0; c < cycles && can(2); c++) {
        const frame = Math.min(a.n - 5, Math.round((8 + c * 6) * 1000 / step) + stagger);
        if (frame >= a.n - waitOpen) break;
        pulse(frame, OPEN);
        mark(frame, "open");
        used++;
        const back = frame + waitOpen;
        if (back < a.n - 5) {
          pulse(back, CLOSE);
          mark(back, "close");
          used++;
        }
      }
    } else if (control.id.startsWith("win")) {
      const frame = Math.min(a.n - 5, Math.round(4 * 1000 / step) + stagger);
      if (seconds > 6 && can(1)) {
        pulse(frame, OPEN);
        mark(frame, "open");
        used++;
        if (style.id !== "lugn" && control.dance && can(1) && seconds > 12) {
          const danceAt = frame + waitOpen;
          const danceLen = Math.min(Math.round(6000 / step), a.n - danceAt - 2);
          if (danceLen > 10) {
            show.fill(ch, danceAt, danceLen, DANCE);
            mark(danceAt, "dance");
            mark(danceAt + danceLen, "dance-end");
            used++;
          }
        }
      }
    } else if (control.id === "lift" || control.id === "charge") {
      const frame = (peaks[0] ?? Math.floor(a.n * 0.35)) + stagger;
      if (seconds > 8 && frame < a.n - 10 && can(1)) {
        pulse(frame, OPEN);
        mark(frame, "open");
        used++;
        const afterOpen = frame + waitOpen;
        let cursor = afterOpen;
        if (control.dance && style.id !== "lugn" && can(1) && afterOpen < a.n - Math.round(4000 / step)) {
          const danceLen = Math.min(
            Math.round((control.id === "charge" ? 10000 : 8000) / step),
            a.n - afterOpen - Math.round(control.closeMs / step) - 5,
          );
          if (danceLen > 15) {
            show.fill(ch, afterOpen, danceLen, DANCE);
            mark(afterOpen, "dance");
            mark(afterOpen + danceLen, "dance-end");
            used++;
            cursor = afterOpen + danceLen;
          }
        }
        if (can(1) && cursor + 5 < a.n && seconds > control.openMs / 1000 + 6) {
          pulse(cursor, CLOSE);
          mark(cursor, "close");
          used++;
        }
      }
    } else if (control.id.startsWith("door") || control.id.startsWith("falcon")) {
      if (seconds > control.openMs / 1000 + 8 && can(1)) {
        const frame = Math.min(a.n - 5, Math.round(seconds * 0.15 * 1000 / step) + stagger);
        pulse(frame, OPEN);
        mark(frame, "open");
        used++;
        const after = frame + waitOpen;
        if (control.dance && style.id === "max" && can(1) && after + 20 < a.n) {
          const danceLen = Math.min(Math.round(8000 / step), a.n - after - waitClose);
          if (danceLen > 15) {
            show.fill(ch, after, danceLen, DANCE);
            mark(after, "dance");
            mark(after + danceLen, "dance-end");
            used++;
          }
        }
        const closeAt = Math.max(after + (control.dance && style.id === "max" ? Math.round(8000 / step) : 0), a.n - waitClose - 5);
        if (can(1) && closeAt > frame + waitOpen && closeAt < a.n - 5) {
          pulse(closeAt, CLOSE);
          mark(closeAt, "close");
          used++;
        }
      }
    }

    positions[control.id] = simulateClosure(a.n, events, control.openMs, control.closeMs, step);
    stats.push({ id: control.id, label: control.label, used, limit });
    stagger += Math.round(1500 / step);
  }
  return { stats, positions };
}

export function generateShow(analysis, car, styleId, enabled, seed, intensity = 1) {
  const style = STYLES[styleId] || STYLES.party;
  const rawGain = intensity == null ? 1 : Number(intensity);
  const gain = Math.max(0.1, Math.min(1, Number.isFinite(rawGain) ? rawGain : 1));
  const rng = mulberry32(seed >>> 0);
  const show = new Show(analysis.n);
  const on = (id) => enabled.has(id);
  const active = car.controls.filter((c) => on(c.id));
  const lamps = active.filter((c) => c.kind === "bool" || c.kind === "ramp" || (c.kind === "level" && c.role !== "bar"));
  const bars = active.filter((c) => c.role === "bar");
  const rgbs = active.filter((c) => c.kind === "rgb");
  const closures = active.filter((c) => c.kind === "closure");

  for (const bar of bars) {
    if (bar.id === "offroad") {
      for (let i = 0; i < analysis.n; i++) {
        const level = analysis.isOnset[i] ? analysis.high[i] : analysis.high[i] * 0.25;
        const v = Math.round(Math.max(0, Math.min(1, level)) * 255);
        for (const ch of bar.channels) show.set(i, ch, v);
      }
    } else {
      paintBar(show, analysis, bar, style, seed + bar.channels[0], bar.id === "rear-bar");
    }
  }
  paintRgb(show, analysis, rgbs, style, seed);

  for (let i = 0; i < analysis.n; i++) {
    for (const control of lamps) {
      const why = trigger(analysis, i, control.role, style);
      if (!why) continue;
      if (why !== "drop" && rng() > style.density * gain) continue;
      if (control.phase != null && why === "beat" && (analysis.beatIndex[i] & 1) !== control.phase) continue;

      let channels = control.channels;
      const keepBoth = control.id === "outer" || control.id === "inner" || control.id === "fog" || control.id === "tail" || control.id === "ch6" || control.id === "ch4-l" || control.id === "ch4-r";
      if (!keepBoth && control.split && style.alternate && why === "beat" && channels.length > 1) {
        const side = analysis.beatIndex[i] & 1;
        channels = channels.filter((_, idx) => idx % 2 === side);
      }
      if (channels.some((ch) => i < show.free[ch])) continue;

      const hold = Math.max(28, style.hold, why === "drop" ? style.hold + 15 : 0);
      // 255 is "on, instant" for both ramping and boolean lamps.
      // A ramp byte such as 178 is ignored by projector headlights, which only
      // accept 0 and 255, and a hold shorter than the ramp never becomes visible.
      const value = ON;
      for (const ch of channels) show.fill(ch, i, hold, value);
      const busy = hold + style.gap;
      for (const ch of channels) show.free[ch] = i + busy;
    }
  }

  if (car.linkPark && on("marker") && on("aux")) {
    const aux = car.controls.find((c) => c.id === "aux");
    const marker = car.controls.find((c) => c.id === "marker");
    if (aux && marker) {
      for (let i = 0; i < analysis.n; i++) {
        const v = show.get(i, aux.channels[0]);
        for (const ch of marker.channels) show.set(i, ch, v);
        if (aux.channels[1] != null && marker.channels[1] != null) {
          show.set(i, marker.channels[1], show.get(i, aux.channels[1]));
        }
      }
    }
  }

  // Main beams and, on Juniper, the front light bar must flash on the beat.
  // A bass-only trigger leaves them dark on tracks whose beat sits in the mids,
  // and a five-second gap reads as "the headlights never blink".
  const beamIds = car.shape === "juniper"
    ? ["outer", "inner", "ch4-l", "ch4-r", "ch5", "ch6"]
    : ["outer", "inner"];
  const beamChannels = [];
  for (const id of beamIds) {
    const control = active.find((c) => c.id === id);
    if (control) beamChannels.push(...control.channels);
  }
  if (gain >= 0.999) flashOnBeats(show, analysis, beamChannels);

  if (car.shape === "juniper" || car.shape === "highland" || car.shape === "y" || car.shape === "model3") {
    const front = bars.find((b) => b.id === "front-bar");
    if (front) gatePixels(show, front.channels, [6, 7, 10, 11]);
    const rear = bars.find((b) => b.id === "rear-bar");
    if (rear) gatePixels(show, rear.channels, [24, 25, 26]);
  }

  const closureResult = placeClosures(show, analysis, closures, style, rng);
  return {
    data: show.data,
    frames: analysis.n,
    channels: CHANNELS,
    stepMs: STEP_MS,
    positions: closureResult.positions,
    closureStats: closureResult.stats,
    bpm: analysis.bpm,
    fallback: analysis.fallback,
    truncated: analysis.truncated,
  };
}

export function testStepsFor(car) {
  const steps = [];
  for (const control of car.controls) {
    if (control.kind === "closure") continue;
    if (control.role === "bar") {
      const n = control.channels.length;
      control.channels.forEach((ch, index) => {
        const place = index < n / 3 ? "vänster" : index >= (n * 2) / 3 ? "höger" : "mitten";
        steps.push({
          label: `${control.label}, ${place}, diod ${index + 1} (kanal ${ch + 1})`,
          channels: [ch],
          value: 255,
        });
      });
      continue;
    }
    if (control.kind === "rgb") {
      const names = ["röd", "grön", "blå"];
      control.channels.forEach((ch, index) => {
        steps.push({
          label: `${control.label}, ${names[index] || "färg"} (kanal ${ch + 1})`,
          channels: [ch],
          value: 255,
        });
      });
      continue;
    }
    if (control.channels.length > 1) {
      control.channels.forEach((ch, index) => {
        const side = index % 2 === 0 ? "vänster" : "höger";
        steps.push({
          label: `${control.label}, ${side} (kanal ${ch + 1})`,
          channels: [ch],
          value: 255,
        });
      });
    } else {
      steps.push({
        label: `${control.label} (kanal ${control.channels[0] + 1})`,
        channels: control.channels.slice(),
        value: 255,
      });
    }
  }
  return steps;
}

export function generateTestShow(frameCount, car) {
  const n = Math.max(1, frameCount | 0);
  const show = new Show(n);
  const steps = testStepsFor(car);
  const onFrames = 40;
  const offFrames = 20;
  const slot = onFrames + offFrames;
  const schedule = [];
  let cursor = 10;
  let index = 0;
  while (steps.length && cursor + onFrames <= n) {
    const step = steps[index % steps.length];
    for (const ch of step.channels) show.fill(ch, cursor, onFrames, step.value);
    schedule.push({ label: step.label, start: cursor, frames: onFrames, channels: step.channels.slice() });
    cursor += slot;
    index++;
  }
  return {
    data: show.data,
    frames: n,
    channels: CHANNELS,
    stepMs: STEP_MS,
    positions: {},
    closureStats: [],
    bpm: 0,
    fallback: false,
    truncated: false,
    test: true,
    steps,
    schedule,
  };
}

export function rulesFor(car, enabled) {
  const rules = [];
  for (const control of car.controls) {
    const base = {
      label: control.label,
      kind: control.kind,
      channels: control.channels,
      limit: control.limit || 0,
      dance: !!control.dance,
    };
    if (enabled.has(control.id)) rules.push(base);
    else if (control.kind === "closure" || control.role === "bar") {
      rules.push({ ...base, mustBeZero: true });
    }
  }
  return rules;
}
