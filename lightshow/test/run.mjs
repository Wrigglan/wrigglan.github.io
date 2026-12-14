import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CARS, STEP_MS, STYLES, defaultEnabled } from "../js/spec.js";
import { stripBarLevels } from "../js/preview.js";
import { channelAnchor } from "../js/photo.js";
import { analyze, mp3SampleRate } from "../js/audio.js";
import { generateShow, generateTestShow, rulesFor } from "../js/show.js";
import { auditShow, encodeFseq, validateFseq } from "../js/fseq.js";
import { encodeWav16, packageTeslaAudio, wavSampleRate, TESLA_RATE } from "../js/wav.js";
import { guidePlain } from "../js/guide.js";
import { beatSpans, withTempo } from "../js/tempo.js";
import { applyManualEdits, cycleClosure, editorRows, emptyEdits, paintLight } from "../js/edit.js";
import { carsForRun, fleetInstruction, generateFleet, layoutCars, triangleIndex } from "../js/fleet.js";

const validator = process.env.VALIDATOR || "/tmp/light-show/validator.py";
let failed = 0;
function check(cond, msg) {
  if (!cond) {
    failed++;
    console.error("FAIL", msg);
  }
}

function kicks(seconds = 16, rate = 44100) {
  const n = rate * seconds;
  const samples = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / rate;
    const ph = t % 0.5;
    const kick = Math.exp(-ph * 28) * Math.sin(2 * Math.PI * 70 * t);
    const hat = (t % 0.25) < 0.01 ? Math.sin(i * 12.3) * 0.25 : 0;
    samples[i] = kick * 0.85 + hat;
  }
  return samples;
}

function pythonValidate(bytes) {
  const dir = mkdtempSync(join(tmpdir(), "fseq-"));
  const path = join(dir, "lightshow.fseq");
  writeFileSync(path, bytes);
  const run = spawnSync("python3", [validator, path], { input: "\n", encoding: "utf8" });
  return { code: run.status, out: (run.stdout || "") + (run.stderr || "") };
}

const analysis = await analyze(kicks(), 44100, STEP_MS);
check(analysis.n > 100, "analysis frames");
check(analysis.isBeat.some((v) => v), "beats detected");

for (const car of CARS) {
  for (const style of Object.values(STYLES)) {
    for (const withClosures of [false, true]) {
      const enabled = defaultEnabled(car);
      if (withClosures) for (const c of car.controls) if (c.kind === "closure") enabled.add(c.id);
      const show = generateShow(analysis, car, style.id, enabled, 7);
      const fseq = encodeFseq(show.data, 200, STEP_MS, "lightshow.mp3");
      const audit = auditShow(fseq, rulesFor(car, enabled));
      const label = `${car.id}/${style.id}/closures=${withClosures}`;
      check(audit.officialOk, label + " official " + audit.message);
      check(audit.ok, label + " audit " + (audit.errors || []).join("; "));
      if (!withClosures) {
        for (let ch = 30; ch <= 45; ch++) {
          let dirty = false;
          for (let i = 0; i < show.frames; i++) if (show.data[i * 200 + ch]) dirty = true;
          check(!dirty, label + " closure channel " + (ch + 1));
        }
      } else {
        for (const row of audit.counts) check(row.used <= row.limit, label + " limit " + row.label);
      }
    }
  }
}

const y = CARS.find((c) => c.id === "modely");
const yShow = generateShow(analysis, y, "party", defaultEnabled(y), 3);
let bar = 0;
for (let i = 0; i < yShow.frames; i++) for (let ch = 46; ch < 106; ch++) bar = Math.max(bar, yShow.data[i * 200 + ch]);
check(bar === 0, "original Model Y leaves the pixel light bar empty");

