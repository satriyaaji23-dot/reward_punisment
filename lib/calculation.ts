export const PUNISHMENT_RCAS = new Set([
  'PARKIR_LAMA',
  'DRIVER_MENINGGAL_UNIT',
  'APLIKASI_TIDAK_GESER',
]);

export interface RcaOption {
  code: string;
  label: string;
  fault: boolean;
  keterangan: string;
}

export const RCA_OPTIONS: RcaOption[] = [
  { code: 'PARKIR_LAMA', label: 'PARKIR LAMA', fault: true, keterangan: 'Driver parkir lama tanpa konfirmasi' },
  { code: 'DRIVER_MENINGGAL_UNIT', label: 'DRIVER MENINGGAL UNIT', fault: true, keterangan: 'Evakuasi driver meninggalkan unit / resign' },
  { code: 'APLIKASI_TIDAK_GESER', label: 'APLIKASI TIDAK GESER', fault: true, keterangan: 'Sopir tidak menggeser aplikasi FIOS' },
  { code: 'JADWAL_BONGKAR', label: 'JADWAL BONGKAR', fault: false, keterangan: 'Jadwal bongkar, gudang tutup/penuh' },
  { code: 'STORING', label: 'STORING', fault: false, keterangan: 'Perbaikan armada di jalan' },
  { code: 'PERBAIKAN', label: 'PERBAIKAN', fault: false, keterangan: 'Perbaikan di pool dalam status penugasan' },
  { code: 'DRIVER_IZIN', label: 'DRIVER IZIN', fault: false, keterangan: 'Driver izin sakit atau acara pribadi' },
  { code: 'LAKA', label: 'LAKA', fault: false, keterangan: 'Unit mengalami kecelakaan saat perjalanan' },
  { code: 'KENDALA_SISTEM', label: 'KENDALA SISTEM', fault: false, keterangan: 'GPS tidak update / geofence tidak sesuai' },
  { code: 'PENGALIHAN', label: 'PENGALIHAN', fault: false, keterangan: 'Pengalihan alamat bongkar' },
  { code: 'BARCODE_SOLAR', label: 'BARCODE SOLAR', fault: false, keterangan: 'Armada terkendala barcode BBM' },
  { code: 'ANTRI_SOLAR', label: 'ANTRI SOLAR', fault: false, keterangan: 'Sopir antre BBM di SPBU' },
  { code: 'KENDALA_OPERASIONAL', label: 'KENDALA OPERASIONAL', fault: false, keterangan: 'Tunggu UJM, banjir, ODOL, penyeberangan' },
];

export const TARIFF_TABLE = [
  { range: '0 - 1 Hari (<= 24 jam)', slide12: 25000, slide7: 25000 },
  { range: '> 1 - 2 Hari (24 - 48 jam)', slide12: 35000, slide7: 45000 },
  { range: '> 2 - 3 Hari (48 - 72 jam)', slide12: 50000, slide7: 65000 },
  { range: '> 3 - 4 Hari (72 - 96 jam)', slide12: 75000, slide7: 85000 },
  { range: '> 4 - 5 Hari (96 - 120 jam)', slide12: 80000, slide7: 100000 },
  { range: '> 5 Hari (> 120 jam)', slide12: 100000, slide7: 150000 },
];

export function normalizeRcaCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const clean = String(raw).trim().toUpperCase();
  if (!clean || clean === 'NAN') return null;

  if (clean.includes('PARKIR')) return 'PARKIR_LAMA';
  if (clean.includes('BONGKAR')) return 'JADWAL_BONGKAR';
  if (clean.includes('STORING')) return 'STORING';
  if (clean.includes('PERBAIKAN')) return 'PERBAIKAN';
  if (clean.includes('IZIN')) return 'DRIVER_IZIN';
  if (clean.includes('RESIGN') || clean.includes('MENINGGAL')) return 'DRIVER_MENINGGAL_UNIT';
  if (clean.includes('LAKA')) return 'LAKA';
  if (clean.includes('GPS') || clean.includes('SISTEM (GPS)')) return 'KENDALA_SISTEM';
  if (clean.includes('UJM') || clean.includes('OPERASIONAL')) return 'KENDALA_OPERASIONAL';
  if (clean.includes('PENGALIHAN')) return 'PENGALIHAN';
  if (clean.includes('BARCODE')) return 'BARCODE_SOLAR';
  if (clean.includes('ANTRI') || clean.includes('ANTRE')) return 'ANTRI_SOLAR';
  if (clean.includes('APK') || clean.includes('GESER')) return 'APLIKASI_TIDAK_GESER';
  return 'KENDALA_OPERASIONAL';
}

