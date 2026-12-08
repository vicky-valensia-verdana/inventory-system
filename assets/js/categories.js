// ============================================================================
// TAHAP 7: LOGIKA CRUD & PENCARIAN KATEGORI BARANG
// ============================================================================

import { supabase } from './supabase.js';
import { requireAuth } from './auth.js';
import {
  confirmAction,
  escapeHtml,
  formatDate,
  renderEmptyState,
  renderLoadingRow,
  showToast
} from './utils.js';

let categoriesCache = [];
let categoryModalInstance = null;

function getFilteredCategories() {
  const keyword = (document.getElementById('categorySearchInput')?.value || '').trim().toLowerCase();
  if (!keyword) return categoriesCache;

  return categoriesCache.filter((c) => {
    const name = (c.name || '').toLowerCase();
    const desc = (c.description || '').toLowerCase();
    return name.includes(keyword) || desc.includes(keyword);
  });
}

function renderCategoriesTable() {
  const tbody = document.getElementById('categoriesTableBody');
  if (!tbody) return;

  const list = getFilteredCategories();
  if (!list.length) {
    const hasFilter = Boolean((document.getElementById('categorySearchInput')?.value || '').trim());
    tbody.innerHTML = renderEmptyState(
      5,
      hasFilter ? 'Tidak ada kategori yang cocok dengan pencarian.' : 'Belum ada kategori barang. Klik "Tambah Kategori".',
      'bi-tags'
    );
    return;
  }

  tbody.innerHTML = list
    .map(
      (cat, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td class="fw-semibold">${escapeHtml(cat.name)}</td>
          <td class="text-secondary">${escapeHtml(cat.description || '-')}</td>
          <td>${formatDate(cat.created_at)}</td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm btn-outline-primary me-1 btn-edit-cat"
              data-id="${escapeHtml(cat.id)}"
              title="Edit"
            >
              <i class="bi bi-pencil"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger btn-delete-cat"
              data-id="${escapeHtml(cat.id)}"
              data-name="${escapeHtml(cat.name)}"
              title="Hapus"
            >
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `
    )
    .join('');

  tbody.querySelectorAll('.btn-edit-cat').forEach((btn) => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-delete-cat').forEach((btn) => {
    btn.addEventListener('click', () => handleDeleteCategory(btn.dataset.id, btn.dataset.name));
  });
}

async function fetchCategories() {
  const tbody = document.getElementById('categoriesTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(5, 'Memuat data kategori...');

  try {
    const { data, error } = await supabase
      .from('categories')
      .select('*')
      .order('name', { ascending: true });

    if (error) throw error;
    categoriesCache = data || [];
    renderCategoriesTable();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat kategori.', 'error');
    if (tbody) tbody.innerHTML = renderEmptyState(5, 'Gagal memuat data kategori.');
  }
}

function openAddModal() {
  document.getElementById('categoryId').value = '';
  document.getElementById('categoryName').value = '';
  document.getElementById('categoryDescription').value = '';
  document.getElementById('categoryModalTitle').textContent = 'Tambah Kategori';
  categoryModalInstance?.show();
}

function openEditModal(id) {
  const found = categoriesCache.find((c) => c.id === id);
  if (!found) {
    showToast('Data kategori tidak ditemukan.', 'warning');
    return;
  }

  document.getElementById('categoryId').value = found.id;
  document.getElementById('categoryName').value = found.name || '';
  document.getElementById('categoryDescription').value = found.description || '';
  document.getElementById('categoryModalTitle').textContent = 'Edit Kategori';
  categoryModalInstance?.show();
}

async function handleSaveCategory(e) {
  e.preventDefault();

  const id = document.getElementById('categoryId').value.trim();
  const name = document.getElementById('categoryName').value.trim();
  const description = document.getElementById('categoryDescription').value.trim();

  if (!name) {
    showToast('Nama kategori wajib diisi.', 'warning');
    return;
  }

  const saveBtn = document.getElementById('saveCategoryBtn');
  const btnText = document.getElementById('saveCategoryText');
  const btnSpinner = document.getElementById('saveCategorySpinner');

  saveBtn.disabled = true;
  btnSpinner.classList.remove('d-none');
  btnText.textContent = 'Menyimpan...';

  try {
    if (id) {
      const { error } = await supabase
        .from('categories')
        .update({ name, description })
        .eq('id', id);
      if (error) throw error;
      showToast('Kategori berhasil diperbarui.', 'success');
    } else {
      const { error } = await supabase
        .from('categories')
        .insert([{ name, description }]);
      if (error) throw error;
      showToast('Kategori baru berhasil ditambahkan.', 'success');
    }

    categoryModalInstance?.hide();
    await fetchCategories();
  } catch (err) {
    console.error(err);
    const msg = err.code === '23505'
      ? 'Nama kategori sudah terdaftar. Gunakan nama lain.'
      : err.message || 'Gagal menyimpan kategori.';
    showToast(msg, 'error');
  } finally {
    saveBtn.disabled = false;
    btnSpinner.classList.add('d-none');
    btnText.textContent = 'Simpan';
  }
}

async function handleDeleteCategory(id, name) {
  const confirmed = await confirmAction({
    title: 'Hapus Kategori',
    message: `Apakah Anda yakin ingin menghapus kategori "${name}"? Kategori yang masih dipakai barang tidak dapat dihapus.`
  });
  if (!confirmed) return;

  try {
    const { error } = await supabase.from('categories').delete().eq('id', id);
    if (error) throw error;
    showToast('Kategori berhasil dihapus.', 'success');
    await fetchCategories();
  } catch (err) {
    console.error(err);
    const msg = err.code === '23503'
      ? 'Kategori tidak bisa dihapus karena masih digunakan oleh data barang.'
      : err.message || 'Gagal menghapus kategori.';
    showToast(msg, 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'categories', pageTitle: 'Kategori Barang' });
  if (!session) return;

  const modalEl = document.getElementById('categoryModal');
  if (modalEl && window.bootstrap) {
    categoryModalInstance = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  }

  document.getElementById('openAddCategoryBtn')?.addEventListener('click', openAddModal);
  document.getElementById('categoryForm')?.addEventListener('submit', handleSaveCategory);
  document.getElementById('categorySearchInput')?.addEventListener('input', renderCategoriesTable);

  await fetchCategories();
}

init();