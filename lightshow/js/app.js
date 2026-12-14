import { CARS, GROUPS, STEP_MS, STYLES, carById, defaultEnabled } from "./spec.js";
import { analyze, mp3SampleRate } from "./audio.js";
import { generateShow, generateTestShow, rulesFor } from "./show.js";
import { auditShow, encodeFseq, formatTimedelta } from "./fseq.js";
import { TESLA_RATE, classifyAudio, encodeWav16, wavSampleRate } from "./wav.js";
import { guideDocument, guidePlain } from "./guide.js";
import { drawPreview, drawTimeline } from "./preview.js";
import { drawPhoto, isPhotoShape, viewLevel } from "./photo.js";
import { FORMATIONS, PATTERNS, fleetInstruction, generateFleet, layoutCars } from "./fleet.js";
import { drawFleet, hitCar } from "./fleetview.js";
import { beatSpans, withTempo } from "./tempo.js";
import { applyManualEdits, countEdits, cycleClosure, editorRows, emptyEdits, paintLight } from "./edit.js";
import { mountGrid } from "./grid.js";

const $ = (id) => document.getElementById(id);
const modelsEl = $("models");
const stylesEl = $("styles");
const togglesEl = $("toggles");
const blurbEl = $("blurb");
const drop = $("drop");
const fileInput = $("file");
const playBtn = $("play");
const audio = $("audio");
const view = $("view");
const view2d = $("view2d");
const photoView = $("photo-view");
const frontGlow = $("photo-glow-front");
const rearGlow = $("photo-glow-rear");
const frontCtx = frontGlow ? frontGlow.getContext("2d") : null;
const rearCtx = rearGlow ? rearGlow.getContext("2d") : null;
const fleetCanvas = $("fleet-view");
const fleetCtx = fleetCanvas ? fleetCanvas.getContext("2d") : null;
let photoSide = localStorage.getItem("skirnir.photo") === "rear" ? "rear" : "front";
const time = $("time");
const validatorEl = $("validator");
const downloadBtn = $("download");
const statusEl = $("status");
const fileStatus = $("file-status");
const seedInput = $("seed");

let modelId = localStorage.getItem("skirnir.model") || "modely-juniper";
if (!CARS.some((c) => c.id === modelId)) modelId = "modely-juniper";
let styleId = localStorage.getItem("skirnir.style") || "party";
let testMode = false;
if (!STYLES[styleId]) styleId = "party";
let closuresOn = false;

let sourceFile = null;
let sourceBytes = null;
let sourceKind = null;
let decodedRate = 44100;
let fileRate = null;
let channels = null;
let rawAnalysis = null;
let bpmOverride = null;
let intensity = 1;
let analysis = null;
let show = null;
let baseShow = null;
let edits = emptyEdits();
let undoStack = [];
let redoStack = [];
let gridMode = "paint";
let symmetry = true;
let cellSize = 24;
const collapsed = new Set();
let grid = null;
let gestureBefore = null;
let publishQueued = false;
let tempoNote = "";
let fseq = null;
let audit = null;
let fleetOn = false;
let fleetCount = 4;
let fleetFormation = "line";
let fleetPattern = "wave";
let fleetDensity = 1;
let fleetStrength = 0;
let fleetClosures = false;
let fleetPlacements = [];
let fleetResult = null;
let fleetDrag = null;
let playUrl = null;
let frame = 0;
let timer = 0;

let stage3d = null;
let vctx = null;
const tctx = time.getContext("2d");

function car() { return carById(modelId); }
function seed() { return (Number(seedInput.value) || 1) >>> 0; }
function audioName() {
  if (sourceKind === "mp3") return "lightshow.mp3";
  return "lightshow.wav";
}

function setStatus(text) { statusEl.textContent = text || ""; }

function renderModels() {
  modelsEl.replaceChildren();
  for (const c of CARS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = c.name;
    b.classList.toggle("on", c.id === modelId);
    b.onclick = () => {
      modelId = c.id;
      localStorage.setItem("skirnir.model", modelId);
      edits = emptyEdits();
      undoStack = [];
      redoStack = [];
      renderModels();
      renderToggles();
      renderGuide();
      schedule();
    };
    modelsEl.appendChild(b);
  }
  blurbEl.textContent = car().blurb;
}

function renderStyles() {
  stylesEl.replaceChildren();
  for (const s of Object.values(STYLES)) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = s.name;
    b.classList.toggle("on", s.id === styleId);
    b.onclick = () => {
      styleId = s.id;
      localStorage.setItem("skirnir.style", styleId);
      renderStyles();
      schedule();
    };
    stylesEl.appendChild(b);
  }
}

