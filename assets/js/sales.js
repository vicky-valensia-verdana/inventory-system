// ============================================================================
// TAHAP 9: LOGIKA KASIR POS, KERANJANG, VALIDASI STOK, RPC & CETAK STRUK
// ============================================================================

import { supabase } from './supabase.js';
import { requireAuth } from './auth.js';
import {
  escapeHtml,
  formatDate,
  formatNumber,
  formatRupiah,
  getStockBadge,
  renderEmptyState,
  renderLoadingRow,
  showToast,
  toInputDate
} from './utils.js';

let productsCache = [];
let salesCache = [];
let businessInfo = {
  business_name: 'Inventory & POS',
  address: '',
  phone: ''
};

// Map<productId, { product_id, sku, name, unit, selling_price, stock, quantity }>
const cart = new Map();
let receiptModalInstance = null;
let isSubmittingSale = false;

function generateSaleInvoice() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = Math.floor(1000 + Math.random() * 9000);
  return `INV-${y}${m}${d}-${rand}`;
}

function getCartTotal() {
  let total = 0;
  for (const item of cart.values()) {
    total += item.selling_price * item.quantity;
  }
  return total;
}

function updatePaymentSummary() {
  const total = getCartTotal();
  const paid = Number(document.getElementById('posAmountPaid')?.value || 0);
  const change = paid >= total ? paid - total : 0;

  document.getElementById('posGrandTotal').textContent = formatRupiah(total);
  const changeEl = document.getElementById('posChangeAmount');
  if (paid > 0 && paid < total) {
    changeEl.textContent = `Kurang ${formatRupiah(total - paid)}`;
    changeEl.className = 'fw-bold text-danger fs-6';
  } else {
    changeEl.textContent = formatRupiah(change);
    changeEl.className = 'fw-bold text-success fs-6';
  }
}

function addToCart(productId) {
  const product = productsCache.find((p) => p.id === productId);
  if (!product) return;

  const availableStock = Number(product.stock) || 0;
  if (availableStock <= 0) {
    showToast(`Stok "${product.name}" sedang habis.`, 'warning');
    return;
  }

  const existing = cart.get(productId);
  if (existing) {
    if (existing.quantity + 1 > availableStock) {
      showToast(`Jumlah melebihi stok tersedia (${availableStock} ${product.unit}).`, 'warning');
      return;
    }
    existing.quantity += 1;
  } else {
    cart.set(productId, {
      product_id: product.id,
      sku: product.sku,
      name: product.name,
      unit: product.unit,
      selling_price: Number(product.selling_price) || 0,
      stock: availableStock,
      quantity: 1
    });
  }

  renderCart();
}

function updateCartQuantity(productId, newQty) {
  const item = cart.get(productId);
  if (!item) return;

  if (newQty <= 0) {
    cart.delete(productId);
    renderCart();
    return;
  }

  if (newQty > item.stock) {
    showToast(`Stok maksimal "${item.name}" adalah ${item.stock} ${item.unit}.`, 'warning');
    item.quantity = item.stock;
  } else {
    item.quantity = Math.trunc(newQty);
  }

  renderCart();
}

