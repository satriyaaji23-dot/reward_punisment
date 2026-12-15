'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Cell,
} from 'recharts';
import {
  Truck,
  CheckCircle,
  AlertCircle,
  Wallet,
  Download,
  ShieldCheck,
  Upload,
  RefreshCw,
  BookOpen,
  Search,
  AlertTriangle,
  Users,
  Megaphone,
  LogOut,
  Check,
  X,
} from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { useAuth } from '@/components/AuthGate';
import ExcelUploader from '@/components/ExcelUploader';
import AccountManager from '@/components/AccountManager';
import NotificationBell from '@/components/NotificationBell';
import BroadcastModal from '@/components/BroadcastModal';
import RulesManager from '@/components/RulesManager';
import ThemeToggle, { useTheme } from '@/components/ThemeToggle';
import {
  calculateFinalPayout,
  calculateShipmentRP,
  formatDateTimeId,
  formatPeriodLabel,
  formatRupiah,
  getEscalationStatus,
} from '@/lib/calculation';
import { useOtifRules } from '@/lib/useOtifRules';

type Tab = 'overview' | 'verifikasi' | 'leaderboard' | 'import' | 'akun' | 'aturan';

interface LeaderboardRow {
  periode_cutoff: string;
  driver_id: string;
  nama_driver: string;
  vendor_id: string;
  nama_vendor: string;
  tipe_armada: 'INTERNAL' | 'MITRA';
  total_trip: number;
  total_ontime: number;
  driver_fault: number;
  non_driver_fault: number;
  total_in_full: number;
  total_true_otif: number;
  otd_raw_pct: number;
  otd_adjusted_pct: number;
  in_full_pct: number;
  net_slide12: number;
  payout_slide12: number;
  net_slide7: number;
  payout_slide7: number;
}

interface LateShipmentRow {
  id: string;
  shipment_no: string;
  tgl_shipment: string;
  tgl_sangu_spj: string | null;
  rencana_tiba: string | null;
  tgl_tiba: string | null;
  nopol: string;
  plant: string;
  shipto: string;
  std_waktu_jam: number;
  is_std_fallback: boolean;
  real_perjalanan_jam: number;
  rca_code: string | null;
  driver_rca_code: string | null;
  driver_note: string | null;
  driver_submitted_at: string | null;
  verification_status: string;
  verification_note: string | null;
  verified_at: string | null;
  bukti_url: string | null;
  rp_slide12: number;
  rp_slide7: number;
  drivers: { nama_driver: string } | null;
  vendors: { nama_vendor: string; tipe_armada: string } | null;
}

interface ParetoRow {
  periode_cutoff: string;
  tipe_armada: 'INTERNAL' | 'MITRA';
  nama_rca: string;
  is_punishment: boolean;
  total_kasus: number;
}