function renderToggles() {
  const previous = new Map();
  togglesEl.querySelectorAll("[data-control]").forEach((el) => previous.set(el.dataset.control, el.checked));
  const fresh = previous.size === 0;
  togglesEl.replaceChildren();
  const defaults = defaultEnabled(car());
  for (const group of GROUPS) {
    const controls = car().controls.filter((c) => c.group === group.id);
    if (!controls.length) continue;
    const wrap = document.createElement("div");
    wrap.className = "group";
    const h = document.createElement("h3");
    h.textContent = group.title;
    wrap.appendChild(h);
    if (group.id === "closure") {
      const master = document.createElement("label");
      master.className = "master";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.checked = closuresOn;
      box.onchange = () => {
        closuresOn = box.checked;
        togglesEl.querySelectorAll("[data-closure]").forEach((el) => { el.disabled = !closuresOn; });
        schedule();
      };
      const text = document.createElement("span");
      text.innerHTML = "<b>Tillåt rörelser</b><br><small>Av som standard. Kryssa sedan i varje del du vill att bilen ska röra. Stå inte nära.</small>";
      master.append(box, text);
      wrap.appendChild(master);
    }
    for (const control of controls) {
      const label = document.createElement("label");
      label.className = "toggle";
      const box = document.createElement("input");
      box.type = "checkbox";
      box.dataset.control = control.id;
      if (control.kind === "closure") box.dataset.closure = "1";
      const checked = fresh ? control.defaultOn : previous.get(control.id) ?? control.defaultOn;
      box.checked = control.kind === "closure" ? (closuresOn && checked) : checked;
      if (control.kind === "closure" && !closuresOn) {
        box.checked = false;
        box.disabled = true;
      }
      box.onchange = () => schedule();
      const text = document.createElement("span");
      text.textContent = control.label;
      if (control.hint) {
        const small = document.createElement("small");
        small.textContent = control.hint;
        text.appendChild(small);
      }
      label.append(box, text);
      wrap.appendChild(label);
    }
    togglesEl.appendChild(wrap);
  }
}

function enabledSet() {
  const on = new Set();
  togglesEl.querySelectorAll("[data-control]").forEach((el) => {
    if (el.checked && !el.disabled) on.add(el.dataset.control);
  });
  return on;
}

function renderGuide() {
  const name = sourceFile ? audioName() : "lightshow.mp3 eller lightshow.wav";
  const doc = guideDocument({ audioName: name, modelName: car().name });
  const root = $("guide-body");
  root.replaceChildren();
  for (const step of doc.steps) {
    const sec = document.createElement("article");
    sec.className = "step";
    sec.id = step.id;
    const num = document.createElement("div");
    num.className = "num";
    num.textContent = step.n;
    const body = document.createElement("div");
    const h = document.createElement("h3");
    h.textContent = step.title;
    const lead = document.createElement("p");
    lead.className = "lead";
    lead.textContent = step.lead;
    const ol = document.createElement("ol");
    for (const block of step.blocks) {
      const li = document.createElement("li");
      li.textContent = block;
      ol.appendChild(li);
    }
    body.append(h, lead, ol);
    sec.append(num, body);
    root.appendChild(sec);
  }
}

function fit() {
  const d = Math.min(window.devicePixelRatio || 1, 1.6);
  if (stage3d) stage3d.resize();
  else if (view2d) {
    const r = view2d.getBoundingClientRect();
    view2d.width = Math.max(10, Math.round(r.width * d));
    view2d.height = Math.max(10, Math.round(r.height * d));
  }
  if (fleetCanvas && fleetOn) {
    const r = fleetCanvas.getBoundingClientRect();
    fleetCanvas.width = Math.max(10, Math.round(r.width * d));
    fleetCanvas.height = Math.max(10, Math.round(r.height * d));
  }
  const tr = time.getBoundingClientRect();
  time.width = Math.max(10, Math.round(tr.width * d));
  time.height = Math.max(10, Math.round((tr.height || 52) * d));
}

function workingAnalysis() {
  if (!rawAnalysis) return null;
  if (bpmOverride == null) return rawAnalysis;
  return withTempo(rawAnalysis, bpmOverride);
}

function beatList() {
  return beatSpans(analysis).map((span) => span.start);
}

function tuneReadout() {
  const bpm = $("bpm-read");
  const gain = $("gain-read");
  const auto = $("bpm-auto");
  if (gain) gain.textContent = Math.round(intensity * 100) + " %";
  if (auto) auto.classList.toggle("on", bpmOverride == null && !!rawAnalysis);
  if (!analysis) {
    if (bpm) bpm.textContent = "—";
    return;
  }
  const shown = Math.round(analysis.bpm || 0);
  if (bpm) bpm.textContent = bpmOverride == null ? `Automatisk · ${shown}` : String(shown);
}

function gridState() {
  const narrow = window.matchMedia("(max-width: 980px)").matches;
  return {
    label: narrow ? 118 : 176,
    cell: cellSize,
    mode: gridMode,
    spans: beatSpans(analysis),
    rows: analysis ? editorRows(car(), enabledSet()) : [],
    collapsed,
    show,
    edits,
    analysis,
    frame,
  };
}

function gridNote(extra) {
  const el = $("grid-note");
  if (!el) return;
  el.classList.toggle("warn", !!extra);
  if (!analysis) {
    el.textContent = "Lägg in en ljudfil så kan du måla slag för slag.";
    return;
  }
  if (testMode) {
    el.textContent = "Testshowen går inte att måla i. Välj en stil om du vill tillbaka till den vanliga showen.";
    return;
  }
  const spans = beatSpans(analysis);
  const bits = [`${spans.length} slag`, clock(analysis.n * STEP_MS / 1000)];
  const changed = countEdits(edits);
  if (changed) bits.push(changed + (changed === 1 ? " ändring" : " ändringar"));
  if (extra) bits.push(extra);
  el.textContent = bits.join(" · ");
}

function beginGesture() {
  gestureBefore = JSON.stringify(edits);
}

function endGesture() {
  if (gestureBefore != null && gestureBefore !== JSON.stringify(edits)) {
    undoStack.push(gestureBefore);
    if (undoStack.length > 40) undoStack.shift();
    redoStack = [];
  }
  gestureBefore = null;
}

function undo() {
  if (!undoStack.length) return;
  redoStack.push(JSON.stringify(edits));
  edits = JSON.parse(undoStack.pop());
  publish();
}

function redo() {
  if (!redoStack.length) return;
  undoStack.push(JSON.stringify(edits));
  edits = JSON.parse(redoStack.pop());
  publish();
}