const j = CARS.find((c) => c.id === "modely-juniper");
const jShow = generateShow(analysis, j, "party", defaultEnabled(j), 3);
let pixels = 0;
let band = 0;
for (let i = 0; i < jShow.frames; i++) {
  for (let ch = 46; ch < 106; ch++) pixels = Math.max(pixels, jShow.data[i * 200 + ch]);
  band = Math.max(band, jShow.data[i * 200 + 6], jShow.data[i * 200 + 7], jShow.data[i * 200 + 10]);
}
check(pixels === 255, "Juniper front light bar is full on, not a dim chase");
check(band === 255, "Juniper writes 255 on channel 4/6 for the light band");
let headHold = 0;
{
  let run = 0;
  for (let i = 0; i < jShow.frames; i++) {
    const v = jShow.data[i * 200];
    check(v === 0 || v === 255, "Juniper headlight byte " + v);
    run = v ? run + 1 : 0;
    headHold = Math.max(headHold, run);
  }
}
check(headHold >= 20 && headHold <= 20, "Juniper headlights blink for 400 ms, got " + headHold);
{
  let together = true;
  for (let i = 0; i < jShow.frames; i++) {
    const left = jShow.data[i * 200];
    const right = jShow.data[i * 200 + 1];
    const innerL = jShow.data[i * 200 + 2];
    if (left !== right || left !== innerL) together = false;
    if (left !== 0 && left !== 255) together = false;
  }
  check(together, "both headlight beams flash the same 0/255 pattern");
}
let ch5 = 0;
for (let i = 0; i < jShow.frames; i++) ch5 = Math.max(ch5, jShow.data[i * 200 + 8], jShow.data[i * 200 + 9]);
check(ch5 === 255, "Juniper channel 5 blinks with the center bar instead of staying dark");
let midBar = 0;
for (let i = 0; i < jShow.frames; i++) midBar = Math.max(midBar, jShow.data[i * 200 + 11]);
check(midBar === 255, "Juniper writes channel 12, the other center-bar input");
{
  const n = 40;
  const data = new Uint8Array(n * 200);
  const fake = { data, channels: 200, stepMs: 20 };
  for (let i = 0; i < n; i++) data[i * 200 + 6] = 255;
  const left = stripBarLevels(j, fake, 5, 12);
  check(left[0] === 1 && left[11] === 0, "preview bar channel 7 is the left strip");
  data.fill(0);
  for (let i = 0; i < n; i++) data[i * 200 + 10] = 255;
  const mid = stripBarLevels(j, fake, 5, 12);
  check(mid[0] === 0 && mid[6] === 1 && mid[11] === 0, "preview bar channel 11 is the center");
  data.fill(0);
  for (let i = 0; i < n; i++) data[i * 200 + 46] = 255;
  const pixels = stripBarLevels(j, fake, 5, 12);
  check(pixels[0] === 1 && pixels[11] === 0, "pixel channels still light the bar when 7/8/11/12 are off");
}

{
  const leftBar = channelAnchor("front", 6);
  const rightBar = channelAnchor("front", 7);
  const leftBeam = channelAnchor("front", 0);
  const rightBeam = channelAnchor("front", 1);
  check(leftBar && rightBar && leftBar.x > rightBar.x, "front light bar: car left is the near side of the picture");
  check(leftBeam && leftBeam.x > 650, "left headlight sits on the near lamp");
  check(rightBeam === null, "right headlight is hidden on the front three-quarter");
  const nearTail = channelAnchor("rear", 25);
  const farTail = channelAnchor("rear", 26);
  check(nearTail && farTail && nearTail.x > farTail.x, "rear bar: car left is the near tail lamp");
  check(channelAnchor("rear", 29) && channelAnchor("rear", 29).y > 500, "plate lamp sits low, by the plate");
  check(channelAnchor("front", 46).x > channelAnchor("front", 105).x, "front pixel 47 is the car's left end");
  check(channelAnchor("rear", 110).x > channelAnchor("rear", 161).x, "rear pixel 111 is the car's left end");
  check(channelAnchor("front", 20) && channelAnchor("front", 21) === null, "only the near repeater is in the front photo");
}