export default function ControlTowerDashboard() {
  const { profile, signOut } = useAuth();
  const { isDark } = useTheme();
  const { rules, policyTableReady, reloadRules } = useOtifRules();
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [periodes, setPeriodes] = useState<string[]>([]);
  const [selectedPeriode, setSelectedPeriode] = useState<string>('');
  const [filterArmada, setFilterArmada] = useState<'ALL' | 'INTERNAL' | 'MITRA'>('ALL');
  const [leaderboard, setLeaderboard] = useState<LeaderboardRow[]>([]);
  const [lateQueue, setLateQueue] = useState<LateShipmentRow[]>([]);
  const [paretoRows, setParetoRows] = useState<ParetoRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [realtimeConnected, setRealtimeConnected] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);

  // Search & filter controls
  const [searchDriver, setSearchDriver] = useState('');
  const [minTrip, setMinTrip] = useState(0);
  const [sortBy, setSortBy] = useState<'net_desc' | 'net_asc' | 'otd_adj' | 'fault_desc'>('net_desc');
  const [searchQueue, setSearchQueue] = useState('');
  const [filterVerif, setFilterVerif] = useState<'ALL' | 'SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED'>('ALL');
  const [draftRca, setDraftRca] = useState<Record<string, string>>({});
  const [draftNote, setDraftNote] = useState<Record<string, string>>({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);
  const rtTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadPeriods = useCallback(async () => {
    if (!isSupabaseConfigured) return;
    let unique: string[] = [];
    const { data: rpcData, error: rpcErr } = await supabase.rpc('otif_list_periods');
    if (!rpcErr && Array.isArray(rpcData)) {
      unique = Array.from(
        new Set(
          (rpcData as { periode_cutoff: string }[])
            .map((d) => d.periode_cutoff)
            .filter(Boolean)
        )
      );
    } else {
      const { data } = await supabase
        .from('otif_v_driver_leaderboard')
        .select('periode_cutoff')
        .order('periode_cutoff', { ascending: false })
        .limit(5000);
      unique = Array.from(new Set((data || []).map((d) => d.periode_cutoff)));
    }
    setPeriodes(unique);
    if (unique.length > 0) {
      setSelectedPeriode((prev) => (prev && unique.includes(prev) ? prev : unique[0]));
    }
  }, []);

  const loadDashboardData = useCallback(async (periode: string) => {
    if (!periode || !isSupabaseConfigured) return;
    setLoading(true);
    const [{ data: lb }, { data: late }, { data: pareto }] = await Promise.all([
      supabase
        .from('otif_v_driver_leaderboard')
        .select('*')
        .eq('periode_cutoff', periode)
        .limit(2000),
      supabase
        .from('otif_shipments')
        .select(
          'id, shipment_no, tgl_shipment, tgl_sangu_spj, rencana_tiba, tgl_tiba, nopol, plant, shipto, std_waktu_jam, is_std_fallback, real_perjalanan_jam, rca_code, driver_rca_code, driver_note, driver_submitted_at, verification_status, verification_note, verified_at, bukti_url, rp_slide12, rp_slide7, drivers:otif_drivers(nama_driver), vendors:otif_vendors(nama_vendor, tipe_armada)'
        )
        .eq('periode_cutoff', periode)
        .eq('otif_kirim', 'LATE')
        .order('driver_submitted_at', { ascending: false, nullsFirst: false })
        .order('tgl_shipment', { ascending: false })
        .limit(200),
      supabase
        .from('otif_v_rca_pareto')
        .select('*')
        .eq('periode_cutoff', periode),
    ]);
    setLeaderboard((lb as LeaderboardRow[]) || []);
    setLateQueue((late as unknown as LateShipmentRow[]) || []);
    setParetoRows((pareto as ParetoRow[]) || []);
    setLoading(false);
  }, []);

  useEffect(() => {
    loadPeriods();
  }, [loadPeriods]);

  useEffect(() => {
    if (selectedPeriode) loadDashboardData(selectedPeriode);
  }, [selectedPeriode, loadDashboardData]);

  // Realtime sync on shipment updates (e.g. driver RCA submissions)
  useEffect(() => {
    if (!isSupabaseConfigured || !selectedPeriode) return;
    const channel = supabase
      .channel(`admin_shipments_${selectedPeriode}`)
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'otif_shipments' },
        () => {
          if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
          rtTimerRef.current = setTimeout(() => {
            loadDashboardData(selectedPeriode);
          }, 500);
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
  }, [selectedPeriode, loadDashboardData]);

  const filteredLeaderboard = useMemo(() => {
    return leaderboard
      .filter((r) => filterArmada === 'ALL' || r.tipe_armada === filterArmada)
      .filter((r) => r.total_trip >= minTrip)
      .filter((r) => {
        if (!searchDriver.trim()) return true;
        const q = searchDriver.toLowerCase();
        return (
          r.nama_driver.toLowerCase().includes(q) ||
          r.nama_vendor.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const netA = a.net_slide7;
        const netB = b.net_slide7;
        if (sortBy === 'net_desc') return netB - netA;
        if (sortBy === 'net_asc') return netA - netB;
        if (sortBy === 'otd_adj') return Number(b.otd_adjusted_pct) - Number(a.otd_adjusted_pct);
        return b.driver_fault - a.driver_fault;
      });
  }, [leaderboard, filterArmada, minTrip, searchDriver, sortBy]);

  const armadaScoped = useMemo(
    () => leaderboard.filter((r) => filterArmada === 'ALL' || r.tipe_armada === filterArmada),
    [leaderboard, filterArmada]
  );

  const kpi = useMemo(() => {
    const totalTrip = armadaScoped.reduce((a, b) => a + b.total_trip, 0);
    const totalOntime = armadaScoped.reduce((a, b) => a + b.total_ontime, 0);
    const totalInFull = armadaScoped.reduce((a, b) => a + b.total_in_full, 0);
    const totalTrueOtif = armadaScoped.reduce((a, b) => a + (b.total_true_otif || 0), 0);
    const totalDriverFault = armadaScoped.reduce((a, b) => a + b.driver_fault, 0);
    const totalPayout = armadaScoped.reduce(
      (a, b) => a + calculateFinalPayout(b.net_slide7, rules.policy),
      0
    );
    const negDrivers = armadaScoped.filter((b) => b.net_slide7 < 0).length;

    return {
      totalTrip,
      otdPct: totalTrip ? ((totalOntime / totalTrip) * 100).toFixed(2) : '0.00',
      inFullPct: totalTrip ? ((totalInFull / totalTrip) * 100).toFixed(2) : '0.00',
      trueOtifPct: totalTrip ? ((totalTrueOtif / totalTrip) * 100).toFixed(2) : '0.00',
      totalDriverFault,
      totalPayout,
      negDrivers,
      totalDrivers: armadaScoped.length,
    };
  }, [armadaScoped, rules.policy]);

  const vendorChartData = useMemo(() => {
    const map = new Map<string, { vendor: string; trip: number; ontime: number; fault: number }>();
    for (const r of armadaScoped) {
      const shortName = r.nama_vendor.length > 22 ? r.nama_vendor.slice(0, 22) + '...' : r.nama_vendor;
      const curr = map.get(r.nama_vendor) || { vendor: shortName, trip: 0, ontime: 0, fault: 0 };
      curr.trip += r.total_trip;
      curr.ontime += r.total_ontime;
      curr.fault += r.driver_fault;
      map.set(r.nama_vendor, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.trip - a.trip)
      .slice(0, 6)
      .map((v) => ({
        ...v,
        otdPct: v.trip ? Number(((v.ontime / v.trip) * 100).toFixed(1)) : 0,
      }));
  }, [armadaScoped]);

  const paretoChartData = useMemo(() => {
    const map = new Map<string, { nama_rca: string; total_kasus: number; is_punishment: boolean }>();
    for (const row of paretoRows) {
      if (filterArmada !== 'ALL' && row.tipe_armada !== filterArmada) continue;
      const curr = map.get(row.nama_rca) || {
        nama_rca: row.nama_rca,
        total_kasus: 0,
        is_punishment: row.is_punishment,
      };
      curr.total_kasus += row.total_kasus;
      map.set(row.nama_rca, curr);
    }
    return Array.from(map.values())
      .sort((a, b) => b.total_kasus - a.total_kasus)
      .slice(0, 6);
  }, [paretoRows, filterArmada]);

  const submittedPendingCount = useMemo(
    () =>
      lateQueue.filter(
        (r) => Boolean(r.driver_submitted_at) && r.verification_status === 'PENDING'
      ).length,
    [lateQueue]
  );

  const filteredQueue = useMemo(() => {
    return lateQueue
      .filter((r) => filterArmada === 'ALL' || r.vendors?.tipe_armada === filterArmada)
      .filter((r) => {
        if (filterVerif === 'ALL') return true;
        if (filterVerif === 'SUBMITTED') {
          return Boolean(r.driver_submitted_at) && r.verification_status === 'PENDING';
        }
        return r.verification_status === filterVerif;
      })
      .filter((r) => {
        if (!searchQueue.trim()) return true;
        const q = searchQueue.toLowerCase();
        return (
          r.shipment_no.toLowerCase().includes(q) ||
          (r.drivers?.nama_driver || '').toLowerCase().includes(q) ||
          (r.vendors?.nama_vendor || '').toLowerCase().includes(q)
        );
      });
  }, [lateQueue, filterArmada, filterVerif, searchQueue]);

  async function handleVerifyRca(row: LateShipmentRow) {
    const newRca =
      draftRca[row.id] ?? row.rca_code ?? row.driver_rca_code ?? 'KENDALA_OPERASIONAL';
    const note = (draftNote[row.id] ?? row.verification_note ?? '').trim() || null;
    const rp = calculateShipmentRP('LATE', newRca, row.std_waktu_jam, 'SLIDE_7', rules);
    setSavingRowId(row.id);
    const { error } = await supabase
      .from('otif_shipments')
      .update({
        rca_code: newRca,
        verification_status: 'VERIFIED',
        verification_note: note,
        verified_at: new Date().toISOString(),
        verified_by: profile.id,
        rp_slide12: rp,
        rp_slide7: rp,
      })
      .eq('id', row.id);
    setSavingRowId(null);
    if (error) {
      alert('Gagal menyimpan verifikasi: ' + error.message);
      return;
    }
    loadDashboardData(selectedPeriode);
  }

  async function handleRejectRca(row: LateShipmentRow) {
    const note =
      (draftNote[row.id] ?? row.verification_note ?? '').trim() ||
      'Bukti atau alasan belum sesuai, silakan ajukan ulang.';
    setSavingRowId(row.id);
    const { error } = await supabase
      .from('otif_shipments')
      .update({
        verification_status: 'REJECTED',
        verification_note: note,
        verified_at: new Date().toISOString(),
        verified_by: profile.id,
      })
      .eq('id', row.id);
    setSavingRowId(null);
    if (error) {
      alert('Gagal menolak pengajuan: ' + error.message);
      return;
    }
    loadDashboardData(selectedPeriode);
  }

  async function handleUploadEvidence(row: LateShipmentRow, file: File) {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${selectedPeriode}/${row.shipment_no}_${Date.now()}_${safeName}`;
    const { error: upErr } = await supabase.storage.from('rca-evidence').upload(path, file);
    if (upErr) {
      alert('Gagal unggah bukti ke bucket rca-evidence: ' + upErr.message);
      return;
    }
    const { data } = supabase.storage.from('rca-evidence').getPublicUrl(path);
    await supabase.from('otif_shipments').update({ bukti_url: data.publicUrl }).eq('id', row.id);
    loadDashboardData(selectedPeriode);
  }

  function exportPayrollCsv() {
    const header = [
      'Bulan',
      'Nama Driver',
      'Vendor',
      'Tipe Armada',
      'Total Trip',
      'Ontime',
      'Driver Fault',
      'Non-Driver Fault',
      'OTD Raw (%)',
      'OTD Adjusted (%)',
      'In-Full (%)',
      'Saldo Net (Rp)',
      'Pencairan Final (Rp)',
      'Status Eskalasi',
    ];
    const lines = filteredLeaderboard.map((r) => {
      const net = r.net_slide7;
      const payout = calculateFinalPayout(net, rules.policy);
      const esc = getEscalationStatus(net, r.driver_fault, r.tipe_armada, rules.policy).label;
      return [
        `"${formatPeriodLabel(r.periode_cutoff)}"`,
        `"${r.nama_driver}"`,
        `"${r.nama_vendor}"`,
        r.tipe_armada,
        r.total_trip,
        r.total_ontime,
        r.driver_fault,
        r.non_driver_fault,
        r.otd_raw_pct,
        r.otd_adjusted_pct,
        r.in_full_pct,
        net,
        payout,
        `"${esc}"`,
      ].join(',');
    });
    const blob = new Blob([[header.join(','), ...lines].join('\n')], {
      type: 'text/csv;charset=utf-8;',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `Rekap_RP_SILOG_${selectedPeriode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 overflow-x-clip">
      {/* Header */}
      <header className="bg-slate-900 dark:bg-slate-950 text-white border-b border-slate-800">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <p className="text-[11px] sm:text-xs uppercase tracking-wider text-red-400 font-semibold">
                PT Semen Indonesia Logistik &bull; Departemen Control Tower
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
            <h1 className="text-base sm:text-xl font-bold">
              Sistem Reward &amp; Punishment OTIF Non-Semen
            </h1>
          </div>

          <div className="w-full lg:w-auto flex flex-wrap items-center gap-2 text-xs sm:text-sm">
            <select
              value={selectedPeriode}
              onChange={(e) => setSelectedPeriode(e.target.value)}
              className="flex-1 sm:flex-none min-w-[140px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
            >
              {periodes.length === 0 && <option value="">Belum ada bulan</option>}
              {periodes.map((p) => (
                <option key={p} value={p}>
                  Bulan: {formatPeriodLabel(p)}
                </option>
              ))}
            </select>

            <select
              value={filterArmada}
              onChange={(e) => setFilterArmada(e.target.value as 'ALL' | 'INTERNAL' | 'MITRA')}
              className="flex-1 sm:flex-none min-w-[140px] bg-slate-800 border border-slate-700 rounded-lg px-3 py-1.5 text-white"
            >
              <option value="ALL">Semua Armada</option>
              <option value="INTERNAL">Internal PT SILOG</option>
              <option value="MITRA">Vendor / Mitra</option>
            </select>

            <button
              type="button"
              onClick={() => setBroadcastOpen(true)}
              className="flex items-center gap-1.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg px-3 py-1.5 text-white font-medium"
            >
              <Megaphone className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Pengumuman</span>
            </button>

            <ThemeToggle />

            <NotificationBell
              onNavigateShipment={() => {
                setActiveTab('verifikasi');
                setFilterVerif('SUBMITTED');
              }}
            />

            <div className="flex items-center gap-2 sm:pl-2 sm:border-l sm:border-slate-700">
              <span className="text-xs text-slate-300 hidden md:inline">{profile.full_name}</span>
              <button
                type="button"
                onClick={signOut}
                title="Keluar"
                className="flex items-center gap-1 bg-slate-800 hover:bg-red-700 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:text-white transition"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex overflow-x-auto no-scrollbar gap-4 sm:gap-5 text-xs sm:text-sm font-medium border-t border-slate-800">
          {[
            { id: 'overview', label: 'Overview OTIF', icon: Truck },
            {
              id: 'verifikasi',
              label: 'Verifikasi RCA (Tim CT)',
              icon: ShieldCheck,
              badge: submittedPendingCount,
            },
            { id: 'leaderboard', label: 'Leaderboard & R&P (Tim MD)', icon: Wallet },
            { id: 'import', label: 'Import Excel', icon: Upload },
            { id: 'akun', label: 'Kelola Akun', icon: Users },
            { id: 'aturan', label: 'Aturan & Tarif', icon: BookOpen },
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as Tab)}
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

      <main className="max-w-7xl mx-auto px-4 sm:px-6 py-6 space-y-6">
        {!isSupabaseConfigured && (
          <div className="flex items-start gap-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-4 text-sm">
            <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
            <div>
              <p className="font-semibold">Koneksi Supabase Belum Dikonfigurasi</p>
              <p className="text-xs mt-1">
                Salin <code>.env.example</code> menjadi <code>.env.local</code> lalu isi{' '}
                <code>NEXT_PUBLIC_SUPABASE_URL</code> dan <code>NEXT_PUBLIC_SUPABASE_ANON_KEY</code> dari
                dashboard Supabase (atau tambahkan di Environment Variables Vercel).
              </p>
            </div>
          </div>
        )}

        {loading && (
          <div className="flex items-center gap-2 text-sm text-slate-500">
            <RefreshCw className="w-4 h-4 animate-spin" /> Memuat data bulan...
          </div>
        )}

        {/* TAB 1: OVERVIEW */}
        {activeTab === 'overview' && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>OTIF KIRIM (ON TIME)</span>
                  <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 break-words">{kpi.otdPct}%</p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  {kpi.totalTrip.toLocaleString('id-ID')} trip &bull; In-Full {kpi.inFullPct}% &bull; True OTIF{' '}
                  {kpi.trueOtifPct}%
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>KASUS DRIVER FAULT</span>
                  <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-red-600 break-words">
                  {kpi.totalDriverFault.toLocaleString('id-ID')}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  {rules.rcaOptions
                    .filter((r) => r.fault)
                    .map((r) => r.label)
                    .join(' / ') || 'Tidak ada RCA sanksi'}
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>ESTIMASI PENCAIRAN (TGL {rules.policy.payout_day})</span>
                  <Wallet className="w-4 h-4 text-blue-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-blue-700 break-words">
                  {formatRupiah(kpi.totalPayout)}
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  {rules.policy.zero_floor_enabled
                    ? 'Mekanisme Zero-Floor Aktif'
                    : 'Tanpa Zero-Floor'}
                </p>
              </div>

              <div className="bg-white p-3.5 sm:p-5 rounded-xl border border-slate-200 shadow-sm min-w-0">
                <div className="flex items-center justify-between text-slate-500 text-[11px] sm:text-xs font-semibold gap-1">
                  <span>DRIVER SALDO NEGATIF</span>
                  <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
                </div>
                <p className="text-lg sm:text-2xl font-bold mt-1.5 sm:mt-2 text-amber-700 break-words">
                  {kpi.negDrivers} Driver
                </p>
                <p className="text-[11px] sm:text-xs text-slate-500 mt-1">
                  Dari {kpi.totalDrivers} driver aktif (masuk pembinaan/SP)
                </p>
              </div>
            </div>

            {kpi.totalTrip === 0 ? (
              <div className="bg-white p-10 rounded-xl border border-slate-200 text-center space-y-3">
                <p className="text-slate-700 font-semibold">Belum ada data shipment di database.</p>
                <p className="text-xs text-slate-500">
                  Buka tab <strong>Import Excel</strong> untuk mengunggah file{' '}
                  <code>OTIF_NON SEMEN_*.xlsx</code> PT SILOG.
                </p>
                <button
                  onClick={() => setActiveTab('import')}
                  className="bg-red-600 hover:bg-red-700 text-white text-xs font-medium px-4 py-2 rounded-lg"
                >
                  Ke Halaman Import Excel
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                <div className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm min-w-0">
                  <h2 className="text-base font-semibold mb-1">
                    Persentase ONTIME per Armada / Vendor (Top 6 Volume)
                  </h2>
                  <p className="text-xs text-slate-500 mb-4">
                    Perbandingan ketepatan waktu pengiriman antara armada internal dan mitra.
                  </p>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={vendorChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
                        <XAxis
                          dataKey="vendor"
                          tick={{ fontSize: 10, fill: isDark ? '#cbd5e1' : '#475569' }}
                          interval={0}
                          angle={-15}
                          textAnchor="end"
                          height={55}
                        />
                        <YAxis
                          domain={[0, 100]}
                          unit="%"
                          tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#475569' }}
                        />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? {
                                  backgroundColor: '#0f172a',
                                  borderColor: '#334155',
                                  color: '#f8fafc',
                                  borderRadius: '0.5rem',
                                }
                              : undefined
                          }
                        />
                        <Bar dataKey="otdPct" name="OTD (%)" fill="#2563eb" radius={[6, 6, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>

                <div className="bg-white p-4 sm:p-6 rounded-xl border border-slate-200 shadow-sm min-w-0">
                  <h2 className="text-base font-semibold mb-1">
                    Pareto Penyebab Keterlambatan (Top 6 RCA)
                  </h2>
                  <p className="text-xs text-slate-500 mb-4">
                    Merah = Faktor Driver (Kena Sanksi) &bull; Abu-abu = Faktor Non-Driver (Bebas Sanksi).
                  </p>
                  <div className="h-72">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={paretoChartData}>
                        <CartesianGrid strokeDasharray="3 3" stroke={isDark ? '#334155' : '#e2e8f0'} />
                        <XAxis
                          dataKey="nama_rca"
                          tick={{ fontSize: 10, fill: isDark ? '#cbd5e1' : '#475569' }}
                          interval={0}
                          angle={-15}
                          textAnchor="end"
                          height={55}
                        />
                        <YAxis tick={{ fontSize: 11, fill: isDark ? '#cbd5e1' : '#475569' }} />
                        <Tooltip
                          contentStyle={
                            isDark
                              ? {
                                  backgroundColor: '#0f172a',
                                  borderColor: '#334155',
                                  color: '#f8fafc',
                                  borderRadius: '0.5rem',
                                }
                              : undefined
                          }
                        />
                        <Bar dataKey="total_kasus" name="Jumlah Kasus" radius={[6, 6, 0, 0]}>
                          {paretoChartData.map((entry, idx) => (
                            <Cell
                              key={idx}
                              fill={entry.is_punishment ? '#dc2626' : '#64748b'}
                            />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: VERIFIKASI RCA */}
        {activeTab === 'verifikasi' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Antrean Verifikasi RCA Keterlambatan (Tim Control Tower)
                </h2>
                <p className="text-xs text-slate-500">
                  Verifikasi inputan RCA driver dari FIOS, unggah bukti GPS/foto bongkar, dan sistem otomatis memperbarui nominal R&amp;P.
                </p>
              </div>
              <div className="w-full sm:w-auto flex flex-wrap items-center gap-2 text-xs">
                <div className="relative flex-1 sm:flex-none min-w-[160px]">
                  <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Cari shipment / driver..."
                    value={searchQueue}
                    onChange={(e) => setSearchQueue(e.target.value)}
                    className="w-full sm:w-48 pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg"
                  />
                </div>
                <select
                  value={filterVerif}
                  onChange={(e) =>
                    setFilterVerif(
                      e.target.value as 'ALL' | 'SUBMITTED' | 'PENDING' | 'VERIFIED' | 'REJECTED'
                    )
                  }
                  className="w-full sm:w-auto border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                >
                  <option value="ALL">Semua Status</option>
                  <option value="SUBMITTED">Ajuan Driver ({submittedPendingCount})</option>
                  <option value="PENDING">Pending Verifikasi</option>
                  <option value="VERIFIED">Sudah Diverifikasi</option>
                  <option value="REJECTED">Ditolak</option>
                </select>
              </div>
            </div>

            {/* Mobile verification cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredQueue.length === 0 && (
                <div className="p-6 text-center text-xs text-slate-400">
                  Tidak ada shipment LATE yang sesuai filter.
                </div>
              )}
              {filteredQueue.map((row) => {
                const rpVal = row.rp_slide7;
                const selectedRca =
                  draftRca[row.id] ??
                  row.rca_code ??
                  row.driver_rca_code ??
                  'KENDALA_OPERASIONAL';
                const noteVal = draftNote[row.id] ?? row.verification_note ?? '';
                const isSaving = savingRowId === row.id;
                const driverRcaLabel =
                  rules.rcaOptions.find((o) => o.code === row.driver_rca_code)?.label ??
                  row.driver_rca_code;
                return (
                  <div key={row.id} className="p-4 space-y-3 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-800">{row.shipment_no}</span>
                          {row.driver_submitted_at && row.verification_status === 'PENDING' && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              Ajuan Driver
                            </span>
                          )}
                          <span
                            className={`px-1.5 py-0.5 rounded font-medium text-[10px] ${
                              row.verification_status === 'VERIFIED'
                                ? 'bg-emerald-100 text-emerald-700'
                                : row.verification_status === 'REJECTED'
                                  ? 'bg-red-100 text-red-700'
                                  : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {row.verification_status}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 mt-0.5">
                          {row.tgl_shipment} &bull; {row.nopol}
                        </p>
                        <p className="font-medium text-slate-700 mt-0.5">
                          {row.drivers?.nama_driver}
                        </p>
                        <p className="text-[11px] text-slate-500">{row.vendors?.nama_vendor}</p>
                      </div>
                      <div
                        className={`text-sm font-bold whitespace-nowrap ${
                          rpVal < 0 ? 'text-red-600' : 'text-slate-600'
                        }`}
                      >
                        {formatRupiah(rpVal)}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 bg-slate-50 border border-slate-200 rounded-lg p-2.5 text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Std. Waktu</span>
                        <span className="font-semibold text-slate-800">{row.std_waktu_jam}j</span>{' '}
                        <span className="text-red-600 font-semibold">
                          (Real {row.real_perjalanan_jam}j)
                        </span>
                        {row.is_std_fallback && (
                          <span className="block text-[10px] text-amber-700">Auto-Fallback KM</span>
                        )}
                      </div>
                      <div>
                        <span className="text-slate-500 block">Sangu / SPJ</span>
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
                        <span className="font-semibold text-red-600">
                          {formatDateTimeId(row.tgl_tiba)}
                        </span>
                      </div>
                    </div>

                    {row.driver_submitted_at && (
                      <div className="bg-blue-50 border border-blue-200 rounded-lg p-2.5 text-[11px] text-blue-900">
                        <div className="font-semibold">Ajuan Driver: {driverRcaLabel}</div>
                        {row.driver_note && (
                          <div className="text-blue-700 mt-0.5">&ldquo;{row.driver_note}&rdquo;</div>
                        )}
                      </div>
                    )}

                    <div>
                      {row.bukti_url ? (
                        <a
                          href={row.bukti_url}
                          target="_blank"
                          rel="noreferrer"
                          className="text-blue-600 underline font-medium text-[11px]"
                        >
                          Lihat Bukti GPS / Foto
                        </a>
                      ) : (
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) =>
                            e.target.files?.[0] && handleUploadEvidence(row, e.target.files[0])
                          }
                          className="w-full text-[11px]"
                        />
                      )}
                    </div>

                    <div className="space-y-2">
                      <select
                        value={selectedRca}
                        onChange={(e) =>
                          setDraftRca((prev) => ({ ...prev, [row.id]: e.target.value }))
                        }
                        className="w-full max-w-full border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
                      >
                        {rules.rcaOptions.map((opt) => (
                          <option key={opt.code} value={opt.code}>
                            {opt.label} {opt.fault ? '(Sanksi)' : '(Bebas)'}
                          </option>
                        ))}
                      </select>
                      <input
                        type="text"
                        placeholder="Catatan verifikasi admin (opsional)..."
                        value={noteVal}
                        onChange={(e) =>
                          setDraftNote((prev) => ({ ...prev, [row.id]: e.target.value }))
                        }
                        className="w-full border border-slate-300 rounded-lg px-2.5 py-1.5 text-[11px]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleVerifyRca(row)}
                        className="inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" /> Verifikasi
                      </button>
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => handleRejectRca(row)}
                        className="inline-flex items-center justify-center gap-1 py-2 rounded-lg border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 text-xs font-semibold"
                      >
                        <X className="w-3.5 h-3.5" /> Tolak
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-slate-100 text-slate-600 uppercase">
                  <tr>
                    <th className="p-3">Shipment / Tgl</th>
                    <th className="p-3">Driver &amp; Armada</th>
                    <th className="p-3">Std. Waktu</th>
                    <th className="p-3">Jadwal (Sangu / Rencana / Tiba)</th>
                    <th className="p-3">Ajuan Driver &amp; RCA Final</th>
                    <th className="p-3">Bukti GPS/Foto</th>
                    <th className="p-3 text-right">Dampak R&amp;P &amp; Aksi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredQueue.length === 0 && (
                    <tr>
                      <td colSpan={7} className="p-6 text-center text-slate-400">
                        Tidak ada shipment LATE yang sesuai filter.
                      </td>
                    </tr>
                  )}
                  {filteredQueue.map((row) => {
                    const rpVal = row.rp_slide7;
                    const selectedRca =
                      draftRca[row.id] ??
                      row.rca_code ??
                      row.driver_rca_code ??
                      'KENDALA_OPERASIONAL';
                    const noteVal = draftNote[row.id] ?? row.verification_note ?? '';
                    const isSaving = savingRowId === row.id;
                    const driverRcaLabel =
                      rules.rcaOptions.find((o) => o.code === row.driver_rca_code)?.label ??
                      row.driver_rca_code;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50 align-top">
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{row.shipment_no}</div>
                          <div className="text-slate-500">{row.tgl_shipment} &bull; {row.nopol}</div>
                          {row.driver_submitted_at && row.verification_status === 'PENDING' && (
                            <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                              Ajuan Driver
                            </span>
                          )}
                        </td>
                        <td className="p-3">
                          <div className="font-medium">{row.drivers?.nama_driver}</div>
                          <div className="text-slate-500">{row.vendors?.nama_vendor}</div>
                        </td>
                        <td className="p-3 whitespace-nowrap">
                          <div className="font-semibold text-slate-800">{row.std_waktu_jam} jam</div>
                          <div className="text-[11px] text-red-600 font-semibold">
                            Real: {row.real_perjalanan_jam} jam
                          </div>
                          {row.is_std_fallback && (
                            <span className="inline-block mt-0.5 text-[10px] text-amber-700 bg-amber-50 px-1.5 py-0.5 rounded">
                              Auto-Fallback KM
                            </span>
                          )}
                        </td>
                        <td className="p-3 whitespace-nowrap text-[11px] space-y-0.5">
                          <div>
                            <span className="text-slate-500">Sangu/SPJ:</span>{' '}
                            <span className="font-medium text-slate-700">
                              {formatDateTimeId(row.tgl_sangu_spj)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Rencana:</span>{' '}
                            <span className="font-medium text-slate-700">
                              {formatDateTimeId(row.rencana_tiba)}
                            </span>
                          </div>
                          <div>
                            <span className="text-slate-500">Tiba:</span>{' '}
                            <span className="font-semibold text-red-600">
                              {formatDateTimeId(row.tgl_tiba)}
                            </span>
                          </div>
                        </td>
                        <td className="p-3 space-y-1.5 min-w-[230px]">
                          {row.driver_submitted_at && (
                            <div className="bg-blue-50 border border-blue-200 rounded p-2 text-[11px] text-blue-900">
                              <div className="font-semibold">
                                Ajuan Driver: {driverRcaLabel}
                              </div>
                              {row.driver_note && (
                                <div className="text-blue-700 mt-0.5">&ldquo;{row.driver_note}&rdquo;</div>
                              )}
                            </div>
                          )}
                          <select
                            value={selectedRca}
                            onChange={(e) =>
                              setDraftRca((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            className="w-full border border-slate-300 rounded px-2 py-1 bg-white"
                          >
                            {rules.rcaOptions.map((opt) => (
                              <option key={opt.code} value={opt.code}>
                                {opt.label} {opt.fault ? '(Sanksi)' : '(Bebas)'}
                              </option>
                            ))}
                          </select>
                          <input
                            type="text"
                            placeholder="Catatan verifikasi admin (opsional)..."
                            value={noteVal}
                            onChange={(e) =>
                              setDraftNote((prev) => ({ ...prev, [row.id]: e.target.value }))
                            }
                            className="w-full border border-slate-300 rounded px-2 py-1 text-[11px]"
                          />
                          <div className="text-[10px]">
                            <span
                              className={`px-1.5 py-0.5 rounded font-medium ${
                                row.verification_status === 'VERIFIED'
                                  ? 'bg-emerald-100 text-emerald-700'
                                  : row.verification_status === 'REJECTED'
                                    ? 'bg-red-100 text-red-700'
                                    : 'bg-slate-200 text-slate-600'
                              }`}
                            >
                              {row.verification_status}
                            </span>
                          </div>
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
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) =>
                                e.target.files?.[0] && handleUploadEvidence(row, e.target.files[0])
                              }
                              className="text-[11px] w-40"
                            />
                          )}
                        </td>
                        <td className="p-3 text-right space-y-2">
                          <div
                            className={`font-semibold ${
                              rpVal < 0 ? 'text-red-600' : 'text-slate-600'
                            }`}
                          >
                            {formatRupiah(rpVal)}
                          </div>
                          <div className="flex justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleVerifyRca(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-[11px] font-medium"
                            >
                              <Check className="w-3 h-3" /> Verifikasi
                            </button>
                            <button
                              type="button"
                              disabled={isSaving}
                              onClick={() => handleRejectRca(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-red-300 text-red-700 hover:bg-red-50 disabled:opacity-50 text-[11px] font-medium"
                            >
                              <X className="w-3 h-3" /> Tolak
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 3: LEADERBOARD & REKAP R&P */}
        {activeTab === 'leaderboard' && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold">
                  Leaderboard Kinerja &amp; Rekap Pencairan Driver (Tim MD)
                </h2>
                <p className="text-xs text-slate-500">
                  Menampilkan {filteredLeaderboard.length} driver{' '}
                  {rules.policy.zero_floor_enabled
                    ? 'dengan mekanisme Zero-Floor dan eskalasi pembinaan.'
                    : 'tanpa Zero-Floor dengan eskalasi pembinaan.'}
                </p>
              </div>
              <button
                onClick={exportPayrollCsv}
                disabled={filteredLeaderboard.length === 0}
                className="w-full sm:w-auto justify-center flex items-center gap-2 bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-xs font-medium px-4 py-2 rounded-lg"
              >
                <Download className="w-4 h-4" /> Export CSV Siap Bayar (Tgl {rules.policy.payout_day})
              </button>
            </div>

            <div className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center gap-3 text-xs">
              <div className="relative w-full sm:w-auto">
                <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama driver / vendor..."
                  value={searchDriver}
                  onChange={(e) => setSearchDriver(e.target.value)}
                  className="pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg bg-white w-full sm:w-56"
                />
              </div>

              <label className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1.5 text-slate-600">
                Min. Trip:
                <select
                  value={minTrip}
                  onChange={(e) => setMinTrip(Number(e.target.value))}
                  className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  <option value={0}>Semua (0+)</option>
                  <option value={5}>&ge; 5 Trip</option>
                  <option value={10}>&ge; 10 Trip</option>
                  <option value={15}>&ge; 15 Trip</option>
                </select>
              </label>

              <label className="w-full sm:w-auto flex items-center justify-between sm:justify-start gap-1.5 text-slate-600">
                Urutkan:
                <select
                  value={sortBy}
                  onChange={(e) =>
                    setSortBy(e.target.value as 'net_desc' | 'net_asc' | 'otd_adj' | 'fault_desc')
                  }
                  className="border border-slate-300 rounded-lg px-2 py-1.5 bg-white"
                >
                  <option value="net_desc">Reward Tertinggi</option>
                  <option value="net_asc">Saldo Negatif Terbesar</option>
                  <option value="otd_adj">OTD Adjusted (%) Tertinggi</option>
                  <option value="fault_desc">Driver Fault Terbanyak</option>
                </select>
              </label>
            </div>

            {/* Mobile leaderboard cards */}
            <div className="md:hidden divide-y divide-slate-200">
              {filteredLeaderboard.slice(0, 150).map((r, idx) => {
                const net = r.net_slide7;
                const payout = calculateFinalPayout(net, rules.policy);
                const esc = getEscalationStatus(
                  net,
                  r.driver_fault,
                  r.tipe_armada,
                  rules.policy
                );
                return (
                  <div key={`${r.driver_id}_${r.vendor_id}`} className="p-4 space-y-2.5 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="font-bold text-slate-400">#{idx + 1}</span>
                          <span className="font-bold text-slate-800">{r.nama_driver}</span>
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
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-medium border whitespace-nowrap ${esc.color}`}
                      >
                        {esc.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-5 gap-1.5 bg-slate-50 border border-slate-200 rounded-lg p-2 text-center text-[11px]">
                      <div>
                        <span className="text-slate-500 block">Trip</span>
                        <span className="font-semibold text-slate-800">{r.total_trip}</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Raw</span>
                        <span className="font-semibold text-slate-800">{r.otd_raw_pct}%</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Adj.</span>
                        <span className="font-semibold text-blue-700">{r.otd_adjusted_pct}%</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">In-Full</span>
                        <span className="font-semibold text-slate-800">{r.in_full_pct}%</span>
                      </div>
                      <div>
                        <span className="text-slate-500 block">Fault</span>
                        <span className="font-semibold text-red-600">{r.driver_fault}</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-0.5 text-[11px]">
                      <div>
                        <span className="text-slate-500">Saldo Net:</span>{' '}
                        <span
                          className={`font-semibold ${
                            net < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {formatRupiah(net)}
                        </span>
                      </div>
                      <div>
                        <span className="text-slate-500">Pencairan:</span>{' '}
                        <span className="font-bold text-slate-900">{formatRupiah(payout)}</span>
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
                    <th className="p-3 text-center">OTD Raw</th>
                    <th className="p-3 text-center">OTD Adj.</th>
                    <th className="p-3 text-center">In-Full</th>
                    <th className="p-3 text-center">Driver Fault</th>
                    <th className="p-3 text-right">Saldo Net</th>
                    <th className="p-3 text-right">Pencairan Final</th>
                    <th className="p-3">Status Eskalasi</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {filteredLeaderboard.slice(0, 150).map((r, idx) => {
                    const net = r.net_slide7;
                    const payout = calculateFinalPayout(net, rules.policy);
                    const esc = getEscalationStatus(
                      net,
                      r.driver_fault,
                      r.tipe_armada,
                      rules.policy
                    );
                    return (
                      <tr key={`${r.driver_id}_${r.vendor_id}`} className="hover:bg-slate-50">
                        <td className="p-3 font-semibold text-slate-400">{idx + 1}</td>
                        <td className="p-3">
                          <div className="font-semibold text-slate-800">{r.nama_driver}</div>
                          <div className="text-slate-500 flex items-center gap-1.5 mt-0.5">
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
                        <td className="p-3 text-center font-medium">{r.total_trip}</td>
                        <td className="p-3 text-center">{r.otd_raw_pct}%</td>
                        <td className="p-3 text-center font-semibold text-blue-700">
                          {r.otd_adjusted_pct}%
                        </td>
                        <td className="p-3 text-center">{r.in_full_pct}%</td>
                        <td className="p-3 text-center font-semibold text-red-600">
                          {r.driver_fault}
                        </td>
                        <td
                          className={`p-3 text-right font-semibold ${
                            net < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          {formatRupiah(net)}
                        </td>
                        <td className="p-3 text-right font-bold text-slate-900">
                          {formatRupiah(payout)}
                        </td>
                        <td className="p-3">
                          <span
                            className={`px-2 py-1 rounded-full text-[10px] font-medium border whitespace-nowrap ${esc.color}`}
                          >
                            {esc.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* TAB 4: IMPORT EXCEL */}
        {activeTab === 'import' && (
          <ExcelUploader
            rules={rules}
            onSuccess={async () => {
              await loadPeriods();
              setActiveTab('overview');
            }}
          />
        )}

        {/* TAB 5: KELOLA AKUN */}
        {activeTab === 'akun' && <AccountManager />}

        {/* TAB 6: ATURAN & TARIF */}
        {activeTab === 'aturan' && (
          <RulesManager
            rules={rules}
            policyTableReady={policyTableReady}
            selectedPeriode={selectedPeriode}
            onSaved={async () => {
              await reloadRules();
              if (selectedPeriode) await loadDashboardData(selectedPeriode);
            }}
          />
        )}
      </main>

      <BroadcastModal open={broadcastOpen} onClose={() => setBroadcastOpen(false)} />
    </div>
  );
}