function onPaint(row, beat, value) {
  if (testMode || !baseShow) return;
  paintLight(edits, row, beat, value, editorRows(car(), enabledSet()), symmetry);
  queuePublish();
}

function onClosure(row, beat) {
  if (testMode || !show) return;
  beginGesture();
  const result = cycleClosure(edits, show, row.control, beat, beatSpans(analysis), editorRows(car(), enabledSet()), symmetry);
  edits = result.edits;
  endGesture();
  publish();
  if (result.error) gridNote(result.error);
}

function toggleGroup(id) {
  if (collapsed.has(id)) collapsed.delete(id);
  else collapsed.add(id);
  if (grid) grid.draw();
}

function seekFrame(frameIndex) {
  if (!show || !audio.src) return;
  audio.currentTime = Math.max(0, frameIndex * STEP_MS / 1000);
  frame = frameAt(audio.currentTime);
  paint();
  if (grid) grid.draw();
}

function applyPhotoSide() {
  const frontFrame = $("frame-front");
  const rearFrame = $("frame-rear");
  const frontBtn = $("photo-front");
  const rearBtn = $("photo-rear");
  if (frontFrame) frontFrame.hidden = photoSide !== "front";
  if (rearFrame) rearFrame.hidden = photoSide !== "rear";
  if (frontBtn) {
    frontBtn.classList.toggle("on", photoSide === "front");
    frontBtn.setAttribute("aria-selected", photoSide === "front" ? "true" : "false");
  }
  if (rearBtn) {
    rearBtn.classList.toggle("on", photoSide === "rear");
    rearBtn.setAttribute("aria-selected", photoSide === "rear" ? "true" : "false");
  }
}

function fleetPlacementsNow() {
  const layout = layoutCars(fleetCount, fleetFormation, fleetPlacements);
  return layout.map((car, i) => ({
    x: fleetPlacements[i] && fleetFormation === "free" ? fleetPlacements[i].x : car.x,
    y: fleetPlacements[i] && fleetFormation === "free" ? fleetPlacements[i].y : car.y,
    facing: fleetPlacements[i] && fleetPlacements[i].facing ? fleetPlacements[i].facing : car.facing,
    rot: car.rot,
  }));
}

function renderFleetControls() {
  const formations = $("fleet-formations");
  const patterns = $("fleet-patterns");
  const facing = $("fleet-facing");
  if (!formations || !patterns) return;
  formations.replaceChildren();
  for (const item of FORMATIONS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = item.name;
    b.classList.toggle("on", item.id === fleetFormation);
    b.addEventListener("click", () => {
      fleetFormation = item.id;
      renderFleetControls();
      schedule();
    });
    formations.appendChild(b);
  }
  patterns.replaceChildren();
  for (const item of PATTERNS) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = item.name;
    b.classList.toggle("on", item.id === fleetPattern);
    b.addEventListener("click", () => {
      fleetPattern = item.id;
      renderFleetControls();
      schedule();
    });
    patterns.appendChild(b);
  }
  if (!facing) return;
  facing.replaceChildren();
  const layout = layoutCars(fleetCount, fleetFormation, fleetPlacementsNow());
  for (const car of layout) {
    const b = document.createElement("button");
    b.type = "button";
    b.textContent = `Bil ${car.number}: ${car.facing === "rear" ? "från publiken" : "mot publiken"}`;
    b.addEventListener("click", () => {
      const next = car.facing === "rear" ? "front" : "rear";
      fleetPlacements[car.index] = {
        ...(fleetPlacements[car.index] || {}),
        x: car.x,
        y: car.y,
        facing: next,
      };
      renderFleetControls();
      schedule();
    });
    facing.appendChild(b);
  }
}

function renderFleetCard() {
  const card = $("fleet-card");
  if (!card) return;
  const sample = (fleetResult && fleetResult.cars[0]) || { number: 1, facing: "front" };
  card.textContent = fleetInstruction({
    number: sample.number,
    total: fleetCount,
    formation: fleetFormation,
    pattern: fleetPattern,
    facing: sample.facing,
  });
}

function fleetPreview() {
  const layout = layoutCars(fleetCount, fleetFormation, fleetPlacementsNow());
  if (!fleetResult) return { cars: layout };
  return {
    cars: fleetResult.cars.map((slot, i) => ({
      ...slot,
      x: layout[i].x,
      y: layout[i].y,
      facing: layout[i].facing,
      rot: layout[i].rot,
    })),
  };
}

function paintFleet() {
  if (!fleetCtx || !fleetCanvas) return;
  const rect = fleetCanvas.getBoundingClientRect();
  if (rect.width > 20 && rect.height > 20) {
    const d = Math.min(window.devicePixelRatio || 1, 1.6);
    const nextW = Math.max(10, Math.round(rect.width * d));
    const nextH = Math.max(10, Math.round(rect.height * d));
    if (fleetCanvas.width !== nextW || fleetCanvas.height !== nextH) {
      fleetCanvas.width = nextW;
      fleetCanvas.height = nextH;
    }
  }
  const images = {
    front: document.querySelector("#frame-front img"),
    rear: document.querySelector("#frame-rear img"),
  };
  drawFleet(fleetCtx, fleetCanvas.width, fleetCanvas.height, images, fleetPreview(), car(), frame);
}

function paintPhoto() {
  const ctx = photoSide === "rear" ? rearCtx : frontCtx;
  if (ctx) drawPhoto(ctx, car(), show, frame, photoSide);
  const other = photoSide === "front" ? "rear" : "front";
  const btn = $(other === "rear" ? "photo-rear" : "photo-front");
  if (btn) btn.classList.toggle("hot", !!(show && viewLevel(car(), show, frame, other) > 0.04));
}

