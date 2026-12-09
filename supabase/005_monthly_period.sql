-- ============================================================================
-- PT SILOG CONTROL TOWER - MIGRATION 005: PERIODE BULANAN & PEMBAYARAN TGL 21
-- Mengubah pengelompokan shipment dari cutoff tanggal 16–15 menjadi per bulan
-- kalender (YYYY-MM, mis. '2026-10' untuk Oktober 2026) dengan pembayaran
-- tanggal 21 bulan berikutnya.
-- Aman dijalankan ulang (idempotent).
-- ============================================================================

-- 1. Kelompokkan seluruh shipment eksisting berdasarkan bulan tgl_shipment (YYYY-MM)
UPDATE public.otif_shipments
SET periode_cutoff = to_char(tgl_shipment, 'YYYY-MM')
WHERE periode_cutoff IS DISTINCT FROM to_char(tgl_shipment, 'YYYY-MM');

-- 2. RPC daftar bulan tersedia (menghormati RLS Admin/Driver dan bebas batas 1000 baris)
CREATE OR REPLACE FUNCTION public.otif_list_periods()
RETURNS TABLE(periode_cutoff TEXT)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = ''
AS $$
  SELECT DISTINCT s.periode_cutoff
  FROM public.otif_shipments s
  ORDER BY s.periode_cutoff DESC;
$$;

REVOKE ALL ON FUNCTION public.otif_list_periods() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.otif_list_periods() TO authenticated;

-- 3. Selaraskan pengaturan periode di otif_policy_settings (tgl 1 s/d akhir bulan)
UPDATE public.otif_policy_settings
SET
  cutoff_start_day = 1,
  cutoff_end_day = 28
WHERE id = 1;

NOTIFY pgrst, 'reload schema';

