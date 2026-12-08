// ============================================================================
// TAHAP 8: LOGIKA PEMBELIAN MULTI-ITEM, RPC ATOMIK & RIWAYAT STOK MASUK
// ============================================================================

import { supabase } from './supabase.js';
import { requireAuth } from './auth.js';
import {
  confirmAction,
  escapeHtml,
  formatDate,
  formatNumber,
  formatRupiah,
  parsePositiveNumber,
  renderEmptyState,
  renderLoadingRow,
  showToast,
  toInputDate
} from './utils.js';

let productsCache = [];
let purchasesCache = [];
let purchaseModalInstance = null;
let detailModalInstance = null;

function generatePurchaseInvoice() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `PB-${y}${m}${d}-${rand}`;
}

function buildProductOptionsHtml(selectedId = '') {
  return (
    '<option value="">-- Pilih Barang --</option>' +
    productsCache
      .map(
        (p) =>
          `<option value="${escapeHtml(p.id)}" data-cost="${Number(p.cost_price) || 0}" ${
            p.id === selectedId ? 'selected' : ''
          }>${escapeHtml(p.sku)} - ${escapeHtml(p.name)} (${escapeHtml(p.unit)})</option>`
      )
      .join('')
  );
}

function recalculatePurchaseTotal() {
  const rows = document.querySelectorAll('#purchaseItemsBody tr');
  let grandTotal = 0;

  rows.forEach((row) => {
    const qty = Number(row.querySelector('.item-qty')?.value || 0);
    const price = Number(row.querySelector('.item-price')?.value || 0);
    const subtotal = qty > 0 && price >= 0 ? qty * price : 0;
    grandTotal += subtotal;

    const subtotalCell = row.querySelector('.item-subtotal');
    if (subtotalCell) {
      subtotalCell.textContent = formatRupiah(subtotal);
    }
  });

  const grandTotalEl = document.getElementById('purchaseGrandTotal');
  if (grandTotalEl) {
    grandTotalEl.textContent = formatRupiah(grandTotal);
  }
  return grandTotal;
}

function addPurchaseItemRow(defaultProductId = '') {
  const tbody = document.getElementById('purchaseItemsBody');
  if (!tbody) return;

  const tr = document.createElement('tr');
  tr.innerHTML = `
    <td>
      <select class="form-select form-select-sm item-product" required>
        ${buildProductOptionsHtml(defaultProductId)}
      </select>
    </td>
    <td>
      <input type="number" class="form-control form-control-sm item-qty" min="1" step="1" value="1" required />
    </td>
    <td>
      <input type="number" class="form-control form-control-sm item-price" min="0" step="0.01" value="0" required />
    </td>
    <td class="num-col fw-semibold item-subtotal">Rp 0</td>
    <td class="text-end">
      <button type="button" class="btn btn-sm btn-outline-danger btn-remove-row" title="Hapus baris">
        <i class="bi bi-x-lg"></i>
      </button>
    </td>
  `;

  const selectEl = tr.querySelector('.item-product');
  const priceEl = tr.querySelector('.item-price');
  const qtyEl = tr.querySelector('.item-qty');
  const removeBtn = tr.querySelector('.btn-remove-row');

  if (defaultProductId) {
    const selectedOpt = selectEl.querySelector(`option[value="${defaultProductId}"]`);
    if (selectedOpt) {
      priceEl.value = selectedOpt.dataset.cost || '0';
    }
  }

  selectEl.addEventListener('change', () => {
    const opt = selectEl.options[selectEl.selectedIndex];
    if (opt && opt.value && Number(priceEl.value) === 0) {
      priceEl.value = opt.dataset.cost || '0';
    }
    recalculatePurchaseTotal();
  });

  qtyEl.addEventListener('input', recalculatePurchaseTotal);
  priceEl.addEventListener('input', recalculatePurchaseTotal);

  removeBtn.addEventListener('click', () => {
    if (document.querySelectorAll('#purchaseItemsBody tr').length <= 1) {
      showToast('Minimal harus ada 1 baris barang pembelian.', 'warning');
      return;
    }
    tr.remove();
    recalculatePurchaseTotal();
  });

  tbody.appendChild(tr);
  recalculatePurchaseTotal();
}

function openAddPurchaseModal() {
  if (!productsCache.length) {
    showToast('Belum ada data barang. Tambahkan barang terlebih dahulu di menu Data Barang.', 'warning');
    return;
  }

  document.getElementById('purchaseInvoice').value = generatePurchaseInvoice();
  document.getElementById('purchaseDate').value = toInputDate(new Date());
  document.getElementById('purchaseSupplier').value = '';
  document.getElementById('purchaseNotes').value = '';
  document.getElementById('purchaseItemsBody').innerHTML = '';

  addPurchaseItemRow(productsCache[0]?.id || '');
  recalculatePurchaseTotal();
  purchaseModalInstance?.show();
}