function renderCart() {
  const tbody = document.getElementById('posCartBody');
  if (!tbody) return;

  if (!cart.size) {
    tbody.innerHTML = renderEmptyState(4, 'Keranjang masih kosong.', 'bi-cart');
    updatePaymentSummary();
    return;
  }

  tbody.innerHTML = Array.from(cart.values())
    .map(
      (item) => `
        <tr>
          <td>
            <div class="fw-semibold small">${escapeHtml(item.name)}</div>
            <small class="text-muted">${formatRupiah(item.selling_price)}</small>
          </td>
          <td>
            <div class="input-group input-group-sm">
              <button type="button" class="btn btn-outline-secondary btn-qty-dec" data-id="${escapeHtml(item.product_id)}">-</button>
              <input
                type="number"
                class="form-control text-center px-1 input-qty-cart"
                data-id="${escapeHtml(item.product_id)}"
                value="${item.quantity}"
                min="1"
                max="${item.stock}"
              />
              <button type="button" class="btn btn-outline-secondary btn-qty-inc" data-id="${escapeHtml(item.product_id)}">+</button>
            </div>
          </td>
          <td class="num-col fw-semibold small">${formatRupiah(item.selling_price * item.quantity)}</td>
          <td class="text-end">
            <button type="button" class="btn btn-sm text-danger p-0 btn-remove-cart" data-id="${escapeHtml(item.product_id)}">
              <i class="bi bi-x-circle"></i>
            </button>
          </td>
        </tr>
      `
    )
    .join('');

  tbody.querySelectorAll('.btn-qty-dec').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = cart.get(btn.dataset.id);
      if (item) updateCartQuantity(btn.dataset.id, item.quantity - 1);
    });
  });

  tbody.querySelectorAll('.btn-qty-inc').forEach((btn) => {
    btn.addEventListener('click', () => {
      const item = cart.get(btn.dataset.id);
      if (item) updateCartQuantity(btn.dataset.id, item.quantity + 1);
    });
  });

  tbody.querySelectorAll('.input-qty-cart').forEach((inp) => {
    inp.addEventListener('change', () => {
      const val = Number(inp.value);
      updateCartQuantity(inp.dataset.id, Number.isFinite(val) ? val : 1);
    });
  });

  tbody.querySelectorAll('.btn-remove-cart').forEach((btn) => {
    btn.addEventListener('click', () => {
      cart.delete(btn.dataset.id);
      renderCart();
    });
  });

  updatePaymentSummary();
}

