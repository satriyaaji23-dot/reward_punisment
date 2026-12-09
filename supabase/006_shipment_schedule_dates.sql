-- ============================================================================
-- PT SILOG CONTROL TOWER - MIGRATION 006: JADWAL PENGIRIMAN SHIPMENT
-- Menambahkan kolom Tgl Sangu/SPJ, Rencana Tiba, dan Tgl Tiba pada tabel
-- public.otif_shipments. Aman dijalankan ulang (idempotent).
-- ============================================================================

ALTER TABLE public.otif_shipments
  ADD COLUMN IF NOT EXISTS tgl_sangu_spj TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS rencana_tiba TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS tgl_tiba TIMESTAMPTZ;

NOTIFY pgrst, 'reload schema';

