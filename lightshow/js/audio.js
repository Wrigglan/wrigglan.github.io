// Offline beat and band analysis. One pass over mono PCM, frames aligned to the show step.

function makeBiquad(type, freq, q, sampleRate) {
  const w0 = 2 * Math.PI * Math.min(freq, sampleRate * 0.45) / sampleRate;
  const cs = Math.cos(w0);
  const sn = Math.sin(w0);
  const alpha = sn / (2 * q);
  let b0, b1, b2, a0, a1, a2;
  if (type === "lowpass") {
    b0 = (1 - cs) / 2;
    b1 = 1 - cs;
    b2 = (1 - cs) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cs;
    a2 = 1 - alpha;
  } else if (type === "highpass") {
    b0 = (1 + cs) / 2;
    b1 = -(1 + cs);
    b2 = (1 + cs) / 2;
    a0 = 1 + alpha;
    a1 = -2 * cs;
    a2 = 1 - alpha;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
    a0 = 1 + alpha;
    a1 = -2 * cs;
    a2 = 1 - alpha;
  }
  b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}

function percentile(arr, p) {
  const n = arr.length;
  if (!n) return 1;
  const copy = new Float32Array(arr);
  copy.sort();
  const idx = Math.min(n - 1, Math.max(0, Math.floor(p * (n - 1))));
  return copy[idx] || 0;
}

function normalize(arr) {
  const scale = percentile(arr, 0.95);
  const div = scale > 1e-8 ? scale : 1;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i] / div;
    arr[i] = v < 0 ? 0 : v > 1.5 ? 1.5 : v;
  }
}

export async function analyze(samples, sampleRate, stepMs, onProgress) {
  const step = stepMs / 1000;
  const maxN = Math.floor(4 * 60 * 60 * 1000 / stepMs);
  let n = Math.max(1, Math.round(samples.length / sampleRate / step));
  let truncated = false;
  if (n > maxN) {
    n = maxN;
    truncated = true;
  }
  const frameLen = samples.length / Math.max(1, Math.round(samples.length / sampleRate / step));
  const bass = new Float32Array(n);
  const mid = new Float32Array(n);
  const high = new Float32Array(n);
  const env = new Float32Array(n);
  const low = makeBiquad("lowpass", 140, 0.707, sampleRate);
  const band = makeBiquad("bandpass", 900, 0.7, sampleRate);
  const highp = makeBiquad("highpass", 2800, 0.707, sampleRate);

  let accB = 0, accM = 0, accH = 0, accE = 0, count = 0, fi = 0;
  let next = frameLen;
  const limit = Math.min(samples.length, Math.ceil(n * frameLen));
  for (let i = 0; i < limit; i++) {
    const x = samples[i];
    const b = low(x);
    const m = band(x);
    const h = highp(x);
    accB += b * b;
    accM += m * m;
    accH += h * h;
    accE += x * x;
    count++;
    if (i + 1 >= next && fi < n) {
      bass[fi] = accB / count;
      mid[fi] = accM / count;
      high[fi] = accH / count;
      env[fi] = accE / count;
      accB = accM = accH = accE = 0;
      count = 0;
      fi++;
      next += frameLen;
    }
    if (onProgress && (i & 0x1fffff) === 0) {
      onProgress(i / limit);
      await new Promise((r) => setTimeout(r, 0));
    }
  }

  normalize(bass);
  normalize(mid);
  normalize(high);
  normalize(env);

  const onset = new Float32Array(n);
  for (let i = 1; i < n; i++) {
    const d = (bass[i] - bass[i - 1]) * 1.5 + (mid[i] - mid[i - 1]) * 0.7 + (high[i] - high[i - 1]) * 0.4;
    onset[i] = d > 0 ? d : 0;
  }

  const minLag = Math.max(2, Math.round(60 / 180 / step));
  const maxLag = Math.max(minLag + 1, Math.round(60 / 70 / step));
  let bestLag = minLag;
  let bestScore = 0;
  if (n > maxLag + 4) {
    for (let lag = minLag; lag <= maxLag; lag++) {
      let s = 0;
      const stepI = n > 8000 ? 3 : 1;
      for (let i = 0; i + lag < n; i += stepI) s += onset[i] * onset[i + lag];
      const bpm = 60 / (lag * step);
      const prefer = 1 - Math.min(0.3, Math.abs(bpm - 118) / 350);
      s *= prefer;
      if (s > bestScore) {
        bestScore = s;
        bestLag = lag;
      }
    }
  }

  let bestPhase = 0;
  let bestPhaseScore = -1;
  const phaseLimit = Math.min(bestLag, n);
  for (let p = 0; p < phaseLimit; p++) {
    let s = 0;
    for (let i = p; i < n; i += bestLag) s += onset[i];
    if (s > bestPhaseScore) {
      bestPhaseScore = s;
      bestPhase = p;
    }
  }

  const isBeat = new Uint8Array(n);
  for (let i = bestPhase; i < n; i += bestLag) {
    let k = i;
    for (let d = -2; d <= 2; d++) {
      const j = i + d;
      if (j > 0 && j < n - 1 && onset[j] > onset[k]) k = j;
    }
    if (onset[k] > 0.06 || bass[k] > 0.45) isBeat[k] = 1;
  }

  let beatFrames = [];
  for (let i = 0; i < n; i++) if (isBeat[i]) beatFrames.push(i);
  let fallback = false;
  if (beatFrames.length < 4) {
    fallback = true;
    isBeat.fill(0);
    const every = Math.max(8, Math.round(1 / step));
    for (let i = every; i < n; i += every) {
      isBeat[i] = 1;
      bass[i] = Math.max(bass[i], 0.6);
      mid[i] = Math.max(mid[i], 0.45);
      high[i] = Math.max(high[i], 0.35);
      env[i] = Math.max(env[i], 0.4);
    }
    beatFrames = [];
    for (let i = 0; i < n; i++) if (isBeat[i]) beatFrames.push(i);
    bestLag = every;
  }

  const isSub = new Uint8Array(n);
  for (let b = 0; b < beatFrames.length - 1; b++) {
    const midF = (beatFrames[b] + beatFrames[b + 1]) >> 1;
    if (midF > beatFrames[b] + 2 && midF < beatFrames[b + 1] - 2) isSub[midF] = 1;
  }
  const beatIndex = new Int16Array(n);
  let bi = -1;
  for (let i = 0; i < n; i++) {
    if (isBeat[i]) bi++;
    beatIndex[i] = Math.max(0, bi);
  }
  const phrase = new Uint8Array(n);
  for (let b = 0; b < beatFrames.length; b += 4) phrase[beatFrames[b]] = 1;

  const isOnset = new Uint8Array(n);
  for (let i = 1; i < n - 1; i++) {
    if (onset[i] > 0.16 && onset[i] >= onset[i - 1] && onset[i] >= onset[i + 1]) isOnset[i] = 1;
  }

  const slow = new Float32Array(n);
  const alpha = 1 - Math.exp(-step / 1.4);
  let s = 0;
  for (let i = 0; i < n; i++) {
    s += (env[i] - s) * alpha;
    slow[i] = s;
  }
  const drop = new Uint8Array(n);
  let lastDrop = -100000;
  const minDropGap = Math.round(8 / step);
  const look = Math.round(1.5 / step);
  for (let i = 2; i < n; i++) {
    if (i - lastDrop < minDropGap) continue;
    const prev = slow[Math.max(0, i - look)];
    if (isBeat[i] && bass[i] > 0.58 && onset[i] > 0.18 && bass[i] > prev * 1.28) {
      drop[i] = 1;
      lastDrop = i;
    }
  }

  const bpm = 60 / (bestLag * step);
  return {
    n, stepMs, sampleRate, truncated, fallback, bpm,
    bass, mid, high, env, onset, isBeat, isSub, isOnset,
    beatIndex, beatPeriod: bestLag, drop, phrase,
  };
}

