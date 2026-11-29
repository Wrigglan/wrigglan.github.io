// FSEQ v2 uncompressed writer and a port of teslamotors/light-show validator.py.
// Header layout matches Tesla's own example files:
// 0 PSEQ, 4 data offset (u16), 6 minor, 7 major, 8 fixed header size (u16),
// 10 channel count (u32), 14 frame count (u32), 18 step ms, 20 compression.

const OFFICIAL_ERRORS = {
  format: "Unknown file format, expected FSEQ v2.0",
  channels: (n) => `Expected 48 or 200 channels, got ${n}`,
  compression: "Expected file format to be V2 Uncompressed",
  duration: (shown) => `Expected total duration to be less than 4 hours, got ${shown}`,
};

export function formatTimedelta(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) seconds = 0;
  const totalUs = Math.round(seconds * 1e6);
  let us = totalUs % 1_000_000;
  let rest = Math.floor(totalUs / 1_000_000);
  const s = rest % 60;
  rest = Math.floor(rest / 60);
  const m = rest % 60;
  const h = Math.floor(rest / 60);
  const base = `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  if (us === 0) return base;
  return `${base}.${String(us).padStart(6, "0")}`;
}

function variableHeader(code, text) {
  const payload = new TextEncoder().encode(text);
  const len = 4 + payload.length;
  const out = new Uint8Array(len);
  out[0] = len & 255;
  out[1] = (len >> 8) & 255;
  out[2] = code.charCodeAt(0);
  out[3] = code.charCodeAt(1);
  out.set(payload, 4);
  return out;
}

export function encodeFseq(frames, channelCount, stepMs, mediaName = "lightshow.mp3") {
  if (channelCount !== 48 && channelCount !== 200) {
    throw new Error("FSEQ channel count must be 48 or 200");
  }
  if (stepMs < 15 || stepMs > 100) throw new Error("Step time must be 15–100 ms");
  if (frames.length % channelCount !== 0) {
    throw new Error("Frame buffer length is not divisible by channel count");
  }
  const frameCount = frames.length / channelCount;
  if (frameCount < 1 || !Number.isInteger(frameCount)) throw new Error("Need at least one frame");

  const safeName = String(mediaName || "lightshow.mp3").replace(/[^\w.\-]/g, "") || "lightshow.mp3";
  const mf = variableHeader("mf", safeName + "\0");
  const sp = variableHeader("sp", "wrigglan lightshow\0");
  const fixed = 32;
  const rawEnd = fixed + mf.length + sp.length;
  const dataOffset = (rawEnd + 3) & ~3;
  const header = new Uint8Array(dataOffset);
  header[0] = 0x50; header[1] = 0x53; header[2] = 0x45; header[3] = 0x51;
  header[4] = dataOffset & 255;
  header[5] = (dataOffset >> 8) & 255;
  header[6] = 0;
  header[7] = 2;
  header[8] = fixed & 255;
  header[9] = (fixed >> 8) & 255;
  const view = new DataView(header.buffer);
  view.setUint32(10, channelCount, true);
  view.setUint32(14, frameCount, true);
  header[18] = stepMs;
  header[20] = 0;
  header.set(mf, fixed);
  header.set(sp, fixed + mf.length);

  const file = new Uint8Array(dataOffset + frames.length);
  file.set(header, 0);
  file.set(frames, dataOffset);
  return file;
}

// Direct port of validator.py, plus the spec's 15–100 ms step range as a separate check.
export function validateFseq(file) {
  const errors = [];
  const warnings = [];
  let channelCount = 0;
  let frameCount = 0;
  let stepTime = 0;
  let minor = 0;
  let major = 0;
  let compression = 0;
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  if (bytes.length < 21) {
    return fail(OFFICIAL_ERRORS.format);
  }
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = view.getUint16(4, true);
  minor = bytes[6];
  major = bytes[7];
  channelCount = view.getUint32(10, true);
  frameCount = view.getUint32(14, true);
  stepTime = bytes[18];
  compression = bytes[20];

  if (magic !== "PSEQ" || start < 24 || frameCount < 1 || stepTime < 15) {
    return fail(OFFICIAL_ERRORS.format);
  }
  if (channelCount !== 48 && channelCount !== 200) {
    return fail(OFFICIAL_ERRORS.channels(channelCount));
  }
  if (compression !== 0) return fail(OFFICIAL_ERRORS.compression);

  const durationS = frameCount * stepTime / 1000;
  if (durationS > 4 * 60 * 60) {
    return fail(OFFICIAL_ERRORS.duration(formatTimedelta(durationS)));
  }
  if ((minor !== 0 && minor !== 2) || major !== 2) {
    warnings.push(
      `FSEQ version is ${major}.${minor}. Only version 2.0 and 2.2 have been validated.`
    );
  }
  if (stepTime > 100) {
    errors.push(`Stegtiden är ${stepTime} ms. Tesla tillåter 15–100 ms.`);
  }
  const expected = start + frameCount * channelCount;
  if (bytes.length < expected) {
    errors.push("Filen är kortare än huvudet säger att bildrutorna ska vara.");
  }

  const message = `Found ${frameCount} frames, step time of ${stepTime} ms for a total duration of ${formatTimedelta(durationS)}.`;
  return {
    ok: errors.length === 0,
    officialOk: true,
    errors,
    warnings,
    frameCount,
    stepTime,
    durationS,
    channelCount,
    minor,
    major,
    compression,
    message,
  };

  function fail(official) {
    return {
      ok: false,
      officialOk: false,
      errors: [official],
      warnings,
      frameCount: frameCount || 0,
      stepTime: stepTime || 0,
      durationS: 0,
      channelCount: channelCount || 0,
      minor, major, compression,
      message: official,
    };
  }
}

const RAMP_VALUES = new Set([0, 25, 51, 76, 178, 204, 229, 255]);
const CLOSURE_VALUES = new Set([0, 63, 127, 191, 255]);

// Extra spec checks the Python script does not do: lamp value sets and closure limits.
export function auditShow(file, rules) {
  const header = validateFseq(file);
  const errors = header.officialOk ? [...header.errors] : [...header.errors];
  const warnings = [...header.warnings];
  const counts = [];
  if (!header.officialOk) {
    return { ...header, errors, warnings, counts };
  }
  const bytes = file instanceof Uint8Array ? file : new Uint8Array(file);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = view.getUint16(4, true);
  const chCount = header.channelCount;
  const n = header.frameCount;
  const data = bytes.subarray(start, start + n * chCount);

  for (const rule of rules) {
    if (rule.mustBeZero) {
      for (const ch of rule.channels) {
        for (let i = 0; i < n; i++) {
          if (data[i * chCount + ch] !== 0) {
            errors.push(`${rule.label} ska vara av, men kanal ${ch + 1} har data.`);
            break;
          }
        }
      }
      continue;
    }
    if (rule.kind === "closure") {
      for (const ch of rule.channels) {
        let used = 0;
        let prev = 0;
        let danced = false;
        for (let i = 0; i < n; i++) {
          const v = data[i * chCount + ch];
          if (!CLOSURE_VALUES.has(v)) {
            errors.push(`${rule.label}: otillåtet värde ${v} på kanal ${ch + 1}.`);
            break;
          }
          if (v === 127) danced = true;
          const isAct = v === 63 || v === 127 || v === 191;
          if (isAct && v !== prev) used++;
          prev = v;
        }
        if (danced && !rule.dance) {
          errors.push(`${rule.label} har inte dans i Teslas spec.`);
        }
        if (rule.limit && used > rule.limit) {
          errors.push(`${rule.label}: ${used} kommandon, gränsen är ${rule.limit}.`);
        }
        counts.push({ label: rule.label, channel: ch + 1, used, limit: rule.limit || 0 });
      }
      continue;
    }
    if (rule.kind === "bool" || rule.kind === "ramp") {
      const allowed = rule.kind === "bool" ? new Set([0, 255]) : RAMP_VALUES;
      for (const ch of rule.channels) {
        for (let i = 0; i < n; i++) {
          const v = data[i * chCount + ch];
          if (!allowed.has(v)) {
            errors.push(`${rule.label}: värdet ${v} är inte giltigt för kanal ${ch + 1}.`);
            break;
          }
        }
      }
    }
  }

  return { ...header, ok: errors.length === 0, errors, warnings, counts };
}
