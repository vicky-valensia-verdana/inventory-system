// ============================================================================
// TAHAP 5: UTILITAS FORMAT, VALIDASI, TOAST, KONFIRMASI & SHELL NAVIGASI
// ============================================================================

export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatRupiah(amount) {
  const num = Number(amount);
  const safeNum = Number.isFinite(num) ? num : 0;
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0
  }).format(safeNum);
}

export function formatNumber(num) {
  const value = Number(num);
  const safeValue = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat('id-ID').format(safeValue);
}

export function formatDate(dateInput, includeTime = false) {
  if (!dateInput) return '-';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '-';

  const options = includeTime
    ? {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }
    : {
        day: '2-digit',
        month: 'short',
        year: 'numeric'
      };

  return new Intl.DateTimeFormat('id-ID', options).format(date);
}

export function toInputDate(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parsePositiveNumber(val, fieldName = 'Nominal', allowZero = false) {
  const num = Number(val);
  if (!Number.isFinite(num)) {
    throw new Error(`${fieldName} harus berupa angka yang valid.`);
  }
  if (allowZero ? num < 0 : num <= 0) {
    throw new Error(
      allowZero
        ? `${fieldName} tidak boleh bernilai negatif.`
        : `${fieldName} harus lebih besar dari 0.`
    );
  }
  return num;
}

export function getStockBadge(stock, minimumStock) {
  const s = Number(stock) || 0;
  const min = Number(minimumStock) || 0;
  if (s <= 0) {
    return '<span class="badge text-bg-danger">Stok Habis</span>';
  }
  if (s <= min) {
    return '<span class="badge text-bg-warning">Stok Menipis</span>';
  }
  return '<span class="badge text-bg-success">Tersedia</span>';
}

export function renderEmptyState(colspanOrColCount, message = 'Belum ada data tersedia.', icon = 'bi-inbox') {
  const colspan = Number(colspanOrColCount) || 1;
  return `
    <tr>
      <td colspan="${colspan}">
        <div class="empty-state">
          <i class="bi ${escapeHtml(icon)}"></i>
          <div>${escapeHtml(message)}</div>
        </div>
      </td>
    </tr>
  `;
}

export function renderLoadingRow(colspan, message = 'Memuat data...') {
  return `
    <tr>
      <td colspan="${Number(colspan) || 1}">
        <div class="loading-spinner-box">
          <div class="spinner-border spinner-border-sm text-primary" role="status"></div>
          <span>${escapeHtml(message)}</span>
        </div>
      </td>
    </tr>
  `;
}

function ensureToastContainer() {
  let container = document.getElementById('toastContainerCustom');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toastContainerCustom';
    container.className = 'toast-container-custom';
    document.body.appendChild(container);
  }
  return container;
}

export function showToast(message, type = 'info') {
  const container = ensureToastContainer();
  const variantMap = {
    success: { bg: 'text-bg-success', icon: 'bi-check-circle-fill' },
    error: { bg: 'text-bg-danger', icon: 'bi-exclamation-triangle-fill' },
    warning: { bg: 'text-bg-warning', icon: 'bi-exclamation-circle-fill' },
    info: { bg: 'text-bg-primary', icon: 'bi-info-circle-fill' }
  };
  const variant = variantMap[type] || variantMap.info;

  const toastEl = document.createElement('div');
  toastEl.className = `toast align-items-center ${variant.bg} border-0 show shadow`;
  toastEl.setAttribute('role', 'alert');
  toastEl.innerHTML = `
    <div class="d-flex">
      <div class="toast-body d-flex align-items-center gap-2">
        <i class="bi ${variant.icon}"></i>
        <span>${escapeHtml(message)}</span>
      </div>
      <button type="button" class="btn-close btn-close-white me-2 m-auto" aria-label="Tutup"></button>
    </div>
  `;

  toastEl.querySelector('.btn-close').addEventListener('click', () => toastEl.remove());
  container.appendChild(toastEl);

  setTimeout(() => {
    toastEl.classList.remove('show');
    setTimeout(() => toastEl.remove(), 200);
  }, 3500);
}