const testShow = generateTestShow(analysis.n, j);
{
  const seen = new Set();
  for (const step of testShow.steps) for (const ch of step.channels) seen.add(ch);
  check(seen.has(0) && seen.has(46) && seen.has(105) && seen.has(110) && seen.has(161) && seen.has(29), "test show visits both light-bar ends and the plate");
  check(testShow.steps.every((step) => step.channels.length === 1), "test show turns one channel on at a time");
}
check(testShow.steps.length > 20, "test show lists each lamp, got " + testShow.steps.length);
check(testShow.schedule.length > 0, "test show places at least one step");
check(testShow.schedule[0].channels.length === 1, "first test step is a single headlight channel");
let closureDirty = false;
for (let i = 0; i < testShow.frames; i++) {
  for (let ch = 30; ch <= 45; ch++) if (testShow.data[i * 200 + ch]) closureDirty = true;
}
check(!closureDirty, "test show leaves closures at zero");
const testEnabled = new Set(j.controls.filter((c) => c.kind !== "closure").map((c) => c.id));
const testFseq = encodeFseq(testShow.data, 200, STEP_MS, "lightshow.mp3");
const testAudit = auditShow(testFseq, rulesFor(j, testEnabled));
check(testAudit.ok, "test show audit " + (testAudit.errors || []).join("; "));
const testPy = pythonValidate(testFseq);
console.log("--- validator.py (Juniper test show) ---");
console.log(testPy.out.trim());
check(testPy.code === 0, "python validator on test show " + testPy.code);

const h = CARS.find((c) => c.id === "model3-highland");
const hOn = defaultEnabled(h);
check(!hOn.has("signature"), "Highland signature defaults off");
check(hOn.has("ch46"), "Highland light band defaults on");

const wav = encodeWav16([kicks(1), kicks(1)], 48000, TESLA_RATE);
check(wavSampleRate(wav) === 44100, "converted wav is 44.1 kHz");
check(String.fromCharCode(...wav.slice(0, 4)) === "RIFF", "wav magic");

{
  const tone48 = kicks(1, 48000);
  const wav48 = encodeWav16([tone48], 48000, 48000);
  check(wavSampleRate(wav48) === 48000, "single-car fixture wav is 48 kHz");
  const packed48 = packageTeslaAudio({
    kind: "wav",
    fileRate: 48000,
    decodedRate: 48000,
    sourceBytes: wav48,
    channels: [tone48],
  });
  check(packed48.name === "lightshow.wav" && packed48.converted, "48 kHz wav single-car is renamed lightshow.wav");
  check(wavSampleRate(packed48.bytes) === 44100, "48 kHz wav single-car is delivered at 44.1 kHz");
  check(packed48.bytes !== wav48, "48 kHz wav is re-encoded");

  const mp3_32 = readFileSync(new URL("../../motorljud/sounds/v12.mp3", import.meta.url));
  check(mp3SampleRate(mp3_32) === 32000, "single-car fixture mp3 is 32 kHz");
  const packed32 = packageTeslaAudio({
    kind: "mp3",
    fileRate: mp3SampleRate(mp3_32),
    decodedRate: 32000,
    sourceBytes: mp3_32,
    channels: [kicks(1, 32000)],
  });
  check(packed32.name === "lightshow.wav" && packed32.converted, "32 kHz mp3 single-car becomes lightshow.wav");
  check(wavSampleRate(packed32.bytes) === 44100, "32 kHz mp3 single-car is delivered at 44.1 kHz");
  check(String.fromCharCode(...packed32.bytes.slice(0, 4)) === "RIFF", "32 kHz mp3 is no longer passed through");

  const frame = 417;
  const mp3_44 = new Uint8Array(frame * 2);
  mp3_44.set([0xff, 0xfb, 0x90, 0x00], 0);
  mp3_44.set([0xff, 0xfb, 0x90, 0x00], frame);
  check(mp3SampleRate(mp3_44) === 44100, "single-car fixture mp3 is 44.1 kHz");
  const packed44 = packageTeslaAudio({
    kind: "mp3",
    fileRate: mp3SampleRate(mp3_44),
    decodedRate: 44100,
    sourceBytes: mp3_44,
    channels: [kicks(1)],
  });
  check(packed44.name === "lightshow.mp3" && packed44.bytes === mp3_44 && !packed44.converted, "44.1 kHz mp3 is kept as lightshow.mp3 unchanged");

  const unknown = packageTeslaAudio({
    kind: "mp3",
    fileRate: null,
    decodedRate: null,
    sourceBytes: mp3_44,
    channels: [kicks(1)],
  });
  check(unknown.name === "lightshow.wav" && wavSampleRate(unknown.bytes) === 44100, "unknown sample rate is converted to 44.1 kHz wav");

  const note = guidePlain({ audioName: packed32.name, modelName: "Model Y Juniper" });
  check(note.includes("Ljudfil i mappen LightShow: lightshow.wav"), "zip instructions name lightshow.wav");
  check(note.includes("44 100 Hz") && !note.includes("läggs in oförändrade"), "zip instructions say other rates become 44 100 Hz wav");
}

