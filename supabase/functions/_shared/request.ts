// Validates the body the app sends to /process. This is the trust boundary.

export type ProcessRequest = { note_id: string; time_zone: string; today: string; duration_ms: number };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_DURATION_MS = 21 * 60_000; // the app caps at 20 minutes

export function parseProcessRequest(
  body: unknown,
): { ok: true; value: ProcessRequest } | { ok: false; error: string } {
  if (!body || typeof body !== 'object') return { ok: false, error: 'body must be a JSON object' };
  const b = body as Record<string, unknown>;
  if (typeof b.note_id !== 'string' || !UUID.test(b.note_id)) return { ok: false, error: 'bad note_id' };
  if (typeof b.time_zone !== 'string' || !b.time_zone || b.time_zone.length > 64) {
    return { ok: false, error: 'bad time_zone' };
  }
  if (typeof b.today !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.today)) {
    return { ok: false, error: 'bad today' };
  }
  if (typeof b.duration_ms !== 'number' || !(b.duration_ms > 0) || b.duration_ms > MAX_DURATION_MS) {
    return { ok: false, error: 'bad duration_ms' };
  }
  return {
    ok: true,
    value: {
      note_id: b.note_id.toLowerCase(),
      time_zone: b.time_zone,
      today: b.today,
      duration_ms: Math.round(b.duration_ms),
    },
  };
}
