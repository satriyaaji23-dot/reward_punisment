-- ============================================================================
-- PT SILOG CONTROL TOWER - MIGRATION 004: TUNGGAL TARIF SLIDE 7
-- Menyelaraskan seluruh data eksisting & view ke tarif Slide 7 (25k–150k)
-- sehingga tidak ada lagi perbedaan antara Slide 12 dan Slide 7.
-- Aman dijalankan ulang (idempotent).
-- ============================================================================

-- 1. Samakan tarif SLIDE_12 dengan SLIDE_7
DELETE FROM public.otif_tariff_configs WHERE skema = 'SLIDE_12';
INSERT INTO public.otif_tariff_configs (skema, min_hari, max_hari, nominal)
SELECT 'SLIDE_12', min_hari, max_hari, nominal
FROM public.otif_tariff_configs
WHERE skema = 'SLIDE_7';

-- 2. Samakan rp_slide12 dengan rp_slide7 pada shipment eksisting
UPDATE public.otif_shipments
SET rp_slide12 = rp_slide7
WHERE rp_slide12 IS DISTINCT FROM rp_slide7;

-- 3. Perbarui view leaderboard ringkas driver agar net_slide12 menjumlahkan rp_slide7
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
  COALESCE(SUM(s.rp_slide7), 0)::INT AS net_slide12
FROM public.otif_shipments s
JOIN public.otif_drivers d ON d.id = s.driver_id
JOIN public.otif_vendors v ON v.id = s.vendor_id
LEFT JOIN public.otif_rca_master r ON r.kode_rca = s.rca_code
GROUP BY s.periode_cutoff, d.id, d.nama_driver, v.nama_vendor, v.tipe_armada;

NOTIFY pgrst, 'reload schema';

