# Sistem Inventory Barang dan Penjualan (Single-Admin POS)

Aplikasi web manajemen inventori barang, pembelian stok masuk, kasir penjualan (POS), pencatatan pendapatan & pengeluaran, serta laporan laba rugi berbasis **HTML5, CSS3, Vanilla JavaScript (ES6+), Bootstrap 5, Supabase, dan Netlify**.

## Fitur Utama
- **Autentikasi Single-Admin:** Login email & password melalui Supabase Auth dengan proteksi sesi dan *Row Level Security* (RLS).
- **Dashboard Analitik:** Filter periode (Hari Ini, Minggu Ini, Bulan Ini, Tahun Ini, Custom), 7 kartu ringkasan, ringkasan performa penjualan, grafik tren penjualan & pendapatan vs pengeluaran (`Chart.js`), transaksi terbaru, dan daftar stok menipis/habis.
- **Kategori & Data Barang:** CRUD kategori & barang, pencarian, filter kategori/kondisi stok (*Tersedia*, *Menipis*, *Habis*), dan modal detail barang.
- **Pembelian & Stok Masuk:** Nota pembelian multi-item via RPC atomik `process_purchase` (update stok, harga modal, `stock_movements`, dan otomatis masuk ke `expenses`).
- **Penjualan / Kasir POS:** Keranjang belanja interaktif, validasi stok real-time, nominal uang cepat, hitung kembalian, RPC atomik `process_sale`, riwayat transaksi, dan cetak struk.
- **Pendapatan & Pengeluaran:** Pencatatan pendapatan tambahan dan pengeluaran operasional (terpisah dari pengeluaran otomatis pembelian).
- **Laporan & Ekspor:** 7 jenis laporan (Stok Barang, Stok Masuk, Stok Keluar, Penjualan, Pendapatan, Pengeluaran, Laba Rugi) dengan filter waktu, Cetak, Export PDF (`jsPDF`), dan Export Excel (`SheetJS`).
- **Pengaturan:** Pengaturan informasi usaha, stok minimum default, profil admin, dan ganti password.

## Struktur Folder
- `index.html`, `login.html`, `dashboard.html`, `products.html`, `categories.html`, `purchases.html`, `sales.html`, `incomes.html`, `expenses.html`, `reports.html`, `settings.html`
- `assets/css/style.css`, `assets/css/responsive.css`
- `assets/js/` (`supabase.js`, `auth.js`, `utils.js`, serta skrip per halaman)
- `supabase/` (`schema.sql`, `functions.sql`, `policies.sql`)
- `netlify.toml`

## Deployment ke Netlify
1. Push repositori ke GitHub (pastikan tidak ada `service_role` key di kode frontend).
2. Di **Netlify**, pilih **Add new site > Import an existing project** dan hubungkan repositori GitHub.
3. Atur *Environment Variables* di **Site configuration > Environment variables**:
   - `SUPABASE_URL` = URL proyek Supabase Anda
   - `SUPABASE_ANON_KEY` = `anon` / `public` key Supabase Anda
4. Di **Supabase > Authentication > URL Configuration**, tambahkan URL situs Netlify pada **Site URL** dan **Redirect URLs**.