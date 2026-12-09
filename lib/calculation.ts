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

export interface TariffTier {
  id?: number;
  skema: 'SLIDE_12' | 'SLIDE_7';
  min_hari: number;
  max_hari: number | null;
  nominal: number;
}

export interface TariffRowDisplay {
  key: string;
  min_hari: number;
  max_hari: number | null;
  range: string;
  slide12: number;
  slide7: number;
  slide12Id?: number;
  slide7Id?: number;
}

export interface PolicySettings {
  id: number;
  skema_slide12_label: string;
  skema_slide7_label: string;
  cutoff_start_day: number;
  cutoff_end_day: number;
  payout_day: number;
  zero_floor_enabled: boolean;
  coaching_saldo_lt: number;
  coaching_fault_gte: number;
  sp1_saldo_lte: number;
  sp1_fault_gte: number;
  sp2_saldo_lte: number;
  sp2_fault_gte: number;
  policy_note: string | null;
  updated_at?: string;
}

export interface DynamicRules {
  tariffs: TariffTier[];
  rcaOptions: RcaOption[];
  policy: PolicySettings;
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
  { range: '> 1 - 2 Hari (24 - 48 jam)', slide12: 45000, slide7: 45000 },
  { range: '> 2 - 3 Hari (48 - 72 jam)', slide12: 65000, slide7: 65000 },
  { range: '> 3 - 4 Hari (72 - 96 jam)', slide12: 85000, slide7: 85000 },
  { range: '> 4 - 5 Hari (96 - 120 jam)', slide12: 100000, slide7: 100000 },
  { range: '> 5 Hari (> 120 jam)', slide12: 150000, slide7: 150000 },
];

export const DEFAULT_TARIFF_TIERS: TariffTier[] = [
  { skema: 'SLIDE_12', min_hari: 0, max_hari: 1, nominal: 25000 },
  { skema: 'SLIDE_12', min_hari: 1, max_hari: 2, nominal: 45000 },
  { skema: 'SLIDE_12', min_hari: 2, max_hari: 3, nominal: 65000 },
  { skema: 'SLIDE_12', min_hari: 3, max_hari: 4, nominal: 85000 },
  { skema: 'SLIDE_12', min_hari: 4, max_hari: 5, nominal: 100000 },
  { skema: 'SLIDE_12', min_hari: 5, max_hari: null, nominal: 150000 },
  { skema: 'SLIDE_7', min_hari: 0, max_hari: 1, nominal: 25000 },
  { skema: 'SLIDE_7', min_hari: 1, max_hari: 2, nominal: 45000 },
  { skema: 'SLIDE_7', min_hari: 2, max_hari: 3, nominal: 65000 },
  { skema: 'SLIDE_7', min_hari: 3, max_hari: 4, nominal: 85000 },
  { skema: 'SLIDE_7', min_hari: 4, max_hari: 5, nominal: 100000 },
  { skema: 'SLIDE_7', min_hari: 5, max_hari: null, nominal: 150000 },
];

export const DEFAULT_POLICY_SETTINGS: PolicySettings = {
  id: 1,
  skema_slide12_label: 'Tarif Berlaku',
  skema_slide7_label: 'Tarif Berlaku',
  cutoff_start_day: 16,
  cutoff_end_day: 15,
  payout_day: 21,
  zero_floor_enabled: true,
  coaching_saldo_lt: 0,
  coaching_fault_gte: 3,
  sp1_saldo_lte: -100000,
  sp1_fault_gte: 5,
  sp2_saldo_lte: -200000,
  sp2_fault_gte: 7,
  policy_note: null,
};

export const DEFAULT_RULES: DynamicRules = {
  tariffs: DEFAULT_TARIFF_TIERS,
  rcaOptions: RCA_OPTIONS,
  policy: DEFAULT_POLICY_SETTINGS,
};

export function formatTierRange(minHari: number, maxHari: number | null): string {
  const minJam = Math.round(minHari * 24);
  if (maxHari === null) {
    return `> ${minHari} Hari (> ${minJam} jam)`;
  }
  const maxJam = Math.round(maxHari * 24);
  if (minHari === 0) {
    return `0 - ${maxHari} Hari (<= ${maxJam} jam)`;
  }
  return `> ${minHari} - ${maxHari} Hari (${minJam} - ${maxJam} jam)`;
}

export function buildTariffDisplayRows(tariffs: TariffTier[]): TariffRowDisplay[] {
  const source = tariffs.length > 0 ? tariffs : DEFAULT_TARIFF_TIERS;
  const map = new Map<string, TariffRowDisplay>();

  for (const t of source) {
    const min = Number(t.min_hari);
    const max = t.max_hari === null || t.max_hari === undefined ? null : Number(t.max_hari);
    const key = `${min}__${max === null ? 'INF' : max}`;
    const curr = map.get(key) || {
      key,
      min_hari: min,
      max_hari: max,
      range: formatTierRange(min, max),
      slide12: 0,
      slide7: 0,
    };
    if (t.skema === 'SLIDE_12') {
      curr.slide12 = Number(t.nominal) || 0;
      curr.slide12Id = t.id;
    } else if (t.skema === 'SLIDE_7') {
      curr.slide7 = Number(t.nominal) || 0;
      curr.slide7Id = t.id;
    }
    map.set(key, curr);
  }

  return Array.from(map.values()).sort((a, b) => a.min_hari - b.min_hari);
}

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

