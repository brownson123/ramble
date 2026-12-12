// Pure rules for recording. No imports, so `node --test` can run the tests directly.

export const MIN_DURATION_MS = 1_000; // shorter = accidental tap
export const MAX_DURATION_MS = 20 * 60_000;
export const WARN_AT_MS = 19 * 60_000;

export function shouldKeep(durationMs: number): boolean {
  return durationMs >= MIN_DURATION_MS;
}

// Metering is in dBFS (about -160 silence to 0 max). Speech sits roughly in -50..0.
const FLOOR_DB = -50;
export function meterToLevel(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0.05;
  return Math.min(1, Math.max(0.05, (db - FLOOR_DB) / -FLOOR_DB));
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

// iOS can move the app's container on update, so store paths relative to the document directory.
export function toRelativePath(fileUri: string, documentUri: string): string {
  const base = documentUri.endsWith('/') ? documentUri : `${documentUri}/`;
  if (!fileUri.startsWith(base)) {
    throw new Error(`Recording is outside the document directory: ${fileUri}`);
  }
  return fileUri.slice(base.length);
}
