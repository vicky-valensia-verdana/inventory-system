// ============================================================================
// TAHAP 6: MANAJEMEN AUTENTIKASI, PROTEKSI HALAMAN & PROFIL ADMIN
// ============================================================================

import { supabase, isSupabaseConfigured } from './supabase.js';
import { renderAppShell, showToast } from './utils.js';

export async function getCurrentSession() {
  if (!isSupabaseConfigured()) return null;
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error('Gagal mengambil sesi:', error.message);
    return null;
  }
  return data.session;
}

export async function loginAdmin(email, password) {
  if (!isSupabaseConfigured()) {
    throw new Error('Konfigurasi Supabase belum diatur. Periksa SUPABASE_URL dan SUPABASE_ANON_KEY.');
  }

  const cleanEmail = (email || '').trim();
  if (!cleanEmail || !password) {
    throw new Error('Email dan password wajib diisi.');
  }

  const { data, error } = await supabase.auth.signInWithPassword({
    email: cleanEmail,
    password
  });

  if (error) {
    throw new Error(
      error.message === 'Invalid login credentials'
        ? 'Email atau password salah.'
        : error.message
    );
  }

  return data.session;
}

export async function logoutAdmin() {
  try {
    await supabase.auth.signOut();
  } catch (err) {
    console.error('Error saat logout:', err);
  } finally {
    window.location.replace('login.html');
  }
}

export async function loadHeaderIdentity(user) {
  try {
    const [profileRes, settingsRes] = await Promise.all([
      supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
      supabase.from('business_settings').select('business_name').limit(1).maybeSingle()
    ]);

    const adminName = profileRes.data?.full_name || user.email || 'Admin';
    const businessName = settingsRes.data?.business_name || 'Inventory & POS';

    const brandEl = document.getElementById('sidebarBusinessName');
    if (brandEl) brandEl.textContent = businessName;

    const adminLabelEl = document.getElementById('topbarAdminLabel');
    if (adminLabelEl) {
      adminLabelEl.innerHTML = `<i class="bi bi-person-circle text-primary"></i><span>${adminName}</span>`;
    }
  } catch (err) {
    console.warn('Gagal memuat identitas header:', err.message);
  }
}

export async function requireAuth({ activePage = '', pageTitle = 'Dashboard' } = {}) {
  const session = await getCurrentSession();
  if (!session) {
    window.location.replace('login.html');
    return null;
  }

  renderAppShell({
    activePage,
    pageTitle,
    onLogout: async () => {
      showToast('Keluar dari sistem...', 'info');
      await logoutAdmin();
    }
  });

  await loadHeaderIdentity(session.user);

  supabase.auth.onAuthStateChange((event) => {
    if (event === 'SIGNED_OUT') {
      window.location.replace('login.html');
    }
  });

  return session;
}

export async function redirectIfAuthenticated() {
  const session = await getCurrentSession();
  if (session) {
    window.location.replace('dashboard.html');
    return true;
  }
  return false;
}