export function parseExcelDate(val: unknown): Date | null {
  if (!val) return null;
  if (typeof val === 'number') {
    const utcDays = Math.floor(val - 25569);
    return new Date(utcDays * 86400 * 1000);
  }
  const str = String(val).trim();
  const dmy = str.match(/^(\d{2})-(\d{2})-(\d{4})/);
  if (dmy) {
    return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  }
  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getCutoffPeriod(d: Date): string {
  const day = d.getDate();
  let start: Date;
  let end: Date;
  if (day >= 16) {
    start = new Date(d.getFullYear(), d.getMonth(), 16);
    end = new Date(d.getFullYear(), d.getMonth() + 1, 15);
  } else {
    start = new Date(d.getFullYear(), d.getMonth() - 1, 16);
    end = new Date(d.getFullYear(), d.getMonth(), 15);
  }
  return `${formatIsoDate(start)}_${formatIsoDate(end)}`;
}

// Rumus standar waktu muat: ((KM/20) + (KM/100 * 2))
export function resolveStdWaktuJam(
  rawStd: unknown,
  jarakKm: number
): { jam: number; isFallback: boolean } {
  const parsed = Number(rawStd);
  if (!isNaN(parsed) && parsed > 0) {
    return { jam: parsed, isFallback: false };
  }
  if (jarakKm > 0) {
    const fallbackJam = Number(((jarakKm / 20) + (jarakKm / 100) * 2).toFixed(2));
    return { jam: fallbackJam, isFallback: true };
  }
  return { jam: 0, isFallback: true };
}

export function getTariff(stdJam: number, skema: 'SLIDE_12' | 'SLIDE_7'): number {
  if (stdJam <= 0) return 0;
  const hari = stdJam / 24;
  if (skema === 'SLIDE_12') {
    if (hari <= 1) return 25000;
    if (hari <= 2) return 35000;
    if (hari <= 3) return 50000;
    if (hari <= 4) return 75000;
    if (hari <= 5) return 80000;
    return 100000;
  } else {
    if (hari <= 1) return 25000;
    if (hari <= 2) return 45000;
    if (hari <= 3) return 65000;
    if (hari <= 4) return 85000;
    if (hari <= 5) return 100000;
    return 150000;
  }
}

export function calculateShipmentRP(
  otifKirim: 'ONTIME' | 'LATE',
  rcaCode: string | null,
  stdJam: number,
  skema: 'SLIDE_12' | 'SLIDE_7'
): number {
  const nominal = getTariff(stdJam, skema);
  if (otifKirim === 'ONTIME') return nominal;
  if (otifKirim === 'LATE' && rcaCode && PUNISHMENT_RCAS.has(rcaCode)) return -nominal;
  return 0;
}

export function getEscalationStatus(
  netAmount: number,
  driverFault: number,
  tipeArmada: string
) {
  if (netAmount <= -200000 || driverFault >= 7) {
    return {
      label: tipeArmada === 'INTERNAL' ? 'SP2 / Evaluasi HRD' : 'Eskalasi SLA Vendor',
      color: 'bg-red-100 text-red-800 border-red-300',
    };
  }
  if (netAmount <= -100000 || driverFault >= 5) {
    return {
      label: tipeArmada === 'INTERNAL' ? 'SP1 Tertulis' : 'Teguran PIC Vendor',
      color: 'bg-orange-100 text-orange-800 border-orange-300',
    };
  }
  if (netAmount < 0 || driverFault >= 3) {
    return {
      label: 'Coaching / Pembinaan',
      color: 'bg-amber-100 text-amber-800 border-amber-300',
    };
  }
  return {
    label: 'Aman / Layak Reward',
    color: 'bg-emerald-100 text-emerald-800 border-emerald-300',
  };
}

export function formatRupiah(num: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}
