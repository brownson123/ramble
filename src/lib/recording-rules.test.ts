import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatDuration,
  meterToLevel,
  MIN_DURATION_MS,
  shouldKeep,
  toRelativePath,
} from './recording-rules.ts';

test('discards accidental taps under one second', () => {
  assert.equal(shouldKeep(MIN_DURATION_MS - 1), false);
  assert.equal(shouldKeep(MIN_DURATION_MS), true);
});

test('meter levels stay between a visible floor and 1', () => {
  assert.equal(meterToLevel(undefined), 0.05);
  assert.equal(meterToLevel(-160), 0.05);
  assert.equal(meterToLevel(0), 1);
  assert.equal(meterToLevel(-25), 0.5);
  assert.equal(meterToLevel(Number.NEGATIVE_INFINITY), 0.05);
});

test('formats durations as m:ss', () => {
  assert.equal(formatDuration(0), '0:00');
  assert.equal(formatDuration(65_400), '1:05');
  assert.equal(formatDuration(20 * 60_000), '20:00');
});

test('stores recordings relative to the document directory', () => {
  const doc = 'file:///var/mobile/Containers/Data/Application/ABC/Documents/';
  assert.equal(toRelativePath(`${doc}ExpoAudio/n1.m4a`, doc), 'ExpoAudio/n1.m4a');
  assert.equal(toRelativePath(`${doc}ExpoAudio/n1.m4a`, doc.slice(0, -1)), 'ExpoAudio/n1.m4a');
  assert.throws(() => toRelativePath('file:///tmp/n1.m4a', doc));
});
