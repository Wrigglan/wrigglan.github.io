// Several cars, one clock. Each car gets its own FSEQ of the same show,
// with beats handed out by a pattern. Tesla's limits stay in generateShow:
// 20 ms steps, 0/255 lamp bytes, Juniper channels 4–6 written together,
// and closure commands kept inside each part's own limit.

import { generateShow, simulateClosure } from "./show.js";
import { CHANNELS, STEP_MS } from "./spec.js";

export const FLEET_MIN = 2;
export const FLEET_MAX = 12;
export const MIN_ON_FRAMES = 5;

export const FORMATIONS = [
  { id: "line", name: "Linje" },
  { id: "v", name: "V-form" },
  { id: "circle", name: "Ring" },
  { id: "rows", name: "Två led" },
  { id: "free", name: "Fri placering" },
];

export const PATTERNS = [
  { id: "wave", name: "Våg" },
  { id: "pingpong", name: "Pingpong" },
  { id: "bounce", name: "Studs" },
  { id: "call", name: "Rop och svar" },
  { id: "ripple", name: "Krusning" },
  { id: "sparkle", name: "Gnistor" },
  { id: "together", name: "Alla på refräng" },
  { id: "barsweep", name: "Listsvep" },
];

const CLOSURE_WAVE = ["mirror-l", "mirror-r", "win-lf", "win-rf", "win-lr", "win-rr", "lift"];

function clampCount(count) {
  const n = count | 0;
  if (n < FLEET_MIN) return FLEET_MIN;
  if (n > FLEET_MAX) return FLEET_MAX;
  return n;
}

