// ============================================================================
// TAHAP 12: PENGATURAN USAHA, PROFIL ADMIN & GANTI PASSWORD
// ============================================================================

import { supabase } from './supabase.js';
import { loadHeaderIdentity, requireAuth } from './auth.js';
import { parsePositiveNumber, showToast } from './utils.js';

let currentUser = null;
let businessSettingsId = null;

async function loadSettingsData(user) {
  document.getElementById('adminEmailDisplay').value = user.email || '';

  try {
    const [profileRes, settingsRes] = await Promise.all([
      supabase.from('profiles').select('full_name').eq('id', user.id).maybeSingle(),
      supabase.from('business_settings').select('*').limit(1).maybeSingle()
    ]);

    if (profileRes.error) throw profileRes.error;
    if (settingsRes.error) throw settingsRes.error;

    document.getElementById('adminFullNameInput').value = profileRes.data?.full_name || 'Admin';

    if (settingsRes.data) {
      businessSettingsId = settingsRes.data.id;
      document.getElementById('businessNameInput').value = settingsRes.data.business_name || '';
      document.getElementById('businessPhoneInput').value = settingsRes.data.phone || '';
      document.getElementById('businessEmailInput').value = settingsRes.data.email || '';
      document.getElementById('businessAddressInput').value = settingsRes.data.address || '';
      document.getElementById('defaultMinStockInput').value = Number(settingsRes.data.default_minimum_stock ?? 5);
    } else {
      document.getElementById('businessNameInput').value = 'Inventory & POS';
      document.getElementById('defaultMinStockInput').value = '5';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data pengaturan.', 'error');
  }
}

async function handleSaveBusinessSettings(e) {
  e.preventDefault();

  try {
    const businessName = document.getElementById('businessNameInput').value.trim();
    const phone = document.getElementById('businessPhoneInput').value.trim();
    const email = document.getElementById('businessEmailInput').value.trim();
    const address = document.getElementById('businessAddressInput').value.trim();
    const defaultMinStock = Math.trunc(
      parsePositiveNumber(document.getElementById('defaultMinStockInput').value, 'Stok minimum default', true)
    );

    if (!businessName) {
      throw new Error('Nama usaha wajib diisi.');
    }

    const btn = document.getElementById('saveBusinessBtn');
    const textEl = document.getElementById('saveBusinessText');
    const spinnerEl = document.getElementById('saveBusinessSpinner');
    btn.disabled = true;
    spinnerEl.classList.remove('d-none');
    textEl.textContent = 'Menyimpan...';

    try {
      const payload = {
        business_name: businessName,
        phone,
        email,
        address,
        default_minimum_stock: defaultMinStock
      };

      if (businessSettingsId) {
        const { error } = await supabase
          .from('business_settings')
          .update(payload)
          .eq('id', businessSettingsId);
        if (error) throw error;
      } else {
        const { data, error } = await supabase
          .from('business_settings')
          .insert([payload])
          .select('id')
          .single();
        if (error) throw error;
        businessSettingsId = data.id;
      }

      await loadHeaderIdentity(currentUser);
      showToast('Pengaturan usaha berhasil disimpan.', 'success');
    } finally {
      btn.disabled = false;
      spinnerEl.classList.add('d-none');
      textEl.textContent = 'Simpan Pengaturan Usaha';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menyimpan pengaturan usaha.', 'error');
  }
}

async function handleSaveAdminProfile(e) {
  e.preventDefault();

  try {
    const fullName = document.getElementById('adminFullNameInput').value.trim();
    if (!fullName) {
      throw new Error('Nama lengkap admin wajib diisi.');
    }

    const btn = document.getElementById('saveProfileBtn');
    const textEl = document.getElementById('saveProfileText');
    const spinnerEl = document.getElementById('saveProfileSpinner');
    btn.disabled = true;
    spinnerEl.classList.remove('d-none');
    textEl.textContent = 'Menyimpan...';

    try {
      const { error } = await supabase
        .from('profiles')
        .upsert({ id: currentUser.id, full_name: fullName }, { onConflict: 'id' });
      if (error) throw error;

      await loadHeaderIdentity(currentUser);
      showToast('Profil admin berhasil diperbarui.', 'success');
    } finally {
      btn.disabled = false;
      spinnerEl.classList.add('d-none');
      textEl.textContent = 'Simpan Profil';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memperbarui profil admin.', 'error');
  }
}

async function handleChangePassword(e) {
  e.preventDefault();

  try {
    const newPassword = document.getElementById('newPasswordInput').value;
    const confirmPassword = document.getElementById('confirmPasswordInput').value;

    if (!newPassword || newPassword.length < 6) {
      throw new Error('Password baru minimal 6 karakter.');
    }
    if (newPassword !== confirmPassword) {
      throw new Error('Konfirmasi password tidak cocok dengan password baru.');
    }

    const btn = document.getElementById('savePasswordBtn');
    const textEl = document.getElementById('savePasswordText');
    const spinnerEl = document.getElementById('savePasswordSpinner');
    btn.disabled = true;
    spinnerEl.classList.remove('d-none');
    textEl.textContent = 'Memperbarui...';

    try {
      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      document.getElementById('newPasswordInput').value = '';
      document.getElementById('confirmPasswordInput').value = '';
      showToast('Password akun berhasil diperbarui.', 'success');
    } finally {
      btn.disabled = false;
      spinnerEl.classList.add('d-none');
      textEl.textContent = 'Perbarui Password';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memperbarui password.', 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'settings', pageTitle: 'Pengaturan' });
  if (!session) return;

  currentUser = session.user;

  document.getElementById('businessSettingsForm')?.addEventListener('submit', handleSaveBusinessSettings);
  document.getElementById('adminProfileForm')?.addEventListener('submit', handleSaveAdminProfile);
  document.getElementById('changePasswordForm')?.addEventListener('submit', handleChangePassword);

  await loadSettingsData(currentUser);
}

init();