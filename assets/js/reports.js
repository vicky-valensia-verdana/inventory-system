// ============================================================================
// TAHAP 11: LOGIKA 7 JENIS LAPORAN, FILTER WAKTU, CETAK, PDF & EXCEL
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

let businessNameCache = 'Inventory & POS';
let currentReportTitle = 'Laporan Laba Rugi';
let currentPeriodLabel = '-';
let exportHeaders = [];
let exportRows = [];

function getReportDateRange() {
  const mode = document.getElementById('reportFilterMode').value;
  const now = new Date();

  let start;
  let end;
  let label;

  if (mode === 'daily') {
    const val = document.getElementById('reportDailyDate').value;
    if (!val) throw new Error('Pilih tanggal laporan harian.');
    start = new Date(`${val}T00:00:00`);
    end = new Date(`${val}T23:59:59.999`);
    label = `Harian (${formatDate(start)})`;
  } else if (mode === 'monthly') {
    const val = document.getElementById('reportMonthInput').value;
    if (!val || !val.includes('-')) throw new Error('Pilih bulan laporan bulanan.');
    const [y, m] = val.split('-').map(Number);
    start = new Date(y, m - 1, 1, 0, 0, 0, 0);
    end = new Date(y, m, 0, 23, 59, 59, 999);
    label = `Bulanan (${new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(start)})`;
  } else if (mode === 'yearly') {
    const y = Number(document.getElementById('reportYearInput').value);
    if (!Number.isInteger(y) || y < 2000 || y > 2100) {
      throw new Error('Masukkan tahun yang valid.');
    }
    start = new Date(y, 0, 1, 0, 0, 0, 0);
    end = new Date(y, 11, 31, 23, 59, 59, 999);
    label = `Tahunan (${y})`;
  } else {
    const sVal = document.getElementById('reportStartDate').value;
    const eVal = document.getElementById('reportEndDate').value;
    if (!sVal || !eVal) throw new Error('Pilih tanggal mulai dan tanggal akhir.');
    start = new Date(`${sVal}T00:00:00`);
    end = new Date(`${eVal}T23:59:59.999`);
    if (start > end) throw new Error('Tanggal mulai tidak boleh melebihi tanggal akhir.');
    label = `Rentang Tanggal (${formatDate(start)} - ${formatDate(end)})`;
  }

  return {
    startIso: start.toISOString(),
    endIso: end.toISOString(),
    startDate: toInputDate(start),
    endDate: toInputDate(end),
    label
  };
}

function toggleFilterInputs() {
  const mode = document.getElementById('reportFilterMode').value;
  document.getElementById('dailyFilterWrap').classList.toggle('d-none', mode !== 'daily');
  document.getElementById('monthlyFilterWrap').classList.toggle('d-none', mode !== 'monthly');
  document.getElementById('yearlyFilterWrap').classList.toggle('d-none', mode !== 'yearly');
  document.getElementById('customStartWrap').classList.toggle('d-none', mode !== 'custom');
  document.getElementById('customEndWrap').classList.toggle('d-none', mode !== 'custom');
}

function setStandardTableView(headers, rowsHtml, plainRows) {
  document.getElementById('profitLossSection').classList.add('d-none');
  document.getElementById('standardReportSection').classList.remove('d-none');

  const thead = document.getElementById('reportTableHead');
  const tbody = document.getElementById('reportTableBody');

  thead.innerHTML = `<tr>${headers.map((h) => `<th class="${h.alignRight ? 'num-col' : ''}">${escapeHtml(h.label)}</th>`).join('')}</tr>`;
  tbody.innerHTML = rowsHtml;

  exportHeaders = headers.map((h) => h.label);
  exportRows = plainRows;
}

