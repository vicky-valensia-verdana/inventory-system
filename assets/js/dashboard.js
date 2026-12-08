// ============================================================================
// TAHAP 6: LOGIKA DASHBOARD, METRIK KEUANGAN, GRAFIK CHART.JS & RINGKASAN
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

let salesTrendChart = null;
let incomeExpenseChart = null;

function getPeriodRange(preset, customStart, customEnd) {
  const now = new Date();
  let start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);

  if (preset === 'week') {
    const day = now.getDay(); // 0 = Minggu
    const diffToMonday = day === 0 ? -6 : 1 - day;
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
  } else if (preset === 'month') {
    start = new Date(now.getFullYear(), now.getMonth(), 1);
    end = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
  } else if (preset === 'year') {
    start = new Date(now.getFullYear(), 0, 1);
    end = new Date(now.getFullYear(), 11, 31, 23, 59, 59, 999);
  } else if (preset === 'custom') {
    if (!customStart || !customEnd) {
      throw new Error('Pilih tanggal mulai dan tanggal akhir terlebih dahulu.');
    }
    start = new Date(`${customStart}T00:00:00`);
    end = new Date(`${customEnd}T23:59:59.999`);
    if (start > end) {
      throw new Error('Tanggal mulai tidak boleh lebih besar dari tanggal akhir.');
    }
  }

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startDate: toInputDate(start),
    endDate: toInputDate(end),
    label: `${formatDate(start)} - ${formatDate(end)}`
  };
}