function paint() {
  const photo = isPhotoShape(car().shape);
  const caption = $("view-caption");
  if (fleetCanvas) fleetCanvas.hidden = !fleetOn;
  if (fleetOn) {
    if (photoView) photoView.hidden = true;
    if (view) view.hidden = true;
    if (view2d) view2d.hidden = true;
    const reset = $("reset-view");
    if (reset) reset.hidden = true;
    const fallback = $("view-fallback");
    if (fallback) fallback.hidden = true;
    if (caption) {
      const formation = FORMATIONS.find((item) => item.id === fleetFormation);
      caption.textContent = `Flera bilar · ${formation ? formation.name : ""}`;
    }
    paintFleet();
    drawTimeline(tctx, time.width, time.height, analysis && analysis.env, frame, show ? show.frames : 0, analysis ? beatList() : null);
    return;
  }
  if (photoView) photoView.hidden = !photo;
  if (view) view.hidden = photo || !stage3d;
  if (view2d) view2d.hidden = photo || !!stage3d;
  const reset = $("reset-view");
  if (reset) reset.hidden = photo || !stage3d;
  const fallback = $("view-fallback");
  if (fallback && photo) fallback.hidden = true;
  if (caption) {
    caption.textContent = photo
      ? `${car().name} · ${photoSide === "rear" ? "bak" : "fram"}`
      : stage3d
        ? `${car().name} · dra för att vrida`
        : car().name;
  }
  const thumb = $("skirnir-thumb");
  if (thumb) thumb.hidden = true;
  if (photo) {
    applyPhotoSide();
    paintPhoto();
  } else if (stage3d) {
    stage3d.sync(car(), show, frame);
    stage3d.render();
  } else if (vctx) {
    drawPreview(vctx, view2d.width, view2d.height, car(), show, frame);
  }
  drawTimeline(tctx, time.width, time.height, analysis && analysis.env, frame, show ? show.frames : 0, analysis ? beatList() : null);
}

function clock(t) {
  if (!Number.isFinite(t)) t = 0;
  const s = Math.floor(t % 60);
  const m = Math.floor(t / 60);
  return `${m}:${String(s).padStart(2, "0")}`;
}

function frameAt(seconds) {
  if (!show) return 0;
  return Math.max(0, Math.min(show.frames - 1, Math.floor(seconds * 1000 / STEP_MS)));
}

function loop() {
  if (audio && !audio.paused && audio.src) {
    frame = frameAt(audio.currentTime);
    $("clock").textContent = `${clock(audio.currentTime)} / ${clock(audio.duration || 0)}`;
    if (fleetOn) {
      paintFleet();
    } else if (isPhotoShape(car().shape)) {
      paintPhoto();
    } else if (!stage3d && vctx) {
      drawPreview(vctx, view2d.width, view2d.height, car(), show, frame);
    }
    drawTimeline(tctx, time.width, time.height, analysis && analysis.env, frame, show ? show.frames : 0, analysis ? beatList() : null);
    if (grid) {
      grid.reveal(frame);
      grid.draw();
    }
  }
  if (stage3d && !fleetOn && !isPhotoShape(car().shape) && !document.hidden) {
    stage3d.sync(car(), show, frame);
    stage3d.render();
  }
  requestAnimationFrame(loop);
}

function showAudit() {
  validatorEl.classList.remove("ok", "bad");
  const bits = [];
  const h = document.createElement("h2");
  h.textContent = "Kontroll";
  bits.push(h);
  if (!audit) {
    const p = document.createElement("p");
    p.className = "note";
    p.textContent = "Samma krav som Teslas validator.py, plus kanalvärden och rörelsegränser.";
    bits.push(p);
  } else {
    validatorEl.classList.add(audit.ok ? "ok" : "bad");
    const p = document.createElement("p");
    p.textContent = audit.officialOk
      ? `Godkänd. ${audit.frameCount} bildrutor, ${audit.stepTime} ms, längd ${formatTimedelta(audit.durationS)}.`
      : "Filen klarade inte Teslas validator.";
    bits.push(p);
    const code = document.createElement("code");
    code.textContent = audit.message;
    bits.push(code);
    for (const w of audit.warnings || []) {
      const el = document.createElement("p");
      el.className = "warn";
      el.textContent = w;
      bits.push(el);
    }
    for (const e of audit.errors || []) {
      const el = document.createElement("p");
      el.className = "err";
      el.textContent = e;
      bits.push(el);
    }
    if (audit.counts && audit.counts.length) {
      const el = document.createElement("p");
      el.className = "note";
      el.textContent = audit.counts.map((c) => `${c.label}: ${c.used} av ${c.limit}`).join(" · ");
      bits.push(el);
    }
  }
  validatorEl.replaceChildren(...bits);
  downloadBtn.disabled = !(audit && audit.ok && fseq);
  downloadBtn.textContent = fleetOn ? "Ladda ner alla bilar" : "Ladda ner ZIP";
}

function schedule() {
  testMode = false;
  clearTimeout(timer);
  timer = setTimeout(rebuild, 60);
}

function renderTestList(current) {
  const list = $("test-list");
  const btn = $("testshow");
  if (btn) btn.classList.toggle("on", !!(current && current.test));
  if (!list) return;
  if (!current || !current.test) {
    list.hidden = true;
    list.replaceChildren();
    return;
  }
  const items = [];
  for (const step of current.steps || []) {
    const hit = current.schedule.find((row) => row.label === step.label);
    const li = document.createElement("li");
    li.textContent = hit
      ? `${clock(hit.start * STEP_MS / 1000)} ${step.label}`
      : `– ${step.label} (låten är för kort för det här steget)`;
    items.push(li);
  }
  list.replaceChildren(...items);
  list.hidden = items.length === 0;
}