export function confirmAction({
  title = 'Konfirmasi Hapus',
  message = 'Apakah Anda yakin ingin menghapus data ini?',
  confirmText = 'Hapus',
  confirmVariant = 'btn-danger'
} = {}) {
  return new Promise((resolve) => {
    let modalEl = document.getElementById('globalConfirmModal');
    if (!modalEl) {
      modalEl = document.createElement('div');
      modalEl.id = 'globalConfirmModal';
      modalEl.className = 'modal fade';
      modalEl.tabIndex = -1;
      modalEl.innerHTML = `
        <div class="modal-dialog modal-dialog-centered">
          <div class="modal-content border-0 shadow">
            <div class="modal-header">
              <h5 class="modal-title fw-semibold" id="globalConfirmTitle"></h5>
              <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Tutup"></button>
            </div>
            <div class="modal-body" id="globalConfirmBody"></div>
            <div class="modal-footer">
              <button type="button" class="btn btn-light border" data-bs-dismiss="modal">Batal</button>
              <button type="button" class="btn" id="globalConfirmBtn"></button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(modalEl);
    }

    document.getElementById('globalConfirmTitle').textContent = title;
    document.getElementById('globalConfirmBody').textContent = message;

    const confirmBtn = document.getElementById('globalConfirmBtn');
    confirmBtn.className = `btn ${confirmVariant}`;
    confirmBtn.textContent = confirmText;

    const bsModal = window.bootstrap?.Modal.getOrCreateInstance(modalEl);
    let settled = false;

    const onConfirm = () => {
      settled = true;
      bsModal?.hide();
      resolve(true);
    };

    const onHidden = () => {
      confirmBtn.removeEventListener('click', onConfirm);
      modalEl.removeEventListener('hidden.bs.modal', onHidden);
      if (!settled) resolve(false);
    };

    confirmBtn.addEventListener('click', onConfirm);
    modalEl.addEventListener('hidden.bs.modal', onHidden);

    if (bsModal) {
      bsModal.show();
    } else {
      resolve(window.confirm(message));
    }
  });
}

export function renderAppShell({ activePage = '', pageTitle = 'Dashboard', onLogout = null } = {}) {
  const sidebarHost = document.getElementById('sidebarHost');
  const topbarHost = document.getElementById('topbarHost');

  const menus = [
    { key: 'dashboard', label: 'Dashboard', href: 'dashboard.html', icon: 'bi-speedometer2' },
    { key: 'products', label: 'Data Barang', href: 'products.html', icon: 'bi-box-seam' },
    { key: 'categories', label: 'Kategori', href: 'categories.html', icon: 'bi-tags' },
    { key: 'purchases', label: 'Pembelian', href: 'purchases.html', icon: 'bi-cart-plus' },
    { key: 'sales', label: 'Penjualan', href: 'sales.html', icon: 'bi-cash-register' },
    { key: 'incomes', label: 'Pendapatan', href: 'incomes.html', icon: 'bi-wallet2' },
    { key: 'expenses', label: 'Pengeluaran', href: 'expenses.html', icon: 'bi-receipt' },
    { key: 'reports', label: 'Laporan', href: 'reports.html', icon: 'bi-file-earmark-bar-graph' },
    { key: 'settings', label: 'Pengaturan', href: 'settings.html', icon: 'bi-gear' }
  ];

  let backdrop = document.getElementById('sidebarBackdrop');
  if (!backdrop) {
    backdrop = document.createElement('div');
    backdrop.id = 'sidebarBackdrop';
    backdrop.className = 'sidebar-backdrop';
    document.body.appendChild(backdrop);
  }

  if (sidebarHost) {
    const navHtml = menus
      .map(
        (m) => `
          <a href="${m.href}" class="nav-item-link ${activePage === m.key ? 'active' : ''}">
            <i class="bi ${m.icon}"></i>
            <span>${escapeHtml(m.label)}</span>
          </a>
        `
      )
      .join('');

    sidebarHost.innerHTML = `
      <aside id="appSidebar" class="sidebar">
        <div class="sidebar-header">
          <div class="brand-badge"><i class="bi bi-shop"></i></div>
          <div>
            <div class="sidebar-brand-title" id="sidebarBusinessName">Inventory &amp; POS</div>
            <div class="sidebar-brand-sub">Panel Admin</div>
          </div>
        </div>
        <nav class="sidebar-nav">${navHtml}</nav>
        <div class="sidebar-footer">
          <button type="button" id="sidebarLogoutBtn" class="nav-item-link text-danger">
            <i class="bi bi-box-arrow-right"></i>
            <span>Logout</span>
          </button>
        </div>
      </aside>
    `;
  }

  if (topbarHost) {
    topbarHost.innerHTML = `
      <header class="topbar">
        <div class="d-flex align-items-center gap-2">
          <button type="button" id="mobileMenuBtn" class="btn btn-light border d-lg-none" aria-label="Buka menu">
            <i class="bi bi-list fs-5"></i>
          </button>
          <h1 class="h5 mb-0 fw-semibold">${escapeHtml(pageTitle)}</h1>
        </div>
        <div class="d-flex align-items-center gap-2">
          <span class="badge rounded-pill text-bg-light border text-secondary d-none d-sm-inline-flex align-items-center gap-1 px-3 py-2" id="topbarAdminLabel">
            <i class="bi bi-person-circle text-primary"></i>
            <span>Admin</span>
          </span>
        </div>
      </header>
    `;
  }

  const sidebarEl = document.getElementById('appSidebar');
  const mobileMenuBtn = document.getElementById('mobileMenuBtn');

  const closeSidebar = () => {
    sidebarEl?.classList.remove('open');
    backdrop?.classList.remove('show');
  };

  mobileMenuBtn?.addEventListener('click', () => {
    sidebarEl?.classList.toggle('open');
    backdrop?.classList.toggle('show');
  });

  backdrop?.addEventListener('click', closeSidebar);

  document.getElementById('sidebarLogoutBtn')?.addEventListener('click', async () => {
    if (typeof onLogout === 'function') {
      await onLogout();
    }
  });
}