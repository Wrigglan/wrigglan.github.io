// Hand edits laid on top of a generated show. Lights are on or off per beat.
// Closures keep Tesla's command bytes and the per-part command ceilings.

import { GROUPS, CHANNELS, CLOSE, DANCE, OPEN, STOP } from "./spec.js";
import { simulateClosure } from "./show.js";

const PAIR = {
  "ch4-l": "ch4-r",
  "ch4-r": "ch4-l",
  "mirror-l": "mirror-r",
  "mirror-r": "mirror-l",
  "win-lf": "win-rf",
  "win-rf": "win-lf",
  "win-lr": "win-rr",
  "win-rr": "win-lr",
  "handle-lf": "handle-rf",
  "handle-rf": "handle-lf",
  "handle-lr": "handle-rr",
  "handle-rr": "handle-lr",
  "door-l": "door-r",
  "door-r": "door-l",
  "falcon-l": "falcon-r",
  "falcon-r": "falcon-l",
};

const COMMAND = {
  open: OPEN,
  close: CLOSE,
  dance: DANCE,
  stop: STOP,
};

export function emptyEdits() {
  return { lights: {}, closures: {} };
}

function sideMark(id) {
  if (!PAIR[id]) return "";
  if (/-l$|-lf$|-lr$/.test(id)) return "V · ";
  if (/-r$|-rf$|-rr$/.test(id)) return "H · ";
  return "";
}

export function editorRows(car, enabled) {
  const rows = [];
  const controls = car.controls.filter((control) => enabled.has(control.id));
  for (const group of GROUPS) {
    const list = controls.filter((control) => control.group === group.id);
    if (!list.length) continue;
    rows.push({ type: "group", id: group.id, title: group.title });
    for (const control of list) {
      if (control.kind === "closure") {
        rows.push({
          type: "closure",
          id: control.id,
          control,
          channels: control.channels.slice(),
          label: sideMark(control.id) + control.label,
          group: group.id,
          pair: PAIR[control.id] || null,
        });
        continue;
      }
      if (control.split && control.channels.length >= 2) {
        control.channels.forEach((ch, index) => {
          const side = index % 2 === 0 ? "V" : "H";
          const pairIndex = index % 2 === 0 ? index + 1 : index - 1;
          rows.push({
            type: "light",
            id: `${control.id}:${index}`,
            control,
            channels: [ch],
            label: `${side} · ${control.label}`,
            group: group.id,
            pair: pairIndex < control.channels.length ? `${control.id}:${pairIndex}` : null,
          });
        });
      } else {
        rows.push({
          type: "light",
          id: `${control.id}:*`,
          control,
          channels: control.channels.slice(),
          label: sideMark(control.id) + control.label,
          group: group.id,
          pair: PAIR[control.id] ? `${PAIR[control.id]}:*` : null,
        });
      }
    }
  }
  return rows;
}

export function paintLight(edits, row, beat, value, rows, symmetry) {
  if (!edits.lights[row.id]) edits.lights[row.id] = {};
  edits.lights[row.id][beat] = value ? 1 : 0;
  if (!symmetry || !row.pair) return;
  const pair = rows.find((item) => item.id === row.pair);
  if (!pair || pair.type !== "light") return;
  if (!edits.lights[pair.id]) edits.lights[pair.id] = {};
  edits.lights[pair.id][beat] = value ? 1 : 0;
}

function commandOrder(control) {
  const order = ["open", "close"];
  if (control.dance) order.push("dance");
  order.push("stop");
  return order;
}

function commandFrame(beat, spans, at) {
  if (at && at[beat] != null) return at[beat];
  return spans[beat] ? spans[beat].start : 0;
}