export function parseExcelDateTime(val: unknown): Date | null {
  if (val === null || val === undefined || val === '') return null;
  if (val instanceof Date) {
    return isNaN(val.getTime()) ? null : val;
  }
  if (typeof val === 'number' && Number.isFinite(val) && val > 0) {
    const utcMs = Math.round((val - 25569) * 86400 * 1000);
    const d = new Date(utcMs);
    if (isNaN(d.getTime())) return null;
    // Gunakan komponen UTC sebagai jam dinding lokal agar tidak bergeser oleh timezone
    return new Date(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      d.getUTCHours(),
      d.getUTCMinutes(),
      d.getUTCSeconds()
    );
  }
  const str = String(val).trim();
  if (!str) return null;

  const dmy = str.match(
    /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (dmy) {
    const d = new Date(
      Number(dmy[3]),
      Number(dmy[2]) - 1,
      Number(dmy[1]),
      Number(dmy[4] || 0),
      Number(dmy[5] || 0),
      Number(dmy[6] || 0)
    );
    return isNaN(d.getTime()) ? null : d;
  }

  const ymd = str.match(
    /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:[\sT]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/
  );
  if (ymd && !str.endsWith('Z') && !/[+-]\d{2}:?\d{2}$/.test(str)) {
    const d = new Date(
      Number(ymd[1]),
      Number(ymd[2]) - 1,
      Number(ymd[3]),
      Number(ymd[4] || 0),
      Number(ymd[5] || 0),
      Number(ymd[6] || 0)
    );
    return isNaN(d.getTime()) ? null : d;
  }

  const parsed = new Date(str);
  return isNaN(parsed.getTime()) ? null : parsed;
}

export function formatDateTimeId(iso: string | null | undefined): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '-';
  const hasTime = d.getHours() !== 0 || d.getMinutes() !== 0;
  return new Intl.DateTimeFormat('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    ...(hasTime ? { hour: '2-digit', minute: '2-digit' } : {}),
  }).format(d);
}

export function formatIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function getMonthPeriod(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

export function getCutoffPeriod(d: Date): string {
  return getMonthPeriod(d);
}

export function formatPeriodLabel(periode: string): string {
  if (/^\d{4}-\d{2}$/.test(periode)) {
    const [y, m] = periode.split('-').map(Number);
    return new Intl.DateTimeFormat('id-ID', {
      month: 'long',
      year: 'numeric',
    }).format(new Date(y, m - 1, 1));
  }
  return periode.replace('_', ' s/d ');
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

export function getTariff(
  stdJam: number,
  skema: 'SLIDE_12' | 'SLIDE_7' = 'SLIDE_7',
  tariffs?: TariffTier[]
): number {
  if (stdJam <= 0) return 0;
  const hari = stdJam / 24;
  const source = tariffs && tariffs.length > 0 ? tariffs : DEFAULT_TARIFF_TIERS;
  const tiers = source
    .filter((t) => t.skema === skema)
    .slice()
    .sort((a, b) => Number(a.min_hari) - Number(b.min_hari));

  const match = tiers.find((t) => {
    const min = Number(t.min_hari);
    const max = t.max_hari === null || t.max_hari === undefined ? null : Number(t.max_hari);
    return hari > min && (max === null || hari <= max);
  });

  return Number(match?.nominal || 0);
}

export function calculateShipmentRP(
  otifKirim: 'ONTIME' | 'LATE',
  rcaCode: string | null,
  stdJam: number,
  skema: 'SLIDE_12' | 'SLIDE_7' = 'SLIDE_7',
  rules?: Partial<Pick<DynamicRules, 'tariffs' | 'rcaOptions'>>
): number {
  const nominal = getTariff(stdJam, skema, rules?.tariffs);
  if (otifKirim === 'ONTIME') return nominal;
  const punishmentSet =
    rules?.rcaOptions && rules.rcaOptions.length > 0
      ? new Set(rules.rcaOptions.filter((r) => r.fault).map((r) => r.code))
      : PUNISHMENT_RCAS;
  if (otifKirim === 'LATE' && rcaCode && punishmentSet.has(rcaCode)) return -nominal;
  return 0;
}

export function getEscalationStatus(
  netAmount: number,
  driverFault: number,
  tipeArmada: string,
  policy: PolicySettings = DEFAULT_POLICY_SETTINGS
) {
  if (netAmount <= policy.sp2_saldo_lte || driverFault >= policy.sp2_fault_gte) {
    return {
      label: tipeArmada === 'INTERNAL' ? 'SP2 / Evaluasi HRD' : 'Eskalasi SLA Vendor',
      color: 'bg-red-100 text-red-800 border-red-300',
    };
  }
  if (netAmount <= policy.sp1_saldo_lte || driverFault >= policy.sp1_fault_gte) {
    return {
      label: tipeArmada === 'INTERNAL' ? 'SP1 Tertulis' : 'Teguran PIC Vendor',
      color: 'bg-orange-100 text-orange-800 border-orange-300',
    };
  }
  if (netAmount < policy.coaching_saldo_lt || driverFault >= policy.coaching_fault_gte) {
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

export function calculateFinalPayout(
  netAmount: number,
  policy: PolicySettings = DEFAULT_POLICY_SETTINGS
): number {
  return policy.zero_floor_enabled ? Math.max(0, netAmount) : netAmount;
}

export function formatRupiah(num: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(num);
}
