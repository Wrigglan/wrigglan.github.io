// Browser-side audio packaging. Tesla plays lightshow.mp3 or lightshow.wav only.
// MP3 and WAV are kept as uploaded. Everything else becomes 16-bit PCM WAV at 44.1 kHz.

export const TESLA_RATE = 44100;

export function classifyAudio(file) {
  const name = (file.name || "").toLowerCase();
  const type = (file.type || "").toLowerCase();
  const ext = name.includes(".") ? name.slice(name.lastIndexOf(".")) : "";
  if (ext === ".mp3" || type === "audio/mpeg" || type === "audio/mp3") return "mp3";
  if (ext === ".wav" || type === "audio/wav" || type === "audio/wave" || type === "audio/x-wav") return "wav";
  const convertExt = new Set([".flac", ".ogg", ".oga", ".m4a", ".aac", ".mp4"]);
  const convertType = new Set(["audio/flac", "audio/x-flac", "audio/ogg", "audio/mp4", "audio/aac", "audio/x-m4a", "audio/mp4a-latm"]);
  if (convertExt.has(ext) || convertType.has(type)) return "convert";
  return "unknown";
}

export function wavSampleRate(buffer) {
  const u = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (u.length < 44) return null;
  if (String.fromCharCode(u[0], u[1], u[2], u[3]) !== "RIFF") return null;
  if (String.fromCharCode(u[8], u[9], u[10], u[11]) !== "WAVE") return null;
  const view = new DataView(u.buffer, u.byteOffset, u.byteLength);
  let o = 12;
  while (o + 8 <= u.length) {
    const id = String.fromCharCode(u[o], u[o + 1], u[o + 2], u[o + 3]);
    const size = view.getUint32(o + 4, true);
    if (id === "fmt " && o + 16 <= u.length) return view.getUint32(o + 12, true);
    o += 8 + size + (size & 1);
  }
  return null;
}

function resample(channel, fromRate, toRate) {
  if (fromRate === toRate) return channel;
  const outLen = Math.max(1, Math.round(channel.length * toRate / fromRate));
  const out = new Float32Array(outLen);
  const ratio = fromRate / toRate;
  const last = channel.length - 1;
  for (let i = 0; i < outLen; i++) {
    const x = i * ratio;
    const i0 = Math.min(last, Math.floor(x));
    const i1 = Math.min(last, i0 + 1);
    const f = x - i0;
    out[i] = channel[i0] * (1 - f) + channel[i1] * f;
  }
  return out;
}

export function encodeWav16(channels, sampleRate, targetRate = TESLA_RATE) {
  const src = channels.slice(0, 2).map((ch) => resample(ch, sampleRate, targetRate));
  const nCh = src.length;
  const frames = src[0].length;
  const block = nCh * 2;
  const dataSize = frames * block;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const write = (off, text) => {
    for (let i = 0; i < text.length; i++) view.setUint8(off + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, nCh, true);
  view.setUint32(24, targetRate, true);
  view.setUint32(28, targetRate * block, true);
  view.setUint16(32, block, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, dataSize, true);
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < nCh; c++) {
      const s = Math.max(-1, Math.min(1, src[c][i] || 0));
      view.setInt16(offset, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
      offset += 2;
    }
  }
  return new Uint8Array(buffer);
}