function setProfitLossView(summary) {
  document.getElementById('standardReportSection').classList.add('d-none');
  document.getElementById('profitLossSection').classList.remove('d-none');

  const rows = [
    { label: 'Total Pendapatan Penjualan', value: summary.salesRevenue, cls: 'fw-semibold' },
    { label: 'Harga Pokok Penjualan (HPP)', value: -summary.totalHpp, cls: 'text-danger' },
    { label: 'Laba Kotor (Penjualan - HPP)', value: summary.grossProfit, cls: 'fw-bold text-primary' },
    { label: 'Pendapatan Tambahan (Di Luar Penjualan)', value: summary.extraIncome, cls: 'text-success' },
    { label: 'Pengeluaran Operasional', value: -summary.operationalExpense, cls: 'text-danger' },
    { label: 'Laba Bersih', value: summary.netProfit, cls: 'fw-bold fs-6 text-success' }
  ];

  document.getElementById('profitLossBody').innerHTML = rows
    .map(
      (r) => `
        <tr>
          <td class="${r.cls}">${escapeHtml(r.label)}</td>
          <td class="num-col ${r.cls}">${formatRupiah(r.value)}</td>
        </tr>
      `
    )
    .join('');

  exportHeaders = ['Komponen Laba Rugi', 'Nominal (Rp)'];
  exportRows = rows.map((r) => [r.label, r.value]);
}

