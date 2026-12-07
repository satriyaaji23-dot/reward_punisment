-- ============================================================================
-- PT SILOG CONTROL TOWER - MIGRATION 002: LOGIN ADMIN & DRIVER
-- Jalankan SETELAH supabase/schema.sql.
-- Aman dijalankan ulang (idempotent).
--
-- Isi:
--   1. Tabel profil pengguna (role admin / driver) terhubung ke Supabase Auth
--   2. Kolom pengajuan RCA oleh driver di otif_shipments
--   3. Tabel notifikasi + trigger otomatis (pengajuan & hasil verifikasi)
--   4. RLS: admin melihat semua, driver hanya data miliknya sendiri
--   5. View leaderboard ringkas untuk driver
--   6. Realtime untuk otif_shipments & otif_notifications
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 0. Schema privat untuk helper (TIDAK diekspos ke Data API)
-- ---------------------------------------------------------------------------
CREATE SCHEMA IF NOT EXISTS private;
REVOKE ALL ON SCHEMA private FROM PUBLIC, anon;
GRANT USAGE ON SCHEMA private TO authenticated;

-- ---------------------------------------------------------------------------
-- 1. Profil pengguna
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.otif_profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('admin', 'driver')),
  username TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  driver_id UUID UNIQUE REFERENCES public.otif_drivers(id) ON DELETE SET NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otif_profiles_role ON public.otif_profiles(role);

-- Helper: dipakai di policy RLS. SECURITY DEFINER agar tidak rekursif ke RLS
-- otif_profiles; ditaruh di schema private sehingga tidak bisa dipanggil via API.
CREATE OR REPLACE FUNCTION private.otif_is_admin()
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.otif_profiles
    WHERE id = (SELECT auth.uid()) AND role = 'admin' AND is_active
  );
$$;

CREATE OR REPLACE FUNCTION private.otif_my_driver_id()
RETURNS UUID
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT driver_id FROM public.otif_profiles
  WHERE id = (SELECT auth.uid()) AND role = 'driver' AND is_active;
$$;