function renderSalesTrendChart(salesList, preset) {
  const canvas = document.getElementById('salesTrendChart');
  if (!canvas || !window.Chart) return;

  const grouped = new Map();
  const groupByMonth = preset === 'year';

  for (const sale of salesList) {
    const d = new Date(sale.sale_date);
    const key = groupByMonth
      ? `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
      : toInputDate(d);
    grouped.set(key, (grouped.get(key) || 0) + Number(sale.total_amount || 0));
  }

  const sortedKeys = Array.from(grouped.keys()).sort();
  const labels = sortedKeys.map((k) => {
    if (groupByMonth) {
      const [y, m] = k.split('-');
      return new Intl.DateTimeFormat('id-ID', { month: 'short', year: 'numeric' }).format(
        new Date(Number(y), Number(m) - 1, 1)
      );
    }
    return formatDate(k);
  });
  const values = sortedKeys.map((k) => grouped.get(k));

  if (salesTrendChart) salesTrendChart.destroy();

  salesTrendChart = new window.Chart(canvas, {
    type: 'line',
    data: {
      labels: labels.length ? labels : ['Belum ada transaksi'],
      datasets: [
        {
          label: 'Penjualan (Rp)',
          data: values.length ? values : [0],
          borderColor: '#2563eb',
          backgroundColor: 'rgba(37, 99, 235, 0.12)',
          fill: true,
          tension: 0.3,
          pointRadius: 4
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => `Rp ${formatNumber(val)}`
          }
        }
      }
    }
  });
}

function renderIncomeExpenseChart(totalAllIncome, totalAllExpense) {
  const canvas = document.getElementById('incomeExpenseChart');
  if (!canvas || !window.Chart) return;

  if (incomeExpenseChart) incomeExpenseChart.destroy();

  incomeExpenseChart = new window.Chart(canvas, {
    type: 'bar',
    data: {
      labels: ['Total Pendapatan', 'Total Pengeluaran'],
      datasets: [
        {
          label: 'Nominal (Rp)',
          data: [totalAllIncome, totalAllExpense],
          backgroundColor: ['#2563eb', '#dc2626'],
          borderRadius: 8,
          maxBarThickness: 64
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        y: {
          beginAtZero: true,
          ticks: {
            callback: (val) => `Rp ${formatNumber(val)}`
          }
        }
      }
    }
  });
}

async function loadDashboard() {
  const preset = document.getElementById('periodPreset').value;
  const customStart = document.getElementById('customStartDate').value;
  const customEnd = document.getElementById('customEndDate').value;

  let range;
  try {
    range = getPeriodRange(preset, customStart, customEnd);
  } catch (err) {
    showToast(err.message, 'warning');
    return;
  }

  document.getElementById('activePeriodText').textContent = `Periode: ${range.label}`;
  const recentSalesBody = document.getElementById('recentSalesBody');
  const lowStockBody = document.getElementById('lowStockBody');
  recentSalesBody.innerHTML = renderLoadingRow(4);
  lowStockBody.innerHTML = renderLoadingRow(3);

  try {
    const [productsRes, salesRes, incomesRes, expensesRes] = await Promise.all([
      supabase.from('products').select('id, sku, name, stock, minimum_stock, unit').order('stock', { ascending: true }),
      supabase
        .from('sales')
        .select('id, invoice_number, sale_date, total_amount, status, sale_details(quantity, cost_price)')
        .eq('status', 'completed')
        .gte('sale_date', range.startIso)
        .lte('sale_date', range.endIso)
        .order('sale_date', { ascending: false }),
      supabase
        .from('incomes')
        .select('id, amount, income_date')
        .gte('income_date', range.startDate)
        .lte('income_date', range.endDate),
      supabase
        .from('expenses')
        .select('id, category, amount, expense_date, purchase_id')
        .gte('expense_date', range.startDate)
        .lte('expense_date', range.endDate)
    ]);

    if (productsRes.error) throw productsRes.error;
    if (salesRes.error) throw salesRes.error;
    if (incomesRes.error) throw incomesRes.error;
    if (expensesRes.error) throw expensesRes.error;

    const products = productsRes.data || [];
    const sales = salesRes.data || [];
    const incomes = incomesRes.data || [];
    const expenses = expensesRes.data || [];

    // Statistik Inventory (Real-time)
    const totalProductTypes = products.length;
    const totalStock = products.reduce((sum, p) => sum + Number(p.stock || 0), 0);

    // Statistik Penjualan & HPP
    const totalSalesCount = sales.length;
    const totalSalesRevenue = sales.reduce((sum, s) => sum + Number(s.total_amount || 0), 0);

    let totalHpp = 0;
    let totalItemsSold = 0;
    for (const s of sales) {
      for (const d of s.sale_details || []) {
        const qty = Number(d.quantity || 0);
        const cost = Number(d.cost_price || 0);
        totalItemsSold += qty;
        totalHpp += qty * cost;
      }
    }

    const totalExtraIncome = incomes.reduce((sum, i) => sum + Number(i.amount || 0), 0);
    // Semua pengeluaran tercatat pada tabel expenses (pembelian sudah otomatis masuk ke expenses)
    const totalAllExpenses = expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
    // Pengeluaran operasional non-pembelian untuk perhitungan laba rugi berbasis HPP
    const operationalExpenses = expenses
      .filter((e) => !e.purchase_id)
      .reduce((sum, e) => sum + Number(e.amount || 0), 0);

    const grossProfit = totalSalesRevenue - totalHpp;
    const netProfit = grossProfit + totalExtraIncome - operationalExpenses;

    // Render 7 Kartu
    document.getElementById('statProductTypes').textContent = formatNumber(totalProductTypes);
    document.getElementById('statTotalStock').textContent = formatNumber(totalStock);
    document.getElementById('statSalesCount').textContent = formatNumber(totalSalesCount);
    document.getElementById('statSalesRevenue').textContent = formatRupiah(totalSalesRevenue);
    document.getElementById('statTotalExpense').textContent = formatRupiah(totalAllExpenses);
    document.getElementById('statGrossProfit').textContent = formatRupiah(grossProfit);
    document.getElementById('statNetProfit').textContent = formatRupiah(netProfit);

    // Performa Penjualan
    const avgOrder = totalSalesCount > 0 ? totalSalesRevenue / totalSalesCount : 0;
    const grossMargin = totalSalesRevenue > 0 ? (grossProfit / totalSalesRevenue) * 100 : 0;
    document.getElementById('perfAvgOrder').textContent = formatRupiah(avgOrder);
    document.getElementById('perfItemsSold').textContent = `${formatNumber(totalItemsSold)} item`;
    document.getElementById('perfExtraIncome').textContent = formatRupiah(totalExtraIncome);
    document.getElementById('perfGrossMargin').textContent = `${grossMargin.toFixed(1)}%`;

    // Grafik
    renderSalesTrendChart(sales, preset);
    renderIncomeExpenseChart(totalSalesRevenue + totalExtraIncome, totalAllExpenses);

    // Tabel Transaksi Terbaru (maks 6 baris)
    const recentSales = sales.slice(0, 6);
    if (!recentSales.length) {
      recentSalesBody.innerHTML = renderEmptyState(4, 'Belum ada transaksi pada periode ini.', 'bi-receipt');
    } else {
      recentSalesBody.innerHTML = recentSales
        .map(
          (s) => `
            <tr>
              <td class="fw-semibold">${escapeHtml(s.invoice_number)}</td>
              <td>${formatDate(s.sale_date, true)}</td>
              <td class="num-col fw-semibold">${formatRupiah(s.total_amount)}</td>
              <td><span class="badge text-bg-success">Selesai</span></td>
            </tr>
          `
        )
        .join('');
    }

    // Tabel Stok Menipis / Habis
    const lowStockProducts = products
      .filter((p) => Number(p.stock) <= Number(p.minimum_stock))
      .slice(0, 6);

    if (!lowStockProducts.length) {
      lowStockBody.innerHTML = renderEmptyState(3, 'Semua stok barang dalam kondisi aman.', 'bi-check2-circle');
    } else {
      lowStockBody.innerHTML = lowStockProducts
        .map(
          (p) => `
            <tr>
              <td>
                <div class="fw-semibold">${escapeHtml(p.name)}</div>
                <small class="text-muted">${escapeHtml(p.sku)}</small>
              </td>
              <td class="num-col fw-semibold">${formatNumber(p.stock)} ${escapeHtml(p.unit)}</td>
              <td>${getStockBadge(p.stock, p.minimum_stock)}</td>
            </tr>
          `
        )
        .join('');
    }
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal memuat data dashboard.', 'error');
    recentSalesBody.innerHTML = renderEmptyState(4, 'Gagal memuat transaksi.');
    lowStockBody.innerHTML = renderEmptyState(3, 'Gagal memuat data stok.');
  }
}

async function init() {
  const session = await requireAuth({ activePage: 'dashboard', pageTitle: 'Dashboard' });
  if (!session) return;

  const todayStr = toInputDate(new Date());
  document.getElementById('customStartDate').value = todayStr;
  document.getElementById('customEndDate').value = todayStr;

  const periodPreset = document.getElementById('periodPreset');
  const customStartWrap = document.getElementById('customStartWrap');
  const customEndWrap = document.getElementById('customEndWrap');

  periodPreset.addEventListener('change', () => {
    const isCustom = periodPreset.value === 'custom';
    customStartWrap.classList.toggle('d-none', !isCustom);
    customEndWrap.classList.toggle('d-none', !isCustom);
    if (!isCustom) loadDashboard();
  });

  document.getElementById('applyPeriodBtn').addEventListener('click', loadDashboard);

  await loadDashboard();
}

init();