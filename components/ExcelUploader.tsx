'use client';

import { useState } from 'react';
import * as XLSX from 'xlsx';
import { UploadCloud, CheckCircle2, AlertTriangle, Loader2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  calculateShipmentRP,
  DEFAULT_RULES,
  formatIsoDate,
  getCutoffPeriod,
  normalizeRcaCode,
  parseExcelDate,
  parseExcelDateTime,
  resolveStdWaktuJam,
  type DynamicRules,
} from '@/lib/calculation';

function normalizeHeader(key: string): string {
  return key
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickExcelValue(
  row: Record<string, unknown>,
  matcher: (norm: string) => boolean
): unknown {
  for (const [k, v] of Object.entries(row)) {
    if (v === null || v === undefined || v === '') continue;
    if (matcher(normalizeHeader(k))) return v;
  }
  return undefined;
}

interface Props {
  onSuccess: () => void;
  rules?: DynamicRules;
}

export default function ExcelUploader({ onSuccess, rules = DEFAULT_RULES }: Props) {
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [log, setLog] = useState<string>('');
  const [error, setError] = useState<string>('');

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!isSupabaseConfigured) {
      setError('Konfigurasi Supabase belum diisi di file .env.local atau Environment Variables Vercel.');
      return;
    }

    setLoading(true);
    setProgress(5);
    setError('');
    setLog('Membaca file Excel...');

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const sheetName = workbook.SheetNames.includes('DATA')
        ? 'DATA'
        : workbook.SheetNames[0];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(
        workbook.Sheets[sheetName]
      );

      if (!rows.length) throw new Error('Sheet DATA kosong.');
      setProgress(15);
      setLog(`Ditemukan ${rows.length.toLocaleString('id-ID')} baris. Sinkronisasi Vendor & Driver...`);

      // 1. Upsert Vendors unik
      const vendorNames = Array.from(
        new Set(
          rows.map((r) =>
            String(r['Vendor / Mitra'] || 'TIDAK DIKETAHUI').trim().toUpperCase()
          )
        )
      );
      const vendorPayload = vendorNames.map((nama) => ({
        nama_vendor: nama,
        tipe_armada: nama === 'SEMEN INDONESIA LOGISTIK, PT' ? 'INTERNAL' : 'MITRA',
      }));

      const { error: vErr } = await supabase
        .from('otif_vendors')
        .upsert(vendorPayload, { onConflict: 'nama_vendor' });
      if (vErr) throw new Error(`Gagal upsert vendors: ${vErr.message}`);

      const { data: allVendors, error: vSelErr } = await supabase
        .from('otif_vendors')
        .select('id, nama_vendor');
      if (vSelErr) throw new Error(`Gagal mengambil vendors: ${vSelErr.message}`);
      const vendorMap = new Map(
        (allVendors || []).map((v) => [v.nama_vendor, v.id])
      );

      setProgress(30);

      // 2. Upsert Drivers unik
      const driverKeyMap = new Map<
        string,
        { nama_driver: string; vendor_id: string; nopol_terakhir: string }
      >();
      for (const r of rows) {
        const nama = String(r['Nama Driver'] || 'UNKNOWN').trim().toUpperCase();
        const vName = String(r['Vendor / Mitra'] || 'TIDAK DIKETAHUI')
          .trim()
          .toUpperCase();
        const vId = vendorMap.get(vName);
        if (!vId) continue;
        const key = `${nama}__${vId}`;
        if (!driverKeyMap.has(key)) {
          driverKeyMap.set(key, {
            nama_driver: nama,
            vendor_id: vId,
            nopol_terakhir: String(r['Nopol'] || '').trim().toUpperCase(),
          });
        }
      }

      const driverList = Array.from(driverKeyMap.values());
      for (let i = 0; i < driverList.length; i += 200) {
        const { error: dErr } = await supabase
          .from('otif_drivers')
          .upsert(driverList.slice(i, i + 200), {
            onConflict: 'nama_driver,vendor_id',
          });
        if (dErr) throw new Error(`Gagal upsert drivers: ${dErr.message}`);
      }

      // Fetch all drivers (handle >1000 drivers via pagination)
      const allDrivers: { id: string; nama_driver: string; vendor_id: string }[] = [];
      let from = 0;
      const pageSize = 1000;
      while (true) {
        const { data: dPage, error: dSelErr } = await supabase
          .from('otif_drivers')
          .select('id, nama_driver, vendor_id')
          .range(from, from + pageSize - 1);
        if (dSelErr) throw new Error(`Gagal mengambil drivers: ${dSelErr.message}`);
        if (!dPage || dPage.length === 0) break;
        allDrivers.push(...dPage);
        if (dPage.length < pageSize) break;
        from += pageSize;
      }

      const driverMap = new Map(
        allDrivers.map((d) => [`${d.nama_driver}__${d.vendor_id}`, d.id])
      );

      setProgress(45);

      // Ambil status verifikasi / ajuan driver eksisting agar tidak tertimpa saat impor ulang
      const preservedMap = new Map<
        string,
        {
          rca_code: string | null;
          verification_status: string;
          rp_slide12: number;
          rp_slide7: number;
        }
      >();
      let pFrom = 0;
      while (true) {
        const { data: pPage } = await supabase
          .from('otif_shipments')
          .select('shipment_no, rca_code, verification_status, rp_slide12, rp_slide7')
          .or('verification_status.in.(VERIFIED,REJECTED),driver_submitted_at.not.is.null')
          .range(pFrom, pFrom + pageSize - 1);
        if (!pPage || pPage.length === 0) break;
        for (const item of pPage) {
          preservedMap.set(item.shipment_no, {
            rca_code: item.rca_code,
            verification_status: item.verification_status,
            rp_slide12: item.rp_slide12,
            rp_slide7: item.rp_slide7,
          });
        }
        if (pPage.length < pageSize) break;
        pFrom += pageSize;
      }

      // 3. Transformasi & Deduplikasi Shipment
      const shipmentMap = new Map<string, Record<string, unknown>>();
      let fallbackCount = 0;
      let anomalyOntimeRca = 0;
      let sanguCount = 0;
      let rencanaCount = 0;
      let tibaCount = 0;

      for (const r of rows) {
        const shipNo = String(r['Shipment'] || '').trim();
        const tgl = parseExcelDate(r['Tgl Shipment']);
        if (!shipNo || !tgl) continue;

        const vName = String(r['Vendor / Mitra'] || 'TIDAK DIKETAHUI')
          .trim()
          .toUpperCase();
        const vId = vendorMap.get(vName);
        const dName = String(r['Nama Driver'] || 'UNKNOWN').trim().toUpperCase();
        const dId = vId ? driverMap.get(`${dName}__${vId}`) : undefined;
        if (!vId || !dId) continue;

        const jarakKm = Number(r['standar_jarak (Sum)']) || 0;
        const { jam: stdJam, isFallback } = resolveStdWaktuJam(
          r['Std. Waktu'],
          jarakKm
        );
        if (isFallback) fallbackCount++;

        const realJam = Number(r['Real Perjalanan']) || 0;
        const otifKirim: 'ONTIME' | 'LATE' =
          String(r['OTIF Kirim'] || '').trim().toUpperCase() === 'LATE'
            ? 'LATE'
            : 'ONTIME';
        const otifKlaim: 'ONTIME' | 'LATE' =
          String(r['OTIF Klaim'] || '').trim().toUpperCase() === 'LATE'
            ? 'LATE'
            : 'ONTIME';

        const rcaRaw = r['RCA'] ? String(r['RCA']).trim() : null;
        if (otifKirim === 'ONTIME' && rcaRaw) anomalyOntimeRca++;
        const rcaCode = otifKirim === 'LATE' ? normalizeRcaCode(rcaRaw) : null;

        const rawSangu = pickExcelValue(
          r,
          (k) =>
            [
              'tgl sangu spj',
              'tanggal sangu spj',
              'tgl sangu',
              'tanggal sangu',
              'tgl spj',
              'tanggal spj',
              'tgl transfer sangu',
              'sangu transfer date',
              'tgl berangkat',
              'waktu berangkat',
              'departure time',
            ].includes(k) ||
            (k.includes('sangu') && !/(nominal|nilai|jumlah|rp|uang)/.test(k)) ||
            (k.includes('spj') && /(tgl|tanggal|waktu|date)/.test(k))
        );
        const rawRencana = pickExcelValue(
          r,
          (k) =>
            [
              'rencana tiba',
              'tgl rencana tiba',
              'tanggal rencana tiba',
              'est tiba',
              'estimasi tiba',
              'eta',
              'estimated arrival',
              'target tiba',
              'jadwal tiba',
            ].includes(k) ||
            ((k.includes('rencana') || k.includes('est') || k.includes('target')) &&
              k.includes('tiba'))
        );
        const rawTiba = pickExcelValue(
          r,
          (k) =>
            [
              'tgl tiba',
              'tanggal tiba',
              'tgl tiba bongkar',
              'waktu tiba',
              'aktual tiba',
              'actual arrival',
              'tgl bongkar',
              'tanggal bongkar',
              'arrival unload date',
            ].includes(k) ||
            (k.includes('tiba') &&
              !k.includes('rencana') &&
              !k.includes('est') &&
              !k.includes('target') &&
              !k.includes('jadwal'))
        );

        const tglSanguSpj = parseExcelDateTime(rawSangu);
        const parsedRencana = parseExcelDateTime(rawRencana);
        const rencanaTiba =
          parsedRencana ??
          (tglSanguSpj && stdJam > 0
            ? new Date(tglSanguSpj.getTime() + stdJam * 3600 * 1000)
            : null);
        const tglTiba = parseExcelDateTime(rawTiba);

        if (tglSanguSpj) sanguCount++;
        if (rencanaTiba) rencanaCount++;
        if (tglTiba) tibaCount++;

        const rp = calculateShipmentRP(otifKirim, rcaCode, stdJam, 'SLIDE_7', rules);
        const preserved = preservedMap.get(shipNo);

        shipmentMap.set(shipNo, {
          shipment_no: shipNo,
          spj: String(r['SPJ'] || '').trim(),
          tgl_shipment: formatIsoDate(tgl),
          tgl_sangu_spj: tglSanguSpj ? tglSanguSpj.toISOString() : null,
          rencana_tiba: rencanaTiba ? rencanaTiba.toISOString() : null,
          tgl_tiba: tglTiba ? tglTiba.toISOString() : null,
          periode_cutoff: getCutoffPeriod(tgl),
          driver_id: dId,
          vendor_id: vId,
          nopol: String(r['Nopol'] || '').trim().toUpperCase(),
          plant: String(r['Plant'] || '').trim(),
          shipto: String(r['Shipto'] || '').trim(),
          standar_jarak_km: jarakKm,
          std_waktu_jam: stdJam,
          is_std_fallback: isFallback,
          real_perjalanan_jam: Number(realJam.toFixed(2)),
          qty_muat: Number(r['Qty Muat']) || 0,
          qty_bongkar: Number(r['Qty bongkar']) || 0,
          otif_kirim: otifKirim,
          otif_klaim: otifKlaim,
          rca_raw: rcaRaw,
          rca_code: preserved ? preserved.rca_code : rcaCode,
          verification_status: preserved
            ? preserved.verification_status
            : otifKirim === 'ONTIME'
              ? 'AUTO_OK'
              : 'PENDING',
          rp_slide12: preserved ? preserved.rp_slide12 : rp,
          rp_slide7: preserved ? preserved.rp_slide7 : rp,
        });
      }

      const shipmentPayload = Array.from(shipmentMap.values());
      const batchSize = 300;
      for (let i = 0; i < shipmentPayload.length; i += batchSize) {
        const end = Math.min(i + batchSize, shipmentPayload.length);
        setLog(
          `Mengunggah shipment ${i + 1} - ${end} dari ${shipmentPayload.length.toLocaleString('id-ID')}...`
        );
        const { error: sErr } = await supabase
          .from('otif_shipments')
          .upsert(shipmentPayload.slice(i, end), { onConflict: 'shipment_no' });
        if (sErr) throw new Error(`Gagal upsert shipments: ${sErr.message}`);
        setProgress(45 + Math.round((end / shipmentPayload.length) * 55));
      }

      setProgress(100);
      setLog(
        `Sukses mengimpor ${shipmentPayload.length.toLocaleString('id-ID')} shipment! ` +
          `Auto-fallback Std. Waktu: ${fallbackCount} baris | Anomali RCA pada ONTIME dibersihkan: ${anomalyOntimeRca} baris | ` +
          `Jadwal terisi (Sangu/Rencana/Tiba): ${sanguCount}/${rencanaCount}/${tibaCount} baris.`
      );
      onSuccess();
    } catch (err: unknown) {
      setError(
        err instanceof Error ? err.message : 'Gagal memproses file Excel.'
      );
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  }

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4">
      <div>
        <h2 className="text-lg font-semibold text-slate-800">
          Import Data OTIF Non-Semen (Excel PT SILOG)
        </h2>
        <p className="text-sm text-slate-500 mt-1 break-words">
          Unggah file <code className="bg-slate-100 px-1.5 py-0.5 rounded break-all">OTIF_NON SEMEN_*.xlsx</code> (sheet{' '}
          <strong>DATA</strong>). Sistem otomatis mengelompokkan data per bulan kalender
          (pembayaran tanggal {rules.policy.payout_day} bulan berikutnya),
          menormalisasi {rules.rcaOptions.length} RCA aktif, memperbaiki Std. Waktu kosong/0 dengan rumus jarak, dan menghitung estimasi R&amp;P.
        </p>
      </div>

      <label
        className={`flex flex-col items-center justify-center text-center border-2 border-dashed rounded-xl p-6 sm:p-10 transition ${
          loading
            ? 'border-slate-200 bg-slate-50 cursor-not-allowed'
            : 'border-slate-300 cursor-pointer hover:border-red-500 hover:bg-red-50/30'
        }`}
      >
        {loading ? (
          <Loader2 className="w-10 h-10 text-red-600 mb-3 animate-spin" />
        ) : (
          <UploadCloud className="w-10 h-10 text-red-600 mb-3" />
        )}
        <span className="text-sm font-semibold text-slate-700">
          {loading ? 'Sedang memproses & sinkronisasi ke Supabase...' : 'Klik untuk memilih file .xlsx / .csv'}
        </span>
        <span className="text-xs text-slate-400 mt-1">
          Mendukung impor berulang tanpa duplikasi (upsert berdasarkan nomor Shipment)
        </span>
        <input
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileUpload}
          disabled={loading}
          className="hidden"
        />
      </label>

      {loading && (
        <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
          <div
            className="bg-red-600 h-2.5 rounded-full transition-all duration-300"
            style={{ width: `${progress}%` }}
          />
        </div>
      )}

      {log && (
        <div className="flex items-start gap-2 text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg p-3.5">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          <span>{log}</span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg p-3.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-red-600" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
