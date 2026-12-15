'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Award,
  BookOpen,
  CheckCircle,
  Clock,
  FileText,
  Loader2,
  LogOut,
  RefreshCw,
  Search,
  Send,
  Trophy,
  Truck,
  Upload,
  Wallet,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/components/AuthGate';
import NotificationBell from '@/components/NotificationBell';
import ThemeToggle from '@/components/ThemeToggle';
import {
  buildTariffDisplayRows,
  calculateFinalPayout,
  formatDateTimeId,
  formatPeriodLabel,
  formatRupiah,
  getEscalationStatus,
} from '@/lib/calculation';
import { useOtifRules } from '@/lib/useOtifRules';

type DriverTab = 'ringkasan' | 'ajuan' | 'leaderboard' | 'aturan';
type TripFilter = 'ALL' | 'ONTIME' | 'LATE' | 'REJECTED';

interface DriverInfo {
  id: string;
  nama_driver: string;
  nopol_terakhir: string | null;
  vendor: { nama_vendor: string; tipe_armada: 'INTERNAL' | 'MITRA' } | null;
}

interface DriverSummary {
  periode_cutoff: string;
  driver_id: string;
  nama_driver: string;
  nama_vendor: string;
  tipe_armada: 'INTERNAL' | 'MITRA';
  total_trip: number;
  total_ontime: number;
  driver_fault: number;
  non_driver_fault: number;
  otd_raw_pct: number;
  otd_adjusted_pct: number;
  in_full_pct: number;
  net_slide12: number;
  payout_slide12: number;
  net_slide7: number;
  payout_slide7: number;
}

interface DriverShipmentRow {
  id: string;
  shipment_no: string;
  spj: string | null;
  tgl_shipment: string;
  tgl_sangu_spj: string | null;
  rencana_tiba: string | null;
  tgl_tiba: string | null;
  nopol: string | null;
  plant: string | null;
  shipto: string | null;
  standar_jarak_km: number;
  std_waktu_jam: number;
  real_perjalanan_jam: number;
  otif_kirim: 'ONTIME' | 'LATE';
  otif_klaim: 'ONTIME' | 'LATE';
  rca_code: string | null;
  driver_rca_code: string | null;
  driver_note: string | null;
  driver_submitted_at: string | null;
  verification_status: 'AUTO_OK' | 'PENDING' | 'VERIFIED' | 'REJECTED';
  verification_note: string | null;
  verified_at: string | null;
  bukti_url: string | null;
  rp_slide12: number;
  rp_slide7: number;
}

interface RingkasRow {
  periode_cutoff: string;
  driver_id: string;
  nama_driver: string;
  nama_vendor: string;
  tipe_armada: 'INTERNAL' | 'MITRA';
  total_trip: number;
  total_ontime: number;
  driver_fault: number;
  otd_adjusted_pct: number;
  net_slide12: number;
}

