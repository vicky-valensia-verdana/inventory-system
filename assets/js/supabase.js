// ============================================================================
// TAHAP 5: INISIALISASI SUPABASE JAVASCRIPT CLIENT (PUBLIK / ANON KEY SAJA)
// ============================================================================

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

// Nilai fallback lokal opsional saat uji lokal; di Netlify diisi otomatis via netlify.toml
const FALLBACK_SUPABASE_URL = '';
const FALLBACK_SUPABASE_ANON_KEY = '';

async function loadGeneratedConfig() {
  try {
    const mod = await import('./config.generated.js');
    return mod.SUPABASE_CONFIG || {};
  } catch (_) {
    return {};
  }
}

const generated = await loadGeneratedConfig();

const supabaseUrl = (generated.url || window.__ENV__?.SUPABASE_URL || FALLBACK_SUPABASE_URL || '').trim();
const supabaseAnonKey = (generated.anonKey || window.__ENV__?.SUPABASE_ANON_KEY || FALLBACK_SUPABASE_ANON_KEY || '').trim();

if (!supabaseUrl || !supabaseAnonKey) {
  console.warn(
    'Konfigurasi Supabase belum diatur. Set SUPABASE_URL dan SUPABASE_ANON_KEY di Environment Variables Netlify atau config.generated.js.'
  );
}

export const supabase = createClient(
  supabaseUrl || 'https://placeholder.supabase.co',
  supabaseAnonKey || 'placeholder-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    }
  }
);

export function isSupabaseConfigured() {
  return Boolean(supabaseUrl && supabaseAnonKey && !supabaseUrl.includes('placeholder.supabase.co'));
}