const official = validateFseq(readFileSync("/tmp/light-show/ex/lightshow_example_1_elevator_music/lightshow.fseq"));
check(official.officialOk && official.frameCount === 2247 && official.stepTime === 20, "official example " + official.message);

const sample = generateShow(analysis, j, "party", (() => {
  const s = defaultEnabled(j);
  for (const c of j.controls) if (c.kind === "closure") s.add(c.id);
  return s;
})(), 11);
const sampleFseq = encodeFseq(sample.data, 200, STEP_MS, "lightshow.mp3");
const py = pythonValidate(sampleFseq);
console.log("--- validator.py (synthetic Juniper, closures on) ---");
console.log(py.out.trim());
check(py.code === 0, "python validator exit " + py.code);

const mp3 = "/workspace/motorljud/sounds/v12.mp3";
const pcm = spawnSync("ffmpeg", ["-v", "error", "-i", mp3, "-ac", "1", "-ar", "44100", "-f", "f32le", "-"], { maxBuffer: 64 * 1024 * 1024 });
check(pcm.status === 0, "ffmpeg decode v12.mp3");
const raw = new Float32Array(pcm.stdout.buffer, pcm.stdout.byteOffset, pcm.stdout.byteLength / 4);
const real = await analyze(raw, 44100, STEP_MS);
const realShow = generateShow(real, j, "party", defaultEnabled(j), 1);
const realFseq = encodeFseq(realShow.data, 200, STEP_MS, "lightshow.mp3");
const realAudit = auditShow(realFseq, rulesFor(j, defaultEnabled(j)));
check(realAudit.ok, "v12 audit " + (realAudit.errors || []).join("; "));
const py2 = pythonValidate(realFseq);
console.log("--- validator.py (sounds/v12.mp3, Model Y Juniper, Party) ---");
console.log(py2.out.trim());
check(py2.code === 0, "python validator on v12 " + py2.code);
writeFileSync("/tmp/lightshow-v12.fseq", realFseq);

const same = generateShow(analysis, j, "party", defaultEnabled(j), 3, 1);
check(same.data.every((value, index) => value === jShow.data[index]), "full intensity matches the previous generator");
const thin = generateShow(analysis, j, "party", defaultEnabled(j), 3, 0.15);
let litFull = 0;
let litThin = 0;
for (let i = 0; i < jShow.data.length; i++) {
  if (jShow.data[i]) litFull++;
  if (thin.data[i]) litThin++;
}
check(litThin < litFull, "lower intensity lights fewer bytes");

const detectedBeats = analysis.isBeat.reduce((sum, value) => sum + value, 0);
const timed = withTempo(analysis, 120);
check(analysis.isBeat.reduce((sum, value) => sum + value, 0) === detectedBeats, "tempo override leaves the detected beats alone");
const spans = beatSpans(timed);
check(spans.length > 8, "120 bpm grid has beats");
const lag = spans[1].start - spans[0].start;
check(lag === Math.round(60 / 120 / (STEP_MS / 1000)), "120 bpm is one beat every " + lag + " frames");

