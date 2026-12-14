import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CARS, STEP_MS, STYLES, defaultEnabled } from "../js/spec.js";
import { stripBarLevels } from "../js/preview.js";
import { channelAnchor } from "../js/photo.js";
import { analyze } from "../js/audio.js";
import { generateShow, generateTestShow, rulesFor } from "../js/show.js";
import { auditShow, encodeFseq, validateFseq } from "../js/fseq.js";
import { encodeWav16, wavSampleRate, TESLA_RATE } from "../js/wav.js";
import { beatSpans, withTempo } from "../js/tempo.js";
import { applyManualEdits, cycleClosure, editorRows, emptyEdits, paintLight } from "../js/edit.js";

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

if (failed) {
  console.error(failed + " checks failed");
  process.exit(1);
}
console.log("All checks passed.");
