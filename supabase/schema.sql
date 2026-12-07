-- ============================================================================
-- PT SEMEN INDONESIA LOGISTIK (PT SILOG) - CONTROL TOWER
-- Skema Database Sistem Reward & Punishment OTIF Distribusi Non-Semen
-- Semua objek memakai prefix `otif_` agar tidak bentrok dengan tabel aplikasi
-- lain (drivers, shipments, dst.) di project Supabase yang sama.
-- ============================================================================

-- 1. Tabel Master Vendor / Armada (Internal PT SILOG vs Mitra/Vendor)
CREATE TABLE IF NOT EXISTS otif_vendors (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nama_vendor TEXT UNIQUE NOT NULL,
  tipe_armada TEXT NOT NULL CHECK (tipe_armada IN ('INTERNAL', 'MITRA')),
  target_otd_pct NUMERIC(5,2) DEFAULT 80.00,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Tabel Master Driver
CREATE TABLE IF NOT EXISTS otif_drivers (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  nama_driver TEXT NOT NULL,
  vendor_id UUID REFERENCES otif_vendors(id) ON DELETE SET NULL,
  nopol_terakhir TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(nama_driver, vendor_id)
);

-- 3. Tabel Master 13 RCA Resmi PT SILOG
CREATE TABLE IF NOT EXISTS otif_rca_master (
  kode_rca TEXT PRIMARY KEY,
  nama_rca TEXT NOT NULL,
  kategori TEXT NOT NULL CHECK (kategori IN ('DRIVER', 'BUKAN_DRIVER')),
  is_punishment BOOLEAN NOT NULL DEFAULT FALSE,
  keterangan TEXT
);

INSERT INTO otif_rca_master (kode_rca, nama_rca, kategori, is_punishment, keterangan) VALUES
('PARKIR_LAMA', 'PARKIR LAMA', 'DRIVER', TRUE, 'Driver parkir lama tanpa konfirmasi'),
('JADWAL_BONGKAR', 'JADWAL BONGKAR', 'BUKAN_DRIVER', FALSE, 'Mendapat jadwal bongkar, gudang tutup, gudang penuh/LS tinggi'),
('STORING', 'STORING', 'BUKAN_DRIVER', FALSE, 'Perbaikan armada di jalan'),
('PERBAIKAN', 'PERBAIKAN', 'BUKAN_DRIVER', FALSE, 'Perbaikan di pool dalam status penugasan'),
('DRIVER_IZIN', 'DRIVER IZIN', 'BUKAN_DRIVER', FALSE, 'Driver izin sakit atau acara pribadi'),
('DRIVER_MENINGGAL_UNIT', 'DRIVER MENINGGAL UNIT', 'DRIVER', TRUE, 'Evakuasi driver meninggalkan unit / resign'),
('LAKA', 'LAKA', 'BUKAN_DRIVER', FALSE, 'Unit mengalami kecelakaan saat perjalanan'),
('KENDALA_SISTEM', 'KENDALA SISTEM', 'BUKAN_DRIVER', FALSE, 'GPS tidak update, tunggu perbaikan GPS, geofence tidak sesuai'),
('PENGALIHAN', 'PENGALIHAN', 'BUKAN_DRIVER', FALSE, 'Pengalihan alamat bongkar'),
('BARCODE_SOLAR', 'BARCODE SOLAR', 'BUKAN_DRIVER', FALSE, 'Armada tidak bisa mengisi BBM terkendala barcode'),
('ANTRI_SOLAR', 'ANTRI SOLAR', 'BUKAN_DRIVER', FALSE, 'Sopir antre BBM di SPBU'),
('APLIKASI_TIDAK_GESER', 'APLIKASI TIDAK GESER', 'DRIVER', TRUE, 'Sopir tidak menggeser aplikasi FIOS'),
('KENDALA_OPERASIONAL', 'KENDALA OPERASIONAL', 'BUKAN_DRIVER', FALSE, 'Tunggu UJM, banjir, pemblokiran ODOL, kendala penyeberangan')
ON CONFLICT (kode_rca) DO NOTHING;

-- 4. Tabel Master Tarif Dinamis (Skema Slide 12 & Simulasi Slide 7)
CREATE TABLE IF NOT EXISTS otif_tariff_configs (
  id SERIAL PRIMARY KEY,
  skema TEXT NOT NULL,
  min_hari NUMERIC(5,2) NOT NULL,
  max_hari NUMERIC(5,2),
  nominal INTEGER NOT NULL
);

DELETE FROM otif_tariff_configs;
INSERT INTO otif_tariff_configs (skema, min_hari, max_hari, nominal) VALUES
('SLIDE_12', 0, 1, 25000), ('SLIDE_12', 1, 2, 35000), ('SLIDE_12', 2, 3, 50000),
('SLIDE_12', 3, 4, 75000), ('SLIDE_12', 4, 5, 80000), ('SLIDE_12', 5, NULL, 100000),
('SLIDE_7', 0, 1, 25000),  ('SLIDE_7', 1, 2, 45000),  ('SLIDE_7', 2, 3, 65000),
('SLIDE_7', 3, 4, 85000),  ('SLIDE_7', 4, 5, 100000), ('SLIDE_7', 5, NULL, 150000);

-- 5. Tabel Transaksi Shipment & Verifikasi RCA
CREATE TABLE IF NOT EXISTS otif_shipments (
  id UUID DEFAULT gen_random_uuid() PRIMARY KEY,
  shipment_no TEXT UNIQUE NOT NULL,
  spj TEXT,
  tgl_shipment DATE NOT NULL,
  periode_cutoff TEXT NOT NULL,
  driver_id UUID REFERENCES otif_drivers(id) ON DELETE CASCADE,
  vendor_id UUID REFERENCES otif_vendors(id) ON DELETE CASCADE,
  nopol TEXT,
  plant TEXT,
  shipto TEXT,
  standar_jarak_km NUMERIC(10,2) DEFAULT 0,
  std_waktu_jam NUMERIC(10,2) DEFAULT 0,
  is_std_fallback BOOLEAN DEFAULT FALSE,
  real_perjalanan_jam NUMERIC(10,2) DEFAULT 0,
  qty_muat NUMERIC(10,2) DEFAULT 0,
  qty_bongkar NUMERIC(10,2) DEFAULT 0,
  otif_kirim TEXT NOT NULL CHECK (otif_kirim IN ('ONTIME', 'LATE')),
  otif_klaim TEXT NOT NULL CHECK (otif_klaim IN ('ONTIME', 'LATE')),
  rca_raw TEXT,
  rca_code TEXT REFERENCES otif_rca_master(kode_rca),
  verification_status TEXT DEFAULT 'PENDING' CHECK (verification_status IN ('AUTO_OK', 'PENDING', 'VERIFIED', 'REJECTED')),
  verification_note TEXT,
  bukti_url TEXT,
  verified_at TIMESTAMPTZ,
  rp_slide12 INTEGER DEFAULT 0,
  rp_slide7 INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_otif_shipments_periode ON otif_shipments(periode_cutoff);
CREATE INDEX IF NOT EXISTS idx_otif_shipments_vendor ON otif_shipments(vendor_id);
CREATE INDEX IF NOT EXISTS idx_otif_shipments_driver ON otif_shipments(driver_id);
CREATE INDEX IF NOT EXISTS idx_otif_shipments_rca ON otif_shipments(rca_code);
CREATE INDEX IF NOT EXISTS idx_otif_shipments_otif ON otif_shipments(otif_kirim, verification_status);
CREATE INDEX IF NOT EXISTS idx_otif_drivers_vendor ON otif_drivers(vendor_id);

-- 6. View Leaderboard & Rekap Reward-Punishment per Driver per Periode
CREATE OR REPLACE VIEW otif_v_driver_leaderboard WITH (security_invoker = true) AS
SELECT
  s.periode_cutoff,
  d.id AS driver_id,
  d.nama_driver,
  v.id AS vendor_id,
  v.nama_vendor,
  v.tipe_armada,
  COUNT(*)::INT AS total_trip,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME')::INT AS total_ontime,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'LATE' AND r.is_punishment = TRUE)::INT AS driver_fault,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'LATE' AND COALESCE(r.is_punishment, FALSE) = FALSE)::INT AS non_driver_fault,
  COUNT(*) FILTER (WHERE s.otif_klaim = 'ONTIME')::INT AS total_in_full,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME' AND s.otif_klaim = 'ONTIME')::INT AS total_true_otif,
  ROUND(100.0 * COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME') / NULLIF(COUNT(*), 0), 1) AS otd_raw_pct,
  ROUND(100.0 * COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME' OR (s.otif_kirim = 'LATE' AND COALESCE(r.is_punishment, FALSE) = FALSE)) / NULLIF(COUNT(*), 0), 1) AS otd_adjusted_pct,
  ROUND(100.0 * COUNT(*) FILTER (WHERE s.otif_klaim = 'ONTIME') / NULLIF(COUNT(*), 0), 1) AS in_full_pct,
  COALESCE(SUM(s.rp_slide12), 0)::INT AS net_slide12,
  GREATEST(0, COALESCE(SUM(s.rp_slide12), 0))::INT AS payout_slide12,
  COALESCE(SUM(s.rp_slide7), 0)::INT AS net_slide7,
  GREATEST(0, COALESCE(SUM(s.rp_slide7), 0))::INT AS payout_slide7
FROM otif_shipments s
JOIN otif_drivers d ON d.id = s.driver_id
JOIN otif_vendors v ON v.id = s.vendor_id
LEFT JOIN otif_rca_master r ON r.kode_rca = s.rca_code
GROUP BY s.periode_cutoff, d.id, d.nama_driver, v.id, v.nama_vendor, v.tipe_armada;

-- 7. View Agregasi Pareto RCA per Periode & Tipe Armada
CREATE OR REPLACE VIEW otif_v_rca_pareto WITH (security_invoker = true) AS
SELECT
  s.periode_cutoff,
  v.tipe_armada,
  COALESCE(r.nama_rca, 'LAINNYA') AS nama_rca,
  COALESCE(r.is_punishment, FALSE) AS is_punishment,
  COUNT(*)::INT AS total_kasus
FROM otif_shipments s
JOIN otif_vendors v ON v.id = s.vendor_id
LEFT JOIN otif_rca_master r ON r.kode_rca = s.rca_code
WHERE s.otif_kirim = 'LATE'
GROUP BY s.periode_cutoff, v.tipe_armada, r.nama_rca, r.is_punishment;

-- 8. Akses Data API + RLS
-- CATATAN: Dashboard belum memakai login, jadi role `anon` diberi akses
-- baca/tulis. Ganti policy ini dengan `TO authenticated` setelah ada Auth.
GRANT SELECT, INSERT, UPDATE ON otif_vendors, otif_drivers, otif_shipments TO anon, authenticated;
GRANT SELECT ON otif_rca_master, otif_tariff_configs, otif_v_driver_leaderboard, otif_v_rca_pareto TO anon, authenticated;

ALTER TABLE otif_vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif_drivers ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif_rca_master ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif_tariff_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE otif_shipments ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['otif_vendors', 'otif_drivers', 'otif_shipments'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON %1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_insert" ON %1$I', t);
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_update" ON %1$I', t);
    EXECUTE format('CREATE POLICY "%1$s_select" ON %1$I FOR SELECT TO anon, authenticated USING (true)', t);
    EXECUTE format('CREATE POLICY "%1$s_insert" ON %1$I FOR INSERT TO anon, authenticated WITH CHECK (true)', t);
    EXECUTE format('CREATE POLICY "%1$s_update" ON %1$I FOR UPDATE TO anon, authenticated USING (true) WITH CHECK (true)', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['otif_rca_master', 'otif_tariff_configs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%1$s_select" ON %1$I', t);
    EXECUTE format('CREATE POLICY "%1$s_select" ON %1$I FOR SELECT TO anon, authenticated USING (true)', t);
  END LOOP;
END $$;

-- 9. Storage bucket bukti RCA
INSERT INTO storage.buckets (id, name, public)
VALUES ('rca-evidence', 'rca-evidence', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "otif_rca_evidence_insert" ON storage.objects;
CREATE POLICY "otif_rca_evidence_insert" ON storage.objects
  FOR INSERT TO anon, authenticated WITH CHECK (bucket_id = 'rca-evidence');
