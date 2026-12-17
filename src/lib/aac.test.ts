import assert from 'node:assert/strict';
import { test } from 'node:test';

import { aacToM4a, toShape } from './aac.ts';

// One raw AAC frame: LC, 44.1 kHz, mono, no checksum.
function frame(payload: number[]) {
  const length = payload.length + 7;
  return [0xff, 0xf1, 0x50, 0x40 | (length >> 11), (length >> 3) & 0xff, ((length & 7) << 5) | 0x1f, 0xfc, ...payload];
}

const find = (bytes: Uint8Array, type: string) => Buffer.from(bytes).indexOf(type);

test('repackages frames with an index that points at the audio', () => {
  const result = aacToM4a(Uint8Array.from([...frame([1, 2, 3]), ...frame([4, 5])]))!;
  const { m4a } = result;
  const view = new DataView(m4a.buffer);

  const mdat = find(m4a, 'mdat');
  assert.deepEqual([...m4a.subarray(mdat + 4)], [1, 2, 3, 4, 5]);
  assert.equal(view.getUint32(find(m4a, 'stco') + 12), mdat + 4);

  const stsz = find(m4a, 'stsz');
  assert.deepEqual([12, 16, 20].map((o) => view.getUint32(stsz + o)), [2, 3, 2]); // count, then sizes
  assert.equal(result.durationMs, Math.round((2 * 1024 * 1000) / 44100));
});

test('drops a half-written last frame, which is what a crash leaves behind', () => {
  const cut = Uint8Array.from([...frame([1, 2, 3]), ...frame([4, 5]).slice(0, 8)]);
  const { m4a } = aacToM4a(cut)!;
  assert.deepEqual([...m4a.subarray(find(m4a, 'mdat') + 4)], [1, 2, 3]);
});

test('draws loud and quiet parts as tall and short bars', () => {
  const shape = toShape([...Array(640).fill(110), ...Array(640).fill(170)]);
  assert.equal(shape.length, 64);
  assert.deepEqual([shape[0], shape[31], shape[32], shape[63]], [0, 0, 1, 1]);
  // Shorter than the number of bars, and perfectly even: still 64 real numbers.
  assert.ok(toShape([120, 120]).every((v) => v >= 0 && v <= 1));
});

test('returns null for anything that is not raw AAC', () => {
  assert.equal(aacToM4a(new Uint8Array(0)), null);
  assert.equal(aacToM4a(Uint8Array.from(Buffer.from('\0\0\0 ftypM4A '))), null);
});