REVOKE ALL ON FUNCTION private.otif_is_admin() FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION private.otif_my_driver_id() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION private.otif_is_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION private.otif_my_driver_id() TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Kolom pengajuan RCA oleh driver
-- ---------------------------------------------------------------------------
ALTER TABLE public.otif_shipments
  ADD COLUMN IF NOT EXISTS driver_rca_code TEXT REFERENCES public.otif_rca_master(kode_rca),
  ADD COLUMN IF NOT EXISTS driver_note TEXT,
  ADD COLUMN IF NOT EXISTS driver_submitted_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_by UUID REFERENCES auth.users(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_otif_shipments_driver_rca ON public.otif_shipments(driver_rca_code);
CREATE INDEX IF NOT EXISTS idx_otif_shipments_submitted ON public.otif_shipments(driver_submitted_at)
  WHERE driver_submitted_at IS NOT NULL;

-- Guard: driver hanya boleh mengubah kolom pengajuan (RCA usulan, catatan, bukti)
-- pada shipment LATE miliknya yang belum VERIFIED. Kolom lain dikunci.
CREATE OR REPLACE FUNCTION private.otif_shipments_guard()
RETURNS TRIGGER
LANGUAGE plpgsql SET search_path = ''
AS $$
DECLARE
  v_row public.otif_shipments;
BEGIN
  -- Admin, service role, atau SQL Editor (auth.uid() NULL) bebas mengubah.
  IF (SELECT auth.uid()) IS NULL OR private.otif_is_admin() THEN
    RETURN NEW;
  END IF;

  IF OLD.otif_kirim <> 'LATE' THEN
    RAISE EXCEPTION 'Hanya shipment LATE yang dapat diajukan RCA.';
  END IF;
  IF OLD.verification_status = 'VERIFIED' THEN
    RAISE EXCEPTION 'Shipment ini sudah diverifikasi admin dan tidak dapat diubah.';
  END IF;
  IF NEW.driver_rca_code IS NULL THEN
    RAISE EXCEPTION 'RCA wajib dipilih.';
  END IF;

  v_row := OLD;
  v_row.driver_rca_code := NEW.driver_rca_code;
  v_row.driver_note := LEFT(NEW.driver_note, 1000);
  v_row.bukti_url := COALESCE(NEW.bukti_url, OLD.bukti_url);
  v_row.driver_submitted_at := NOW();
  v_row.verification_status := 'PENDING';
  RETURN v_row;
END;
$$;

DROP TRIGGER IF EXISTS trg_otif_shipments_guard ON public.otif_shipments;
CREATE TRIGGER trg_otif_shipments_guard
  BEFORE UPDATE ON public.otif_shipments
  FOR EACH ROW EXECUTE FUNCTION private.otif_shipments_guard();

-- ---------------------------------------------------------------------------
-- 3. Notifikasi
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.otif_notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL DEFAULT 'INFO'
    CHECK (kind IN ('INFO', 'ANNOUNCEMENT', 'SUBMISSION', 'VERIFIED', 'REJECTED')),
  title TEXT NOT NULL,
  body TEXT,
  shipment_id UUID REFERENCES public.otif_shipments(id) ON DELETE CASCADE,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_otif_notifications_user
  ON public.otif_notifications(user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_otif_notifications_shipment
  ON public.otif_notifications(shipment_id);

-- Trigger notifikasi otomatis:
--   * Driver mengajukan RCA  -> semua admin aktif menerima notifikasi
--   * Admin VERIFIED/REJECTED -> driver pemilik shipment menerima notifikasi
-- SECURITY DEFINER karena driver perlu menulis notifikasi untuk admin.
-- Fungsi trigger di schema private tidak dapat dipanggil langsung via API.
CREATE OR REPLACE FUNCTION private.otif_shipments_notify()
RETURNS TRIGGER
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_driver_name TEXT;
  v_rca_label TEXT;
BEGIN
  -- Pengajuan / pengajuan ulang dari driver
  IF NEW.driver_submitted_at IS DISTINCT FROM OLD.driver_submitted_at
     AND NEW.driver_submitted_at IS NOT NULL THEN
    SELECT nama_driver INTO v_driver_name FROM public.otif_drivers WHERE id = NEW.driver_id;
    SELECT nama_rca INTO v_rca_label FROM public.otif_rca_master WHERE kode_rca = NEW.driver_rca_code;
    INSERT INTO public.otif_notifications (user_id, kind, title, body, shipment_id)
    SELECT p.id, 'SUBMISSION',
           'Pengajuan RCA baru: ' || NEW.shipment_no,
           COALESCE(v_driver_name, 'Driver') || ' mengajukan RCA ' || COALESCE(v_rca_label, NEW.driver_rca_code)
             || COALESCE(' - "' || LEFT(NEW.driver_note, 140) || '"', ''),
           NEW.id
    FROM public.otif_profiles p
    WHERE p.role = 'admin' AND p.is_active;
  END IF;

  -- Hasil verifikasi admin
  IF NEW.verification_status IS DISTINCT FROM OLD.verification_status
     AND NEW.verification_status IN ('VERIFIED', 'REJECTED') THEN
    SELECT nama_rca INTO v_rca_label FROM public.otif_rca_master WHERE kode_rca = NEW.rca_code;
    INSERT INTO public.otif_notifications (user_id, kind, title, body, shipment_id)
    SELECT p.id, NEW.verification_status,
           CASE WHEN NEW.verification_status = 'VERIFIED'
                THEN 'RCA diverifikasi: ' || NEW.shipment_no
                ELSE 'Pengajuan RCA ditolak: ' || NEW.shipment_no END,
           CASE WHEN NEW.verification_status = 'VERIFIED'
                THEN 'RCA final: ' || COALESCE(v_rca_label, NEW.rca_code, '-')
                ELSE 'Silakan periksa dan ajukan ulang dengan bukti yang sesuai.' END
             || COALESCE(' Catatan admin: ' || NEW.verification_note, ''),
           NEW.id
    FROM public.otif_profiles p
    WHERE p.role = 'driver' AND p.is_active AND p.driver_id = NEW.driver_id;
  END IF;

  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION private.otif_shipments_notify() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_otif_shipments_notify ON public.otif_shipments;
CREATE TRIGGER trg_otif_shipments_notify
  AFTER UPDATE OF driver_submitted_at, verification_status ON public.otif_shipments
  FOR EACH ROW EXECUTE FUNCTION private.otif_shipments_notify();

-- Pengumuman massal dari admin ke semua driver aktif (SECURITY INVOKER:
-- hanya berhasil jika pemanggil memang admin, karena RLS insert notifikasi).
CREATE OR REPLACE FUNCTION public.otif_broadcast(p_title TEXT, p_body TEXT)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF NOT private.otif_is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat mengirim pengumuman.';
  END IF;
  INSERT INTO public.otif_notifications (user_id, kind, title, body)
  SELECT p.id, 'ANNOUNCEMENT', p_title, p_body
  FROM public.otif_profiles p
  WHERE p.role = 'driver' AND p.is_active;
  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;
REVOKE ALL ON FUNCTION public.otif_broadcast(TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.otif_broadcast(TEXT, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. View leaderboard ringkas untuk driver
--    Sengaja TANPA security_invoker: driver hanya bisa melihat shipment
--    miliknya via RLS, tetapi perlu melihat peringkat agregat semua driver.
--    View ini hanya berisi kolom agregat (tanpa detail shipment) dan hanya
--    diberikan ke role authenticated.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.otif_v_leaderboard_ringkas AS
SELECT
  s.periode_cutoff,
  d.id AS driver_id,
  d.nama_driver,
  v.nama_vendor,
  v.tipe_armada,
  COUNT(*)::INT AS total_trip,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME')::INT AS total_ontime,
  COUNT(*) FILTER (WHERE s.otif_kirim = 'LATE' AND r.is_punishment = TRUE)::INT AS driver_fault,
  ROUND(100.0 * COUNT(*) FILTER (WHERE s.otif_kirim = 'ONTIME' OR (s.otif_kirim = 'LATE' AND COALESCE(r.is_punishment, FALSE) = FALSE)) / NULLIF(COUNT(*), 0), 1) AS otd_adjusted_pct,
  COALESCE(SUM(s.rp_slide12), 0)::INT AS net_slide12
FROM public.otif_shipments s
JOIN public.otif_drivers d ON d.id = s.driver_id
JOIN public.otif_vendors v ON v.id = s.vendor_id
LEFT JOIN public.otif_rca_master r ON r.kode_rca = s.rca_code
GROUP BY s.periode_cutoff, d.id, d.nama_driver, v.nama_vendor, v.tipe_armada;

-- ---------------------------------------------------------------------------
-- 5. Hak akses & RLS (menggantikan akses anon dari schema.sql)
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.otif_vendors, public.otif_drivers, public.otif_shipments,
  public.otif_rca_master, public.otif_tariff_configs, public.otif_profiles,
  public.otif_notifications, public.otif_v_driver_leaderboard,
  public.otif_v_rca_pareto, public.otif_v_leaderboard_ringkas
FROM anon;

GRANT SELECT, INSERT, UPDATE ON public.otif_vendors, public.otif_drivers, public.otif_shipments TO authenticated;
GRANT SELECT ON public.otif_rca_master, public.otif_tariff_configs, public.otif_profiles,
  public.otif_v_driver_leaderboard, public.otif_v_rca_pareto, public.otif_v_leaderboard_ringkas
TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.otif_notifications TO authenticated;

ALTER TABLE public.otif_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.otif_notifications ENABLE ROW LEVEL SECURITY;

-- Hapus policy lama (akses anon dari schema.sql)
DO $$
DECLARE
  t TEXT;
  p RECORD;
BEGIN
  FOREACH t IN ARRAY ARRAY['otif_vendors', 'otif_drivers', 'otif_shipments',
                           'otif_rca_master', 'otif_tariff_configs',
                           'otif_profiles', 'otif_notifications'] LOOP
    FOR p IN SELECT policyname FROM pg_policies WHERE schemaname = 'public' AND tablename = t LOOP
      EXECUTE format('DROP POLICY %I ON public.%I', p.policyname, t);
    END LOOP;
  END LOOP;
END $$;

-- Vendors: semua user login boleh baca, hanya admin yang menulis
CREATE POLICY otif_vendors_select ON public.otif_vendors
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY otif_vendors_insert ON public.otif_vendors
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_vendors_update ON public.otif_vendors
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin())) WITH CHECK ((SELECT private.otif_is_admin()));

-- Drivers: admin semua, driver hanya datanya sendiri
CREATE POLICY otif_drivers_select ON public.otif_drivers
  FOR SELECT TO authenticated
  USING ((SELECT private.otif_is_admin()) OR id = (SELECT private.otif_my_driver_id()));
CREATE POLICY otif_drivers_insert ON public.otif_drivers
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_drivers_update ON public.otif_drivers
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin())) WITH CHECK ((SELECT private.otif_is_admin()));

