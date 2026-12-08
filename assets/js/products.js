// ============================================================================
// TAHAP 7: LOGIKA CRUD, FILTER, DETAIL & STATUS STOK BARANG
// ============================================================================

import { supabase } from './supabase.js';
import { requireAuth } from './auth.js';
import {
  confirmAction,
  escapeHtml,
  formatDate,
  formatNumber,
  formatRupiah,
  getStockBadge,
  parsePositiveNumber,
  renderEmptyState,
  renderLoadingRow,
  showToast
} from './utils.js';

let categoriesCache = [];
let productsCache = [];
let defaultMinStock = 5;

let productModalInstance = null;
let detailModalInstance = null;

function getStockCondition(product) {
  const stock = Number(product.stock) || 0;
  const minStock = Number(product.minimum_stock) || 0;
  if (stock <= 0) return 'out';
  if (stock <= minStock) return 'low';
  return 'available';
}

function getFilteredProducts() {
  const keyword = (document.getElementById('productSearchInput')?.value || '').trim().toLowerCase();
  const categoryId = document.getElementById('categoryFilterSelect')?.value || '';
  const statusFilter = document.getElementById('stockStatusFilterSelect')?.value || '';

  return productsCache.filter((p) => {
    const matchKeyword =
      !keyword ||
      (p.sku || '').toLowerCase().includes(keyword) ||
      (p.name || '').toLowerCase().includes(keyword);
    const matchCategory = !categoryId || p.category_id === categoryId;
    const matchStatus = !statusFilter || getStockCondition(p) === statusFilter;
    return matchKeyword && matchCategory && matchStatus;
  });
}

