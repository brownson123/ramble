// POST /forget
// "Delete everything": removes the caller's uploads and account. Their jobs go with the account (cascade).

import { withSupabase } from '@supabase/server';

const BUCKET = 'audio-temp';

Deno.serve(
  withSupabase({ auth: 'user' }, async (req, ctx) => {
    if (req.method !== 'POST') return Response.json({ error: 'method_not_allowed' }, { status: 405 });
    const userId = ctx.userClaims!.id; // always set with auth: 'user'
    const bucket = ctx.supabaseAdmin.storage.from(BUCKET);

    // Audio first: once the account is gone, nobody could ask again.
    const { data: files, error: listError } = await bucket.list(userId, { limit: 1000 });
    if (listError) return Response.json({ error: 'storage' }, { status: 500 });
    if (files.length) {
      const { error } = await bucket.remove(files.map((f) => `${userId}/${f.name}`));
      if (error) return Response.json({ error: 'storage' }, { status: 500 });
    }
    const { error } = await ctx.supabaseAdmin.auth.admin.deleteUser(userId);
    if (error) return Response.json({ error: 'auth' }, { status: 500 });
    return Response.json({ ok: true });
  }),
);