-- Shipments: admin semua, driver hanya shipment miliknya
CREATE POLICY otif_shipments_select ON public.otif_shipments
  FOR SELECT TO authenticated
  USING ((SELECT private.otif_is_admin()) OR driver_id = (SELECT private.otif_my_driver_id()));
CREATE POLICY otif_shipments_insert ON public.otif_shipments
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_shipments_update ON public.otif_shipments
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin()) OR driver_id = (SELECT private.otif_my_driver_id()))
  WITH CHECK ((SELECT private.otif_is_admin()) OR driver_id = (SELECT private.otif_my_driver_id()));

-- Master data: baca saja
CREATE POLICY otif_rca_master_select ON public.otif_rca_master
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY otif_tariff_configs_select ON public.otif_tariff_configs
  FOR SELECT TO authenticated USING (TRUE);

-- Profiles: user melihat profilnya sendiri, admin melihat semua.
-- Pembuatan/perubahan akun hanya lewat API server (service role).
CREATE POLICY otif_profiles_select ON public.otif_profiles
  FOR SELECT TO authenticated
  USING (id = (SELECT auth.uid()) OR (SELECT private.otif_is_admin()));

-- Notifications: milik sendiri; admin boleh membuat notifikasi
CREATE POLICY otif_notifications_select ON public.otif_notifications
  FOR SELECT TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY otif_notifications_update ON public.otif_notifications
  FOR UPDATE TO authenticated
  USING (user_id = (SELECT auth.uid())) WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY otif_notifications_delete ON public.otif_notifications
  FOR DELETE TO authenticated USING (user_id = (SELECT auth.uid()));
CREATE POLICY otif_notifications_insert ON public.otif_notifications
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));

-- ---------------------------------------------------------------------------
-- 6. Storage bukti RCA: admin bebas, driver hanya ke folder <user_id>/...
-- ---------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('rca-evidence', 'rca-evidence', true)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "otif_rca_evidence_insert" ON storage.objects;
CREATE POLICY "otif_rca_evidence_insert" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'rca-evidence'
    AND (
      (SELECT private.otif_is_admin())
      OR (storage.foldername(name))[1] = (SELECT auth.uid())::TEXT
    )
  );

-- ---------------------------------------------------------------------------
-- 7. Realtime
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'otif_shipments') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.otif_shipments;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'otif_notifications') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.otif_notifications;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

