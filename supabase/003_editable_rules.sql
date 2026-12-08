-- ============================================================================
-- PT SILOG CONTROL TOWER - MIGRATION 003: TARIF & KETENTUAN DINAMIS
-- Jalankan SETELAH supabase/schema.sql dan supabase/002_auth_roles.sql.
-- Aman dijalankan ulang (idempotent).
--
-- Isi:
--   1. Tabel singleton public.otif_policy_settings (cutoff, tanggal cair,
--      label skema, Zero-Floor, ambang Coaching / SP1 / SP2, catatan SK)
--   2. Hak akses & policy RLS agar admin dapat mengedit tarif, ketentuan,
--      dan master RCA dari dashboard, serta sequence grant otif_tariff_configs
--   3. RPC public.otif_recalculate_rp untuk menghitung ulang rp_slide12 &
--      rp_slide7 di server berdasarkan tarif & master RCA aktif
--   4. Publikasi Supabase Realtime untuk tabel aturan & tarif
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Tabel Ketentuan Berlaku (singleton id = 1)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.otif_policy_settings (
  id INTEGER PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  skema_slide12_label TEXT NOT NULL DEFAULT 'Tarif Slide 12',
  skema_slide7_label TEXT NOT NULL DEFAULT 'Simulasi Slide 7',
  cutoff_start_day INTEGER NOT NULL DEFAULT 16 CHECK (cutoff_start_day BETWEEN 1 AND 28),
  cutoff_end_day INTEGER NOT NULL DEFAULT 15 CHECK (cutoff_end_day BETWEEN 1 AND 28),
  payout_day INTEGER NOT NULL DEFAULT 21 CHECK (payout_day BETWEEN 1 AND 31),
  zero_floor_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  coaching_saldo_lt INTEGER NOT NULL DEFAULT 0,
  coaching_fault_gte INTEGER NOT NULL DEFAULT 3 CHECK (coaching_fault_gte >= 1),
  sp1_saldo_lte INTEGER NOT NULL DEFAULT -100000,
  sp1_fault_gte INTEGER NOT NULL DEFAULT 5 CHECK (sp1_fault_gte >= 1),
  sp2_saldo_lte INTEGER NOT NULL DEFAULT -200000,
  sp2_fault_gte INTEGER NOT NULL DEFAULT 7 CHECK (sp2_fault_gte >= 1),
  policy_note TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_by UUID REFERENCES auth.users(id) ON DELETE SET NULL
);

INSERT INTO public.otif_policy_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 2. Hak akses & RLS
-- ---------------------------------------------------------------------------
REVOKE ALL ON public.otif_policy_settings FROM anon;
GRANT SELECT, INSERT, UPDATE ON public.otif_policy_settings TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.otif_tariff_configs, public.otif_rca_master TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.otif_tariff_configs_id_seq TO authenticated;

ALTER TABLE public.otif_policy_settings ENABLE ROW LEVEL SECURITY;

-- Policy untuk otif_policy_settings
DROP POLICY IF EXISTS otif_policy_settings_select ON public.otif_policy_settings;
DROP POLICY IF EXISTS otif_policy_settings_insert ON public.otif_policy_settings;
DROP POLICY IF EXISTS otif_policy_settings_update ON public.otif_policy_settings;

CREATE POLICY otif_policy_settings_select ON public.otif_policy_settings
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY otif_policy_settings_insert ON public.otif_policy_settings
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_policy_settings_update ON public.otif_policy_settings
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin())) WITH CHECK ((SELECT private.otif_is_admin()));

-- Policy untuk otif_tariff_configs
DROP POLICY IF EXISTS otif_tariff_configs_select ON public.otif_tariff_configs;
DROP POLICY IF EXISTS otif_tariff_configs_insert ON public.otif_tariff_configs;
DROP POLICY IF EXISTS otif_tariff_configs_update ON public.otif_tariff_configs;
DROP POLICY IF EXISTS otif_tariff_configs_delete ON public.otif_tariff_configs;

CREATE POLICY otif_tariff_configs_select ON public.otif_tariff_configs
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY otif_tariff_configs_insert ON public.otif_tariff_configs
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_tariff_configs_update ON public.otif_tariff_configs
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin())) WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_tariff_configs_delete ON public.otif_tariff_configs
  FOR DELETE TO authenticated USING ((SELECT private.otif_is_admin()));

