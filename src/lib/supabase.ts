import { createClient } from '@supabase/supabase-js';

const supabaseUrl = 'https://hwghhvhmwwhjbbfsnqqz.supabase.co';
const supabaseKey = 'sb_publishable_NZMty2-sltAJOqTUfZzxLQ_0OoABn-P';

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
  },
});