async function generateReport() {
  const type = document.getElementById('reportTypeSelect').value;
  const titleMap = {
    stock: 'Laporan Stok Barang',
    stock_in: 'Laporan Stok Masuk',
    stock_out: 'Laporan Stok Keluar',
    sales: 'Laporan Penjualan',
    incomes: 'Laporan Pendapatan',
    expenses: 'Laporan Pengeluaran',
    profit_loss: 'Laporan Laba Rugi'
  };

  let range;
  try {
    range = getReportDateRange();
  } catch (err) {
    showToast(err.message, 'warning');
    return;
  }

  currentReportTitle = titleMap[type] || 'Laporan';
  currentPeriodLabel = range.label;

  document.getElementById('reportTitleHeading').textContent = currentReportTitle;
  document.getElementById('reportSubtitleText').textContent = `Periode: ${currentPeriodLabel}`;
  document.getElementById('reportBusinessMeta').innerHTML = `
    <div class="fw-semibold text-dark">${escapeHtml(businessNameCache)}</div>
    <div>Dicetak: ${formatDate(new Date(), true)}</div>
  `;

  const tbody = document.getElementById('reportTableBody');
  if (tbody) tbody.innerHTML = renderLoadingRow(6, 'Menyiapkan laporan...');

  try {
    if (type === 'stock') {
      const { data, error } = await supabase
        .from('products')
        .select('sku, name, unit, cost_price, selling_price, stock, minimum_stock, categories(name)')
        .order('name', { ascending: true });
      if (error) throw error;

      const list = data || [];
      if (!list.length) {
        setStandardTableView(
          [
            { label: 'SKU' },
            { label: 'Nama Barang' },
            { label: 'Kategori' },
            { label: 'Harga Modal', alignRight: true },
            { label: 'Harga Jual', alignRight: true },
            { label: 'Stok', alignRight: true },
            { label: 'Stok Min.', alignRight: true },
            { label: 'Status' }
          ],
          renderEmptyState(8, 'Belum ada data barang.'),
          []
        );
        return;
      }

      const htmlRows = list
        .map(
          (p) => `
            <tr>
              <td class="fw-semibold">${escapeHtml(p.sku)}</td>
              <td>${escapeHtml(p.name)}</td>
              <td>${escapeHtml(p.categories?.name || '-')}</td>
              <td class="num-col">${formatRupiah(p.cost_price)}</td>
              <td class="num-col">${formatRupiah(p.selling_price)}</td>
              <td class="num-col fw-bold">${formatNumber(p.stock)} ${escapeHtml(p.unit)}</td>
              <td class="num-col">${formatNumber(p.minimum_stock)}</td>
              <td>${getStockBadge(p.stock, p.minimum_stock)}</td>
            </tr>
          `
        )
        .join('');

      const plain = list.map((p) => [
        p.sku,
        p.name,
        p.categories?.name || '-',
        Number(p.cost_price || 0),
        Number(p.selling_price || 0),
        Number(p.stock || 0),
        Number(p.minimum_stock || 0),
        Number(p.stock) <= 0 ? 'Stok Habis' : Number(p.stock) <= Number(p.minimum_stock) ? 'Stok Menipis' : 'Tersedia'
      ]);

      setStandardTableView(
        [
          { label: 'SKU' },
          { label: 'Nama Barang' },
          { label: 'Kategori' },
          { label: 'Harga Modal', alignRight: true },
          { label: 'Harga Jual', alignRight: true },
          { label: 'Stok', alignRight: true },
          { label: 'Stok Min.', alignRight: true },
          { label: 'Status' }
        ],
        htmlRows,
        plain
      );
      return;
    }

    if (type === 'stock_in' || type === 'stock_out') {
      const moveType = type === 'stock_in' ? 'IN' : 'OUT';
      const { data, error } = await supabase
        .from('stock_movements')
        .select('id, quantity, notes, created_at, products(sku, name, unit)')
        .eq('movement_type', moveType)
        .gte('created_at', range.startIso)
        .lte('created_at', range.endIso)
        .order('created_at', { ascending: false });
      if (error) throw error;

      const list = data || [];
      const headers = [
        { label: 'Waktu' },
        { label: 'SKU' },
        { label: 'Nama Barang' },
        { label: 'Jumlah', alignRight: true },
        { label: 'Keterangan' }
      ];

      if (!list.length) {
        setStandardTableView(headers, renderEmptyState(5, 'Tidak ada mutasi stok pada periode ini.'), []);
        return;
      }

      const htmlRows = list
        .map(
          (m) => `
            <tr>
              <td>${formatDate(m.created_at, true)}</td>
              <td class="fw-semibold">${escapeHtml(m.products?.sku || '-')}</td>
              <td>${escapeHtml(m.products?.name || '-')}</td>
              <td class="num-col fw-bold">${formatNumber(m.quantity)} ${escapeHtml(m.products?.unit || '')}</td>
              <td class="text-secondary">${escapeHtml(m.notes || '-')}</td>
            </tr>
          `
        )
        .join('');

      const plain = list.map((m) => [
        formatDate(m.created_at, true),
        m.products?.sku || '-',
        m.products?.name || '-',
        Number(m.quantity || 0),
        m.notes || '-'
      ]);

      setStandardTableView(headers, htmlRows, plain);
      return;
    }

    if (type === 'sales') {
      const { data, error } = await supabase
        .from('sales')
        .select('invoice_number, sale_date, total_amount, amount_paid, change_amount, status')
        .eq('status', 'completed')
        .gte('sale_date', range.startIso)
        .lte('sale_date', range.endIso)
        .order('sale_date', { ascending: false });
      if (error) throw error;

      const list = data || [];
      const headers = [
        { label: 'No. Invoice' },
        { label: 'Tanggal' },
        { label: 'Total', alignRight: true },
        { label: 'Dibayar', alignRight: true },
        { label: 'Kembalian', alignRight: true }
      ];

      if (!list.length) {
        setStandardTableView(headers, renderEmptyState(5, 'Tidak ada penjualan pada periode ini.'), []);
        return;
      }

      const totalSum = list.reduce((acc, s) => acc + Number(s.total_amount || 0), 0);
      const htmlRows =
        list
          .map(
            (s) => `
              <tr>
                <td class="fw-semibold">${escapeHtml(s.invoice_number)}</td>
                <td>${formatDate(s.sale_date, true)}</td>
                <td class="num-col fw-semibold">${formatRupiah(s.total_amount)}</td>
                <td class="num-col">${formatRupiah(s.amount_paid)}</td>
                <td class="num-col">${formatRupiah(s.change_amount)}</td>
              </tr>
            `
          )
          .join('') +
        `
          <tr class="table-light fw-bold">
            <td colspan="2">Total Penjualan</td>
            <td class="num-col text-primary">${formatRupiah(totalSum)}</td>
            <td colspan="2"></td>
          </tr>
        `;

      const plain = list.map((s) => [
        s.invoice_number,
        formatDate(s.sale_date, true),
        Number(s.total_amount || 0),
        Number(s.amount_paid || 0),
        Number(s.change_amount || 0)
      ]);
      plain.push(['TOTAL PENJUALAN', '', totalSum, '', '']);

      setStandardTableView(headers, htmlRows, plain);
      return;
    }

    if (type === 'incomes') {
      const { data, error } = await supabase
        .from('incomes')
        .select('income_date, source, description, amount')
        .gte('income_date', range.startDate)
        .lte('income_date', range.endDate)
        .order('income_date', { ascending: false });
      if (error) throw error;

      const list = data || [];
      const headers = [
        { label: 'Tanggal' },
        { label: 'Sumber Pendapatan' },
        { label: 'Keterangan' },
        { label: 'Nominal', alignRight: true }
      ];

      if (!list.length) {
        setStandardTableView(headers, renderEmptyState(4, 'Tidak ada pendapatan tambahan pada periode ini.'), []);
        return;
      }

      const sumInc = list.reduce((acc, i) => acc + Number(i.amount || 0), 0);
      const htmlRows =
        list
          .map(
            (i) => `
              <tr>
                <td>${formatDate(i.income_date)}</td>
                <td class="fw-semibold">${escapeHtml(i.source)}</td>
                <td class="text-secondary">${escapeHtml(i.description || '-')}</td>
                <td class="num-col fw-semibold text-primary">${formatRupiah(i.amount)}</td>
              </tr>
            `
          )
          .join('') +
        `
          <tr class="table-light fw-bold">
            <td colspan="3">Total Pendapatan Tambahan</td>
            <td class="num-col text-primary">${formatRupiah(sumInc)}</td>
          </tr>
        `;

      const plain = list.map((i) => [formatDate(i.income_date), i.source, i.description || '-', Number(i.amount || 0)]);
      plain.push(['TOTAL PENDAPATAN TAMBAHAN', '', '', sumInc]);

      setStandardTableView(headers, htmlRows, plain);
      return;
    }

    if (type === 'expenses') {
      const { data, error } = await supabase
        .from('expenses')
        .select('expense_date, category, description, amount')
        .gte('expense_date', range.startDate)
        .lte('expense_date', range.endDate)
        .order('expense_date', { ascending: false });
      if (error) throw error;

      const list = data || [];
      const headers = [
        { label: 'Tanggal' },
        { label: 'Kategori' },
        { label: 'Keterangan' },
        { label: 'Nominal', alignRight: true }
      ];

      if (!list.length) {
        setStandardTableView(headers, renderEmptyState(4, 'Tidak ada pengeluaran pada periode ini.'), []);
        return;
      }

      const sumExp = list.reduce((acc, e) => acc + Number(e.amount || 0), 0);
      const htmlRows =
        list
          .map(
            (e) => `
              <tr>
                <td>${formatDate(e.expense_date)}</td>
                <td class="fw-semibold">${escapeHtml(e.category)}</td>
                <td class="text-secondary">${escapeHtml(e.description || '-')}</td>
                <td class="num-col fw-semibold text-danger">${formatRupiah(e.amount)}</td>
              </tr>
            `
          )
          .join('') +
        `
          <tr class="table-light fw-bold">
            <td colspan="3">Total Pengeluaran</td>
            <td class="num-col text-danger">${formatRupiah(sumExp)}</td>
          </tr>
        `;

      const plain = list.map((e) => [formatDate(e.expense_date), e.category, e.description || '-', Number(e.amount || 0)]);
      plain.push(['TOTAL PENGELUARAN', '', '', sumExp]);

      setStandardTableView(headers, htmlRows, plain);
      return;
    }

    // Default: profit_loss (7. Laporan Laba Rugi)
    const [salesRes, incRes, expRes] = await Promise.all([
      supabase
        .from('sales')
        .select('total_amount, sale_details(quantity, cost_price)')
        .eq('status', 'completed')
        .gte('sale_date', range.startIso)
        .lte('sale_date', range.endIso),
      supabase
        .from('incomes')
        .select('amount')
        .gte('income_date', range.startDate)
        .lte('income_date', range.endDate),
      supabase
        .from('expenses')
        .select('amount, purchase_id')
        .gte('expense_date', range.startDate)
        .lte('expense_date', range.endDate)
    ]);

    if (salesRes.error) throw salesRes.error;
    if (incRes.error) throw incRes.error;
    if (expRes.error) throw expRes.error;

    const sales = salesRes.data || [];
    const salesRevenue = sales.reduce((acc, s) => acc + Number(s.total_amount || 0), 0);

    let totalHpp = 0;
    for (const s of sales) {
      for (const d of s.sale_details || []) {
        totalHpp += Number(d.quantity || 0) * Number(d.cost_price || 0);
      }
    }

    const extraIncome = (incRes.data || []).reduce((acc, i) => acc + Number(i.amount || 0), 0);
    const operationalExpense = (expRes.data || [])
      .filter((e) => !e.purchase_id)
      .reduce((acc, e) => acc + Number(e.amount || 0), 0);

    const grossProfit = salesRevenue - totalHpp;
    const netProfit = grossProfit + extraIncome - operationalExpense;

    setProfitLossView({
      salesRevenue,
      totalHpp,
      grossProfit,
      extraIncome,
      operationalExpense,
      netProfit
    });
  } catch (err) {
    console.error(err);
    showToast(err.message || 'Gagal menyusun laporan.', 'error');
  }
}

