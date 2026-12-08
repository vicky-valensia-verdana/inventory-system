// ============================================================================
// TAHAP 10: LOGIKA CRUD & FILTER PENDAPATAN TAMBAHAN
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

let incomesCache = [];
let incomeModalInstance = null;

function getFilteredIncomes() {
  const keyword = (document.getElementById('incomeSearchInput')?.value || '').trim().toLowerCase();
  const startDate = document.getElementById('incomeStartDate')?.value || '';
  const endDate = document.getElementById('incomeEndDate')?.value || '';

  return incomesCache.filter((inc) => {
    const matchKeyword =
      !keyword ||
      (inc.source || '').toLowerCase().includes(keyword) ||
      (inc.description || '').toLowerCase().includes(keyword);
    const matchStart = !startDate || inc.income_date >= startDate;
    const matchEnd = !endDate || inc.income_date <= endDate;
    return matchKeyword && matchStart && matchEnd;
  });
}

function renderIncomesTable() {
  const tbody = document.getElementById('incomesTableBody');
  if (!tbody) return;

  const list = getFilteredIncomes();
  const totalAmount = list.reduce((sum, item) => sum + Number(item.amount || 0), 0);

  document.getElementById('totalIncomeFiltered').textContent = formatRupiah(totalAmount);
  document.getElementById('countIncomeFiltered').textContent = formatNumber(list.length);

  if (!list.length) {
    tbody.innerHTML = renderEmptyState(
      6,
      'Belum ada catatan pendapatan tambahan pada filter ini.',
      'bi-wallet2'
    );
    return;
  }

  tbody.innerHTML = list
    .map(
      (inc, idx) => `
        <tr>
          <td>${idx + 1}</td>
          <td>${formatDate(inc.income_date)}</td>
          <td class="fw-semibold">${escapeHtml(inc.source)}</td>
          <td class="text-secondary">${escapeHtml(inc.description || '-')}</td>
          <td class="num-col fw-semibold text-primary">${formatRupiah(inc.amount)}</td>
          <td class="text-end">
            <button
              type="button"
              class="btn btn-sm btn-outline-primary me-1 btn-edit-inc"
              data-id="${escapeHtml(inc.id)}"
              title="Edit"
            >
              <i class="bi bi-pencil"></i>
            </button>
            <button
              type="button"
              class="btn btn-sm btn-outline-danger btn-delete-inc"
              data-id="${escapeHtml(inc.id)}"
              data-source="${escapeHtml(inc.source)}"
              title="Hapus"
            >
              <i class="bi bi-trash"></i>
            </button>
          </td>
        </tr>
      `
    )
    .join('');

  tbody.querySelectorAll('.btn-edit-inc').forEach((btn) => {
    btn.addEventListener('click', () => openEditModal(btn.dataset.id));
  });

  tbody.querySelectorAll('.btn-delete-inc').forEach((btn) => {
    btn.addEventListener('click', () => handleDeleteIncome(btn.dataset.id, btn.dataset.source));
  });
}

async function fetchIncomes() {
  const tbody = document.getElementById('incomesTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(6, 'Memuat data pendapatan...');

  try {
    const { data, error } = await supabase
      .from('incomes')
      .select('*')
      .order('income_date', { ascending: false })
      .order('created_at', { ascending: false });

    if (error) throw error;
    incomesCache = data || [];
    renderIncomesTable();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data pendapatan.', 'error');
    if (tbody) tbody.innerHTML = renderEmptyState(6, 'Gagal memuat data pendapatan.');
  }
}

function openAddModal() {
  document.getElementById('incomeId').value = '';
  document.getElementById('incomeSource').value = '';
  document.getElementById('incomeAmount').value = '';
  document.getElementById('incomeDate').value = toInputDate(new Date());
  document.getElementById('incomeDescription').value = '';
  document.getElementById('incomeModalTitle').textContent = 'Tambah Pendapatan';
  incomeModalInstance?.show();
}

function openEditModal(id) {
  const item = incomesCache.find((i) => i.id === id);
  if (!item) return;

  document.getElementById('incomeId').value = item.id;
  document.getElementById('incomeSource').value = item.source || '';
  document.getElementById('incomeAmount').value = Number(item.amount) || 0;
  document.getElementById('incomeDate').value = item.income_date || toInputDate(new Date());
  document.getElementById('incomeDescription').value = item.description || '';
  document.getElementById('incomeModalTitle').textContent = 'Edit Pendapatan';
  incomeModalInstance?.show();
}

async function handleSaveIncome(e) {
  e.preventDefault();

  try {
    const id = document.getElementById('incomeId').value.trim();
    const source = document.getElementById('incomeSource').value.trim();
    const incomeDate = document.getElementById('incomeDate').value;
    const description = document.getElementById('incomeDescription').value.trim();

    if (!source) throw new Error('Sumber pendapatan wajib diisi.');
    if (!incomeDate) throw new Error('Tanggal pendapatan wajib diisi.');
    const amount = parsePositiveNumber(document.getElementById('incomeAmount').value, 'Nominal pendapatan', false);

    const payload = {
      source,
      amount,
      income_date: incomeDate,
      description
    };

    const saveBtn = document.getElementById('saveIncomeBtn');
    const btnText = document.getElementById('saveIncomeText');
    const btnSpinner = document.getElementById('saveIncomeSpinner');
    saveBtn.disabled = true;
    btnSpinner.classList.remove('d-none');
    btnText.textContent = 'Menyimpan...';

    try {
      if (id) {
        const { error } = await supabase.from('incomes').update(payload).eq('id', id);
        if (error) throw error;
        showToast('Pendapatan berhasil diperbarui.', 'success');
      } else {
        const { error } = await supabase.from('incomes').insert([payload]);
        if (error) throw error;
        showToast('Pendapatan baru berhasil ditambahkan.', 'success');
      }

      incomeModalInstance?.hide();
      await fetchIncomes();
    } finally {
      saveBtn.disabled = false;
      btnSpinner.classList.add('d-none');
      btnText.textContent = 'Simpan';
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menyimpan pendapatan.', 'error');
  }
}

async function handleDeleteIncome(id, source) {
  const confirmed = await confirmAction({
    title: 'Hapus Pendapatan',
    message: `Apakah Anda yakin ingin menghapus catatan pendapatan "${source}"?`
  });
  if (!confirmed) return;

  try {
    const { error } = await supabase.from('incomes').delete().eq('id', id);
    if (error) throw error;
    showToast('Catatan pendapatan berhasil dihapus.', 'success');
    await fetchIncomes();
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menghapus pendapatan.', 'error');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'incomes', pageTitle: 'Pendapatan Tambahan' });
  if (!session) return;

  const modalEl = document.getElementById('incomeModal');
  if (modalEl && window.bootstrap) {
    incomeModalInstance = window.bootstrap.Modal.getOrCreateInstance(modalEl);
  }

  document.getElementById('openAddIncomeBtn')?.addEventListener('click', openAddModal);
  document.getElementById('incomeForm')?.addEventListener('submit', handleSaveIncome);
  document.getElementById('incomeSearchInput')?.addEventListener('input', renderIncomesTable);
  document.getElementById('incomeStartDate')?.addEventListener('change', renderIncomesTable);
  document.getElementById('incomeEndDate')?.addEventListener('change', renderIncomesTable);
  document.getElementById('resetIncomeFilterBtn')?.addEventListener('click', () => {
    document.getElementById('incomeSearchInput').value = '';
    document.getElementById('incomeStartDate').value = '';
    document.getElementById('incomeEndDate').value = '';
    renderIncomesTable();
  });

  await fetchIncomes();
}

init();