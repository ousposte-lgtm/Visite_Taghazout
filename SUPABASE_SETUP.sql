-- ══════════════════════════════════════════════════
-- VISITE TAGHAZOUT — Supabase Setup
-- Run this in: Supabase Dashboard → SQL Editor
-- ══════════════════════════════════════════════════

-- 1. Create products table
CREATE TABLE IF NOT EXISTS products (
  id          BIGINT PRIMARY KEY,
  name        TEXT NOT NULL,
  price       INTEGER NOT NULL DEFAULT 0,
  category    TEXT NOT NULL DEFAULT 'hoodie',
  badge       TEXT,
  description TEXT,
  img         TEXT,         -- base64 or URL of main image
  imgs        TEXT[],       -- array of additional images
  sizes       TEXT[],       -- available sizes
  featured    BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Enable Row Level Security
ALTER TABLE products ENABLE ROW LEVEL SECURITY;

-- 3. Public can READ products (shop visitors)
CREATE POLICY "Public read products"
  ON products FOR SELECT
  TO anon, authenticated
  USING (true);

-- 4. Only authenticated users (admin) can write
CREATE POLICY "Authenticated write products"
  ON products FOR ALL
  TO authenticated
  USING (true)
  WITH CHECK (true);

-- 5. Enable real-time for live updates
ALTER PUBLICATION supabase_realtime ADD TABLE products;

-- ══════════════════════════════════════════════════
-- DONE. Now go to:
-- Authentication → Users → Add user (your admin email + password)
-- ══════════════════════════════════════════════════