-- Policy untuk otif_rca_master
DROP POLICY IF EXISTS otif_rca_master_select ON public.otif_rca_master;
DROP POLICY IF EXISTS otif_rca_master_insert ON public.otif_rca_master;
DROP POLICY IF EXISTS otif_rca_master_update ON public.otif_rca_master;
DROP POLICY IF EXISTS otif_rca_master_delete ON public.otif_rca_master;

CREATE POLICY otif_rca_master_select ON public.otif_rca_master
  FOR SELECT TO authenticated USING (TRUE);
CREATE POLICY otif_rca_master_insert ON public.otif_rca_master
  FOR INSERT TO authenticated WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_rca_master_update ON public.otif_rca_master
  FOR UPDATE TO authenticated
  USING ((SELECT private.otif_is_admin())) WITH CHECK ((SELECT private.otif_is_admin()));
CREATE POLICY otif_rca_master_delete ON public.otif_rca_master
  FOR DELETE TO authenticated USING ((SELECT private.otif_is_admin()));

-- ---------------------------------------------------------------------------
-- 3. RPC Hitung Ulang Reward & Punishment pada shipment tersimpan
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.otif_recalculate_rp(p_periode TEXT DEFAULT NULL)
RETURNS INTEGER
LANGUAGE plpgsql SECURITY INVOKER SET search_path = ''
AS $$
DECLARE
  v_count INTEGER;
BEGIN
  IF NOT private.otif_is_admin() THEN
    RAISE EXCEPTION 'Hanya admin yang dapat menghitung ulang R&P.';
  END IF;

  WITH calc AS (
    SELECT
      s.id,
      CASE
        WHEN s.std_waktu_jam <= 0 THEN 0
        ELSE COALESCE((
          SELECT t.nominal
          FROM public.otif_tariff_configs t
          WHERE t.skema = 'SLIDE_12'
            AND (s.std_waktu_jam / 24.0) > t.min_hari
            AND (t.max_hari IS NULL OR (s.std_waktu_jam / 24.0) <= t.max_hari)
          ORDER BY t.min_hari ASC
          LIMIT 1
        ), 0)
      END AS nom12,
      CASE
        WHEN s.std_waktu_jam <= 0 THEN 0
        ELSE COALESCE((
          SELECT t.nominal
          FROM public.otif_tariff_configs t
          WHERE t.skema = 'SLIDE_7'
            AND (s.std_waktu_jam / 24.0) > t.min_hari
            AND (t.max_hari IS NULL OR (s.std_waktu_jam / 24.0) <= t.max_hari)
          ORDER BY t.min_hari ASC
          LIMIT 1
        ), 0)
      END AS nom7,
      EXISTS (
        SELECT 1
        FROM public.otif_rca_master r
        WHERE r.kode_rca = s.rca_code AND r.is_punishment = TRUE
      ) AS is_punish
    FROM public.otif_shipments s
    WHERE p_periode IS NULL OR s.periode_cutoff = p_periode
  )
  UPDATE public.otif_shipments s
  SET
    rp_slide12 = CASE
      WHEN s.otif_kirim = 'ONTIME' THEN calc.nom12
      WHEN s.otif_kirim = 'LATE' AND calc.is_punish THEN -calc.nom12
      ELSE 0
    END,
    rp_slide7 = CASE
      WHEN s.otif_kirim = 'ONTIME' THEN calc.nom7
      WHEN s.otif_kirim = 'LATE' AND calc.is_punish THEN -calc.nom7
      ELSE 0
    END
  FROM calc
  WHERE s.id = calc.id;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN v_count;
END;
$$;

REVOKE ALL ON FUNCTION public.otif_recalculate_rp(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.otif_recalculate_rp(TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. Realtime untuk tabel aturan & tarif
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'otif_tariff_configs') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.otif_tariff_configs;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'otif_rca_master') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.otif_rca_master;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_publication_tables
                 WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'otif_policy_settings') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.otif_policy_settings;
  END IF;
END $$;

NOTIFY pgrst, 'reload schema';

