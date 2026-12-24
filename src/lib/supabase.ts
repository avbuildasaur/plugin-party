import { createClient } from '@supabase/supabase-js';

const AUTH_EPOCH = 'plugin-party-auth-epoch';
const AUTH_EPOCH_VALUE = 'wipe-1';

// One-time: drop every saved login after the database wipe, then reload signed out.
if (typeof window !== 'undefined') {
  try {
    if (localStorage.getItem(AUTH_EPOCH) !== AUTH_EPOCH_VALUE) {
      for (const key of Object.keys(localStorage)) {
        if (key.startsWith('sb-') || key.startsWith('plugin-party-')) localStorage.removeItem(key);
      }
      localStorage.setItem(AUTH_EPOCH, AUTH_EPOCH_VALUE);
      window.location.replace(window.location.pathname + window.location.search + window.location.hash);
    }
  } catch {
    // Storage can be blocked. The client below still starts with no readable session.
  }
}

const supabaseUrl = 'https://hwghhvhmwwhjbbfsnqqz.supabase.co';
const supabaseKey = 'sb_publishable_NZMty2-sltAJOqTUfZzxLQ_0OoABn-P';

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});