export function closureProblem(control, beats, spans, stepMs, at) {
  const items = Object.keys(beats).map(Number).filter((beat) => spans[beat]).sort((a, b) => commandFrame(a, spans, at) - commandFrame(b, spans, at));
  if (!control.dance && items.some((beat) => beats[beat] === "dance")) {
    return `${control.label} har inte dans i Teslas spec.`;
  }
  let used = 0;
  for (const beat of items) {
    const type = beats[beat];
    if (type === "open" || type === "close" || type === "dance") used++;
  }
  if (control.limit && used > control.limit) {
    return `${control.label}: ${used} kommandon, gränsen är ${control.limit}.`;
  }
  for (let i = 0; i < items.length - 1; i++) {
    const left = items[i];
    const right = items[i + 1];
    const dt = (commandFrame(right, spans, at) - commandFrame(left, spans, at)) * stepMs;
    const from = beats[left];
    const to = beats[right];
    if (to === "stop") {
      if (dt < 100) return "Stopp behöver ett kort mellanrum.";
      continue;
    }
    if (from === "open" && dt < control.openMs) {
      return `${control.label} hinner inte öppna klart före nästa kommando.`;
    }
    if (from === "close" && dt < control.closeMs) {
      return `${control.label} hinner inte stänga klart före nästa kommando.`;
    }
    if (from === "dance" && dt < 1000) {
      return "Dans behöver minst en sekund.";
    }
    if (from === "stop" && dt < 100) {
      return "Nästa kommando ligger för tätt inpå stopp.";
    }
  }
  return "";
}

function sanitizeBeats(control, beats, spans, stepMs, at) {
  const kept = {};
  const keptAt = {};
  const items = Object.keys(beats).map(Number).filter((beat) => spans[beat]).sort((a, b) => commandFrame(a, spans, at) - commandFrame(b, spans, at));
  for (const beat of items) {
    const trial = { ...kept, [beat]: beats[beat] };
    const trialAt = { ...keptAt };
    if (at && at[beat] != null) trialAt[beat] = at[beat];
    if (!closureProblem(control, trial, spans, stepMs, trialAt)) {
      kept[beat] = beats[beat];
      if (at && at[beat] != null) keptAt[beat] = at[beat];
    }
  }
  return { beats: kept, at: keptAt };
}

export function captureClosure(show, control, spans) {
  const ch = control.channels[0];
  const width = show.channels;
  const beats = {};
  const at = {};
  let prev = 0;
  for (let frame = 0; frame < show.frames; frame++) {
    const value = show.data[frame * width + ch];
    const rising = (value === OPEN || value === DANCE || value === CLOSE || value === STOP) && value !== prev;
    if (rising) {
      let beat = 0;
      for (; beat < spans.length; beat++) {
        if (frame >= spans[beat].start && frame < spans[beat].end) break;
      }
      if (beat < spans.length && beats[beat] == null) {
        beats[beat] = value === OPEN ? "open" : value === DANCE ? "dance" : value === CLOSE ? "close" : "stop";
        at[beat] = frame;
      }
    }
    prev = value;
  }
  return { taken: true, beats, at };
}

function cloneEdits(edits) {
  return {
    lights: edits.lights,
    closures: { ...edits.closures },
  };
}

function assignBeat(edits, show, control, beat, type, spans) {
  const next = cloneEdits(edits);
  const current = next.closures[control.id];
  const state = current
    ? { taken: true, beats: { ...current.beats }, at: { ...(current.at || {}) } }
    : captureClosure(show, control, spans);
  if (!state.at) state.at = {};
  if (type == null) {
    delete state.beats[beat];
    delete state.at[beat];
  } else {
    state.beats[beat] = type;
    if (state.at[beat] == null) state.at[beat] = spans[beat].start;
  }
  const problem = closureProblem(control, state.beats, spans, show.stepMs, state.at);
  if (problem) return { edits, error: problem };
  next.closures[control.id] = state;
  return { edits: next, error: "" };
}