export function mp3SampleRate(buffer) {
  const u = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const rates = {
    3: [44100, 48000, 32000],
    2: [22050, 24000, 16000],
    0: [11025, 12000, 8000],
  };
  const bitrates = {
    3: {
      1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
      2: [0, 32, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320, 384],
      3: [0, 32, 64, 96, 128, 160, 192, 224, 256, 288, 320, 352, 384, 416, 448],
    },
    2: {
      1: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
      2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
      3: [0, 32, 48, 56, 64, 80, 96, 112, 128, 144, 160, 176, 192, 224, 256],
    },
  };
  bitrates[0] = bitrates[2];
  function frameAt(i) {
    if (i < 0 || i + 4 > u.length) return null;
    if (u[i] !== 0xff || (u[i + 1] & 0xe0) !== 0xe0) return null;
    const ver = (u[i + 1] >> 3) & 3;
    const layer = (u[i + 1] >> 1) & 3;
    const brIdx = (u[i + 2] >> 4) & 15;
    const srIdx = (u[i + 2] >> 2) & 3;
    const table = bitrates[ver] && bitrates[ver][layer];
    if (!table || !rates[ver] || layer === 0 || srIdx === 3 || brIdx === 0 || brIdx === 15) return null;
    const rate = rates[ver][srIdx];
    const bitrate = table[brIdx] * 1000;
    const padding = (u[i + 2] >> 1) & 1;
    let size;
    if (layer === 3) size = Math.floor((12 * bitrate / rate + padding) * 4);
    else if (ver !== 3 && layer === 1) size = Math.floor(72 * bitrate / rate) + padding;
    else size = Math.floor(144 * bitrate / rate) + padding;
    if (size < 24) return null;
    return { rate, size };
  }
  const end = Math.min(u.length - 4, 400000);
  for (let i = 0; i < end; i++) {
    const frame = frameAt(i);
    if (!frame) continue;
    const next = frameAt(i + frame.size);
    if (next && next.rate === frame.rate) return frame.rate;
  }
  return null;
}