const enabled = defaultEnabled(j);
const base = generateShow(timed, j, "party", enabled, 9);
const rows = editorRows(j, enabled);
const manual = emptyEdits();
const left = rows.find((row) => row.id === "outer:0");
const right = rows.find((row) => row.id === "outer:1");
paintLight(manual, left, 0, 1, rows, true);
paintLight(manual, left, 1, 0, rows, true);
check(manual.lights["outer:0"][0] === 1 && manual.lights["outer:1"][0] === 1, "symmetry paints the other headlight");
check(manual.lights["outer:1"][1] === 0, "symmetry also erases the other side");
for (const id of ["ch4-l:*", "ch4-r:*", "ch6:*"]) {
  const row = rows.find((item) => item.id === id);
  paintLight(manual, row, 1, 0, rows, false);
}
const edited = applyManualEdits(base, timed, j, manual, rows, spans);
const beat0 = spans[0];
const beat1 = spans[1];
check(edited.data[beat0.start * 200] === 255, "byte 0, xLights channel 1, is the left outer beam");
check(edited.data[beat0.start * 200 + 1] === 255, "symmetry wrote the right outer beam");
let cleared = true;
for (let frame = beat1.start; frame < beat1.end; frame++) {
  if (edited.data[frame * 200] !== 0 || edited.data[frame * 200 + 1] !== 0) cleared = false;
  if (edited.data[frame * 200 + 46] !== 0) cleared = false;
}
check(cleared, "an erased beat is off, including the Juniper light bar");
const editedFseq = encodeFseq(edited.data, 200, STEP_MS, "lightshow.mp3");
check(String.fromCharCode(...editedFseq.slice(0, 4)) === "PSEQ", "edited file is FSEQ");
const editedView = new DataView(editedFseq.buffer, editedFseq.byteOffset, editedFseq.byteLength);
check(editedView.getUint32(10, true) === 200, "edited file has 200 channels");
check(editedFseq[18] === 20 && editedFseq[20] === 0, "edited file is 20 ms and uncompressed");
check(editedView.getUint32(14, true) === edited.frames, "edited show length still matches the audio");
const editedAudit = auditShow(editedFseq, rulesFor(j, enabled));
check(editedAudit.ok, "edited audit " + (editedAudit.errors || []).join("; "));
const editedPy = pythonValidate(editedFseq);
check(editedPy.code === 0, "python validator on edited show " + editedPy.code);

const closuresOn = new Set(enabled);
const charge = j.controls.find((control) => control.id === "charge");
for (const control of j.controls) if (control.kind === "closure") closuresOn.add(control.id);
const closureRows = editorRows(j, closuresOn);
const closureBase = generateShow(timed, j, "party", closuresOn, 4);
let closureEdits = emptyEdits();
const chargeRow = closureRows.find((row) => row.id === "charge");
for (let beat = 0; beat < 12; beat += 3) {
  const next = cycleClosure(closureEdits, closureBase, charge, beat, spans, closureRows, false);
  if (!next.error && next.edits.closures.charge && next.edits.closures.charge.beats[beat] === "open") {
    closureEdits = next.edits;
  }
}
let opens = 0;
for (const type of Object.values(closureEdits.closures.charge.beats)) if (type === "open") opens++;
check(opens <= charge.limit, "charge port stays within its command limit, got " + opens);
const closureShow = applyManualEdits(closureBase, timed, j, closureEdits, closureRows, spans);
const closureFseq = encodeFseq(closureShow.data, 200, STEP_MS, "lightshow.wav");
const closureAudit = auditShow(closureFseq, rulesFor(j, closuresOn));
check(closureAudit.ok, "hand-placed closures " + (closureAudit.errors || []).join("; "));
check(closureShow.frames === closureBase.frames, "closure edits keep the audio length");

function firstOn(data, n, ch) {
  for (let i = 0; i < n; i++) if (data[i * 200 + ch] >= 128) return i;
  return -1;
}
function shortestOn(data, n, ch) {
  let best = Infinity;
  let run = 0;
  for (let i = 0; i <= n; i++) {
    const on = i < n && data[i * 200 + ch] >= 128;
    if (on) run++;
    else if (run) {
      best = Math.min(best, run);
      run = 0;
    }
  }
  return best;
}

check(triangleIndex(0, 4) === 0 && triangleIndex(3, 4) === 3 && triangleIndex(4, 4) === 2, "wave index goes out and back");
const v12 = readFileSync(new URL("../../motorljud/sounds/v12.mp3", import.meta.url));
check(mp3SampleRate(v12) === 32000, "an mp3 reports its real sample rate, got " + mp3SampleRate(v12));
const line = layoutCars(4, "line");
check(line[0].facing === "front" && line[3].x > line[0].x, "a line faces the audience, left to right");
const vee = layoutCars(4, "v");
check(vee.every((car) => car.x >= 0.16 && car.x <= 0.84), "a V stays inside the stage");
check(vee[0].y < vee[1].y && vee[3].y < vee[2].y, "a V opens toward the audience");
const rowLayout = layoutCars(4, "rows");
check(rowLayout.some((car) => car.facing === "front") && rowLayout.some((car) => car.facing === "rear"), "two rows face each other");
check(carsForRun("wave", 0, line, { strength: 0, seed: 1 }, null, 0).join() === "0", "wave beat 0 is the first car");
check(carsForRun("wave", 1, line, { strength: 0, seed: 1 }, null, 0).join() === "1", "wave beat 1 is the second car");
check(carsForRun("call", 0, line, { strength: 0, seed: 1 }, null, 0).join() === "0,1", "call lights the left half");
check(carsForRun("call", 1, line, { strength: 0, seed: 1 }, null, 0).join() === "2,3", "response lights the right half");