export function cycleClosure(edits, show, control, beat, spans, rows, symmetry) {
  if (!spans[beat]) return { edits, error: "Det slaget finns inte." };
  const order = commandOrder(control);
  const seq = [null, ...order];
  const current = edits.closures[control.id];
  const now = current
    ? (current.beats[beat] || null)
    : (captureClosure(show, control, spans).beats[beat] || null);
  const pos = Math.max(seq.indexOf(now), 0);
  const picked = seq[(pos + 1) % seq.length];
  let result = assignBeat(edits, show, control, beat, picked, spans);
  if (result.error) return result;
  if (symmetry && control && PAIR[control.id]) {
    const pair = rows.find((row) => row.id === PAIR[control.id]);
    if (pair && pair.control) {
      const mirrored = assignBeat(result.edits, show, pair.control, beat, picked, spans);
      if (!mirrored.error) result = { edits: mirrored.edits, error: "" };
      else result = { edits: result.edits, error: mirrored.error };
    }
  }
  return result;
}

function writeSpan(data, channels, start, end, on, frames) {
  const from = Math.max(0, start);
  const to = Math.min(frames, end);
  if (to <= from) return;
  const litUntil = on ? (to - from <= 2 ? from + 1 : to - 2) : from;
  for (let frame = from; frame < to; frame++) {
    const value = frame < litUntil ? 255 : 0;
    for (const ch of channels) data[frame * CHANNELS + ch] = value;
  }
}

function writeClosure(data, control, beats, spans, frames, stepMs, at) {
  const ch = control.channels[0];
  for (let frame = 0; frame < frames; frame++) data[frame * CHANNELS + ch] = 0;
  const items = Object.keys(beats)
    .map(Number)
    .filter((beat) => spans[beat])
    .sort((a, b) => commandFrame(a, spans, at) - commandFrame(b, spans, at));
  const events = [];
  for (let index = 0; index < items.length; index++) {
    const beat = items[index];
    const type = beats[beat];
    const frame = commandFrame(beat, spans, at);
    const value = COMMAND[type];
    if (value == null) continue;
    if (type === "dance") {
      const next = index + 1 < items.length ? commandFrame(items[index + 1], spans, at) : Math.min(frames, frame + Math.round(4000 / stepMs));
      const end = Math.max(frame + 1, next);
      for (let i = frame; i < end && i < frames; i++) data[i * CHANNELS + ch] = DANCE;
      events.push({ frame, type: "dance" });
      events.push({ frame: Math.max(frame + 1, end - 1), type: "dance-end" });
    } else {
      const len = Math.min(5, frames - frame);
      for (let i = 0; i < len; i++) data[(frame + i) * CHANNELS + ch] = value;
      events.push({ frame, type });
    }
  }
  return events;
}

function editedBeats(lights, rows, sources) {
  const beats = new Set();
  for (const row of rows) {
    if (row.type !== "light" || !lights[row.id]) continue;
    if (!row.channels.some((ch) => sources.includes(ch))) continue;
    for (const beat of Object.keys(lights[row.id])) beats.add(+beat);
  }
  return beats;
}