function getFilteredPurchases() {
  const keyword = (document.getElementById('purchaseSearchInput')?.value || '').trim().toLowerCase();
  const dateFilter = document.getElementById('purchaseDateFilter')?.value || '';

  return purchasesCache.filter((p) => {
    const matchKeyword =
      !keyword ||
      (p.invoice_number || '').toLowerCase().includes(keyword) ||
      (p.supplier_name || '').toLowerCase().includes(keyword);
    const matchDate = !dateFilter || p.purchase_date === dateFilter;
    return matchKeyword && matchDate;
  });
}

function renderPurchasesTable() {
  const tbody = document.getElementById('purchasesTableBody');
  if (!tbody) return;

  const list = getFilteredPurchases();
  if (!list.length) {
    const hasFilter = Boolean(
      (document.getElementById('purchaseSearchInput')?.value || '').trim() ||
        document.getElementById('purchaseDateFilter')?.value
    );
    tbody.innerHTML = renderEmptyState(
      6,
      hasFilter ? 'Tidak ada pembelian yang cocok dengan filter.' : 'Belum ada data pembelian. Klik "Catat Pembelian".',
      'bi-cart-plus'
    );
    return;
  }

  tbody.innerHTML = list
    .map(
      (p) => `
        <tr>
          <td class="fw-semibold">${escapeHtml(p.invoice_number)}</td>
          <td>${formatDate(p.purchase_date)}</td>
          <td>${escapeHtml(p.supplier_name || '-')}</td>
          <td class="num-col fw-semibold text-primary">${formatRupiah(p.total_amount)}</td>
          <td class="text-secondary">${escapeHtml(p.notes || '-')}</td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm btn-outline-secondary me-1 btn-detail-purchase"
              data-id="${escapeHtml(p.id)}"
              title="Detail Nota"
            >
              <i class="bi bi-eye"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger btn-delete-purchase"
              data-id="${escapeHtml(p.id)}"
              data-inv="${escapeHtml(p.invoice_number)}"
              title="Hapus Nota"
            >
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `
    )
    .join('');

  tbody.querySelectorAll('.btn-detail-purchase').forEach((btn) => {
    btn.addEventListener('click', () => openDetailModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-delete-purchase').forEach((btn) => {
    btn.addEventListener('click', () => handleDeletePurchase(btn.dataset.id, btn.dataset.inv));
  });
}

async function openDetailModal(purchaseId) {
  const purchase = purchasesCache.find((p) => p.id === purchaseId);
  if (!purchase) return;

  const bodyEl = document.getElementById('purchaseDetailBody');
  bodyEl.innerHTML = '<div class="loading-spinner-box"><div class="spinner-border spinner-border-sm text-primary"></div><span>Memuat rincian nota...</span></div>';
  detailModalInstance?.show();

  try {
    const { data, error } = await supabase
      .from('purchase_details')
      .select('id, quantity, purchase_price, subtotal, products(sku, name, unit)')
      .eq('purchase_id', purchaseId);

    if (error) throw error;

    const details = data || [];
    const itemsRows = details
      .map(
        (d, i) => `
          <tr>
            <td>${i + 1}</td>
            <td>
              <div class="fw-semibold">${escapeHtml(d.products?.name || '-')}</div>
              <small class="text-muted">${escapeHtml(d.products?.sku || '')}</small>
            </td>
            <td class="num-col">${formatNumber(d.quantity)} ${escapeHtml(d.products?.unit || '')}</td>
            <td class="num-col">${formatRupiah(d.purchase_price)}</td>
            <td class="num-col fw-semibold">${formatRupiah(d.subtotal)}</td>
          </tr>
        `
      )
      .join('');

    bodyEl.innerHTML = `
      <div class="row g-2 mb-3 small">
        <div class="col-6 col-md-4"><strong>No. Invoice:</strong> ${escapeHtml(purchase.invoice_number)}</div>
        <div class="col-6 col-md-4"><strong>Tanggal:</strong> ${formatDate(purchase.purchase_date)}</div>
        <div class="col-12 col-md-4"><strong>Supplier:</strong> ${escapeHtml(purchase.supplier_name || '-')}</div>
        <div class="col-12"><strong>Catatan:</strong> ${escapeHtml(purchase.notes || '-')}</div>
      </div>

      <div class="table-responsive border rounded">
        <table class="table table-modern mb-0">
          <thead>
            <tr>
              <th>#</th>
              <th>Barang</th>
              <th class="num-col">Qty</th>
              <th class="num-col">Harga Beli</th>
              <th class="num-col">Subtotal</th>
            </tr>
          </thead>
          <tbody>${itemsRows || renderEmptyState(5, 'Tidak ada detail item.')}</tbody>
        </table>
      </div>

      <div class="text-end mt-3">
        <span class="text-muted me-2">Total Pembelian:</span>
        <span class="fs-5 fw-bold text-primary">${formatRupiah(purchase.total_amount)}</span>
      </div>
    `;
  } catch (err) {
    console.error(err);
    bodyEl.innerHTML = `<div class="alert alert-danger mb-0">${escapeHtml(err.message || 'Gagal memuat detail nota.')}</div>`;
  }
}

async function handleSavePurchase(e) {
  e.preventDefault();

  try {
    const invoiceNumber = document.getElementById('purchaseInvoice').value.trim();
    const purchaseDate = document.getElementById('purchaseDate').value;
    const supplierName = document.getElementById('purchaseSupplier').value.trim();
    const notes = document.getElementById('purchaseNotes').value.trim();

    if (!invoiceNumber) throw new Error('Nomor invoice wajib diisi.');
    if (!purchaseDate) throw new Error('Tanggal pembelian wajib diisi.');

    const rowEls = Array.from(document.querySelectorAll('#purchaseItemsBody tr'));
    if (!rowEls.length) throw new Error('Tambahkan minimal 1 barang pembelian.');

    const items = rowEls.map((row, idx) => {
      const productId = row.querySelector('.item-product')?.value || '';
      if (!productId) {
        throw new Error(`Pilih barang pada baris ke-${idx + 1}.`);
      }
      const quantity = Math.trunc(parsePositiveNumber(row.querySelector('.item-qty')?.value, `Qty baris ke-${idx + 1}`, false));
      const purchasePrice = parsePositiveNumber(
        row.querySelector('.item-price')?.value,
        `Harga beli baris ke-${idx + 1}`,
        true
      );
      return {
        product_id: productId,
        quantity,
        purchase_price: purchasePrice
      };
    });

    const saveBtn = document.getElementById('savePurchaseBtn');
    const btnText = document.getElementById('savePurchaseText');
    const btnSpinner = document.getElementById('savePurchaseSpinner');

    saveBtn.disabled = true;
    btnSpinner.classList.remove('d-none');
    btnText.textContent = 'Memproses...';

    try {
      const { error } = await supabase.rpc('process_purchase', {
        p_invoice_number: invoiceNumber,
        p_supplier_name: supplierName,
        p_purchase_date: purchaseDate,
        p_notes: notes,
        p_items: items
      });

      if (error) throw error;

      showToast('Pembelian berhasil dicatat, stok bertambah, dan pengeluaran otomatis tercatat.', 'success');
      purchaseModalInstance?.hide();
      await fetchPurchasesAndProducts();
    } finally {
      saveBtn.disabled = false;
      btnSpinner.classList.add('d-none');
      btnText.textContent = 'Simpan & Proses Stok';
    }
  } catch (err) {
    console.error(err);
    const msg = err.code === '23505'
      ? 'Nomor invoice pembelian sudah digunakan. Gunakan nomor invoice lain.'
      : err.message || 'Gagal memproses pembelian.';
    showToast(msg, 'error');
  }
}

async function handleDeletePurchase(id, invoiceNumber) {
  const confirmed = await confirmAction({
    title: 'Hapus Nota Pembelian',
    message: `Hapus nota pembelian "${invoiceNumber}"? Catatan pengeluaran terkait nota ini juga akan ikut terhapus.`
  });
  if (!confirmed) return;

  try {
    const { error } = await supabase.from('purchases').delete().eq('id', id);
    if (error) throw error;
    showToast('Nota pembelian berhasil dihapus.', 'success');
    await fetchPurchasesAndProducts();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menghapus nota pembelian.', 'error');
  }
}

async function fetchPurchasesAndProducts() {
  const tbody = document.getElementById('purchasesTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(6, 'Memuat data pembelian...');

  try {
    const [prodRes, purRes] = await Promise.all([
      supabase.from('products').select('id, sku, name, unit, cost_price').order('name', { ascending: true }),
      supabase.from('purchases').select('*').order('purchase_date', { ascending: false }).order('created_at', { ascending: false })
    ]);

    if (prodRes.error) throw prodRes.error;
    if (purRes.error) throw purRes.error;

    productsCache = prodRes.data || [];
    purchasesCache = purRes.data || [];
    renderPurchasesTable();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat riwayat pembelian.', 'error');
    if (tbody) tbody.innerHTML = renderEmptyState(6, 'Gagal memuat riwayat pembelian.');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'purchases', pageTitle: 'Pembelian & Stok Masuk' });
  if (!session) return;

  const purModalEl = document.getElementById('purchaseModal');
  const detModalEl = document.getElementById('purchaseDetailModal');
  if (window.bootstrap) {
    if (purModalEl) purchaseModalInstance = window.bootstrap.Modal.getOrCreateInstance(purModalEl);
    if (detModalEl) detailModalInstance = window.bootstrap.Modal.getOrCreateInstance(detModalEl);
  }

  document.getElementById('openAddPurchaseBtn')?.addEventListener('click', openAddPurchaseModal);
  document.getElementById('addPurchaseItemBtn')?.addEventListener('click', () => addPurchaseItemRow());
  document.getElementById('purchaseForm')?.addEventListener('submit', handleSavePurchase);
  document.getElementById('purchaseSearchInput')?.addEventListener('input', renderPurchasesTable);
  document.getElementById('purchaseDateFilter')?.addEventListener('change', renderPurchasesTable);
  document.getElementById('resetPurchaseFilterBtn')?.addEventListener('click', () => {
    document.getElementById('purchaseSearchInput').value = '';
    document.getElementById('purchaseDateFilter').value = '';
    renderPurchasesTable();
  });

  await fetchPurchasesAndProducts();
}

init();