function queuePublish() {
  if (publishQueued) return;
  publishQueued = true;
  requestAnimationFrame(() => {
    publishQueued = false;
    publish();
  });
}

function fleetEnabledSet(model, enabled) {
  const set = new Set(enabled);
  for (const control of model.controls) if (control.kind === "closure") set.delete(control.id);
  if (fleetClosures) {
    for (const id of ["mirror-l", "mirror-r", "win-lf", "win-rf", "win-lr", "win-rr", "lift"]) {
      if (model.controls.some((control) => control.id === id)) set.add(id);
    }
  }
  return set;
}

function fleetAudioPack() {
  const known = fileRate || decodedRate;
  if ((sourceKind === "mp3" || sourceKind === "wav") && known === TESLA_RATE && sourceBytes) {
    return { name: audioName(), bytes: sourceBytes };
  }
  if (channels) return { name: "lightshow.wav", bytes: encodeWav16(channels, decodedRate, TESLA_RATE) };
  return { name: audioName(), bytes: sourceBytes };
}

function publishFleet() {
  const model = car();
  const enabled = fleetEnabledSet(model, enabledSet());
  fleetResult = generateFleet(analysis, model, styleId, enabledSet(), seed(), {
    count: fleetCount,
    formation: fleetFormation,
    pattern: fleetPattern,
    density: fleetDensity,
    strength: fleetStrength,
    closures: fleetClosures,
    placements: fleetPlacementsNow(),
  });
  const pack = fleetAudioPack();
  const audits = fleetResult.cars.map((slot) => auditShow(encodeFseq(slot.data, 200, STEP_MS, pack.name), rulesFor(model, enabled)));
  const errors = [];
  for (let i = 0; i < audits.length; i++) {
    for (const error of audits[i].errors || []) errors.push(`Bil ${i + 1}: ${error}`);
  }
  const first = audits[0];
  audit = {
    ok: audits.every((item) => item.ok),
    officialOk: audits.every((item) => item.officialOk),
    frameCount: first ? first.frameCount : 0,
    stepTime: first ? first.stepTime : STEP_MS,
    durationS: first ? first.durationS : 0,
    message: audits.every((item) => item.ok)
      ? `${audits.length} bilar godkända, ${first.frameCount} bildrutor, 20 ms, 44,1 kHz.`
      : "Någon bil klarade inte kontrollen.",
    errors,
    warnings: [],
    counts: [],
  };
  show = fleetResult.cars[0];
  fseq = encodeFseq(show.data, 200, STEP_MS, pack.name);
  showAudit();
  renderFleetCard();
  renderFleetControls();
  paint();
  gridNote();
}

function publish() {
  if (fleetOn && !testMode) {
    if (!analysis) return;
    publishFleet();
    return;
  }
  const model = car();
  const enabled = testMode
    ? new Set(model.controls.filter((c) => c.kind !== "closure").map((c) => c.id))
    : enabledSet();
  if (!baseShow) {
    show = null;
    fseq = null;
    audit = null;
    showAudit();
    paint();
    gridNote();
    if (grid) grid.draw();
    return;
  }
  show = testMode ? baseShow : applyManualEdits(baseShow, analysis, model, edits, editorRows(model, enabled), beatSpans(analysis));
  const name = audioName();
  fseq = encodeFseq(show.data, 200, STEP_MS, name);
  audit = auditShow(fseq, rulesFor(model, enabled));
  showAudit();
  renderTestList(show);
  paint();
  gridNote();
  if (grid) grid.draw();
}

function rebuild() {
  renderGuide();
  analysis = workingAnalysis();
  tuneReadout();
  if (!analysis) {
    show = null;
    baseShow = null;
    fseq = null;
    audit = null;
    renderTestList(null);
    paint();
    showAudit();
    gridNote();
    if (grid) grid.draw();
    return;
  }
  setStatus(testMode ? "Bygger testshowen…" : fleetOn ? "Bygger showen för alla bilar…" : "Bygger ljusshowen…");
  const model = car();
  const enabled = testMode
    ? new Set(model.controls.filter((c) => c.kind !== "closure").map((c) => c.id))
    : enabledSet();
  baseShow = testMode ? generateTestShow(analysis.n, model) : generateShow(analysis, model, styleId, enabled, seed(), intensity);
  publish();
  const name = audioName();
  const extra = [];
  if (testMode) {
    extra.push("Testshow: varje kanal tänds ensam i 0,8 sekunder, sedan 0,4 sekunder släckt. Inga fönster eller luckor. Ordningen står under kanalerna och upprepas om låten är längre.");
  } else {
    if (analysis.fallback) extra.push("Ingen tydlig takt hittades, så en lugn puls används.");
    if (analysis.truncated) extra.push("Låten är längre än 4 timmar och klipptes där, som Tesla kräver.");
    if (show.bpm && !analysis.fallback) extra.push(`Takt cirka ${Math.round(show.bpm)} slag i minuten.`);
    if (intensity < 0.999) extra.push(`Styrka ${Math.round(intensity * 100)} %.`);
    if (fleetOn && fleetResult) extra.push(`${fleetResult.cars.length} bilar, samma ljud och samma starttid. Ljudet är 44,1 kHz.`);
    if (tempoNote) extra.push(tempoNote);
  }
  if (sourceKind === "mp3" || sourceKind === "wav") {
    const known = fileRate || decodedRate;
    if (fleetOn && known !== TESLA_RATE) {
      extra.push(`Filen är ${known || "okänd"} Hz och görs om till lightshow.wav, 44 100 Hz, så bilarna håller samma takt.`);
    } else {
      extra.push(`${sourceKind === "mp3" ? "MP3" : "WAV"} läggs in oförändrad som ${name}.`);
      if (fileRate && fileRate !== TESLA_RATE) {
        extra.push(`Filen är ${fileRate} Hz. Tesla vill ha 44 100 Hz, annars kan ljudet hamna ur takt.`);
      }
    }
  } else if (sourceKind) {
    extra.push(`Ljudet görs om till ${name}, 16-bitars PCM, 44 100 Hz.`);
  }
  setStatus(extra.join(" "));
  tempoNote = "";
  if (grid) requestAnimationFrame(() => grid.resize());
}