export function applyManualEdits(show, analysis, car, edits, rows, spans) {
  const lights = (edits && edits.lights) || {};
  const closures = (edits && edits.closures) || {};
  const lightIds = Object.keys(lights).filter((id) => lights[id] && Object.keys(lights[id]).length);
  const closureIds = Object.keys(closures);
  if (!lightIds.length && !closureIds.length) return show;

  const data = new Uint8Array(show.data);
  const frames = show.frames;
  const byId = new Map(rows.filter((row) => row.type !== "group").map((row) => [row.id, row]));

  for (const id of lightIds) {
    const row = byId.get(id);
    if (!row || row.type !== "light") continue;
    for (const key of Object.keys(lights[id])) {
      const span = spans[+key];
      if (!span) continue;
      writeSpan(data, row.channels, span.start, span.end, lights[id][key] === 1, frames);
    }
  }

  if (car.linkPark) {
    const aux = car.controls.find((control) => control.id === "aux");
    const marker = car.controls.find((control) => control.id === "marker");
    const auxRows = rows.filter((row) => row.control && row.control.id === "aux");
    const markerRows = rows.filter((row) => row.control && row.control.id === "marker");
    if (aux && marker && auxRows.length && markerRows.length) {
      const beats = new Set();
      for (const row of auxRows) {
        const map = lights[row.id];
        if (!map) continue;
        for (const beat of Object.keys(map)) beats.add(+beat);
      }
      for (const beat of beats) {
        if (markerRows.some((row) => lights[row.id] && lights[row.id][beat] != null)) continue;
        const span = spans[beat];
        if (!span) continue;
        for (let frame = span.start; frame < span.end && frame < frames; frame++) {
          for (let index = 0; index < marker.channels.length; index++) {
            const src = aux.channels[Math.min(index, aux.channels.length - 1)];
            data[frame * CHANNELS + marker.channels[index]] = data[frame * CHANNELS + src];
          }
        }
      }
    }
  }

  if (car.shape === "juniper" || car.shape === "highland" || car.shape === "y" || car.shape === "model3") {
    const gate = (barId, sources) => {
      const bar = rows.find((row) => row.control && row.control.id === barId);
      if (!bar) return;
      const own = lights[bar.id] || {};
      for (const beat of editedBeats(lights, rows, sources)) {
        if (own[beat] != null) continue;
        const span = spans[beat];
        if (!span) continue;
        for (let frame = span.start; frame < span.end && frame < frames; frame++) {
          let on = false;
          for (const ch of sources) if (data[frame * CHANNELS + ch] >= 128) on = true;
          const value = on ? 255 : 0;
          for (const ch of bar.channels) data[frame * CHANNELS + ch] = value;
        }
      }
    };
    gate("front-bar", [6, 7, 10, 11]);
    gate("rear-bar", [24, 25, 26]);
  }

  const positions = { ...show.positions };
  for (const id of closureIds) {
    const row = byId.get(id);
    if (!row || row.type !== "closure") continue;
    const clean = sanitizeBeats(row.control, closures[id].beats || {}, spans, show.stepMs, closures[id].at || {});
    const events = writeClosure(data, row.control, clean.beats, spans, frames, show.stepMs, clean.at);
    positions[id] = simulateClosure(frames, events, row.control.openMs, row.control.closeMs, show.stepMs);
  }

  return { ...show, data, positions };
}

export function countEdits(edits) {
  let count = 0;
  for (const map of Object.values((edits && edits.lights) || {})) count += Object.keys(map).length;
  for (const state of Object.values((edits && edits.closures) || {})) {
    count += Object.keys((state && state.beats) || {}).length;
  }
  return count;
}

export function lightCell(show, row, span, manual) {
  if (manual === 1 || manual === 0) return { on: manual === 1, manual: true };
  const width = show.channels;
  const end = Math.min(span.end, span.start + 6);
  for (let frame = span.start; frame < end; frame++) {
    for (const ch of row.channels) {
      if (show.data[frame * width + ch] >= 128) return { on: true, manual: false };
    }
  }
  return { on: false, manual: false };
}

export function closureCell(show, control, span, beat, state) {
  if (state && state.beats[beat]) return state.beats[beat];
  const ch = control.channels[0];
  const width = show.channels;
  let prev = span.start > 0 ? show.data[(span.start - 1) * width + ch] : 0;
  for (let frame = span.start; frame < span.end; frame++) {
    const value = show.data[frame * width + ch];
    if ((value === OPEN || value === DANCE || value === CLOSE || value === STOP) && value !== prev) {
      if (value === OPEN) return "open";
      if (value === DANCE) return "dance";
      if (value === CLOSE) return "close";
      return "stop";
    }
    prev = value;
  }
  if (show.data[span.start * width + ch] === DANCE) return "dance";
  return null;
}
