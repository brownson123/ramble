// Repackages a raw AAC recording (.aac, "ADTS") as .m4a. No imports, so `node --test` can run the tests.
//
// Why: an .m4a is unreadable until its index is written at the very end, so a crash mid-recording loses
// everything. Raw AAC survives a crash, but has no index, so players guess its length (22% off in testing)
// and tap-to-play lands in the wrong place. So Ramble records .aac and adds the index afterwards.

const SAMPLES_PER_FRAME = 1024;
const SAMPLE_RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];

// Returns null if the bytes aren't raw AAC (or hold no complete frame). A half-written last frame is dropped.
export function aacToM4a(aac: Uint8Array): { m4a: Uint8Array; durationMs: number; shape: number[] } | null {
  const frames: { start: number; size: number }[] = [];
  const gains: number[] = [];
  let pos = 0;
  while (pos + 7 <= aac.length && aac[pos] === 0xff && (aac[pos + 1] & 0xf6) === 0xf0) {
    const header = aac[pos + 1] & 1 ? 7 : 9; // 9 when there's a checksum
    const length = ((aac[pos + 3] & 3) << 11) | (aac[pos + 4] << 3) | (aac[pos + 5] >> 5);
    if (length <= header || pos + length > aac.length) break;
    const start = pos + header;
    frames.push({ start, size: length - header });
    // Each mono frame opens with its volume setting: 3 bits of type (0), 4 of tag, then 8 of gain.
    const mono = aac[start] >> 5 === 0;
    gains.push(mono ? ((aac[start] & 1) << 7) | (aac[start + 1] >> 1) : (gains.at(-1) ?? 0));
    pos += length;
  }
  const sampleRate = SAMPLE_RATES[(aac[2] >> 2) & 15];
  if (frames.length === 0 || !sampleRate) return null;

  const objectType = (aac[2] >> 6) + 1;
  const channels = ((aac[2] & 1) << 2) | (aac[3] >> 6);
  const audioConfig = (objectType << 11) | (((aac[2] >> 2) & 15) << 7) | (channels << 3);
  const samples = frames.length * SAMPLES_PER_FRAME;
  const audioBytes = frames.reduce((sum, f) => sum + f.size, 0);

  const ftyp = box('ftyp', ascii('M4A '), u32(0), ascii('M4A mp42isom'));
  const moovAt = (audioOffset: number) =>
    box(
      'moov',
      box('mvhd', u32(0, 0, 0, sampleRate, samples, 0x10000), u16(0x100, 0), u32(0, 0), MATRIX, zeros(24), u32(2)),
      box(
        'trak',
        box('tkhd', u32(7, 0, 0, 1, 0, samples, 0, 0), u16(0, 0, 0x100, 0), MATRIX, u32(0, 0)),
        box(
          'mdia',
          box('mdhd', u32(0, 0, 0, sampleRate, samples), u16(0x55c4, 0)), // language "und"
          box('hdlr', u32(0, 0), ascii('soun'), zeros(13)),
          box(
            'minf',
            box('smhd', zeros(8)),
            box('dinf', box('dref', u32(0, 1), box('url ', u32(1)))),
            box(
              'stbl',
              box('stsd', u32(0, 1), sampleEntry(channels, sampleRate, audioConfig)),
              box('stts', u32(0, 1, frames.length, SAMPLES_PER_FRAME)),
              box('stsc', u32(0, 1, 1, frames.length, 1)),
              box('stsz', u32(0, 0, frames.length), u32List(frames.map((f) => f.size))),
              box('stco', u32(0, 1, audioOffset)),
            ),
          ),
        ),
      ),
    );
  // The offset doesn't change moov's size, so measure once and build again with the real value.
  const moov = moovAt(ftyp.length + moovAt(0).length + 8);

  const m4a = new Uint8Array(ftyp.length + moov.length + 8 + audioBytes);
  m4a.set(ftyp, 0);
  m4a.set(moov, ftyp.length);
  let out = ftyp.length + moov.length;
  m4a.set(u32(8 + audioBytes), out);
  m4a.set(ascii('mdat'), out + 4);
  out += 8;
  for (const f of frames) {
    m4a.set(aac.subarray(f.start, f.start + f.size), out);
    out += f.size;
  }
  return { m4a, durationMs: Math.round((samples / sampleRate) * 1000), shape: toShape(gains) };
}

const BARS = 64;
const MIN_RANGE = 24; // gain steps of 1.5 dB; stops a near-silent recording from being drawn as loud

// How loud the recording is over time, as 64 bars from 0 to 1. It follows the real waveform closely for speech,
// and needs no decoding, so it also works for a recording rescued after a crash.
export function toShape(gains: number[]): number[] {
  const bars = Array.from({ length: BARS }, (_, i) => {
    const from = Math.floor((i * gains.length) / BARS);
    const part = gains.slice(from, Math.max(from + 1, Math.floor(((i + 1) * gains.length) / BARS)));
    return part.reduce((sum, g) => sum + g, 0) / part.length;
  });
  const sorted = [...bars].sort((a, b) => a - b);
  const high = sorted[Math.floor(BARS * 0.97)];
  const low = Math.min(sorted[Math.floor(BARS * 0.03)], high - MIN_RANGE);
  return bars.map((b) => Math.round(Math.min(1, Math.max(0, (b - low) / (high - low))) ** 1.4 * 100) / 100);
}

function sampleEntry(channels: number, sampleRate: number, audioConfig: number) {
  const tag = (id: number, ...body: Uint8Array[]) => {
    const content = concat(body);
    return concat([Uint8Array.of(id, content.length), content]);
  };
  const decoder = tag(4, Uint8Array.of(0x40, 0x15, 0, 0, 0), u32(0, 0), tag(5, u16(audioConfig)));
  const esds = box('esds', u32(0), tag(3, Uint8Array.of(0, 0, 0), decoder, tag(6, Uint8Array.of(2))));
  return box('mp4a', zeros(6), u16(1), zeros(8), u16(channels, 16, 0, 0), u32(sampleRate * 65536), esds);
}

const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);

function box(type: string, ...parts: Uint8Array[]) {
  const body = concat(parts);
  return concat([u32(body.length + 8), ascii(type), body]);
}

function concat(parts: Uint8Array[]) {
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

function u32(...values: number[]) {
  return u32List(values);
}

// Takes an array because 20 minutes is ~52,000 frames, too many to spread as arguments.
function u32List(values: number[]) {
  const view = new DataView(new ArrayBuffer(values.length * 4));
  values.forEach((v, i) => view.setUint32(i * 4, v));
  return new Uint8Array(view.buffer);
}

function u16(...values: number[]) {
  const view = new DataView(new ArrayBuffer(values.length * 2));
  values.forEach((v, i) => view.setUint16(i * 2, v));
  return new Uint8Array(view.buffer);
}

function ascii(s: string) {
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

function zeros(n: number) {
  return new Uint8Array(n);
}