async function useFile(file) {
  if (!file) return;
  sourceFile = file;
  const kindGuess = classifyAudio(file);
  fileStatus.textContent = "Läser " + file.name + "…";
  setStatus("");
  playBtn.disabled = true;
  try {
    const buf = await file.arrayBuffer();
    sourceBytes = new Uint8Array(buf);
    const Ctx = window.AudioContext || window.webkitAudioContext;
    const ctx = new Ctx();
    let decoded;
    try {
      decoded = await ctx.decodeAudioData(buf.slice(0));
    } catch (err) {
      await ctx.close().catch(() => {});
      throw new Error("Webbläsaren kunde inte läsa filen. Använd MP3, WAV, FLAC, OGG eller M4A/AAC.");
    }
    decodedRate = decoded.sampleRate;
    channels = [];
    const take = Math.min(2, decoded.numberOfChannels);
    for (let c = 0; c < take; c++) channels.push(new Float32Array(decoded.getChannelData(c)));
    const mono = new Float32Array(channels[0].length);
    if (channels.length === 1) mono.set(channels[0]);
    else for (let i = 0; i < mono.length; i++) mono[i] = (channels[0][i] + channels[1][i]) * 0.5;
    await ctx.close().catch(() => {});

    sourceKind = kindGuess === "unknown" ? "convert" : kindGuess;
    fileRate = sourceKind === "mp3" ? mp3SampleRate(sourceBytes) : sourceKind === "wav" ? wavSampleRate(sourceBytes) : TESLA_RATE;

    if (playUrl) URL.revokeObjectURL(playUrl);
    if (sourceKind === "mp3" || sourceKind === "wav") {
      playUrl = URL.createObjectURL(file);
    } else {
      const wav = encodeWav16(channels, decodedRate, TESLA_RATE);
      playUrl = URL.createObjectURL(new Blob([wav], { type: "audio/wav" }));
    }
    audio.src = playUrl;
    audio.volume = Number($("vol").value) / 100;

    fileStatus.textContent = "Hittar takten…";
    rawAnalysis = await analyze(mono, decodedRate, STEP_MS, (p) => {
      fileStatus.textContent = "Hittar takten… " + Math.round(p * 100) + " %";
    });
    bpmOverride = null;
    edits = emptyEdits();
    undoStack = [];
    redoStack = [];
    const bpm = $("bpm");
    if (bpm) {
      bpm.disabled = false;
      bpm.value = String(Math.max(60, Math.min(200, Math.round(rawAnalysis.bpm || 120))));
    }
    analysis = rawAnalysis;
    const dur = (analysis.n * STEP_MS / 1000);
    const kindLabel = sourceKind === "mp3" ? "MP3, oförändrad" : sourceKind === "wav" ? "WAV, oförändrad" : "görs om till WAV";
    fileStatus.textContent = `${file.name} · ${clock(dur)} · ${kindLabel}`;
    playBtn.disabled = false;
    rebuild();
  } catch (err) {
    rawAnalysis = null;
    bpmOverride = null;
    analysis = null;
    show = null;
    baseShow = null;
    edits = emptyEdits();
    fseq = null;
    audit = null;
    const bpm = $("bpm");
    if (bpm) bpm.disabled = true;
    fileStatus.textContent = err.message || String(err);
    playBtn.disabled = true;
    showAudit();
    gridNote();
    paint();
    if (grid) grid.draw();
  }
}

async function oneCarZip(slot, pack, total) {
  const zip = new JSZip();
  const folder = zip.folder("LightShow");
  const fseqBytes = encodeFseq(slot.data, 200, STEP_MS, pack.name);
  folder.file("lightshow.fseq", fseqBytes);
  folder.file(pack.name, pack.bytes);
  zip.file("LASMIG.txt", "\uFEFF" + fleetInstruction({
    number: slot.number,
    total,
    formation: fleetFormation,
    pattern: fleetPattern,
    facing: slot.facing,
  }));
  return zip.generateAsync({ type: "uint8array" });
}