function mix(a, b) {
  let x = Math.imul((a + 1) ^ 0x9e3779b1, (b + 1) | 1);
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

export function triangleIndex(step, count) {
  const n = Math.max(1, count | 0);
  if (n === 1) return 0;
  const span = n * 2 - 2;
  const m = ((step % span) + span) % span;
  return m < n ? m : span - m;
}

export function layoutCars(count, formation, placements) {
  const n = clampCount(count);
  const id = FORMATIONS.some((f) => f.id === formation) ? formation : "line";
  const cars = [];
  for (let i = 0; i < n; i++) {
    const pad = 0.18;
    let x = n === 1 ? 0.5 : pad + (i / (n - 1)) * (1 - pad * 2);
    let y = 0.58;
    let facing = "front";
    let rot = 0;
    if (id === "v") {
      const mid = (n - 1) / 2;
      const d = mid === 0 ? 0 : Math.abs(i - mid) / mid;
      const inset = 0.24;
      x = n === 1 ? 0.5 : inset + (i / (n - 1)) * (1 - inset * 2);
      y = 0.68 - d * 0.28;
      rot = (i - mid) * 0.1;
    } else if (id === "circle") {
      const ang = -Math.PI / 2 + (i / n) * Math.PI * 2;
      x = 0.5 + Math.cos(ang) * 0.34;
      y = 0.48 + Math.sin(ang) * 0.3;
      facing = Math.sin(ang) >= 0 ? "front" : "rear";
      rot = 0;
    } else if (id === "rows") {
      const top = i < Math.ceil(n / 2);
      const rowCount = top ? Math.ceil(n / 2) : n - Math.ceil(n / 2);
      const rowIndex = top ? i : i - Math.ceil(n / 2);
      x = (rowIndex + 0.5) / Math.max(1, rowCount);
      y = top ? 0.34 : 0.72;
      facing = top ? "front" : "rear";
    }
    const custom = placements && placements[i];
    if (id === "free" && custom) {
      x = custom.x;
      y = custom.y;
      if (custom.facing === "front" || custom.facing === "rear") facing = custom.facing;
      rot = custom.rot || 0;
    } else if (custom && (custom.facing === "front" || custom.facing === "rear")) {
      facing = custom.facing;
    }
    cars.push({
      index: i,
      number: i + 1,
      x: Math.max(0.06, Math.min(0.94, x)),
      y: Math.max(0.08, Math.min(0.9, y)),
      facing,
      rot,
    });
  }
  return cars;
}

function runsOf(data, n, channel) {
  const runs = [];
  let start = -1;
  for (let i = 0; i < n; i++) {
    const on = data[i * CHANNELS + channel] >= 128;
    if (on && start < 0) start = i;
    else if (!on && start >= 0) {
      runs.push([start, i]);
      start = -1;
    }
  }
  if (start >= 0) runs.push([start, n]);
  return runs;
}

function timingRuns(master, analysis) {
  for (const ch of [0, 6, 10, 25, 12]) {
    const runs = runsOf(master.data, analysis.n, ch);
    if (runs.length >= 2) return runs;
  }
  const runs = [];
  for (let i = 0; i < analysis.n; i++) {
    if (!analysis.isBeat[i]) continue;
    const end = Math.min(analysis.n, i + MIN_ON_FRAMES);
    if (runs.length && runs[runs.length - 1][1] > i) continue;
    runs.push([i, end]);
  }
  return runs;
}

function ringsOf(layout) {
  const n = layout.length;
  let cx = 0;
  let cy = 0;
  for (const car of layout) {
    cx += car.x;
    cy += car.y;
  }
  cx /= n;
  cy /= n;
  const dist = layout.map((car) => Math.hypot(car.x - cx, car.y - cy));
  const max = Math.max(...dist, 0.0001);
  const bands = Math.max(2, Math.min(4, n));
  return dist.map((d) => Math.min(bands - 1, Math.floor((d / max) * bands)));
}

function medianX(layout) {
  const xs = layout.map((car) => car.x).sort((a, b) => a - b);
  const mid = Math.floor(xs.length / 2);
  return xs.length % 2 ? xs[mid] : (xs[mid - 1] + xs[mid]) / 2;
}

export function carsForRun(pattern, runIndex, layout, options, analysis, frame) {
  const n = layout.length;
  const strength = Math.max(0, Math.min(1, options.strength == null ? 0 : options.strength));
  const radius = strength * Math.max(0, n - 1);
  const lead = triangleIndex(runIndex, n);
  const chosen = new Set();
  const addNear = (index) => {
    for (let i = 0; i < n; i++) if (Math.abs(i - index) <= radius + 1e-6) chosen.add(i);
  };
  if (pattern === "call") {
    const mid = medianX(layout);
    const leftTurn = runIndex % 2 === 0;
    for (let i = 0; i < n; i++) {
      const onLeft = layout[i].x <= mid + 1e-6;
      if (onLeft === leftTurn) chosen.add(i);
      else if (Math.abs(layout[i].x - mid) <= strength * 0.55) chosen.add(i);
    }
  } else if (pattern === "ripple") {
    const rings = ringsOf(layout);
    const bands = Math.max(...rings) + 1;
    const phase = triangleIndex(runIndex, bands);
    for (let i = 0; i < n; i++) if (Math.abs(rings[i] - phase) <= radius) chosen.add(i);
  } else if (pattern === "sparkle") {
    const chance = 0.22 + 0.7 * strength;
    for (let i = 0; i < n; i++) {
      if (mix(options.seed >>> 0, runIndex * 97 + i * 13) < chance) chosen.add(i);
    }
    if (!chosen.size) chosen.add(lead);
  } else if (pattern === "together") {
    const accent = analysis && frame != null && (analysis.drop[frame] || analysis.phrase[frame]);
    if (accent || strength >= 0.999) {
      for (let i = 0; i < n; i++) chosen.add(i);
    } else {
      addNear(lead);
    }
  } else if (pattern === "pingpong") {
    addNear(lead);
    if (runIndex > 0) addNear(triangleIndex(runIndex - 1, n));
  } else if (pattern === "bounce") {
    addNear(lead);
    if (runIndex > 0) {
      const prev = triangleIndex(runIndex - 1, n);
      if (prev === 0 || prev === n - 1) chosen.add(prev);
    }
  } else if (pattern === "barsweep") {
    const steps = n * 3;
    const pos = triangleIndex(runIndex, steps);
    const span = Math.max(0, Math.round(strength * (steps - 1)));
    for (let delta = -span; delta <= span; delta++) {
      const at = Math.max(0, Math.min(steps - 1, pos + delta));
      chosen.add(Math.floor(at / 3));
    }
    chosen.add(Math.floor(pos / 3));
  } else {
    addNear(lead);
  }
  return [...chosen].sort((a, b) => a - b);
}

function extendShort(data, n, channels) {
  for (const ch of channels) {
    let i = 0;
    while (i < n) {
      if (data[i * CHANNELS + ch] < 128) {
        i++;
        continue;
      }
      let j = i;
      while (j < n && data[j * CHANNELS + ch] >= 128) j++;
      if (j - i > 0 && j - i < MIN_ON_FRAMES) {
        const end = Math.min(n, i + MIN_ON_FRAMES);
        const value = data[i * CHANNELS + ch];
        for (let k = j; k < end; k++) data[k * CHANNELS + ch] = value;
      }
      i = Math.max(j, i + MIN_ON_FRAMES);
    }
  }
}

function syncGroupedBars(data, n, car) {
  if (car.shape !== "juniper" && car.shape !== "highland" && car.shape !== "y" && car.shape !== "model3") return;
  const front = car.controls.find((c) => c.id === "front-bar");
  const rear = car.controls.find((c) => c.id === "rear-bar");
  for (let i = 0; i < n; i++) {
    if (front) {
      let on = false;
      for (const ch of [6, 7, 10, 11]) if (data[i * CHANNELS + ch] >= 128) on = true;
      const v = on ? 255 : 0;
      for (const ch of front.channels) data[i * CHANNELS + ch] = v;
    }
    if (rear) {
      let on = false;
      for (const ch of [24, 25, 26]) if (data[i * CHANNELS + ch] >= 128) on = true;
      const v = on ? 255 : 0;
      for (const ch of rear.channels) data[i * CHANNELS + ch] = v;
    }
  }
}

function writeSegment(data, frame, part, car) {
  const base = frame * CHANNELS;
  const front = car.controls.find((c) => c.id === "front-bar");
  const rear = car.controls.find((c) => c.id === "rear-bar");
  if (part === 0) {
    data[base + 6] = 255;
    if (front) for (let k = 0; k < 20 && k < front.channels.length; k++) data[base + front.channels[k]] = 255;
    data[base + 25] = 255;
  } else if (part === 1) {
    data[base + 8] = 255;
    data[base + 9] = 255;
    data[base + 10] = 255;
    data[base + 11] = 255;
    if (front) {
      for (let k = 20; k < 40 && k < front.channels.length; k++) data[base + front.channels[k]] = 255;
    }
    data[base + 24] = 255;
  } else {
    data[base + 7] = 255;
    if (front) for (let k = 40; k < front.channels.length; k++) data[base + front.channels[k]] = 255;
    data[base + 26] = 255;
  }
  data[base + 0] = 255;
  data[base + 1] = 255;
  data[base + 2] = 255;
  data[base + 3] = 255;
  if (rear) {
    const n = rear.channels.length;
    const a = part === 0 ? 0 : part === 1 ? Math.floor(n / 3) : Math.floor((2 * n) / 3);
    const b = part === 0 ? Math.floor(n / 3) : part === 1 ? Math.floor((2 * n) / 3) : n;
    for (let k = a; k < b; k++) data[base + rear.channels[k]] = 255;
  }
}

function applySweep(data, runs, slot, count, options, car) {
  const steps = count * 3;
  const span = Math.max(0, Math.round(options.strength * (steps - 1)));
  let kept = 0;
  for (let r = 0; r < runs.length; r++) {
    if (mix(options.seed >>> 0, r + 501) > options.density) continue;
    const pos = triangleIndex(kept, steps);
    kept++;
    const [start, end] = runs[r];
    for (let delta = -span; delta <= span; delta++) {
      const at = Math.max(0, Math.min(steps - 1, pos + delta));
      if (Math.floor(at / 3) !== slot.index) continue;
      const part = at % 3;
      for (let frame = start; frame < end; frame++) writeSegment(data, frame, part, car);
    }
  }
}

function shiftChannel(src, dst, channel, n, offset) {
  for (let i = 0; i < n; i++) {
    const from = i - offset;
    dst[i * CHANNELS + channel] = from >= 0 && from < n ? src[from * CHANNELS + channel] : 0;
  }
}

function closurePositions(data, n, car, ids) {
  const positions = {};
  for (const id of ids) {
    const control = car.controls.find((c) => c.id === id);
    if (!control) continue;
    const ch = control.channels[0];
    const events = [];
    let prev = 0;
    for (let i = 0; i < n; i++) {
      const v = data[i * CHANNELS + ch];
      if (v === prev) continue;
      if (v === 63) events.push({ frame: i, type: "open" });
      else if (v === 191) events.push({ frame: i, type: "close" });
      else if (v === 127) events.push({ frame: i, type: "dance" });
      else if (prev === 127 && v === 0) events.push({ frame: i, type: "dance-end" });
      else if (v === 255) events.push({ frame: i, type: "stop" });
      prev = v;
    }
    positions[id] = simulateClosure(n, events, control.openMs, control.closeMs, STEP_MS);
  }
  return positions;
}

export function fleetInstruction(options) {
  const number = options.number || 1;
  const total = options.total || number;
  const formation = (FORMATIONS.find((f) => f.id === options.formation) || FORMATIONS[0]).name;
  const pattern = (PATTERNS.find((p) => p.id === options.pattern) || PATTERNS[0]).name;
  const facing = options.facing === "rear" ? "från publiken, så bakljusen syns" : "mot publiken, så framlysen syns";
  return [
    "SKIRNIR LIGHT SHOW STUDIO",
    "Flera bilar, samma start",
    "",
    `Det här paketet är Bil ${number} av ${total}.`,
    `Formation: ${formation}. Mönster: ${pattern}.`,
    `Bil ${number} står ${facing}.`,
    "",
    "Gör så här",
    "",
    "1. Varje bil ska ha ett eget USB-minne. Använd Bil 1.zip i första bilen, Bil 2.zip i andra, och så vidare.",
    "2. Formatera minnet som exFAT eller FAT32. Inte NTFS. Ingen mapp som heter TeslaCam i roten.",
    "3. Lägg mappen LightShow i rot på minnet. I mappen ska det bara ligga lightshow.fseq och ljudfilen.",
    "4. Ljudet är 44,1 kHz. Byt inte takt eller fil efter exporten, då tappar bilarna varandra.",
    "5. Ställ bilarna som på skissen i studion. Numret på bilen ska stämma med filen. Riktningen, mot eller från publiken, ska stämma.",
    "6. I varje bil: Park, Leksakslådan, Ljusshow, Schemalägg show. Välj samma klockslag i alla bilar.",
    "7. Bilarna går på GPS-tid och startar tillsammans. Starta inte en bil för hand och vänta med de andra.",
    "8. Stå inte nära en bil om rörelser är med. Speglar, fönster och baklucka håller sig inom Teslas gräns för antal kommandon.",
    "",
  ].join("\r\n");
}

export function generateFleet(analysis, car, styleId, enabled, seed, options = {}) {
  const count = clampCount(options.count == null ? 4 : options.count);
  const formation = options.formation || "line";
  const pattern = PATTERNS.some((p) => p.id === options.pattern) ? options.pattern : "wave";
  const density = Math.max(0, Math.min(1, options.density == null ? 1 : options.density));
  const strength = Math.max(0, Math.min(1, options.strength == null ? 0 : options.strength));
  const layout = layoutCars(count, formation, options.placements);
  const lampEnabled = new Set(enabled);
  for (const control of car.controls) {
    if (control.kind === "closure") lampEnabled.delete(control.id);
  }
  const master = generateShow(analysis, car, styleId, lampEnabled, seed >>> 0, 1);
  const runs = timingRuns(master, analysis);
  const opts = { strength, density, seed: seed >>> 0 };
  const closureIds = [];
  let closureMaster = null;
  if (options.closures) {
    const closureEnabled = new Set();
    for (const id of CLOSURE_WAVE) {
      if (car.controls.some((c) => c.id === id)) {
        closureEnabled.add(id);
        closureIds.push(id);
      }
    }
    if (closureIds.length) closureMaster = generateShow(analysis, car, styleId, closureEnabled, seed >>> 0, 1);
  }
  const lightChannels = [];
  for (let ch = 0; ch <= 29; ch++) lightChannels.push(ch);
  for (let ch = 46; ch <= 192; ch++) lightChannels.push(ch);

  const cars = layout.map((slot) => {
    const data = new Uint8Array(analysis.n * CHANNELS);
    if (pattern === "barsweep") {
      applySweep(data, runs, slot, layout.length, opts, car);
    } else {
      let kept = 0;
      for (let r = 0; r < runs.length; r++) {
        if (mix(seed >>> 0, r + 17) > density) continue;
        const on = carsForRun(pattern, kept, layout, opts, analysis, runs[r][0]);
        kept++;
        if (!on.includes(slot.index)) continue;
        const [start, end] = runs[r];
        data.set(master.data.subarray(start * CHANNELS, end * CHANNELS), start * CHANNELS);
      }
      if (pattern !== "barsweep") syncGroupedBars(data, analysis.n, car);
    }
    extendShort(data, analysis.n, lightChannels.filter((ch) => ch <= 29));
    if (pattern !== "barsweep") syncGroupedBars(data, analysis.n, car);
    if (closureMaster) {
      const offset = slot.index * 40;
      for (const id of closureIds) {
        const control = car.controls.find((c) => c.id === id);
        shiftChannel(closureMaster.data, data, control.channels[0], analysis.n, offset);
      }
    }
    return {
      ...slot,
      data,
      frames: analysis.n,
      channels: CHANNELS,
      stepMs: STEP_MS,
      positions: closurePositions(data, analysis.n, car, closureIds),
      bpm: master.bpm,
    };
  });
  return { cars, count, formation, pattern, runs, closureIds };
}
