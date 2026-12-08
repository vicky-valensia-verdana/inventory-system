-- ============================================================================
-- TAHAP 3A: DATABASE FUNCTIONS, RPC & TRIGGERS (SUPABASE POSTGRESQL)
-- ============================================================================

-- 1. Otomatis membuat baris di tabel profiles saat user baru dibuat di auth.users
CREATE OR REPLACE FUNCTION handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, full_name)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'full_name', 'Admin')
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
AFTER INSERT ON auth.users
FOR EACH ROW
EXECUTE FUNCTION handle_new_user();

-- 2. RPC Atomik: Proses Pembelian / Stok Masuk + Tambah Stok + Catat Pengeluaran
-- Payload p_items: [{"product_id": "uuid", "quantity": 10, "purchase_price": 12000}]
CREATE OR REPLACE FUNCTION process_purchase(
  p_invoice_number TEXT,
  p_supplier_name TEXT DEFAULT '',
  p_purchase_date DATE DEFAULT CURRENT_DATE,
  p_notes TEXT DEFAULT '',
  p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_purchase_id UUID;
  v_total_amount NUMERIC(14, 2) := 0;
  v_item JSONB;
  v_product_id UUID;
  v_qty INTEGER;
  v_price NUMERIC(14, 2);
  v_subtotal NUMERIC(14, 2);
  v_product_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: pengguna belum login.';
  END IF;

  IF p_invoice_number IS NULL OR btrim(p_invoice_number) = '' THEN
    RAISE EXCEPTION 'Nomor invoice pembelian wajib diisi.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Daftar barang pembelian tidak boleh kosong.';
  END IF;

  -- Hitung total pembelian dari item yang valid
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;
    v_price := (v_item->>'purchase_price')::NUMERIC;

    IF v_product_id IS NULL OR v_qty IS NULL OR v_qty <= 0 OR v_price IS NULL OR v_price < 0 THEN
      RAISE EXCEPTION 'Data item pembelian tidak valid.';
    END IF;

    v_subtotal := ROUND((v_qty::NUMERIC * v_price), 2);
    v_total_amount := v_total_amount + v_subtotal;
  END LOOP;

  -- Insert header pembelian
  INSERT INTO purchases (
    invoice_number,
    supplier_name,
    purchase_date,
    total_amount,
    notes
  )
  VALUES (
    btrim(p_invoice_number),
    COALESCE(btrim(p_supplier_name), ''),
    COALESCE(p_purchase_date, CURRENT_DATE),
    v_total_amount,
    COALESCE(btrim(p_notes), '')
  )
  RETURNING id INTO v_purchase_id;

  -- Proses setiap item: simpan detail, tambah stok produk, dan catat stock_movements
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;
    v_price := (v_item->>'purchase_price')::NUMERIC;
    v_subtotal := ROUND((v_qty::NUMERIC * v_price), 2);

    SELECT name INTO v_product_name
    FROM products
    WHERE id = v_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Barang dengan ID % tidak ditemukan.', v_product_id;
    END IF;

    INSERT INTO purchase_details (
      purchase_id,
      product_id,
      quantity,
      purchase_price,
      subtotal
    )
    VALUES (
      v_purchase_id,
      v_product_id,
      v_qty,
      v_price,
      v_subtotal
    );

    UPDATE products
    SET
      stock = stock + v_qty,
      cost_price = v_price
    WHERE id = v_product_id;

    INSERT INTO stock_movements (
      product_id,
      movement_type,
      quantity,
      reference_id,
      notes
    )
    VALUES (
      v_product_id,
      'IN',
      v_qty,
      v_purchase_id,
      'Pembelian ' || btrim(p_invoice_number) || ' - ' || v_product_name
    );
  END LOOP;

  -- Catat otomatis ke expenses (jika total > 0) terhubung ke purchase_id
  IF v_total_amount > 0 THEN
    INSERT INTO expenses (
      category,
      amount,
      expense_date,
      description,
      purchase_id
    )
    VALUES (
      'Pembelian barang',
      v_total_amount,
      COALESCE(p_purchase_date, CURRENT_DATE),
      'Pembelian stok #' || btrim(p_invoice_number) ||
        CASE WHEN COALESCE(btrim(p_supplier_name), '') <> ''
          THEN ' (' || btrim(p_supplier_name) || ')'
          ELSE ''
        END,
      v_purchase_id
    );
  END IF;

  RETURN v_purchase_id;
END;
$$;

-- 3. RPC Atomik: Proses Penjualan (POS) + Kunci HPP + Potong Stok Aman
-- Payload p_items: [{"product_id": "uuid", "quantity": 2}]
CREATE OR REPLACE FUNCTION process_sale(
  p_invoice_number TEXT,
  p_amount_paid NUMERIC,
  p_items JSONB DEFAULT '[]'::JSONB
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  v_sale_id UUID;
  v_total_amount NUMERIC(14, 2) := 0;
  v_change_amount NUMERIC(14, 2) := 0;
  v_item JSONB;
  v_product_id UUID;
  v_qty INTEGER;
  v_stock INTEGER;
  v_cost_price NUMERIC(14, 2);
  v_selling_price NUMERIC(14, 2);
  v_subtotal NUMERIC(14, 2);
  v_product_name TEXT;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Akses ditolak: pengguna belum login.';
  END IF;

  IF p_invoice_number IS NULL OR btrim(p_invoice_number) = '' THEN
    RAISE EXCEPTION 'Nomor invoice penjualan wajib diisi.';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Keranjang penjualan tidak boleh kosong.';
  END IF;

  -- Hitung total transaksi dan validasi stok setiap barang dengan lock baris
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    IF v_product_id IS NULL OR v_qty IS NULL OR v_qty <= 0 THEN
      RAISE EXCEPTION 'Data item keranjang tidak valid.';
    END IF;

    SELECT name, stock, cost_price, selling_price
    INTO v_product_name, v_stock, v_cost_price, v_selling_price
    FROM products
    WHERE id = v_product_id
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Barang dengan ID % tidak ditemukan.', v_product_id;
    END IF;

    IF v_stock < v_qty THEN
      RAISE EXCEPTION 'Stok "%" tidak mencukupi (tersedia: %, diminta: %).', v_product_name, v_stock, v_qty;
    END IF;

    v_subtotal := ROUND((v_qty::NUMERIC * v_selling_price), 2);
    v_total_amount := v_total_amount + v_subtotal;
  END LOOP;

  IF v_total_amount <= 0 THEN
    RAISE EXCEPTION 'Total transaksi harus lebih besar dari 0.';
  END IF;

  IF p_amount_paid IS NULL OR p_amount_paid < v_total_amount THEN
    RAISE EXCEPTION 'Jumlah pembayaran (Rp %) kurang dari total transaksi (Rp %).',
      COALESCE(p_amount_paid, 0), v_total_amount;
  END IF;

  v_change_amount := ROUND((p_amount_paid - v_total_amount), 2);

  -- Insert header penjualan
  INSERT INTO sales (
    invoice_number,
    sale_date,
    total_amount,
    amount_paid,
    change_amount,
    status
  )
  VALUES (
    btrim(p_invoice_number),
    NOW(),
    v_total_amount,
    p_amount_paid,
    v_change_amount,
    'completed'
  )
  RETURNING id INTO v_sale_id;

  -- Insert detail penjualan, potong stok, dan catat mutasi keluar
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_product_id := (v_item->>'product_id')::UUID;
    v_qty := (v_item->>'quantity')::INTEGER;

    SELECT name, cost_price, selling_price
    INTO v_product_name, v_cost_price, v_selling_price
    FROM products
    WHERE id = v_product_id;

    v_subtotal := ROUND((v_qty::NUMERIC * v_selling_price), 2);

    INSERT INTO sale_details (
      sale_id,
      product_id,
      quantity,
      cost_price,
      selling_price,
      subtotal
    )
    VALUES (
      v_sale_id,
      v_product_id,
      v_qty,
      v_cost_price,
      v_selling_price,
      v_subtotal
    );

    UPDATE products
    SET stock = stock - v_qty
    WHERE id = v_product_id;

    INSERT INTO stock_movements (
      product_id,
      movement_type,
      quantity,
      reference_id,
      notes
    )
    VALUES (
      v_product_id,
      'OUT',
      v_qty,
      v_sale_id,
      'Penjualan ' || btrim(p_invoice_number) || ' - ' || v_product_name
    );
  END LOOP;

  RETURN v_sale_id;
END;
$$;