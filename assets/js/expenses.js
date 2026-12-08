// ============================================================================
// TAHAP 10: LOGIKA CRUD & FILTER PENGELUARAN (OPERASIONAL + OTOMATIS PEMBELIAN)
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

let expensesCache = [];
let expenseModalInstance = null;

function getFilteredExpenses() {
  const keyword = (document.getElementById('expenseSearchInput')?.value || '').trim().toLowerCase();
  const category = document.getElementById('expenseCategoryFilter')?.value || '';
  const startDate = document.getElementById('expenseStartDate')?.value || '';
  const endDate = document.getElementById('expenseEndDate')?.value || '';

  return expensesCache.filter((exp) => {
    const matchKeyword =
      !keyword ||
      (exp.category || '').toLowerCase().includes(keyword) ||
      (exp.description || '').toLowerCase().includes(keyword);
    const matchCategory = !category || exp.category === category;
    const matchStart = !startDate || exp.expense_date >= startDate;
    const matchEnd = !endDate || exp.expense_date <= endDate;
    return matchKeyword && matchCategory && matchStart && matchEnd;
  });
}

function renderExpensesTable() {
  const tbody = document.getElementById('expensesTableBody');
  if (!tbody) return;

  const list = getFilteredExpenses();
  const totalAmount = list.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  document.getElementById('totalExpenseFiltered').textContent = formatRupiah(totalAmount);
  document.getElementById('countExpenseFiltered').textContent = formatNumber(list.length);

  if (!list.length) {
    tbody.innerHTML = renderEmptyState(
      6,
      'Belum ada catatan pengeluaran pada filter ini.',
      'bi-receipt'
    );
    return;
  }

  tbody.innerHTML = list
    .map((exp, idx) => {
      const isFromPurchase = Boolean(exp.purchase_id);
      const badgeHtml = isFromPurchase
        ? '<span class="badge text-bg-secondary ms-1" title="Otomatis dari Pembelian">Otomatis Pembelian</span>'
        : '';

      const actionButtons = isFromPurchase
        ? '<span class="small text-muted">Via Pembelian</span>'
        : `
            <button
              type="button"
              class="btn btn-sm btn-outline-primary me-1 btn-edit-exp"
              data-id="${escapeHtml(exp.id)}"
              title="Edit"
            >
              <i class="bi bi-pencil"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger btn-delete-exp"
              data-id="${escapeHtml(exp.id)}"
              data-cat="${escapeHtml(exp.category)}"
              title="Hapus"
            >
              <i class="bi bi-trash"></i>
            </button>
          `;

      return `
        <tr>
          <td>${idx + 1}</td>
          <td>${formatDate(exp.expense_date)}</td>
          <td>
            <span class="fw-semibold">${escapeHtml(exp.category)}</span>
            ${badgeHtml}
          </td>
          <td class="text-secondary">${escapeHtml(exp.description || '-')}</td>
          <td class="num-col fw-semibold text-danger">${formatRupiah(exp.amount)}</td>
          <td class="text-end">${actionButtons}</td>
        </tr>
      `;
    })
    .join('');

  tbody.querySelectorAll('.btn-edit-exp').forEach((btn) => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-delete-exp').forEach((btn) => {
    btn.addEventListener('click', () => handleDeleteExpense(btn.dataset.id, btn.dataset.cat));
  });
}

