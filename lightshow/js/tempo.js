// Even beat grid on top of an existing analysis. The audio bands stay as they were.

export function withTempo(analysis, bpm) {
  const requested = Number(bpm);
  if (!analysis || !Number.isFinite(requested) || requested <= 0) return analysis;
  const step = analysis.stepMs / 1000;
  const lag = Math.max(2, Math.round(60 / requested / step));
  const n = analysis.n;
  const onset = analysis.onset;
  let bestPhase = 0;
  let bestScore = -1;
  const phaseLimit = Math.min(lag, n);
  for (let p = 0; p < phaseLimit; p++) {
    let score = 0;
    for (let i = p; i < n; i += lag) score += onset[i] || 0;
    if (score > bestScore) {
      bestScore = score;
      bestPhase = p;
    }
  }

  const isBeat = new Uint8Array(n);
  for (let i = bestPhase; i < n; i += lag) isBeat[i] = 1;

  const beatFrames = [];
  for (let i = 0; i < n; i++) if (isBeat[i]) beatFrames.push(i);

  const isSub = new Uint8Array(n);
  for (let b = 0; b < beatFrames.length - 1; b++) {
    const mid = (beatFrames[b] + beatFrames[b + 1]) >> 1;
    if (mid > beatFrames[b] + 2 && mid < beatFrames[b + 1] - 2) isSub[mid] = 1;
  }

  const beatIndex = new Int16Array(n);
  let bi = -1;
  for (let i = 0; i < n; i++) {
    if (isBeat[i]) bi++;
    beatIndex[i] = Math.max(0, bi);
  }

  const phrase = new Uint8Array(n);
  for (let b = 0; b < beatFrames.length; b += 4) phrase[beatFrames[b]] = 1;

  const drop = new Uint8Array(n);
  const slow = analysis.env;
  let lastDrop = -100000;
  const minDropGap = Math.round(8 / step);
  const look = Math.round(1.5 / step);
  for (let i = 2; i < n; i++) {
    if (i - lastDrop < minDropGap) continue;
    const prev = slow[Math.max(0, i - look)] || 0;
    const bass = analysis.bass[i] || 0;
    const hit = analysis.onset[i] || 0;
    if (isBeat[i] && bass > 0.58 && hit > 0.18 && bass > prev * 1.28) {
      drop[i] = 1;
      lastDrop = i;
    }
  }

  return {
    ...analysis,
    isBeat,
    isSub,
    beatIndex,
    phrase,
    drop,
    beatPeriod: lag,
    bpm: 60 / (lag * step),
    fallback: false,
  };
}

export function beatSpans(analysis) {
  const spans = [];
  if (!analysis) return spans;
  const frames = [];
  for (let i = 0; i < analysis.n; i++) if (analysis.isBeat[i]) frames.push(i);
  if (!frames.length) {
    const lag = Math.max(2, analysis.beatPeriod || 25);
    for (let i = 0; i < analysis.n; i += lag) frames.push(i);
  }
  for (let b = 0; b < frames.length; b++) {
    const start = frames[b];
    const next = b + 1 < frames.length ? frames[b + 1] : Math.min(analysis.n, start + (analysis.beatPeriod || 25));
    spans.push({ start, end: Math.max(start + 1, next) });
  }
  return spans;
}

export function beatAtFrame(spans, frame) {
  let lo = 0;
  let hi = spans.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const span = spans[mid];
    if (frame < span.start) hi = mid - 1;
    else if (frame >= span.end) lo = mid + 1;
    else return mid;
  }
  return -1;
}