function populateCategorySelects() {
  const filterSelect = document.getElementById('categoryFilterSelect');
  const formSelect = document.getElementById('productCategory');

  const currentFilterVal = filterSelect?.value || '';
  if (filterSelect) {
    filterSelect.innerHTML =
      '<option value="">Semua Kategori</option>' +
      categoriesCache
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
        .join('');
    filterSelect.value = currentFilterVal;
  }

  const currentFormVal = formSelect?.value || '';
  if (formSelect) {
    formSelect.innerHTML =
      '<option value="">-- Pilih Kategori --</option>' +
      categoriesCache
        .map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`)
        .join('');
    formSelect.value = currentFormVal;
  }
}

function renderProductsTable() {
  const tbody = document.getElementById('productsTableBody');
  if (!tbody) return;

  const list = getFilteredProducts();
  if (!list.length) {
    const hasFilter = Boolean(
      (document.getElementById('productSearchInput')?.value || '').trim() ||
        document.getElementById('categoryFilterSelect')?.value ||
        document.getElementById('stockStatusFilterSelect')?.value
    );
    tbody.innerHTML = renderEmptyState(
      9,
      hasFilter ? 'Tidak ada barang yang sesuai dengan filter.' : 'Belum ada data barang. Klik "Tambah Barang".',
      'bi-box-seam'
    );
    return;
  }

  tbody.innerHTML = list
    .map((p) => {
      const catName = p.categories?.name || '-';
      return `
        <tr>
          <td class="fw-semibold">${escapeHtml(p.sku)}</td>
          <td>
            <div class="fw-semibold">${escapeHtml(p.name)}</div>
            <small class="text-muted">Satuan: ${escapeHtml(p.unit)}</small>
          </td>
          <td>${escapeHtml(catName)}</td>
          <td class="num-col">${formatRupiah(p.cost_price)}</td>
          <td class="num-col fw-semibold">${formatRupiah(p.selling_price)}</td>
          <td class="num-col fw-bold">${formatNumber(p.stock)}</td>
          <td class="num-col">${formatNumber(p.minimum_stock)}</td>
          <td>${getStockBadge(p.stock, p.minimum_stock)}</td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary me-1 btn-detail-prod"
              data-id="${escapeHtml(p.id)}"
              title="Detail"
            >
              <i class="bi bi-eye"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-primary me-1 btn-edit-prod"
              data-id="${escapeHtml(p.id)}"
              title="Edit"
            >
              <i class="bi bi-pencil"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger btn-delete-prod"
              data-id="${escapeHtml(p.id)}"
              data-name="${escapeHtml(p.name)}"
              title="Hapus"
            >
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.btn-detail-prod').forEach((btn) => {
    btn.addEventListener('click', () => openDetailModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-edit-prod').forEach((btn) => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-delete-prod').forEach((btn) => {
    btn.addEventListener('click', () => handleDeleteProduct(btn.dataset.id, btn.dataset.name));
  });
}

async function fetchInitialData() {
  const tbody = document.getElementById('productsTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(9, 'Memuat data barang...');

  try {
    const [catRes, prodRes, settingsRes] = await Promise.all([
      supabase.from('categories').select('id, name').order('name', { ascending: true }),
      supabase
        .from('products')
        .select('*, categories(id, name)')
        .order('created_at', { ascending: false }),
      supabase.from('business_settings').select('default_minimum_stock').limit(1).maybeSingle()
    ]);

    if (catRes.error) throw catRes.error;
    if (prodRes.error) throw prodRes.error;

    categoriesCache = catRes.data || [];
    productsCache = prodRes.data || [];
    if (settingsRes.data && Number.isFinite(Number(settingsRes.data.default_minimum_stock))) {
      defaultMinStock = Number(settingsRes.data.default_minimum_stock);
    }

    populateCategorySelects();
    renderProductsTable();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data barang.', 'error');
    if (tbody) tbody.innerHTML = renderEmptyState(9, 'Gagal memuat data barang.');
  }
}

function openAddModal() {
  if (!categoriesCache.length) {
    showToast('Tambahkan minimal 1 kategori terlebih dahulu di menu Kategori.', 'warning');
  }

  document.getElementById('productId').value = '';
  document.getElementById('productSku').value = '';
  document.getElementById('productName').value = '';
  document.getElementById('productCategory').value = categoriesCache[0]?.id || '';
  document.getElementById('productUnit').value = 'pcs';
  document.getElementById('productCostPrice').value = '0';
  document.getElementById('productSellingPrice').value = '0';
  document.getElementById('productStock').value = '0';
  document.getElementById('productMinimumStock').value = String(defaultMinStock);
  document.getElementById('productDescription').value = '';
  document.getElementById('productModalTitle').textContent = 'Tambah Barang';
  productModalInstance?.show();
}

function openEditModal(id) {
  const p = productsCache.find((item) => item.id === id);
  if (!p) {
    showToast('Barang tidak ditemukan.', 'warning');
    return;
  }

  document.getElementById('productId').value = p.id;
  document.getElementById('productSku').value = p.sku || '';
  document.getElementById('productName').value = p.name || '';
  document.getElementById('productCategory').value = p.category_id || '';
  document.getElementById('productUnit').value = p.unit || 'pcs';
  document.getElementById('productCostPrice').value = Number(p.cost_price) || 0;
  document.getElementById('productSellingPrice').value = Number(p.selling_price) || 0;
  document.getElementById('productStock').value = Number(p.stock) || 0;
  document.getElementById('productMinimumStock').value = Number(p.minimum_stock) || 0;
  document.getElementById('productDescription').value = p.description || '';
  document.getElementById('productModalTitle').textContent = 'Edit Barang';
  productModalInstance?.show();
}

function openDetailModal(id) {
  const p = productsCache.find((item) => item.id === id);
  if (!p) return;

  const bodyEl = document.getElementById('productDetailBody');
  bodyEl.innerHTML = `
    <dl class="row mb-0 small">
      <dt class="col-5 text-muted">Kode / SKU</dt>
      <dd class="col-7 fw-semibold">${escapeHtml(p.sku)}</dd>

      <dt class="col-5 text-muted">Nama Barang</dt>
      <dd class="col-7 fw-semibold">${escapeHtml(p.name)}</dd>

      <dt class="col-5 text-muted">Kategori</dt>
      <dd class="col-7">${escapeHtml(p.categories?.name || '-')}</dd>

      <dt class="col-5 text-muted">Satuan</dt>
      <dd class="col-7">${escapeHtml(p.unit)}</dd>

      <dt class="col-5 text-muted">Harga Modal</dt>
      <dd class="col-7">${formatRupiah(p.cost_price)}</dd>

      <dt class="col-5 text-muted">Harga Jual</dt>
      <dd class="col-7 fw-semibold text-primary">${formatRupiah(p.selling_price)}</dd>

      <dt class="col-5 text-muted">Stok Tersedia</dt>
      <dd class="col-7">${formatNumber(p.stock)} ${escapeHtml(p.unit)} ${getStockBadge(p.stock, p.minimum_stock)}</dd>

      <dt class="col-5 text-muted">Stok Minimum</dt>
      <dd class="col-7">${formatNumber(p.minimum_stock)} ${escapeHtml(p.unit)}</dd>

      <dt class="col-5 text-muted">Deskripsi</dt>
      <dd class="col-7">${escapeHtml(p.description || '-')}</dd>

      <dt class="col-5 text-muted">Tanggal Dibuat</dt>
      <dd class="col-7 mb-0">${formatDate(p.created_at, true)}</dd>
    </dl>
  `;

  detailModalInstance?.show();
}

async function handleSaveProduct(e) {
  e.preventDefault();

  try {
    const id = document.getElementById('productId').value.trim();
    const sku = document.getElementById('productSku').value.trim();
    const name = document.getElementById('productName').value.trim();
    const categoryId = document.getElementById('productCategory').value;
    const unit = document.getElementById('productUnit').value.trim();
    const description = document.getElementById('productDescription').value.trim();

    if (!sku) throw new Error('Kode barang / SKU wajib diisi.');
    if (!name) throw new Error('Nama barang wajib diisi.');
    if (!categoryId) throw new Error('Kategori barang wajib dipilih.');
    if (!unit) throw new Error('Satuan barang wajib diisi.');

    const costPrice = parsePositiveNumber(document.getElementById('productCostPrice').value, 'Harga modal', true);
    const sellingPrice = parsePositiveNumber(document.getElementById('productSellingPrice').value, 'Harga jual', true);
    const stock = Math.trunc(parsePositiveNumber(document.getElementById('productStock').value, 'Stok', true));
    const minimumStock = Math.trunc(
      parsePositiveNumber(document.getElementById('productMinimumStock').value, 'Stok minimum', true)
    );

    const payload = {
      sku,
      name,
      category_id: categoryId,
      unit,
      cost_price: costPrice,
      selling_price: sellingPrice,
      stock,
      minimum_stock: minimumStock,
      description
    };

    const saveBtn = document.getElementById('saveProductBtn');
    const btnText = document.getElementById('saveProductText');
    const btnSpinner = document.getElementById('saveProductSpinner');

    saveBtn.disabled = true;
    btnSpinner.classList.remove('d-none');
    btnText.textContent = 'Menyimpan...';

    try {
      if (id) {
        const { error } = await supabase.from('products').update(payload).eq('id', id);
        if (error) throw error;
        showToast('Data barang berhasil diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('products').insert([payload]);
        if (error) throw error;
        showToast('Barang baru berhasil ditambahkan.', 'success');
      }

      productModalInstance?.hide();
      await fetchInitialData();
    } finally {
      saveBtn.disabled = false;
      btnSpinner.classList.add('d-none');
      btnText.textContent = 'Simpan Barang';
    }
  } catch (err) {
    console.error(err);
    const msg = err.code === '23505'
      ? 'Kode SKU barang sudah terdaftar. Gunakan SKU yang berbeda.'
      : err.message || 'Gagal menyimpan data barang.';
    showToast(msg, 'error');
  }
}

async function handleDeleteProduct(id, name) {
  const confirmed = await confirmAction({
    title: 'Hapus Barang',
    message: `Apakah Anda yakin ingin menghapus barang "${name}"? Barang yang sudah memiliki riwayat transaksi tidak dapat dihapus.`
  });
  if (!confirmed) return;

  try {
    const { error } = await supabase.from('products').delete().eq('id', id);
    if (error) throw error;
    showToast('Barang berhasil dihapus.', 'success');
    await fetchInitialData();
  } catch (err) {
    console.error(err);
    const msg = err.code === '23503'
      ? 'Barang tidak bisa dihapus karena sudah tercatat dalam transaksi pembelian/penjualan.'
      : err.message || 'Gagal menghapus barang.';
    showToast(msg, 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'products', pageTitle: 'Data Barang' });
  if (!session) return;

  const prodModalEl = document.getElementById('productModal');
  const detModalEl = document.getElementById('productDetailModal');
  if (window.bootstrap) {
    if (prodModalEl) productModalInstance = window.bootstrap.Modal.getOrCreateInstance(prodModalEl);
    if (detModalEl) detailModalInstance = window.bootstrap.Modal.getOrCreateInstance(detModalEl);
  }

  document.getElementById('openAddProductBtn')?.addEventListener('click', openAddModal);
  document.getElementById('productForm')?.addEventListener('submit', handleSaveProduct);
  document.getElementById('productSearchInput')?.addEventListener('input', renderProductsTable);
  document.getElementById('categoryFilterSelect')?.addEventListener('change', renderProductsTable);
  document.getElementById('stockStatusFilterSelect')?.addEventListener('change', renderProductsTable);

  await fetchInitialData();
}

init();