function renderCatalog() {
  const tbody = document.getElementById('posCatalogBody');
  if (!tbody) return;

  const keyword = (document.getElementById('posProductSearch')?.value || '').trim().toLowerCase();
  const filtered = productsCache.filter(
    (p) =>
      !keyword ||
      (p.sku || '').toLowerCase().includes(keyword) ||
      (p.name || '').toLowerCase().includes(keyword)
  );

  if (!filtered.length) {
    tbody.innerHTML = renderEmptyState(4, 'Barang tidak ditemukan.', 'bi-search');
    return;
  }

  tbody.innerHTML = filtered
    .map((p) => {
      const outOfStock = Number(p.stock) <= 0;
      return `
        <tr>
          <td>
            <div class="fw-semibold">${escapeHtml(p.name)}</div>
            <small class="text-muted">${escapeHtml(p.sku)} &bull; ${getStockBadge(p.stock, p.minimum_stock)}</small>
          </td>
          <td class="num-col fw-semibold">${formatRupiah(p.selling_price)}</td>
          <td class="num-col">${formatNumber(p.stock)} ${escapeHtml(p.unit)}</td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm ${outOfStock ? 'btn-light border text-muted' : 'btn-primary'} btn-add-cart"
              data-id="${escapeHtml(p.id)}"
              ${outOfStock ? 'disabled' : ''}
            >
              <i class="bi bi-plus-lg"></i> Tambah
            </button>
          </td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.btn-add-cart').forEach((btn) => {
    btn.addEventListener('click', () => addToCart(btn.dataset.id));
  });
}

function renderSalesHistory() {
  const tbody = document.getElementById('salesHistoryBody');
  if (!tbody) return;

  const keyword = (document.getElementById('salesHistorySearch')?.value || '').trim().toLowerCase();
  const dateFilter = document.getElementById('salesHistoryDate')?.value || '';

  const list = salesCache.filter((s) => {
    const matchInv = !keyword || (s.invoice_number || '').toLowerCase().includes(keyword);
    const matchDate = !dateFilter || toInputDate(new Date(s.sale_date)) === dateFilter;
    return matchInv && matchDate;
  });

  if (!list.length) {
    tbody.innerHTML = renderEmptyState(7, 'Belum ada transaksi penjualan.', 'bi-cash-register');
    return;
  }

  tbody.innerHTML = list
    .map(
      (s) => `
        <tr>
          <td class="fw-semibold">${escapeHtml(s.invoice_number)}</td>
          <td>${formatDate(s.sale_date, true)}</td>
          <td class="num-col fw-semibold text-primary">${formatRupiah(s.total_amount)}</td>
          <td class="num-col">${formatRupiah(s.amount_paid)}</td>
          <td class="num-col text-success">${formatRupiah(s.change_amount)}</td>
          <td><span class="badge text-bg-success">Selesai</span></td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm btn-outline-primary btn-view-receipt"
              data-id="${escapeHtml(s.id)}"
              title="Detail & Struk"
            >
              <i class="bi bi-receipt"></i> Struk
            </button>
          </td>
        </tr>
      `
    )
    .join('');

  tbody.querySelectorAll('.btn-view-receipt').forEach((btn) => {
    btn.addEventListener('click', () => openReceiptModal(btn.dataset.id));
  });
}

async function openReceiptModal(saleId) {
  const bodyEl = document.getElementById('saleReceiptBody');
  bodyEl.innerHTML =
    '<div class="loading-spinner-box"><div class="spinner-border spinner-border-sm text-primary"></div><span>Memuat struk...</span></div>';
  receiptModalInstance?.show();

  try {
    const [saleRes, itemsRes] = await Promise.all([
      supabase.from('sales').select('*').eq('id', saleId).single(),
      supabase
        .from('sale_details')
        .select('quantity, selling_price, subtotal, products(name, unit)')
        .eq('sale_id', saleId)
    ]);

    if (saleRes.error) throw saleRes.error;
    if (itemsRes.error) throw itemsRes.error;

    const sale = saleRes.data;
    const items = itemsRes.data || [];

    const rowsHtml = items
      .map(
        (it) => `
          <tr>
            <td>${escapeHtml(it.products?.name || '-')}</td>
            <td class="num-col">${formatNumber(it.quantity)} x ${formatRupiah(it.selling_price)}</td>
            <td class="num-col fw-semibold">${formatRupiah(it.subtotal)}</td>
          </tr>
        `
      )
      .join('');

    bodyEl.innerHTML = `
      <div id="printableReceiptArea" class="p-2">
        <div class="text-center border-bottom pb-2 mb-3">
          <div class="fw-bold fs-6">${escapeHtml(businessInfo.business_name || 'Inventory & POS')}</div>
          ${businessInfo.address ? `<div class="small text-muted">${escapeHtml(businessInfo.address)}</div>` : ''}
          ${businessInfo.phone ? `<div class="small text-muted">Telp: ${escapeHtml(businessInfo.phone)}</div>` : ''}
        </div>

        <div class="d-flex justify-content-between small mb-1">
          <span class="text-muted">No. Invoice</span>
          <span class="fw-semibold">${escapeHtml(sale.invoice_number)}</span>
        </div>
        <div class="d-flex justify-content-between small mb-3">
          <span class="text-muted">Tanggal</span>
          <span>${formatDate(sale.sale_date, true)}</span>
        </div>

        <table class="table table-sm mb-3 small">
          <thead>
            <tr class="table-light">
              <th>Barang</th>
              <th class="num-col">Qty x Harga</th>
              <th class="num-col">Subtotal</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>

        <div class="border-top pt-2 small">
          <div class="d-flex justify-content-between fw-bold fs-6 mb-1">
            <span>Total</span>
            <span>${formatRupiah(sale.total_amount)}</span>
          </div>
          <div class="d-flex justify-content-between">
            <span class="text-muted">Dibayar</span>
            <span>${formatRupiah(sale.amount_paid)}</span>
          </div>
          <div class="d-flex justify-content-between text-success fw-semibold">
            <span>Kembalian</span>
            <span>${formatRupiah(sale.change_amount)}</span>
          </div>
        </div>

        <div class="text-center small text-muted mt-3 pt-2 border-top">
          Terima kasih atas kunjungan Anda!
        </div>
      </div>
    `;
  } catch (err) {
    console.error(err);
    bodyEl.innerHTML = `<div class="alert alert-danger mb-0">${escapeHtml(err.message || 'Gagal memuat struk.')}</div>`;
  }
}

async function handleCheckout() {
  if (isSubmittingSale) return;

  if (!cart.size) {
    showToast('Keranjang belanja masih kosong.', 'warning');
    return;
  }

  const invoiceNumber = document.getElementById('posInvoiceInput').value.trim();
  if (!invoiceNumber) {
    showToast('Nomor invoice penjualan wajib diisi.', 'warning');
    return;
  }

  const total = getCartTotal();
  const amountPaid = Number(document.getElementById('posAmountPaid').value || 0);
  if (!Number.isFinite(amountPaid) || amountPaid < total) {
    showToast('Jumlah pembayaran tidak boleh kurang dari total transaksi.', 'warning');
    return;
  }

  const itemsPayload = Array.from(cart.values()).map((item) => ({
    product_id: item.product_id,
    quantity: item.quantity
  }));

  const checkoutBtn = document.getElementById('processCheckoutBtn');
  const btnText = document.getElementById('checkoutBtnText');
  const btnSpinner = document.getElementById('checkoutBtnSpinner');

  isSubmittingSale = true;
  checkoutBtn.disabled = true;
  btnSpinner.classList.remove('d-none');
  btnText.textContent = 'Memproses Transaksi...';

  try {
    const { data: saleId, error } = await supabase.rpc('process_sale', {
      p_invoice_number: invoiceNumber,
      p_amount_paid: amountPaid,
      p_items: itemsPayload
    });

    if (error) throw error;

    showToast('Transaksi penjualan berhasil disimpan dan stok otomatis berkurang.', 'success');
    cart.clear();
    document.getElementById('posAmountPaid').value = '';
    document.getElementById('posInvoiceInput').value = generateSaleInvoice();
    renderCart();

    await fetchData();
    if (saleId) {
      await openReceiptModal(saleId);
    }
  } catch (err) {
    console.error(err);
    const msg = err.code === '23505'
      ? 'Nomor invoice sudah dipakai. Silakan gunakan nomor invoice baru.'
      : err.message || 'Gagal memproses transaksi penjualan.';
    showToast(msg, 'error');
  } finally {
    isSubmittingSale = false;
    checkoutBtn.disabled = false;
    btnSpinner.classList.add('d-none');
    btnText.innerHTML = '<i class="bi bi-check2-circle me-1"></i>Proses Pembayaran';
  }
}

async function fetchData() {
  const catalogBody = document.getElementById('posCatalogBody');
  const historyBody = document.getElementById('salesHistoryBody');
  if (catalogBody && !productsCache.length) catalogBody.innerHTML = renderLoadingRow(4);
  if (historyBody && !salesCache.length) historyBody.innerHTML = renderLoadingRow(7);

  try {
    const [prodRes, salesRes, settingsRes] = await Promise.all([
      supabase
        .from('products')
        .select('id, sku, name, unit, selling_price, stock, minimum_stock')
        .order('name', { ascending: true }),
      supabase
        .from('sales')
        .select('*')
        .order('sale_date', { ascending: false })
        .limit(100),
      supabase.from('business_settings').select('business_name, address, phone').limit(1).maybeSingle()
    ]);

    if (prodRes.error) throw prodRes.error;
    if (salesRes.error) throw salesRes.error;

    productsCache = prodRes.data || [];
    salesCache = salesRes.data || [];
    if (settingsRes.data) {
      businessInfo = settingsRes.data;
    }

    renderCatalog();
    renderSalesHistory();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data penjualan.', 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'sales', pageTitle: 'Penjualan (Kasir POS)' });
  if (!session) return;

  const modalEl = document.getElementById('saleReceiptModal');
  if (modalEl && window.bootstrap) {
    receiptModalInstance = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  }

  document.getElementById('posInvoiceInput').value = generateSaleInvoice();
  renderCart();

  document.getElementById('posProductSearch')?.addEventListener('input', renderCatalog);
  document.getElementById('posAmountPaid')?.addEventListener('input', updatePaymentSummary);
  document.getElementById('clearCartBtn')?.addEventListener('click', () => {
    cart.clear();
    renderCart();
  });

  document.querySelectorAll('.quick-cash-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const total = getCartTotal();
      const paidInput = document.getElementById('posAmountPaid');
      if (btn.dataset.mode === 'exact') {
        paidInput.value = total;
      } else {
        const addVal = Number(btn.dataset.add || 0);
        const current = Number(paidInput.value || 0);
        paidInput.value = current + addVal;
      }
      updatePaymentSummary();
    });
  });

  document.getElementById('processCheckoutBtn')?.addEventListener('click', handleCheckout);
  document.getElementById('salesHistorySearch')?.addEventListener('input', renderSalesHistory);
  document.getElementById('salesHistoryDate')?.addEventListener('change', renderSalesHistory);
  document.getElementById('resetSalesHistoryFilter')?.addEventListener('click', () => {
    document.getElementById('salesHistorySearch').value = '';
    document.getElementById('salesHistoryDate').value = '';
    renderSalesHistory();
  });

  document.getElementById('printReceiptBtn')?.addEventListener('click', () => {
    window.print();
  });

  await fetchData();
}

init();