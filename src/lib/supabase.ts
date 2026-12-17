import { createClient } from '@supabase/supabase-js';
import Storage from 'expo-sqlite/kv-store';
import { AppState } from 'react-native';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

// null until .env is filled in; notes then wait on the phone instead of failing.
export const supabase =
  url && key
    ? createClient(url, key, {
        auth: { storage: Storage, autoRefreshToken: true, persistSession: true, detectSessionInUrl: false },
      })
    : null;

if (supabase) {
  // Only refresh the session while the app is in front.
  AppState.addEventListener('change', (state) => {
    if (state === 'active') supabase.auth.startAutoRefresh();
    else supabase.auth.stopAutoRefresh();
  });
}

// Zero setup: every install gets an anonymous account the first time it needs the server.
export async function ensureUserId(): Promise<string> {
  if (!supabase) throw new Error('Server not configured');
  const { data } = await supabase.auth.getSession();
  if (data.session) return data.session.user.id;
  const { data: signedIn, error } = await supabase.auth.signInAnonymously();
  if (error || !signedIn.user) throw error ?? new Error('Anonymous sign-in failed');
  return signedIn.user.id;
}

// Deletes this install's uploads, results and anonymous account. The next note starts a fresh account.
export async function forgetServerData() {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession();
  if (!data.session) return;
  const { error } = await supabase.functions.invoke('forget', { method: 'POST' });
  if (error) throw error;
  await supabase.auth.signOut({ scope: 'local' });
}