export default function DriverPortalPage() {
  const { profile, signOut } = useAuth();
  const { rules } = useOtifRules();
  const driverId = profile.driver_id;

  const [activeTab, setActiveTab] = useState<DriverTab>('ringkasan');
  const [driverInfo, setDriverInfo] = useState<DriverInfo | null>(null);
  const [periodes, setPeriodes] = useState<string[]>([]);
  const [selectedPeriode, setSelectedPeriode] = useState<string>('');
  const [summary, setSummary] = useState<DriverSummary | null>(null);
  const [trips, setTrips] = useState<DriverShipmentRow[]>([]);
  const [leaderboard, setLeaderboard] = useState<RingkasRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);

  // Filters & highlighted shipment
  const [tripSearch, setTripSearch] = useState('');
  const [tripFilter, setTripFilter] = useState<TripFilter>('ALL');
  const [openShipmentId, setOpenShipmentId] = useState<string | null>(null);
  const [lbSearch, setLbSearch] = useState('');
  const [lbSort, setLbSort] = useState<'net' | 'otd'>('net');

  // Form drafts per shipment id
  const [formRca, setFormRca] = useState<Record<string, string>>({});
  const [formNote, setFormNote] = useState<Record<string, string>>({});
  const [formFiles, setFormFiles] = useState<Record<string, File | null>>({});
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  const [formFeedback, setFormFeedback] = useState<
    Record<string, { type: 'ok' | 'err'; text: string }>
  >({});

  const rtTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Load driver master & available periods
  useEffect(() => {
    if (!driverId || !isSupabaseConfigured) return;
    let cancelled = false;

    async function init() {
      const [{ data: drv }, { data: rpcPeriods }] = await Promise.all([
        supabase
          .from('otif_drivers')
          .select('id, nama_driver, nopol_terakhir, vendor:otif_vendors(nama_vendor, tipe_armada)')
          .eq('id', driverId)
          .maybeSingle(),
        supabase.rpc('otif_list_periods'),
      ]);
      if (cancelled) return;
      setDriverInfo((drv as unknown as DriverInfo) || null);

      let unique: string[] = [];
      if (!rpcPeriods.error && Array.isArray(rpcPeriods.data)) {
        unique = Array.from(
          new Set(
            (rpcPeriods.data as { periode_cutoff: string }[])
              .map((r) => r.periode_cutoff)
              .filter(Boolean)
          )
        );
      } else {
        const { data: shipPeriods } = await supabase
          .from('otif_shipments')
          .select('periode_cutoff')
          .eq('driver_id', driverId)
          .order('periode_cutoff', { ascending: false });
        if (cancelled) return;
        unique = Array.from(
          new Set((shipPeriods || []).map((r) => r.periode_cutoff).filter(Boolean))
        );
      }
      if (unique.length === 0) {
        const { data: lbPeriods } = await supabase
          .from('otif_v_leaderboard_ringkas')
          .select('periode_cutoff')
          .order('periode_cutoff', { ascending: false })
          .limit(200);
        if (cancelled) return;
        unique = Array.from(
          new Set((lbPeriods || []).map((r) => r.periode_cutoff).filter(Boolean))
        );
      }
      setPeriodes(unique);
      if (unique.length > 0) {
        setSelectedPeriode((prev) => (prev && unique.includes(prev) ? prev : unique[0]));
      }
    }

    init();
    return () => {
      cancelled = true;
    };
  }, [driverId]);

  const loadDriverData = useCallback(
    async (periode: string) => {
      if (!driverId || !periode || !isSupabaseConfigured) return;
      setLoading(true);
      const [{ data: sumData }, { data: tripData }, { data: lbData }] = await Promise.all([
        supabase
          .from('otif_v_driver_leaderboard')
          .select('*')
          .eq('periode_cutoff', periode)
          .eq('driver_id', driverId)
          .maybeSingle(),
        supabase
          .from('otif_shipments')
          .select(
            'id, shipment_no, spj, tgl_shipment, tgl_sangu_spj, rencana_tiba, tgl_tiba, nopol, plant, shipto, standar_jarak_km, std_waktu_jam, real_perjalanan_jam, otif_kirim, otif_klaim, rca_code, driver_rca_code, driver_note, driver_submitted_at, verification_status, verification_note, verified_at, bukti_url, rp_slide12, rp_slide7'
          )
          .eq('periode_cutoff', periode)
          .eq('driver_id', driverId)
          .order('tgl_shipment', { ascending: false }),
        supabase
          .from('otif_v_leaderboard_ringkas')
          .select('*')
          .eq('periode_cutoff', periode)
          .order('net_slide12', { ascending: false })
          .limit(200),
      ]);
      setSummary((sumData as DriverSummary) || null);
      setTrips((tripData as DriverShipmentRow[]) || []);
      setLeaderboard((lbData as RingkasRow[]) || []);
      setLoading(false);
    },
    [driverId]
  );

  useEffect(() => {
    if (selectedPeriode) loadDriverData(selectedPeriode);
  }, [selectedPeriode, loadDriverData]);

  // Realtime sync on driver's own shipments
  useEffect(() => {
    if (!driverId || !selectedPeriode || !isSupabaseConfigured) return;
    const channel = supabase
      .channel(`driver_shipments_${driverId}_${selectedPeriode}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'otif_shipments',
          filter: `driver_id=eq.${driverId}`,
        },
        () => {
          if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
          rtTimerRef.current = setTimeout(() => {
            loadDriverData(selectedPeriode);
          }, 400);
        }
      )
      .subscribe((status) => {
        setRealtimeConnected(status === 'SUBSCRIBED');
      });

    return () => {
      if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
      setRealtimeConnected(false);
      supabase.removeChannel(channel);
    };
  }, [driverId, selectedPeriode, loadDriverData]);

  // Scroll to targeted shipment when navigated from notification
  useEffect(() => {
    if (activeTab === 'ajuan' && openShipmentId) {
      const el = document.getElementById(`ajuan-${openShipmentId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeTab, openShipmentId, trips]);

  const lateTrips = useMemo(() => {
    const rank = (row: DriverShipmentRow) => {
      if (row.verification_status === 'REJECTED') return 0;
      if (row.verification_status === 'PENDING' && !row.driver_submitted_at) return 1;
      if (row.verification_status === 'PENDING') return 2;
      return 3;
    };
    return trips
      .filter((t) => t.otif_kirim === 'LATE')
      .sort((a, b) => {
        const diff = rank(a) - rank(b);
        return diff !== 0 ? diff : b.tgl_shipment.localeCompare(a.tgl_shipment);
      });
  }, [trips]);

  const unverifiedLateCount = useMemo(
    () => lateTrips.filter((t) => t.verification_status !== 'VERIFIED').length,
    [lateTrips]
  );

  const filteredTrips = useMemo(() => {
    return trips
      .filter((t) => {
        if (tripFilter === 'ALL') return true;
        if (tripFilter === 'REJECTED') return t.verification_status === 'REJECTED';
        return t.otif_kirim === tripFilter;
      })
      .filter((t) => {
        if (!tripSearch.trim()) return true;
        const q = tripSearch.toLowerCase();
        return (
          t.shipment_no.toLowerCase().includes(q) ||
          (t.shipto || '').toLowerCase().includes(q) ||
          (t.plant || '').toLowerCase().includes(q) ||
          (t.nopol || '').toLowerCase().includes(q)
        );
      });
  }, [trips, tripFilter, tripSearch]);

  const sortedLeaderboard = useMemo(() => {
    const list = [...leaderboard].sort((a, b) =>
      lbSort === 'net'
        ? b.net_slide12 - a.net_slide12
        : Number(b.otd_adjusted_pct) - Number(a.otd_adjusted_pct)
    );
    return list.map((row, index) => ({ ...row, rank: index + 1 }));
  }, [leaderboard, lbSort]);

  const myRank = useMemo(() => {
    if (!driverId) return null;
    const found = sortedLeaderboard.find((r) => r.driver_id === driverId);
    return found ? { rank: found.rank, total: sortedLeaderboard.length } : null;
  }, [sortedLeaderboard, driverId]);

  const filteredLeaderboard = useMemo(() => {
    const q = lbSearch.trim().toLowerCase();
    if (!q) return sortedLeaderboard;
    return sortedLeaderboard.filter(
      (r) =>
        r.nama_driver.toLowerCase().includes(q) ||
        r.nama_vendor.toLowerCase().includes(q)
    );
  }, [sortedLeaderboard, lbSearch]);

  async function handleSubmitRca(row: DriverShipmentRow) {
    const rcaCode =
      formRca[row.id] ??
      row.driver_rca_code ??
      row.rca_code ??
      'KENDALA_OPERASIONAL';
    const note = (formNote[row.id] ?? row.driver_note ?? '').trim();
    const file = formFiles[row.id] || null;

    if (!rcaCode) {
      setFormFeedback((prev) => ({
        ...prev,
        [row.id]: { type: 'err', text: 'Pilih kategori RCA terlebih dahulu.' },
      }));
      return;
    }

    setSubmittingId(row.id);
    setFormFeedback((prev) => {
      const copy = { ...prev };
      delete copy[row.id];
      return copy;
    });

    let buktiUrl: string | undefined;
    if (file) {
      const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
      // Segmen folder pertama WAJIB profile.id sesuai policy RLS storage
      const path = `${profile.id}/${row.shipment_no}_${Date.now()}_${safeName}`;
      const { error: upErr } = await supabase.storage
        .from('rca-evidence')
        .upload(path, file);
      if (upErr) {
        setSubmittingId(null);
        setFormFeedback((prev) => ({
          ...prev,
          [row.id]: {
            type: 'err',
            text: `Gagal mengunggah bukti: ${upErr.message}`,
          },
        }));
        return;
      }
      const { data: pub } = supabase.storage.from('rca-evidence').getPublicUrl(path);
      buktiUrl = pub.publicUrl;
    }

    const { error: updErr } = await supabase
      .from('otif_shipments')
      .update({
        driver_rca_code: rcaCode,
        driver_note: note || null,
        ...(buktiUrl ? { bukti_url: buktiUrl } : {}),
      })
      .eq('id', row.id);

    setSubmittingId(null);

    if (updErr) {
      setFormFeedback((prev) => ({
        ...prev,
        [row.id]: {
          type: 'err',
          text: `Gagal mengirim pengajuan: ${updErr.message}`,
        },
      }));
      return;
    }

    setFormFiles((prev) => ({ ...prev, [row.id]: null }));
    setFormFeedback((prev) => ({
      ...prev,
      [row.id]: {
        type: 'ok',
        text: 'Pengajuan RCA & bukti berhasil dikirim ke Control Tower.',
      },
    }));
    await loadDriverData(selectedPeriode);
  }

  // Guard untuk akun driver yang belum terhubung ke data master driver
  if (!driverId) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-6 text-center space-y-4">
          <AlertTriangle className="w-10 h-10 text-amber-600 mx-auto" />
          <h1 className="text-base font-bold text-slate-800">
            Akun Belum Terhubung ke Data Driver
          </h1>
          <p className="text-xs text-slate-600">
            Akun Anda ({profile.username}) belum terhubung dengan data driver hasil
            impor Excel. Silakan hubungi admin Control Tower untuk menghubungkan akun Anda.
          </p>
          <button
            type="button"
            onClick={signOut}
            className="inline-flex items-center gap-2 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold px-4 py-2 rounded-lg"
          >
            <LogOut className="w-3.5 h-3.5" /> Keluar
          </button>
        </div>
      </div>
    );
  }

  const netSaldo = summary ? summary.net_slide7 : 0;
  const payout = calculateFinalPayout(netSaldo, rules.policy);
  const escalation = getEscalationStatus(
    netSaldo,
    summary?.driver_fault ?? 0,
    summary?.tipe_armada ?? driverInfo?.vendor?.tipe_armada ?? 'MITRA',
    rules.policy
  );

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Header */}
      <header className="bg-slate-900 dark:bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] sm:text-xs uppercase tracking-wider text-red-400 font-semibold">
                PT Semen Indonesia Logistik &bull; Portal Driver
              </p>
              <span
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                  realtimeConnected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-slate-800 text-slate-400 border border-slate-700'
                }`}
              >
                <span
                  className={`w-1.5 h-1.5 rounded-full ${
                    realtimeConnected ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'
                  }`}
                />
                {realtimeConnected ? 'Live' : 'Connecting'}
              </span>
            </div>
            <h1 className="text-base sm:text-xl font-bold mt-0.5 truncate">
              {driverInfo?.nama_driver || profile.full_name}
            </h1>
            <p className="text-xs text-slate-400 truncate">
              {driverInfo?.vendor?.nama_vendor || 'Vendor belum tercatat'}
              {driverInfo?.nopol_terakhir ? ` • ${driverInfo.nopol_terakhir}` : ''}
            </p>
          </div>

          <div className="w-full sm:w-auto flex items-center gap-2 text-xs sm:text-sm">
            <select
              value={selectedPeriode}
              onChange={(e) => setSelectedPeriode(e.target.value)}
              className="flex-1 sm:flex-none min-w-0 bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
            >
              {periodes.length === 0 && <option value="">Belum ada bulan</option>}
              {periodes.map((p) => (
                <option key={p} value={p}>
                  Bulan: {formatPeriodLabel(p)}
                </option>
              ))}
            </select>

            <ThemeToggle />

            <NotificationBell
              onNavigateShipment={(shipmentId) => {
                setActiveTab('ajuan');
                setOpenShipmentId(shipmentId);
              }}
            />

            <button
              type="button"
              onClick={signOut}
              className="flex items-center gap-1 bg-slate-800 hover:bg-red-700 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:text-white transition shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-6xl mx-auto px-4 sm:px-6 flex overflow-x-auto no-scrollbar gap-4 sm:gap-5 text-xs sm:text-sm font-medium border-t border-slate-800">
          {[
            { id: 'ringkasan', label: 'Ringkasan & Trip', icon: Truck },
            {
              id: 'ajuan',
              label: 'Ajukan RCA & Bukti',
              icon: FileText,
              badge: unverifiedLateCount,
            },
            { id: 'leaderboard', label: 'Peringkat Driver', icon: Trophy },
            { id: 'aturan', label: 'Aturan & Tarif', icon: BookOpen },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as DriverTab)}
                className={`flex items-center gap-2 py-3 border-b-2 whitespace-nowrap transition ${
                  activeTab === t.id
                    ? 'border-red-500 text-white'
                    : 'border-transparent text-slate-400 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4" />
                {t.label}
                {t.badge ? (
                  <span className="ml-1 px-1.5 py-0.5 rounded-full bg-red-600 text-white text-[10px] font-bold leading-none">
                    {t.badge}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <RefreshCw className="w-4 h-4 animate-spin" /> Memuat data bulan...
          </div>
        )}

        {/* TAB 1: RINGKASAN & TRIP */}
        {activeTab === 'ringkasan' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>OTIF KIRIM (RAW)</span>
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 break-words">
                  {summary ? `${summary.otd_raw_pct}%` : '0%'}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  {summary?.total_ontime ?? 0} ontime dari {summary?.total_trip ?? 0} trip
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>OTD ADJUSTED &amp; IN-FULL</span>
                  <Award className="w-4 h-4 text-blue-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-blue-700 break-words">
                  {summary ? `${summary.otd_adjusted_pct}%` : '0%'}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  In-Full: {summary ? `${summary.in_full_pct}%` : '0%'} &bull; Non-Driver Fault:{' '}
                  {summary?.non_driver_fault ?? 0}
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>DRIVER FAULT &amp; STATUS</span>
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-red-600 break-words">
                  {summary?.driver_fault ?? 0} Kasus
                </p>
                <div className="mt-1.5">
                  <span
                    className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold border ${escalation.color}`}
                  >
                    {escalation.label}
                  </span>
                </div>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>ESTIMASI PENCAIRAN (TGL {rules.policy.payout_day})</span>
                  <Wallet className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-emerald-700 break-words">
                  {formatRupiah(payout)}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1 break-words">
                  Saldo Net:{' '}
                  <span className={netSaldo < 0 ? 'text-red-600 font-semibold' : 'font-semibold'}>
                    {formatRupiah(netSaldo)}
                  </span>
                </p>
              </div>
            </div>

            {myRank && (
              <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 dark:border dark:border-slate-700">
                <div className="flex items-center gap-3">
                  <div className="p-2.5 rounded-lg bg-amber-500/20 text-amber-300">
                    <Trophy className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs text-slate-300">Peringkat Anda Bulan Ini</p>
                    <p className="text-sm sm:text-base font-bold">
                      Peringkat #{myRank.rank} dari {myRank.total} driver
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('leaderboard')}
                  className="text-xs font-medium bg-white/10 hover:bg-white/20 px-3 py-1.5 rounded-lg"
                >
                  Lihat Peringkat Lengkap
                </button>
              </div>
            )}

            <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold">Riwayat Trip Anda</h2>
                  <p className="text-xs text-slate-500">
                    Menampilkan {filteredTrips.length} dari {trips.length} shipment pada bulan ini.
                  </p>
                </div>
                <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 text-xs">
                  <div className="relative flex-1 sm:flex-none min-w-[160px]">
                    <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      placeholder="Cari shipment / tujuan..."
                      value={tripSearch}
                      onChange={(e) => setTripSearch(e.target.value)}
                      className="w-full sm:w-48 pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg"
                    />
                  </div>
                  <select
                    value={tripFilter}
                    onChange={(e) => setTripFilter(e.target.value as TripFilter)}
                    className="w-full sm:w-auto border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                  >
                    <option value="ALL">Semua Status</option>
                    <option value="ONTIME">ONTIME</option>
                    <option value="LATE">LATE</option>
                    <option value="REJECTED">Ajuan Ditolak</option>
                  </select>
                </div>
              </div>

              {/* Mobile card list */}
              <div className="md:hidden divide-y divide-slate-200">
                {filteredTrips.length === 0 && (
                  <div className="p-6 text-center text-xs text-slate-400">
                    Tidak ada trip yang sesuai filter.
                  </div>
                )}
                {filteredTrips.map((row) => {
                  const rpVal = row.rp_slide7;
                  const activeRca = row.rca_code || row.driver_rca_code;
                  const rcaLabel =
                    rules.rcaOptions.find((o) => o.code === activeRca)?.label || activeRca || '-';
                  return (
                    <div key={row.id} className="p-4 space-y-2.5 text-xs">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-bold text-slate-800">{row.shipment_no}</span>
                            <span
                              className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                                row.otif_kirim === 'ONTIME'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {row.otif_kirim}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            {row.tgl_shipment} &bull; {row.nopol || '-'}
                          </p>
                        </div>
                        <div
                          className={`text-sm font-bold whitespace-nowrap ${
                            rpVal > 0
                              ? 'text-emerald-700'
                              : rpVal < 0
                                ? 'text-red-600'
                                : 'text-slate-500'
                          }`}
                        >
                          {formatRupiah(rpVal)}
                        </div>
                      </div>

                      <div className="text-[11px] text-slate-700">
                        <span className="font-medium">{row.plant || '-'}</span>{' '}
                        <span className="text-slate-400">&rarr;</span> {row.shipto || '-'}
                      </div>

                      <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px]">
                        <div>
                          <span className="text-slate-500 block">Std. Waktu</span>
                          <span className="font-semibold text-slate-800">{row.std_waktu_jam} jam</span>
                          <span
                            className={`ml-1 ${
                              row.otif_kirim === 'LATE'
                                ? 'text-red-600 font-semibold'
                                : 'text-emerald-700 font-semibold'
                            }`}
                          >
                            (Real {row.real_perjalanan_jam}j)
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Tgl Sangu / SPJ</span>
                          <span className="font-medium text-slate-800">
                            {formatDateTimeId(row.tgl_sangu_spj)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Rencana Tiba</span>
                          <span className="font-medium text-slate-800">
                            {formatDateTimeId(row.rencana_tiba)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-500 block">Tgl Tiba</span>
                          <span
                            className={`font-semibold ${
                              !row.tgl_tiba
                                ? 'text-slate-400'
                                : row.otif_kirim === 'LATE'
                                  ? 'text-red-600'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {formatDateTimeId(row.tgl_tiba)}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-slate-700">{rcaLabel}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              row.verification_status === 'VERIFIED' ||
                              row.verification_status === 'AUTO_OK'
                                ? 'bg-emerald-100 text-emerald-700'
                                : row.verification_status === 'REJECTED'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {row.verification_status}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          {row.bukti_url && (
                            <a
                              href={row.bukti_url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-blue-600 underline font-medium"
                            >
                              Lihat Bukti
                            </a>
                          )}
                          {row.otif_kirim === 'LATE' && row.verification_status !== 'VERIFIED' && (
                            <button
                              type="button"
                              onClick={() => {
                                setOpenShipmentId(row.id);
                                setActiveTab('ajuan');
                              }}
                              className="px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[11px] font-semibold"
                            >
                              Ajukan RCA
                            </button>
                          )}
                        </div>
                      </div>

                      {row.verification_note && (
                        <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded px-2.5 py-1.5">
                          <strong>Catatan Admin:</strong> {row.verification_note}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-600 uppercase">
                    <tr>
                      <th className="p-3">Shipment / Tgl</th>
                      <th className="p-3">Rute</th>
                      <th className="p-3">Std. Waktu</th>
                      <th className="p-3">Tgl Sangu / SPJ</th>
                      <th className="p-3">Rencana Tiba</th>
                      <th className="p-3">Tgl Tiba</th>
                      <th className="p-3">OTIF</th>
                      <th className="p-3">RCA &amp; Verifikasi</th>
                      <th className="p-3">Catatan Admin</th>
                      <th className="p-3">Bukti</th>
                      <th className="p-3 text-right">Dampak R&amp;P</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {filteredTrips.length === 0 && (
                      <tr>
                        <td colSpan={11} className="p-6 text-center text-slate-400">
                          Tidak ada trip yang sesuai filter.
                        </td>
                      </tr>
                    )}
                    {filteredTrips.map((row) => {
                      const rpVal = row.rp_slide7;
                      const activeRca = row.rca_code || row.driver_rca_code;
                      const rcaLabel =
                        rules.rcaOptions.find((o) => o.code === activeRca)?.label || activeRca || '-';
                      return (
                        <tr key={row.id} className="hover:bg-slate-50 align-top">
                          <td className="p-3">
                            <div className="font-semibold text-slate-800">{row.shipment_no}</div>
                            <div className="text-slate-500">
                              {row.tgl_shipment} &bull; {row.nopol || '-'}
                            </div>
                          </td>
                          <td className="p-3">
                            <div className="font-medium text-slate-700">{row.plant || '-'}</div>
                            <div className="text-slate-500">&rarr; {row.shipto || '-'}</div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <div className="font-semibold text-slate-800">{row.std_waktu_jam} jam</div>
                            <div
                              className={`text-[11px] ${
                                row.otif_kirim === 'LATE'
                                  ? 'text-red-600 font-medium'
                                  : 'text-emerald-700 font-medium'
                              }`}
                            >
                              Real: {row.real_perjalanan_jam} jam
                            </div>
                          </td>
                          <td className="p-3 whitespace-nowrap text-slate-700">
                            {formatDateTimeId(row.tgl_sangu_spj)}
                          </td>
                          <td className="p-3 whitespace-nowrap text-slate-700">
                            {formatDateTimeId(row.rencana_tiba)}
                          </td>
                          <td
                            className={`p-3 whitespace-nowrap font-medium ${
                              !row.tgl_tiba
                                ? 'text-slate-400'
                                : row.otif_kirim === 'LATE'
                                  ? 'text-red-600'
                                  : 'text-emerald-700'
                            }`}
                          >
                            {formatDateTimeId(row.tgl_tiba)}
                          </td>
                          <td className="p-3">
                            <span
                              className={`px-2 py-0.5 rounded font-semibold text-[10px] ${
                                row.otif_kirim === 'ONTIME'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : 'bg-red-100 text-red-700'
                              }`}
                            >
                              {row.otif_kirim}
                            </span>
                          </td>
                          <td className="p-3">
                            <div className="font-medium text-slate-700">{rcaLabel}</div>
                            <div className="mt-1 flex items-center gap-1.5 flex-wrap">
                              <span
                                className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                  row.verification_status === 'VERIFIED' ||
                                  row.verification_status === 'AUTO_OK'
                                    ? 'bg-emerald-100 text-emerald-700'
                                    : row.verification_status === 'REJECTED'
                                      ? 'bg-red-100 text-red-700'
                                      : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {row.verification_status}
                              </span>
                              {row.otif_kirim === 'LATE' && row.verification_status !== 'VERIFIED' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOpenShipmentId(row.id);
                                    setActiveTab('ajuan');
                                  }}
                                  className="text-[11px] font-semibold text-red-600 hover:underline"
                                >
                                  Ajukan RCA
                                </button>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-slate-600 max-w-[180px]">
                            {row.verification_note || '-'}
                          </td>
                          <td className="p-3">
                            {row.bukti_url ? (
                              <a
                                href={row.bukti_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-blue-600 underline font-medium"
                              >
                                Lihat Bukti
                              </a>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td
                            className={`p-3 text-right font-semibold whitespace-nowrap ${
                              rpVal > 0
                                ? 'text-emerald-700'
                                : rpVal < 0
                                  ? 'text-red-600'
                                  : 'text-slate-500'
                            }`}
                          >
                            {formatRupiah(rpVal)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        )}

        {/* TAB 2: AJUKAN RCA & BUKTI */}
        {activeTab === 'ajuan' && (
          <div className="space-y-4">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm">
              <h2 className="text-base font-semibold text-slate-800">
                Pengajuan Alasan Keterlambatan (RCA) &amp; Bukti
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Untuk setiap shipment LATE yang belum diverifikasi, pilih penyebab keterlambatan,
                tambahkan keterangan, dan unggah foto/bukti pendukung. Pengajuan Anda langsung masuk
                ke antrean verifikasi Admin Control Tower.
              </p>
            </div>

            {lateTrips.length === 0 ? (
              <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
                Tidak ada shipment LATE pada bulan ini. Pertahankan performa Anda!
              </div>
            ) : (
              <div className="space-y-4">
                {lateTrips.map((row) => {
                  const selectedRca =
                    formRca[row.id] ??
                    row.driver_rca_code ??
                    row.rca_code ??
                    'KENDALA_OPERASIONAL';
                  const noteVal = formNote[row.id] ?? row.driver_note ?? '';
                  const chosenFile = formFiles[row.id] || null;
                  const isLocked = row.verification_status === 'VERIFIED';
                  const isRejected = row.verification_status === 'REJECTED';
                  const isSubmitting = submittingId === row.id;
                  const fb = formFeedback[row.id];
                  const rpVal = row.rp_slide7;
                  const finalRcaLabel =
                    rules.rcaOptions.find((o) => o.code === row.rca_code)?.label || row.rca_code;

                  return (
                    <div
                      id={`ajuan-${row.id}`}
                      key={row.id}
                      className={`bg-white rounded-xl border shadow-sm p-4 sm:p-5 space-y-4 transition ${
                        openShipmentId === row.id
                          ? 'border-red-500 ring-2 ring-red-200'
                          : 'border-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-3">
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-bold text-slate-800">
                              {row.shipment_no}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                                isLocked
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : isRejected
                                    ? 'bg-red-100 text-red-700'
                                    : row.driver_submitted_at
                                      ? 'bg-blue-100 text-blue-700'
                                      : 'bg-amber-100 text-amber-800'
                              }`}
                            >
                              {isLocked
                                ? 'VERIFIED (Terkunci)'
                                : isRejected
                                  ? 'DITOLAK — Ajukan Ulang'
                                  : row.driver_submitted_at
                                    ? 'Menunggu Verifikasi Admin'
                                    : 'Belum Diajukan'}
                            </span>
                          </div>
                          <p className="text-xs text-slate-500 mt-1">
                            {row.tgl_shipment} &bull; {row.nopol || '-'} &bull; {row.plant || '-'} &rarr;{' '}
                            {row.shipto || '-'}
                          </p>
                          <div className="mt-2 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px] bg-slate-50 border border-slate-200 rounded-lg p-2.5">
                            <div>
                              <span className="text-slate-500 block">Std. Waktu</span>
                              <strong className="text-slate-800">{row.std_waktu_jam} jam</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Real Perjalanan</span>
                              <strong className="text-red-600">{row.real_perjalanan_jam} jam</strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Tgl Sangu / SPJ</span>
                              <strong className="text-slate-800">
                                {formatDateTimeId(row.tgl_sangu_spj)}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Rencana Tiba</span>
                              <strong className="text-slate-800">
                                {formatDateTimeId(row.rencana_tiba)}
                              </strong>
                            </div>
                            <div>
                              <span className="text-slate-500 block">Tgl Tiba</span>
                              <strong className="text-red-600">
                                {formatDateTimeId(row.tgl_tiba)}
                              </strong>
                            </div>
                          </div>
                        </div>

                        <div className="text-right">
                          <p className="text-[11px] text-slate-500">Dampak R&amp;P</p>
                          <p
                            className={`text-sm font-bold ${
                              rpVal < 0 ? 'text-red-600' : 'text-slate-700'
                            }`}
                          >
                            {formatRupiah(rpVal)}
                          </p>
                          {row.bukti_url && (
                            <a
                              href={row.bukti_url}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-block mt-1 text-xs text-blue-600 underline font-medium"
                            >
                              Lihat Bukti Terunggah
                            </a>
                          )}
                        </div>
                      </div>

                      {isRejected && row.verification_note && (
                        <div className="bg-red-50 border border-red-200 text-red-800 rounded-lg p-3 text-xs">
                          <strong>Catatan Penolakan Admin:</strong> {row.verification_note}
                        </div>
                      )}

                      {isLocked ? (
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg p-3 text-xs text-emerald-900 space-y-1">
                          <div>
                            <strong>RCA Final:</strong> {finalRcaLabel || '-'}
                          </div>
                          {row.verification_note && (
                            <div>
                              <strong>Catatan Admin:</strong> {row.verification_note}
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                          <div className="space-y-3 min-w-0">
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Kategori Penyebab Keterlambatan (RCA)
                              </label>
                              <select
                                value={selectedRca}
                                onChange={(e) =>
                                  setFormRca((prev) => ({ ...prev, [row.id]: e.target.value }))
                                }
                                className="w-full max-w-full border border-slate-300 rounded-lg px-3 py-2 text-xs bg-white"
                              >
                                {rules.rcaOptions.map((opt) => (
                                  <option key={opt.code} value={opt.code}>
                                    {opt.label} ({opt.fault ? 'Sanksi' : 'Bebas'}) — {opt.keterangan}
                                  </option>
                                ))}
                              </select>
                            </div>

                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Keterangan / Kronologi
                              </label>
                              <textarea
                                rows={3}
                                maxLength={1000}
                                value={noteVal}
                                onChange={(e) =>
                                  setFormNote((prev) => ({ ...prev, [row.id]: e.target.value }))
                                }
                                placeholder="Jelaskan kendala perjalanan / lokasi / jam kejadian..."
                                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-xs"
                              />
                            </div>
                          </div>

                          <div className="space-y-3 flex flex-col justify-between min-w-0">
                            <div>
                              <label className="block text-xs font-semibold text-slate-600 mb-1">
                                Unggah Foto / Dokumen Bukti (Opsional)
                              </label>
                              <label className="flex items-center gap-2 border border-dashed border-slate-300 rounded-lg p-3 text-xs text-slate-600 cursor-pointer hover:bg-slate-50 min-w-0 overflow-hidden">
                                <Upload className="w-4 h-4 text-red-600 shrink-0" />
                                <span className="truncate">
                                  {chosenFile
                                    ? chosenFile.name
                                    : row.bukti_url
                                      ? 'Pilih file baru untuk mengganti bukti'
                                      : 'Pilih gambar / PDF bukti GPS, antrean, surat izin...'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*,.pdf"
                                  className="hidden"
                                  onChange={(e) => {
                                    const f = e.target.files?.[0] || null;
                                    setFormFiles((prev) => ({ ...prev, [row.id]: f }));
                                  }}
                                />
                              </label>
                              {row.driver_submitted_at && (
                                <p className="text-[11px] text-slate-400 mt-1.5 flex items-center gap-1">
                                  <Clock className="w-3 h-3" /> Terakhir dikirim:{' '}
                                  {new Date(row.driver_submitted_at).toLocaleString('id-ID')}
                                </p>
                              )}
                            </div>

                            <div className="space-y-2">
                              {fb && (
                                <div
                                  className={`text-xs rounded-lg p-2.5 border ${
                                    fb.type === 'ok'
                                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                                      : 'bg-red-50 border-red-200 text-red-800'
                                  }`}
                                >
                                  {fb.text}
                                </div>
                              )}
                              <button
                                type="button"
                                disabled={isSubmitting}
                                onClick={() => handleSubmitRca(row)}
                                className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white text-xs font-semibold py-2.5 rounded-lg"
                              >
                                {isSubmitting ? (
                                  <Loader2 className="w-4 h-4 animate-spin" />
                                ) : (
                                  <Send className="w-4 h-4" />
                                )}
                                {row.driver_submitted_at
                                  ? 'Perbarui Pengajuan RCA'
                                  : 'Kirim Pengajuan RCA'}
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: LEADERBOARD */}
        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">Peringkat Driver Bulan Ini</h2>
                <p className="text-xs text-slate-500">
                  Menampilkan {filteredLeaderboard.length} driver berdasarkan performa OTIF.
                </p>
              </div>
              <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 text-xs">
                <div className="relative flex-1 sm:flex-none min-w-[160px]">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari driver / vendor..."
                    value={lbSearch}
                    onChange={(e) => setLbSearch(e.target.value)}
                    className="w-full sm:w-48 pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <select
                  value={lbSort}
                  onChange={(e) => setLbSort(e.target.value as 'net' | 'otd')}
                  className="w-full sm:w-auto border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  <option value="net">Urutkan: Saldo Net Tertinggi</option>
                  <option value="otd">Urutkan: OTD Adjusted (%) Tertinggi</option>
                </select>
              </div>
            </div>

            {/* Mobile leaderboard cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredLeaderboard.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada data peringkat untuk bulan ini.
                </div>
              )}
              {filteredLeaderboard.map((r) => {
                const isMe = r.driver_id === driverId;
                return (
                  <div
                    key={r.driver_id}
                    className={`p-4 space-y-2 text-xs ${
                      isMe ? 'bg-amber-50/90 border-l-4 border-l-amber-500' : ''
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-400">#{r.rank}</span>
                          <span className="font-bold text-slate-800">{r.nama_driver}</span>
                          {isMe && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
                              Anda
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500 flex items-center gap-1.5 flex-wrap mt-0.5">
                          <span>{r.nama_vendor}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                              r.tipe_armada === 'INTERNAL'
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-200 text-slate-700'
                            }`}
                          >
                            {r.tipe_armada}
                          </span>
                        </div>
                      </div>
                      <div
                        className={`text-sm font-bold whitespace-nowrap ${
                          r.net_slide12 < 0 ? 'text-red-600' : 'text-emerald-700'
                        }`}
                      >
                        {formatRupiah(r.net_slide12)}
                      </div>
                    </div>

                    <div className="grid grid-cols-4 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2 text-center text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Trip</span>
                        <span className="font-semibold text-slate-800">{r.total_trip}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Ontime</span>
                        <span className="font-semibold text-slate-800">{r.total_ontime}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">OTD Adj.</span>
                        <span className="font-semibold text-blue-700">{r.otd_adjusted_pct}%</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Fault</span>
                        <span className="font-semibold text-red-600">{r.driver_fault}</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="p-3">#</th>
                    <th className="p-3">Driver &amp; Vendor</th>
                    <th className="p-3 text-center">Trip</th>
                    <th className="p-3 text-center">Ontime</th>
                    <th className="p-3 text-center">OTD Adj.</th>
                    <th className="p-3 text-center">Driver Fault</th>
                    <th className="p-3 text-right">Saldo Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLeaderboard.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        Belum ada data peringkat untuk bulan ini.
                      </td>
                    </tr>
                  )}
                  {filteredLeaderboard.map((r) => {
                    const isMe = r.driver_id === driverId;
                    return (
                      <tr
                        key={r.driver_id}
                        className={
                          isMe
                            ? 'bg-amber-50/90 font-semibold border-l-4 border-l-amber-500'
                            : 'hover:bg-slate-50'
                        }
                      >
                        <td className="p-3 font-semibold text-slate-500">{r.rank}</td>
                        <td className="p-3">
                          <div className="flex items-center gap-1.5 text-slate-800">
                            <span>{r.nama_driver}</span>
                            {isMe && (
                              <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-900 text-[10px] font-bold">
                                Anda
                              </span>
                            )}
                          </div>
                          <div className="text-slate-500 font-normal flex items-center gap-1.5 mt-0.5">
                            <span>{r.nama_vendor}</span>
                            <span
                              className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${
                                r.tipe_armada === 'INTERNAL'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {r.tipe_armada}
                            </span>
                          </div>
                        </td>
                        <td className="p-3 text-center">{r.total_trip}</td>
                        <td className="p-3 text-center">{r.total_ontime}</td>
                        <td className="p-3 text-center font-semibold text-blue-700">
                          {r.otd_adjusted_pct}%
                        </td>
                        <td className="p-3 text-center font-semibold text-red-600">
                          {r.driver_fault}
                        </td>
                        <td
                          className={`p-3 text-right font-semibold ${
                            r.net_slide12 < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {formatRupiah(r.net_slide12)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: ATURAN & TARIF */}
        {activeTab === 'aturan' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 min-w-0">
              <div>
                <h2 className="text-base font-semibold">
                  Tabel Tarif Reward &amp; Punishment per Shipment
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Rekap dihitung per bulan kalender (tanggal 1 s/d akhir bulan), dengan pembayaran
                  setiap tanggal {rules.policy.payout_day} bulan berikutnya.
                </p>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border border-slate-200">
                  <thead className="bg-slate-100 text-slate-600 uppercase">
                    <tr>
                      <th className="p-2.5 border-b">Rentang Std. Waktu</th>
                      <th className="p-2.5 border-b text-right">Nominal Tarif</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {buildTariffDisplayRows(rules.tariffs).map((t) => (
                      <tr key={t.key}>
                        <td className="p-2.5 font-medium">{t.range}</td>
                        <td className="p-2.5 text-right font-semibold text-emerald-700 whitespace-nowrap">
                          &plusmn; {formatRupiah(t.slide7)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="bg-slate-50 rounded-lg p-4 text-xs space-y-1.5 border border-slate-200">
                <p className="font-semibold text-slate-800">
                  Ketentuan Berlaku &amp; Eskalasi Sanksi:
                </p>
                <p>
                  &bull; Pencairan Final:{' '}
                  <strong>
                    {rules.policy.zero_floor_enabled
                      ? 'max(0, Saldo Net) (Zero-Floor Aktif)'
                      : 'Sesuai Saldo Net (Tanpa Zero-Floor)'}
                  </strong>
                </p>
                <p>
                  &bull; <strong>Coaching / Pembinaan:</strong> Saldo &lt;{' '}
                  {formatRupiah(rules.policy.coaching_saldo_lt)} atau Driver Fault &ge;{' '}
                  {rules.policy.coaching_fault_gte} kali.
                </p>
                <p>
                  &bull; <strong>SP1 / Teguran PIC Vendor:</strong> Saldo &le;{' '}
                  {formatRupiah(rules.policy.sp1_saldo_lte)} atau Driver Fault &ge;{' '}
                  {rules.policy.sp1_fault_gte} kali.
                </p>
                <p>
                  &bull; <strong>SP2 / Eskalasi SLA Vendor:</strong> Saldo &le;{' '}
                  {formatRupiah(rules.policy.sp2_saldo_lte)} atau Driver Fault &ge;{' '}
                  {rules.policy.sp2_fault_gte} kali.
                </p>
                {rules.policy.policy_note && (
                  <p className="pt-1 text-slate-700 border-t border-slate-200 mt-2">
                    <strong>Catatan:</strong> {rules.policy.policy_note}
                  </p>
                )}
              </div>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-4 sm:p-6 shadow-sm space-y-4 min-w-0">
              <div>
                <h2 className="text-base font-semibold">
                  Daftar Kategori RCA ({rules.rcaOptions.length} Kategori)
                </h2>
                <p className="text-xs text-slate-500 mt-1">
                  Hanya kategori bertanda <strong>YA (Driver)</strong> yang dikenakan pengurangan
                  nilai (punishment).
                </p>
              </div>
              <div className="overflow-y-auto max-h-96 border border-slate-200 rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-100 text-slate-600 uppercase sticky top-0">
                    <tr>
                      <th className="p-2.5">Kategori RCA</th>
                      <th className="p-2.5">Sanksi</th>
                      <th className="p-2.5">Keterangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {rules.rcaOptions.map((r) => (
                      <tr key={r.code}>
                        <td className="p-2.5 font-semibold">{r.label}</td>
                        <td className="p-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-semibold ${
                              r.fault
                                ? 'bg-red-100 text-red-700'
                                : 'bg-slate-100 text-slate-600'
                            }`}
                          >
                            {r.fault ? 'YA (Driver)' : 'TIDAK'}
                          </span>
                        </td>
                        <td className="p-2.5 text-slate-600">{r.keterangan}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}

