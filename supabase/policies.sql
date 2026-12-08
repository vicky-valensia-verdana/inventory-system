-- ============================================================================
-- TAHAP 3B: ROW LEVEL SECURITY (RLS) POLICIES UNTUK SELURUH 11 TABEL
-- ============================================================================

-- Aktifkan RLS pada seluruh 11 tabel
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE business_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchases ENABLE ROW LEVEL SECURITY;
ALTER TABLE purchase_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE sale_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE incomes ENABLE ROW LEVEL SECURITY;
ALTER TABLE expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_movements ENABLE ROW LEVEL SECURITY;

-- 1. profiles (hanya pengguna login yang mengakses profilnya sendiri)
DROP POLICY IF EXISTS "profiles_select_own" ON profiles;
CREATE POLICY "profiles_select_own"
ON profiles FOR SELECT
TO authenticated
USING (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_insert_own" ON profiles;
CREATE POLICY "profiles_insert_own"
ON profiles FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "profiles_update_own" ON profiles;
CREATE POLICY "profiles_update_own"
ON profiles FOR UPDATE
TO authenticated
USING (auth.uid() = id)
WITH CHECK (auth.uid() = id);

-- 2. business_settings
DROP POLICY IF EXISTS "business_settings_all_authenticated" ON business_settings;
CREATE POLICY "business_settings_all_authenticated"
ON business_settings FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 3. categories
DROP POLICY IF EXISTS "categories_all_authenticated" ON categories;
CREATE POLICY "categories_all_authenticated"
ON categories FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 4. products
DROP POLICY IF EXISTS "products_all_authenticated" ON products;
CREATE POLICY "products_all_authenticated"
ON products FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 5. purchases
DROP POLICY IF EXISTS "purchases_all_authenticated" ON purchases;
CREATE POLICY "purchases_all_authenticated"
ON purchases FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 6. purchase_details
DROP POLICY IF EXISTS "purchase_details_all_authenticated" ON purchase_details;
CREATE POLICY "purchase_details_all_authenticated"
ON purchase_details FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 7. sales
DROP POLICY IF EXISTS "sales_all_authenticated" ON sales;
CREATE POLICY "sales_all_authenticated"
ON sales FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 8. sale_details
DROP POLICY IF EXISTS "sale_details_all_authenticated" ON sale_details;
CREATE POLICY "sale_details_all_authenticated"
ON sale_details FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 9. incomes
DROP POLICY IF EXISTS "incomes_all_authenticated" ON incomes;
CREATE POLICY "incomes_all_authenticated"
ON incomes FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 10. expenses
DROP POLICY IF EXISTS "expenses_all_authenticated" ON expenses;
CREATE POLICY "expenses_all_authenticated"
ON expenses FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');

-- 11. stock_movements
DROP POLICY IF EXISTS "stock_movements_all_authenticated" ON stock_movements;
CREATE POLICY "stock_movements_all_authenticated"
ON stock_movements FOR ALL
TO authenticated
USING (auth.role() = 'authenticated')
WITH CHECK (auth.role() = 'authenticated');