function handleExportExcel() {
  if (!window.XLSX) {
    showToast('Pustaka Excel (SheetJS) belum termuat.', 'error');
    return;
  }
  if (!exportRows.length) {
    showToast('Tidak ada data laporan untuk diekspor.', 'warning');
    return;
  }

  const aoa = [
    [businessNameCache],
    [currentReportTitle],
    [`Periode: ${currentPeriodLabel}`],
    [],
    exportHeaders,
    ...exportRows
  ];

  const ws = window.XLSX.utils.aoa_to_sheet(aoa);
  const wb = window.XLSX.utils.book_new();
  window.XLSX.utils.book_append_sheet(wb, ws, 'Laporan');

  const safeName = currentReportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  window.XLSX.writeFile(wb, `${safeName}.xlsx`);
  showToast('File Excel berhasil diunduh.', 'success');
}

function handleExportPdf() {
  const JsPdfCtor = window.jspdf?.jsPDF;
  if (!JsPdfCtor) {
    showToast('Pustaka PDF (jsPDF) belum termuat.', 'error');
    return;
  }
  if (!exportRows.length) {
    showToast('Tidak ada data laporan untuk diekspor.', 'warning');
    return;
  }

  const doc = new JsPdfCtor({ orientation: 'landscape' });
  doc.setFontSize(14);
  doc.text(businessNameCache, 14, 15);
  doc.setFontSize(12);
  doc.text(currentReportTitle, 14, 22);
  doc.setFontSize(9);
  doc.text(`Periode: ${currentPeriodLabel}`, 14, 28);

  if (typeof doc.autoTable === 'function') {
    doc.autoTable({
      startY: 33,
      head: [exportHeaders],
      body: exportRows.map((r) => r.map((cell) => (cell === null || cell === undefined ? '' : String(cell)))),
      styles: { fontSize: 8 }
    });
  } else {
    let y = 36;
    exportRows.forEach((r) => {
      doc.text(r.join(' | '), 14, y);
      y += 6;
    });
  }

  const safeName = currentReportTitle.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  doc.save(`${safeName}.pdf`);
  showToast('File PDF berhasil diunduh.', 'success');
}

async function init() {
  const session = await requireAuth({ activePage: 'reports', pageTitle: 'Laporan' });
  if (!session) return;

  try {
    const { data } = await supabase.from('business_settings').select('business_name').limit(1).maybeSingle();
    if (data?.business_name) businessNameCache = data.business_name;
  } catch (_) {}

  const now = new Date();
  document.getElementById('reportDailyDate').value = toInputDate(now);
  document.getElementById('reportMonthInput').value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  document.getElementById('reportYearInput').value = String(now.getFullYear());
  document.getElementById('reportStartDate').value = toInputDate(new Date(now.getFullYear(), now.getMonth(), 1));
  document.getElementById('reportEndDate').value = toInputDate(now);

  document.getElementById('reportFilterMode')?.addEventListener('change', toggleFilterInputs);
  document.getElementById('generateReportBtn')?.addEventListener('click', generateReport);
  document.getElementById('printReportBtn')?.addEventListener('click', () => window.print());
  document.getElementById('exportPdfBtn')?.addEventListener('click', handleExportPdf);
  document.getElementById('exportExcelBtn')?.addEventListener('click', handleExportExcel);

  toggleFilterInputs();
  await generateReport();
}

init();