async function fetchExpenses() {
  const tbody = document.getElementById('expensesTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(6, 'Memuat data pengeluaran...');

  try {
    const { data, error } = await supabase
      .from('expenses')
      .select('*')
      .order('expense_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw error;
    expensesCache = data || [];
    renderExpensesTable();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data pengeluaran.', 'error');
    if (tbody) tbody.innerHTML = renderEmptyState(6, 'Gagal memuat data pengeluaran.');
  }
}

function openAddModal() {
  document.getElementById('expenseId').value = '';
  document.getElementById('expenseCategory').value = 'Listrik';
  document.getElementById('expenseAmount').value = '';
  document.getElementById('expenseDate').value = toInputDate(new Date());
  document.getElementById('expenseDescription').value = '';
  document.getElementById('expenseModalTitle').textContent = 'Tambah Pengeluaran Operasional';
  expenseModalInstance?.show();
}

function openEditModal(id) {
  const item = expensesCache.find((e) => e.id === id);
  if (!item) return;

  if (item.purchase_id) {
    showToast('Pengeluaran pembelian barang dikelola melalui menu Pembelian.', 'info');
    return;
  }

  document.getElementById('expenseId').value = item.id;
  document.getElementById('expenseCategory').value = item.category || 'Biaya lain';
  document.getElementById('expenseAmount').value = Number(item.amount) || 0;
  document.getElementById('expenseDate').value = item.expense_date || toInputDate(new Date());
  document.getElementById('expenseDescription').value = item.description || '';
  document.getElementById('expenseModalTitle').textContent = 'Edit Pengeluaran Operasional';
  expenseModalInstance?.show();
}

async function handleSaveExpense(e) {
  e.preventDefault();

  try {
    const id = document.getElementById('expenseId').value.trim();
    const category = document.getElementById('expenseCategory').value;
    const expenseDate = document.getElementById('expenseDate').value;
    const description = document.getElementById('expenseDescription').value.trim();

    if (!category || category === 'Pembelian barang') {
      throw new Error('Pilih kategori pengeluaran operasional yang valid.');
    }
    if (!expenseDate) throw new Error('Tanggal pengeluaran wajib diisi.');
    const amount = parsePositiveNumber(document.getElementById('expenseAmount').value, 'Nominal pengeluaran', false);

    const payload = {
      category,
      amount,
      expense_date: expenseDate,
      description
    };

    const saveBtn = document.getElementById('saveExpenseBtn');
    const btnText = document.getElementById('saveExpenseText');
    const btnSpinner = document.getElementById('saveExpenseSpinner');
    saveBtn.disabled = true;
    btnSpinner.classList.remove('d-none');
    btnText.textContent = 'Menyimpan...';

    try {
      if (id) {
        const { error } = await supabase
          .from('expenses')
          .update(payload)
          .eq('id', id)
          .is('purchase_id', null);
        if (error) throw error;
        showToast('Pengeluaran berhasil diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('expenses').insert([payload]);
        if (error) throw error;
        showToast('Pengeluaran operasional berhasil ditambahkan.', 'success');
      }

      expenseModalInstance?.hide();
      await fetchExpenses();
    } finally {
      saveBtn.disabled = false;
      btnSpinner.classList.add('d-none');
      btnText.textContent = 'Simpan';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menyimpan pengeluaran.', 'error');
  }
}

async function handleDeleteExpense(id, category) {
  const confirmed = await confirmAction({
    title: 'Hapus Pengeluaran',
    message: `Apakah Anda yakin ingin menghapus pengeluaran kategori "${category}"?`
  });
  if (!confirmed) return;

  try {
    const { error } = await supabase.from('expenses').delete().eq('id', id).is('purchase_id', null);
    if (error) throw error;
    showToast('Catatan pengeluaran berhasil dihapus.', 'success');
    await fetchExpenses();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menghapus pengeluaran.', 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'expenses', pageTitle: 'Pengeluaran' });
  if (!session) return;

  const modalEl = document.getElementById('expenseModal');
  if (modalEl && window.bootstrap) {
    expenseModalInstance = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  }

  document.getElementById('openAddExpenseBtn')?.addEventListener('click', openAddModal);
  document.getElementById('expenseForm')?.addEventListener('submit', handleSaveExpense);
  document.getElementById('expenseSearchInput')?.addEventListener('input', renderExpensesTable);
  document.getElementById('expenseCategoryFilter')?.addEventListener('change', renderExpensesTable);
  document.getElementById('expenseStartDate')?.addEventListener('change', renderExpensesTable);
  document.getElementById('expenseEndDate')?.addEventListener('change', renderExpensesTable);
  document.getElementById('resetExpenseFilterBtn')?.addEventListener('click', () => {
    document.getElementById('expenseSearchInput').value = '';
    document.getElementById('expenseCategoryFilter').value = '';
    document.getElementById('expenseStartDate').value = '';
    document.getElementById('expenseEndDate').value = '';
    renderExpensesTable();
  });

  await fetchExpenses();
}

init();