function saveBlob(bytes, filename, type) {
  const blob = bytes instanceof Blob ? bytes : new Blob([bytes], { type: type || "application/zip" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

async function downloadFleet() {
  if (!audit || !audit.ok || !fleetResult || !sourceBytes) return;
  setStatus("Packar en ZIP per bil…");
  const pack = fleetAudioPack();
  const master = new JSZip();
  master.file("LAS-ALLA.txt", "\uFEFF" + fleetInstruction({
    number: 1,
    total: fleetResult.cars.length,
    formation: fleetFormation,
    pattern: fleetPattern,
    facing: "front",
  }));
  for (const slot of fleetResult.cars) {
    const bytes = await oneCarZip(slot, pack, fleetResult.cars.length);
    master.file(`Bil ${slot.number}.zip`, bytes);
  }
  const blob = await master.generateAsync({ type: "blob" });
  saveBlob(blob, "Skirnir-flerbilar.zip");
  setStatus(`ZIP med ${fleetResult.cars.length} bilar nedladdad. Varje Bil N.zip läggs på sitt eget USB-minne. Schemalägg samma tid i alla bilar. Ljudet är 44,1 kHz.`);
}

async function download() {
  if (fleetOn && fleetResult) {
    await downloadFleet();
    return;
  }
  if (!audit || !audit.ok || !fseq || !sourceBytes) return;
  setStatus("Packar ZIP…");
  const name = audioName();
  let audioBytes = sourceBytes;
  if (sourceKind !== "mp3" && sourceKind !== "wav") {
    audioBytes = encodeWav16(channels, decodedRate, TESLA_RATE);
  }
  const zip = new JSZip();
  const folder = zip.folder("LightShow");
  folder.file("lightshow.fseq", fseq);
  folder.file(name, audioBytes);
  const text = "\uFEFF" + guidePlain({ audioName: name, modelName: car().name });
  zip.file("LASMIG.txt", text);
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "Skirnir-LightShow.zip";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  setStatus("ZIP nedladdad. Packa upp och lägg mappen LightShow i rot på USB-minnet. Läs LASMIG.txt.");
}

drop.addEventListener("dragover", (e) => { e.preventDefault(); drop.classList.add("over"); });
drop.addEventListener("dragleave", () => drop.classList.remove("over"));
drop.addEventListener("drop", (e) => {
  e.preventDefault();
  drop.classList.remove("over");
  const f = e.dataTransfer.files && e.dataTransfer.files[0];
  if (f) useFile(f);
});
fileInput.addEventListener("change", () => {
  if (fileInput.files[0]) useFile(fileInput.files[0]);
});
playBtn.addEventListener("click", async () => {
  if (!audio.src) return;
  if (audio.paused) {
    try { await audio.play(); playBtn.textContent = "Paus"; }
    catch (err) { setStatus("Kunde inte spela ljudet: " + err.message); }
  } else {
    audio.pause();
    playBtn.textContent = "Spela";
  }
});
audio.addEventListener("ended", () => { playBtn.textContent = "Spela"; });
audio.addEventListener("pause", () => { if (audio.ended || audio.paused) playBtn.textContent = "Spela"; });
$("vol").addEventListener("input", () => { audio.volume = Number($("vol").value) / 100; });
function setTempo(next) {
  const before = analysis && analysis.beatPeriod;
  bpmOverride = next;
  const upcoming = workingAnalysis();
  tempoNote = "";
  if (before != null && upcoming && upcoming.beatPeriod !== before && countEdits(edits)) {
    edits = emptyEdits();
    undoStack = [];
    redoStack = [];
    tempoNote = "Ny takt. Ritade ändringar togs bort, eftersom slagen flyttade sig.";
  }
  schedule();
}
$("bpm").addEventListener("input", () => setTempo(Number($("bpm").value)));
$("bpm-auto").addEventListener("click", () => {
  if (rawAnalysis) {
    $("bpm").value = String(Math.max(60, Math.min(200, Math.round(rawAnalysis.bpm || 120))));
  }
  setTempo(null);
});
$("gain").addEventListener("input", () => {
  intensity = Number($("gain").value) / 100;
  $("gain-read").textContent = $("gain").value + " %";
  schedule();
});
$("mode-paint").addEventListener("click", () => {
  gridMode = "paint";
  $("mode-paint").classList.add("on");
  $("mode-erase").classList.remove("on");
});
$("mode-erase").addEventListener("click", () => {
  gridMode = "erase";
  $("mode-erase").classList.add("on");
  $("mode-paint").classList.remove("on");
});
$("mode-symmetry").addEventListener("click", () => {
  symmetry = !symmetry;
  $("mode-symmetry").classList.toggle("on", symmetry);
});
$("grid-undo").addEventListener("click", undo);
$("grid-redo").addEventListener("click", redo);
$("grid-clear").addEventListener("click", () => {
  if (!countEdits(edits)) return;
  undoStack.push(JSON.stringify(edits));
  redoStack = [];
  edits = emptyEdits();
  publish();
});
$("grid-prev").addEventListener("click", () => { if (grid) grid.page(-1); });
$("grid-next").addEventListener("click", () => { if (grid) grid.page(1); });
$("grid-zoom").addEventListener("input", () => {
  cellSize = Number($("grid-zoom").value);
  if (grid) grid.resize();
});
seedInput.addEventListener("change", schedule);
$("reseed").addEventListener("click", () => {
  seedInput.value = String(1 + Math.floor(Math.random() * 999999));
  schedule();
});
function choosePhoto(side) {
  photoSide = side === "rear" ? "rear" : "front";
  localStorage.setItem("skirnir.photo", photoSide);
  applyPhotoSide();
  paint();
}
const frontPhotoBtn = $("photo-front");
const rearPhotoBtn = $("photo-rear");
if (frontPhotoBtn) frontPhotoBtn.addEventListener("click", () => choosePhoto("front"));
if (rearPhotoBtn) rearPhotoBtn.addEventListener("click", () => choosePhoto("rear"));
const fleetOnInput = $("fleet-on");
if (fleetOnInput) {
  fleetOnInput.addEventListener("change", () => {
    fleetOn = fleetOnInput.checked;
    const body = $("fleet-body");
    if (body) body.hidden = !fleetOn;
    renderFleetControls();
    renderFleetCard();
    schedule();
    requestAnimationFrame(() => { fit(); paint(); });
  });
}
const fleetCountInput = $("fleet-count");
if (fleetCountInput) {
  fleetCountInput.addEventListener("input", () => {
    fleetCount = Number(fleetCountInput.value);
    $("fleet-count-read").textContent = String(fleetCount);
    renderFleetControls();
    schedule();
  });
}
const fleetDensityInput = $("fleet-density");
if (fleetDensityInput) {
  fleetDensityInput.addEventListener("input", () => {
    fleetDensity = Number(fleetDensityInput.value) / 100;
    $("fleet-density-read").textContent = fleetDensityInput.value + " %";
    schedule();
  });
}
const fleetWidthInput = $("fleet-width");
if (fleetWidthInput) {
  fleetWidthInput.addEventListener("input", () => {
    fleetStrength = Number(fleetWidthInput.value) / 100;
    $("fleet-width-read").textContent = fleetWidthInput.value + " %";
    schedule();
  });
}
const fleetClosureInput = $("fleet-closures");
if (fleetClosureInput) {
  fleetClosureInput.addEventListener("change", () => {
    fleetClosures = fleetClosureInput.checked;
    schedule();
  });
}
if (fleetCanvas) {
  fleetCanvas.addEventListener("pointerdown", (event) => {
    if (!fleetOn || fleetFormation !== "free") return;
    const rect = fleetCanvas.getBoundingClientRect();
    const x = (event.clientX - rect.left) * fleetCanvas.width / rect.width;
    const y = (event.clientY - rect.top) * fleetCanvas.height / rect.height;
    const index = hitCar(x, y);
    if (index < 0) return;
    fleetDrag = { index, x: event.clientX, y: event.clientY, moved: false };
    fleetCanvas.setPointerCapture(event.pointerId);
  });
  fleetCanvas.addEventListener("pointermove", (event) => {
    if (!fleetDrag) return;
    const dx = event.clientX - fleetDrag.x;
    const dy = event.clientY - fleetDrag.y;
    if (Math.hypot(dx, dy) > 4) fleetDrag.moved = true;
    const rect = fleetCanvas.getBoundingClientRect();
    const current = fleetPlacements[fleetDrag.index] || layoutCars(fleetCount, "free", fleetPlacements)[fleetDrag.index];
    fleetPlacements[fleetDrag.index] = {
      ...current,
      x: Math.max(0.16, Math.min(0.84, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0.14, Math.min(0.78, (event.clientY - rect.top) / rect.height)),
    };
    paintFleet();
  });
  fleetCanvas.addEventListener("pointerup", () => {
    if (!fleetDrag) return;
    const drag = fleetDrag;
    fleetDrag = null;
    if (!drag.moved) {
      const current = fleetPlacements[drag.index] || layoutCars(fleetCount, "free", fleetPlacements)[drag.index];
      fleetPlacements[drag.index] = {
        ...current,
        facing: current.facing === "rear" ? "front" : "rear",
      };
      renderFleetControls();
    }
    schedule();
  });
}
$("testshow").addEventListener("click", () => {
  if (!analysis) {
    setStatus("Lägg in en ljudfil först. Testshowen måste vara lika lång som låten.");
    return;
  }
  testMode = true;
  clearTimeout(timer);
  rebuild();
});
time.addEventListener("click", (e) => {
  if (!show || !audio.duration) return;
  const r = time.getBoundingClientRect();
  const t = ((e.clientX - r.left) / r.width) * audio.duration;
  audio.currentTime = Math.max(0, t);
  frame = frameAt(audio.currentTime);
  paint();
});
downloadBtn.addEventListener("click", download);
$("reset-view").addEventListener("click", () => { if (stage3d) stage3d.reset(); });
window.addEventListener("resize", () => { fit(); paint(); });
document.addEventListener("fullscreenchange", () => {
  const btn = $("fullscreen");
  if (btn) btn.textContent = document.fullscreenElement ? "Stäng" : "Helskärm";
  requestAnimationFrame(() => { fit(); paint(); });
});
const stageEl = document.querySelector(".view-stage");
if (stageEl && "ResizeObserver" in window) {
  new ResizeObserver(() => { fit(); paint(); }).observe(stageEl);
}
const fsBtn = $("fullscreen");
if (fsBtn && stageEl) {
  fsBtn.addEventListener("click", () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else stageEl.requestFullscreen();
  });
}
document.addEventListener("keydown", (e) => {
  const tag = e.target.tagName;
  if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ" && tag !== "INPUT" && tag !== "TEXTAREA") {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (e.code === "Space" && tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "BUTTON") {
    e.preventDefault();
    playBtn.click();
  }
});
window.addEventListener("scroll", () => {
  $("top").classList.toggle("scrolled", window.scrollY > 8);
}, { passive: true });

async function boot() {
  try {
    const { createStage } = await import("./preview3d.js");
    stage3d = createStage(view);
  } catch (err) {
    console.warn("3D-förhandsvisning kunde inte startas", err);
    stage3d = null;
  }
  if (!stage3d) {
    view.hidden = true;
    view2d.hidden = false;
    $("reset-view").hidden = true;
    $("view-fallback").hidden = false;
    vctx = view2d.getContext("2d");
  }
  renderModels();
  renderStyles();
  renderToggles();
  renderGuide();
  renderFleetControls();
  renderFleetCard();
  grid = mountGrid({
    canvas: $("grid"),
    scrollX: $("grid-xs"),
    scrollY: $("grid-ys"),
    sizerX: $("grid-x-sizer"),
    sizerY: $("grid-y-sizer"),
  }, {
    get: gridState,
    begin: beginGesture,
    end: endGesture,
    paint: onPaint,
    closure: onClosure,
    toggle: toggleGroup,
    seek: seekFrame,
  });
  fit();
  paint();
  showAudit();
  requestAnimationFrame(loop);
}
boot();