{
  const enabled = defaultEnabled(j);
  const wave = generateFleet(analysis, j, "party", enabled, 3, {
    count: 4, formation: "line", pattern: "wave", density: 1, strength: 0, closures: false,
  });
  check(wave.cars.length === 4, "fleet builds four cars");
  check(wave.cars.every((car) => car.stepMs === 20 && car.frames === analysis.n), "every car shares the 20 ms clock");
  const n = analysis.n;
  const a0 = firstOn(wave.cars[0].data, n, 0);
  const a1 = firstOn(wave.cars[1].data, n, 0);
  check(a0 >= 0 && a1 > a0, "the wave reaches car 2 after car 1, got " + a0 + " then " + a1);
  check(wave.cars[1].data[a0 * 200] === 0 && wave.cars[2].data[a0 * 200] === 0, "only car 1 is lit on the first beat");
  check(wave.cars[0].data[(a1 + 2) * 200] === 0, "car 1 is dark when the wave has moved on");
  check(wave.cars[0].data[a0 * 200 + 10] === wave.cars[0].data[a0 * 200 + 11], "Juniper channel 11 matches channel 12");
  if (wave.cars[0].data[a0 * 200 + 10] >= 128 || wave.cars[0].data[a0 * 200 + 6] >= 128) {
    check(wave.cars[0].data[a0 * 200 + 46] === 255, "the front light bar follows channels 4 and 6");
  }
  for (const slot of wave.cars) {
    for (const ch of [0, 6, 10, 25]) {
      const len = shortestOn(slot.data, n, ch);
      check(len === Infinity || len >= 5, "car " + slot.number + " channel " + (ch + 1) + " stays on at least 100 ms, got " + len);
    }
    const bytes = encodeFseq(slot.data, 200, STEP_MS, "lightshow.mp3");
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const start = view.getUint16(4, true);
    let same = true;
    for (let i = 0; i < slot.data.length; i++) if (bytes[start + i] !== slot.data[i]) same = false;
    check(same, "car " + slot.number + " preview data is the exported fseq");
    const audit = auditShow(bytes, rulesFor(j, enabled));
    check(audit.ok, "car " + slot.number + " wave audit " + (audit.errors || []).join("; "));
  }
  const sweep = generateFleet(analysis, j, "party", enabled, 3, {
    count: 3, formation: "line", pattern: "barsweep", density: 1, strength: 0, closures: false,
  });
  const s0 = firstOn(sweep.cars[0].data, n, 6);
  const s1 = firstOn(sweep.cars[0].data, n, 10);
  const s2 = firstOn(sweep.cars[1].data, n, 6);
  check(s0 >= 0 && s1 > s0 && s2 > s0, "light bar sweep moves from the left third to the center, then the next car");
  check(sweep.cars[0].data[s0 * 200 + 10] === 0 && sweep.cars[1].data[s0 * 200 + 6] === 0, "the sweep starts on one segment");
  const withMove = generateFleet(analysis, j, "party", enabled, 5, {
    count: 3, formation: "line", pattern: "wave", density: 1, strength: 0, closures: true,
  });
  for (const slot of withMove.cars) {
    const bytes = encodeFseq(slot.data, 200, STEP_MS, "lightshow.wav");
    const closureEnabled = new Set(enabled);
    for (const id of withMove.closureIds) closureEnabled.add(id);
    const audit = auditShow(bytes, rulesFor(j, closureEnabled));
    check(audit.ok, "car " + slot.number + " closures " + (audit.errors || []).join("; "));
  }
  const card = fleetInstruction({ number: 2, total: 4, formation: "v", pattern: "pingpong", facing: "rear" });
  check(card.includes("Bil 2 av 4") && card.includes("Schemalägg show") && card.includes("44,1 kHz"), "instruction card names the car, the clock and the sample rate");
}

if (failed) {
  console.error(failed + " checks failed");
  process.exit(1);
}
console.log("All checks passed.");
