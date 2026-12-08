'use client';

import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Sliders,
  Trash2,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthGate';
import {
  buildTariffDisplayRows,
  DEFAULT_POLICY_SETTINGS,
  DEFAULT_TARIFF_TIERS,
  formatTierRange,
  type DynamicRules,
  type PolicySettings,
  type RcaOption,
} from '@/lib/calculation';

interface Props {
  rules: DynamicRules;
  policyTableReady: boolean;
  selectedPeriode: string;
  onSaved: () => Promise<void>;
}

interface EditableTierRow {
  localKey: string;
  min_hari: string;
  max_hari: string;
  slide12: string;
  slide7: string;
  slide12Id?: number;
  slide7Id?: number;
}

function toEditableTiers(rules: DynamicRules): EditableTierRow[] {
  return buildTariffDisplayRows(rules.tariffs).map((row, idx) => ({
    localKey: `${row.key}_${idx}`,
    min_hari: String(row.min_hari),
    max_hari: row.max_hari === null ? '' : String(row.max_hari),
    slide12: String(row.slide12),
    slide7: String(row.slide7),
    slide12Id: row.slide12Id,
    slide7Id: row.slide7Id,
  }));
}

function slugifyRcaCode(label: string): string {
  return label
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

export default function RulesManager({
  rules,
  policyTableReady,
  selectedPeriode,
  onSaved,
}: Props) {
  const { profile } = useAuth();

  // 1. Tarif state
  const [tiers, setTiers] = useState<EditableTierRow[]>(() => toEditableTiers(rules));
  const [savingTariff, setSavingTariff] = useState(false);
  const [recalculating, setRecalculating] = useState(false);
  const [tariffMsg, setTariffMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 2. Policy state
  const [policy, setPolicy] = useState<PolicySettings>(rules.policy);
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyMsg, setPolicyMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // 3. RCA Master state
  const [rcaDrafts, setRcaDrafts] = useState<Record<string, RcaOption>>({});
  const [savingRcaCode, setSavingRcaCode] = useState<string | null>(null);
  const [deletingRcaCode, setDeletingRcaCode] = useState<string | null>(null);
  const [rcaMsg, setRcaMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Form tambah RCA baru
  const [newRcaLabel, setNewRcaLabel] = useState('');
  const [newRcaCode, setNewRcaCode] = useState('');
  const [newRcaCodeManual, setNewRcaCodeManual] = useState(false);
  const [newRcaFault, setNewRcaFault] = useState(false);
  const [newRcaKet, setNewRcaKet] = useState('');
  const [addingRca, setAddingRca] = useState(false);

  useEffect(() => {
    setTiers(toEditableTiers(rules));
    setPolicy(rules.policy);
    const map: Record<string, RcaOption> = {};
    for (const opt of rules.rcaOptions) {
      map[opt.code] = { ...opt };
    }
    setRcaDrafts(map);
  }, [rules]);

  function addTierRow() {
    const last = tiers[tiers.length - 1];
    const nextMin = last ? Number(last.max_hari || last.min_hari) || 0 : 0;
    setTiers((prev) => [
      ...prev,
      {
        localKey: `new_${Date.now()}_${prev.length}`,
        min_hari: String(nextMin),
        max_hari: '',
        slide12: '100000',
        slide7: '150000',
      },
    ]);
  }

  function removeTierRow(localKey: string) {
    setTiers((prev) => prev.filter((t) => t.localKey !== localKey));
  }

  function resetDefaultTiers() {
    const defaults = buildTariffDisplayRows(DEFAULT_TARIFF_TIERS);
    setTiers(
      defaults.map((d, idx) => ({
        localKey: `def_${idx}_${Date.now()}`,
        min_hari: String(d.min_hari),
        max_hari: d.max_hari === null ? '' : String(d.max_hari),
        slide12: String(d.slide12),
        slide7: String(d.slide7),
        // Pertahankan ID lama sesuai urutan jika tersedia agar tidak membuat duplikat
        slide12Id: tiers[idx]?.slide12Id,
        slide7Id: tiers[idx]?.slide7Id,
      }))
    );
    setTariffMsg(null);
  }

  async function handleSaveTariffs() {
    setTariffMsg(null);
    if (tiers.length === 0) {
      setTariffMsg({ type: 'err', text: 'Minimal harus ada 1 rentang tarif.' });
      return;
    }

    const parsed = tiers.map((row) => ({
      ...row,
      minNum: Number(row.min_hari),
      maxNum: row.max_hari.trim() === '' ? null : Number(row.max_hari),
      nom12: Number(row.slide12),
      nom7: Number(row.slide7),
    }));

    for (const r of parsed) {
      if (Number.isNaN(r.minNum) || r.minNum < 0) {
        setTariffMsg({ type: 'err', text: 'Nilai Min. Hari tidak valid (minimal 0).' });
        return;
      }
      if (r.maxNum !== null && (Number.isNaN(r.maxNum) || r.maxNum <= r.minNum)) {
        setTariffMsg({
          type: 'err',
          text: `Max. Hari harus lebih besar dari Min. Hari (${r.minNum}).`,
        });
        return;
      }
      if (
        Number.isNaN(r.nom12) ||
        r.nom12 < 0 ||
        Number.isNaN(r.nom7) ||
        r.nom7 < 0
      ) {
        setTariffMsg({ type: 'err', text: 'Nominal tarif tidak boleh negatif.' });
        return;
      }
    }

    const sorted = parsed.slice().sort((a, b) => a.minNum - b.minNum);
    for (let i = 1; i < sorted.length; i++) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (prev.maxNum === null || curr.minNum < prev.maxNum) {
        setTariffMsg({
          type: 'err',
          text: `Rentang hari tumpang tindih antara [${prev.minNum} - ${
            prev.maxNum ?? '∞'
          }] dan [${curr.minNum} - ${curr.maxNum ?? '∞'}].`,
        });
        return;
      }
    }

    setSavingTariff(true);
    try {
      const keptIds = new Set<number>();

      for (const r of sorted) {
        const payload12 = {
          skema: 'SLIDE_12',
          min_hari: r.minNum,
          max_hari: r.maxNum,
          nominal: Math.round(r.nom12),
        };
        if (r.slide12Id) {
          keptIds.add(r.slide12Id);
          const { error } = await supabase
            .from('otif_tariff_configs')
            .update(payload12)
            .eq('id', r.slide12Id);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await supabase
            .from('otif_tariff_configs')
            .insert(payload12);
          if (error) throw new Error(error.message);
        }

        const payload7 = {
          skema: 'SLIDE_7',
          min_hari: r.minNum,
          max_hari: r.maxNum,
          nominal: Math.round(r.nom7),
        };
        if (r.slide7Id) {
          keptIds.add(r.slide7Id);
          const { error } = await supabase
            .from('otif_tariff_configs')
            .update(payload7)
            .eq('id', r.slide7Id);
          if (error) throw new Error(error.message);
        } else {
          const { error } = await supabase
            .from('otif_tariff_configs')
            .insert(payload7);
          if (error) throw new Error(error.message);
        }
      }

      const oldIds = rules.tariffs
        .map((t) => t.id)
        .filter((id): id is number => typeof id === 'number');
      const toDelete = oldIds.filter((id) => !keptIds.has(id));
      if (toDelete.length > 0) {
        const { error } = await supabase
          .from('otif_tariff_configs')
          .delete()
          .in('id', toDelete);
        if (error) throw new Error(error.message);
      }

      await onSaved();
      setTariffMsg({
        type: 'ok',
        text: 'Tabel tarif berhasil disimpan. Klik "Hitung Ulang R&P" di bawah jika ingin memperbarui data shipment yang sudah ada.',
      });
    } catch (err) {
      setTariffMsg({
        type: 'err',
        text: `Gagal menyimpan tarif: ${(err as Error).message}`,
      });
    } finally {
      setSavingTariff(false);
    }
  }

  async function handleRecalculate(scopePeriode: string | null) {
    const label = scopePeriode
      ? `periode ${scopePeriode.replace('_', ' s/d ')}`
      : 'SEMUA periode';
    if (
      !window.confirm(
        `Hitung ulang nominal Reward & Punishment untuk ${label} berdasarkan tabel tarif dan master RCA aktif?`
      )
    ) {
      return;
    }

    setTariffMsg(null);
    setRecalculating(true);
    const { data, error } = await supabase.rpc('otif_recalculate_rp', {
      p_periode: scopePeriode,
    });
    setRecalculating(false);

    if (error) {
      setTariffMsg({
        type: 'err',
        text: `Gagal menghitung ulang: ${error.message}`,
      });
      return;
    }

    await onSaved();
    setTariffMsg({
      type: 'ok',
      text: `Berhasil menghitung ulang ${(data ?? 0).toLocaleString('id-ID')} shipment pada ${label}.`,
    });
  }

  async function handleSavePolicy(e: React.FormEvent) {
    e.preventDefault();
    setPolicyMsg(null);

    if (!policy.skema_slide12_label.trim() || !policy.skema_slide7_label.trim()) {
      setPolicyMsg({ type: 'err', text: 'Nama kedua skema tarif wajib diisi.' });
      return;
    }
    if (
      policy.cutoff_start_day < 1 ||
      policy.cutoff_start_day > 28 ||
      policy.cutoff_end_day < 1 ||
      policy.cutoff_end_day > 28
    ) {
      setPolicyMsg({ type: 'err', text: 'Tanggal cutoff harus antara 1 sampai 28.' });
      return;
    }
    if (policy.payout_day < 1 || policy.payout_day > 31) {
      setPolicyMsg({ type: 'err', text: 'Tanggal pencairan harus antara 1 sampai 31.' });
      return;
    }
    if (
      !(
        policy.sp2_saldo_lte <= policy.sp1_saldo_lte &&
        policy.sp1_saldo_lte <= policy.coaching_saldo_lt
      )
    ) {
      setPolicyMsg({
        type: 'err',
        text: 'Urutan ambang saldo tidak valid: SP2 harus <= SP1 <= Coaching (mis. -200.000 <= -100.000 <= 0).',
      });
      return;
    }
    if (
      policy.coaching_fault_gte < 1 ||
      !(
        policy.coaching_fault_gte <= policy.sp1_fault_gte &&
        policy.sp1_fault_gte <= policy.sp2_fault_gte
      )
    ) {
      setPolicyMsg({
        type: 'err',
        text: 'Urutan ambang Driver Fault tidak valid: Coaching <= SP1 <= SP2 (minimal 1).',
      });
      return;
    }

    setSavingPolicy(true);
    const { error } = await supabase.from('otif_policy_settings').upsert(
      {
        id: 1,
        skema_slide12_label: policy.skema_slide12_label.trim(),
        skema_slide7_label: policy.skema_slide7_label.trim(),
        cutoff_start_day: Number(policy.cutoff_start_day),
        cutoff_end_day: Number(policy.cutoff_end_day),
        payout_day: Number(policy.payout_day),
        zero_floor_enabled: Boolean(policy.zero_floor_enabled),
        coaching_saldo_lt: Math.round(Number(policy.coaching_saldo_lt)),
        coaching_fault_gte: Math.round(Number(policy.coaching_fault_gte)),
        sp1_saldo_lte: Math.round(Number(policy.sp1_saldo_lte)),
        sp1_fault_gte: Math.round(Number(policy.sp1_fault_gte)),
        sp2_saldo_lte: Math.round(Number(policy.sp2_saldo_lte)),
        sp2_fault_gte: Math.round(Number(policy.sp2_fault_gte)),
        policy_note: policy.policy_note?.trim() || null,
        updated_at: new Date().toISOString(),
        updated_by: profile.id,
      },
      { onConflict: 'id' }
    );
    setSavingPolicy(false);

    if (error) {
      setPolicyMsg({
        type: 'err',
        text: `Gagal menyimpan ketentuan: ${error.message}`,
      });
      return;
    }

    await onSaved();
    setPolicyMsg({
      type: 'ok',
      text: 'Ketentuan berlaku berhasil disimpan dan langsung aktif untuk Admin & Driver.',
    });
  }

  async function handleSaveRcaRow(code: string) {
    const draft = rcaDrafts[code];
    if (!draft) return;
    setRcaMsg(null);
    if (!draft.label.trim()) {
      setRcaMsg({ type: 'err', text: 'Nama kategori RCA tidak boleh kosong.' });
      return;
    }

    setSavingRcaCode(code);
    const { error } = await supabase
      .from('otif_rca_master')
      .update({
        nama_rca: draft.label.trim().toUpperCase(),
        kategori: draft.fault ? 'DRIVER' : 'BUKAN_DRIVER',
        is_punishment: draft.fault,
        keterangan: draft.keterangan.trim() || null,
      })
      .eq('kode_rca', code);
    setSavingRcaCode(null);

    if (error) {
      setRcaMsg({
        type: 'err',
        text: `Gagal menyimpan RCA ${code}: ${error.message}`,
      });
      return;
    }

    await onSaved();
    setRcaMsg({
      type: 'ok',
      text: `RCA "${draft.label.trim().toUpperCase()}" diperbarui. Jika status sanksinya berubah, klik "Hitung Ulang R&P" agar nominal shipment ikut menyesuaikan.`,
    });
  }

  async function handleDeleteRcaRow(code: string, label: string) {
    if (!window.confirm(`Hapus kategori RCA "${label}" (${code})?`)) return;
    setRcaMsg(null);
    setDeletingRcaCode(code);
    const { error } = await supabase
      .from('otif_rca_master')
      .delete()
      .eq('kode_rca', code);
    setDeletingRcaCode(null);

    if (error) {
      const isFk =
        error.code === '23503' ||
        error.message.toLowerCase().includes('foreign key');
      setRcaMsg({
        type: 'err',
        text: isFk
          ? 'Kategori RCA ini sedang dipakai oleh data shipment sehingga tidak dapat dihapus.'
          : `Gagal menghapus RCA: ${error.message}`,
      });
      return;
    }

    await onSaved();
    setRcaMsg({ type: 'ok', text: `Kategori RCA "${label}" berhasil dihapus.` });
  }

  async function handleAddRca(e: React.FormEvent) {
    e.preventDefault();
    setRcaMsg(null);
    const label = newRcaLabel.trim().toUpperCase();
    const code = (newRcaCodeManual ? newRcaCode : slugifyRcaCode(label))
      .trim()
      .toUpperCase();

    if (!label) {
      setRcaMsg({ type: 'err', text: 'Nama kategori RCA wajib diisi.' });
      return;
    }
    if (!/^[A-Z0-9_]{2,40}$/.test(code)) {
      setRcaMsg({
        type: 'err',
        text: 'Kode RCA harus 2-40 karakter huruf kapital, angka, atau underscore (_).',
      });
      return;
    }

    setAddingRca(true);
    const { error } = await supabase.from('otif_rca_master').insert({
      kode_rca: code,
      nama_rca: label,
      kategori: newRcaFault ? 'DRIVER' : 'BUKAN_DRIVER',
      is_punishment: newRcaFault,
      keterangan: newRcaKet.trim() || null,
    });
    setAddingRca(false);

    if (error) {
      setRcaMsg({
        type: 'err',
        text: `Gagal menambah RCA: ${error.message}`,
      });
      return;
    }

    setNewRcaLabel('');
    setNewRcaCode('');
    setNewRcaCodeManual(false);
    setNewRcaFault(false);
    setNewRcaKet('');
    await onSaved();
    setRcaMsg({ type: 'ok', text: `Kategori RCA "${label}" berhasil ditambahkan.` });
  }

  return (
    <div className="space-y-6">
      {!policyTableReady && (
        <div className="flex items-start gap-3 bg-amber-50 border border-amber-300 text-amber-900 rounded-xl p-4 text-xs">
          <AlertTriangle className="w-5 h-5 shrink-0 text-amber-600 mt-0.5" />
          <div>
            <p className="font-semibold text-sm">
              Migrasi Database Aturan &amp; Tarif Belum Dijalankan
            </p>
            <p className="mt-1">
              Jalankan file <code>supabase/003_editable_rules.sql</code> di Supabase SQL
              Editor agar perubahan tarif, ketentuan berlaku, master RCA, dan fitur
              Hitung Ulang R&amp;P dapat disimpan ke database.
            </p>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* SECTION 1: EDITOR TABEL TARIF */}
        <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-800">
                Editor Tarif Reward &amp; Punishment per Shipment
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Nominal berlaku untuk setiap trip ONTIME (+) atau Driver Fault (-). Kosongkan
                Max. Hari untuk rentang terbuka (&gt; sekian hari).
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={resetDefaultTiers}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Default
              </button>
              <button
                type="button"
                onClick={addTierRow}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-700 hover:bg-slate-50 font-medium"
              >
                <Plus className="w-3.5 h-3.5" /> Tambah Rentang
              </button>
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="w-full text-xs text-left">
              <thead className="bg-slate-100 text-slate-600 uppercase">
                <tr>
                  <th className="p-2.5">Min. Hari</th>
                  <th className="p-2.5">Max. Hari</th>
                  <th className="p-2.5">Label Rentang</th>
                  <th className="p-2.5 text-right">{policy.skema_slide12_label} (Rp)</th>
                  <th className="p-2.5 text-right">{policy.skema_slide7_label} (Rp)</th>
                  <th className="p-2.5 text-center">Hapus</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {tiers.map((row, idx) => {
                  const minN = Number(row.min_hari);
                  const maxN = row.max_hari.trim() === '' ? null : Number(row.max_hari);
                  const preview =
                    !Number.isNaN(minN) && (maxN === null || !Number.isNaN(maxN))
                      ? formatTierRange(minN, maxN)
                      : '-';
                  return (
                    <tr key={row.localKey} className="hover:bg-slate-50">
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          value={row.min_hari}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, min_hari: val } : t))
                            );
                          }}
                          className="w-16 px-2 py-1 border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="number"
                          step="0.5"
                          min={0}
                          placeholder="∞"
                          value={row.max_hari}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, max_hari: val } : t))
                            );
                          }}
                          className="w-16 px-2 py-1 border border-slate-300 rounded text-xs"
                        />
                      </td>
                      <td className="p-2 text-[11px] text-slate-500 whitespace-nowrap">
                        {preview}
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          step="1000"
                          min={0}
                          value={row.slide12}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, slide12: val } : t))
                            );
                          }}
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-xs text-right font-semibold text-emerald-700"
                        />
                      </td>
                      <td className="p-2 text-right">
                        <input
                          type="number"
                          step="1000"
                          min={0}
                          value={row.slide7}
                          onChange={(e) => {
                            const val = e.target.value;
                            setTiers((prev) =>
                              prev.map((t, i) => (i === idx ? { ...t, slide7: val } : t))
                            );
                          }}
                          className="w-24 px-2 py-1 border border-slate-300 rounded text-xs text-right text-slate-700"
                        />
                      </td>
                      <td className="p-2 text-center">
                        <button
                          type="button"
                          onClick={() => removeTierRow(row.localKey)}
                          disabled={tiers.length <= 1}
                          title="Hapus rentang"
                          className="p-1 text-slate-400 hover:text-red-600 disabled:opacity-30"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {tariffMsg && (
            <div
              className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
                tariffMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {tariffMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{tariffMsg.text}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={savingTariff}
              onClick={handleSaveTariffs}
              className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-xs font-semibold px-4 py-2 rounded-lg"
            >
              {savingTariff ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Simpan Tarif
            </button>
          </div>

          <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5">
            <div>
              <p className="text-xs font-semibold text-slate-800">
                Hitung Ulang Shipment Tersimpan
              </p>
              <p className="text-[11px] text-slate-500">
                Perubahan tarif/sanksi otomatis berlaku untuk impor &amp; verifikasi baru.
                Gunakan tombol ini untuk memperbarui nominal shipment yang sudah tersimpan di
                database.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={recalculating || !selectedPeriode}
                onClick={() => handleRecalculate(selectedPeriode)}
                className="inline-flex items-center gap-1.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white text-xs font-medium px-3 py-1.5 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
                Hitung Ulang Periode Aktif
              </button>
              <button
                type="button"
                disabled={recalculating}
                onClick={() => handleRecalculate(null)}
                className="inline-flex items-center gap-1.5 border border-slate-300 bg-white hover:bg-slate-100 disabled:opacity-50 text-slate-700 text-xs font-medium px-3 py-1.5 rounded-lg"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${recalculating ? 'animate-spin' : ''}`} />
                Hitung Ulang Semua Periode
              </button>
            </div>
          </div>
        </div>

        {/* SECTION 2: EDITOR KETENTUAN BERLAKU */}
        <form
          onSubmit={handleSavePolicy}
          className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
                <Sliders className="w-4 h-4 text-red-600" />
                Ketentuan Berlaku (Cutoff, Zero-Floor &amp; Eskalasi)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Perubahan langsung tercermin di halaman Admin &amp; Portal Driver secara
                real-time.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setPolicy(DEFAULT_POLICY_SETTINGS);
                setPolicyMsg(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg text-slate-600 hover:bg-slate-50"
            >
              <RotateCcw className="w-3.5 h-3.5" /> Default
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Label Skema Utama (Slide 12)
              </label>
              <input
                type="text"
                value={policy.skema_slide12_label}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, skema_slide12_label: e.target.value }))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Label Skema Simulasi (Slide 7)
              </label>
              <input
                type="text"
                value={policy.skema_slide7_label}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, skema_slide7_label: e.target.value }))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Tgl Mulai Cutoff
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={policy.cutoff_start_day}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, cutoff_start_day: Number(e.target.value) }))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Tgl Akhir Cutoff
              </label>
              <input
                type="number"
                min={1}
                max={28}
                value={policy.cutoff_end_day}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, cutoff_end_day: Number(e.target.value) }))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-600 mb-1">
                Tgl Pencairan
              </label>
              <input
                type="number"
                min={1}
                max={31}
                value={policy.payout_day}
                onChange={(e) =>
                  setPolicy((p) => ({ ...p, payout_day: Number(e.target.value) }))
                }
                className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <label className="flex items-start gap-2.5 bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={policy.zero_floor_enabled}
              onChange={(e) =>
                setPolicy((p) => ({ ...p, zero_floor_enabled: e.target.checked }))
              }
              className="mt-0.5 rounded border-slate-300 text-red-600"
            />
            <div>
              <span className="font-semibold text-slate-800">
                Aktifkan Mekanisme Zero-Floor — max(0, Saldo Net)
              </span>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Jika aktif, saldo net minus dianggap Rp 0 saat pencairan sehingga tidak
                memotong upah pokok driver.
              </p>
            </div>
          </label>

          <div className="border border-slate-200 rounded-lg p-3.5 space-y-3 text-xs">
            <p className="font-semibold text-slate-800">Ambang Batas Eskalasi Sanksi</p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Coaching: Saldo &lt; (Rp)
                </label>
                <input
                  type="number"
                  step="5000"
                  value={policy.coaching_saldo_lt}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, coaching_saldo_lt: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  Coaching: Driver Fault &ge; (kali)
                </label>
                <input
                  type="number"
                  min={1}
                  value={policy.coaching_fault_gte}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, coaching_fault_gte: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  SP1 / Teguran Vendor: Saldo &le; (Rp)
                </label>
                <input
                  type="number"
                  step="5000"
                  value={policy.sp1_saldo_lte}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, sp1_saldo_lte: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  SP1 / Teguran Vendor: Driver Fault &ge; (kali)
                </label>
                <input
                  type="number"
                  min={1}
                  value={policy.sp1_fault_gte}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, sp1_fault_gte: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  SP2 / Eskalasi SLA: Saldo &le; (Rp)
                </label>
                <input
                  type="number"
                  step="5000"
                  value={policy.sp2_saldo_lte}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, sp2_saldo_lte: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-[11px] text-slate-600 mb-1">
                  SP2 / Eskalasi SLA: Driver Fault &ge; (kali)
                </label>
                <input
                  type="number"
                  min={1}
                  value={policy.sp2_fault_gte}
                  onChange={(e) =>
                    setPolicy((p) => ({ ...p, sp2_fault_gte: Number(e.target.value) }))
                  }
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          <div className="text-xs">
            <label className="block font-semibold text-slate-600 mb-1">
              Catatan Ketentuan / Nomor SK (Opsional — tampil untuk Driver)
            </label>
            <textarea
              rows={2}
              value={policy.policy_note || ''}
              onChange={(e) => setPolicy((p) => ({ ...p, policy_note: e.target.value }))}
              placeholder="mis. Berlaku mulai cutoff 16 Nov 2026 sesuai Memo Internal CT No. ..."
              className="w-full px-3 py-1.5 border border-slate-300 rounded-lg"
            />
          </div>

          {policyMsg && (
            <div
              className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
                policyMsg.type === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {policyMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <span>{policyMsg.text}</span>
            </div>
          )}

          <button
            type="submit"
            disabled={savingPolicy}
            className="inline-flex items-center gap-1.5 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-xs font-semibold px-4 py-2 rounded-lg"
          >
            {savingPolicy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Save className="w-3.5 h-3.5" />
            )}
            Simpan Ketentuan
          </button>
        </form>
      </div>

      {/* SECTION 3: EDITOR MASTER KATEGORI RCA */}
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-800 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 text-red-600" />
              Editor Master Kategori RCA ({rules.rcaOptions.length} Kategori)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tentukan kategori mana yang dikenakan sanksi pengurangan nilai (Driver Fault)
              atau bebas sanksi. Jika mengubah status sanksi pada RCA lama, jalankan{' '}
              <strong>Hitung Ulang R&amp;P</strong> di atas agar saldo shipment ikut berubah.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleAddRca}
          className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 grid grid-cols-1 md:grid-cols-12 gap-2.5 items-end text-xs"
        >
          <div className="md:col-span-3">
            <label className="block font-semibold text-slate-600 mb-1">
              Nama Kategori RCA Baru
            </label>
            <input
              type="text"
              value={newRcaLabel}
              onChange={(e) => {
                const v = e.target.value;
                setNewRcaLabel(v);
                if (!newRcaCodeManual) setNewRcaCode(slugifyRcaCode(v));
              }}
              placeholder="mis. MUATAN OVERLOAD"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Kode Unik</label>
            <input
              type="text"
              value={newRcaCode}
              onChange={(e) => {
                setNewRcaCodeManual(true);
                setNewRcaCode(e.target.value.toUpperCase());
              }}
              placeholder="MUATAN_OVERLOAD"
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
            />
          </div>
          <div className="md:col-span-2">
            <label className="block font-semibold text-slate-600 mb-1">Status Sanksi</label>
            <select
              value={newRcaFault ? 'YES' : 'NO'}
              onChange={(e) => setNewRcaFault(e.target.value === 'YES')}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            >
              <option value="NO">TIDAK (Bebas)</option>
              <option value="YES">YA (Sanksi Driver)</option>
            </select>
          </div>
          <div className="md:col-span-3">
            <label className="block font-semibold text-slate-600 mb-1">Keterangan</label>
            <input
              type="text"
              value={newRcaKet}
              onChange={(e) => setNewRcaKet(e.target.value)}
              placeholder="Penjelasan singkat penyebab..."
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
            />
          </div>
          <div className="md:col-span-2">
            <button
              type="submit"
              disabled={addingRca}
              className="w-full inline-flex items-center justify-center gap-1.5 bg-slate-800 hover:bg-slate-900 disabled:bg-slate-300 text-white font-semibold py-1.5 px-3 rounded-lg"
            >
              {addingRca ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Plus className="w-3.5 h-3.5" />
              )}
              Tambah RCA
            </button>
          </div>
        </form>

        {rcaMsg && (
          <div
            className={`flex items-start gap-2 text-xs rounded-lg p-3 border ${
              rcaMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {rcaMsg.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{rcaMsg.text}</span>
          </div>
        )}

        <div className="overflow-x-auto border border-slate-200 rounded-lg">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600 uppercase">
              <tr>
                <th className="p-2.5">Kode</th>
                <th className="p-2.5">Nama Kategori RCA</th>
                <th className="p-2.5">Sanksi Driver</th>
                <th className="p-2.5">Keterangan</th>
                <th className="p-2.5 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {rules.rcaOptions.map((opt) => {
                const draft = rcaDrafts[opt.code] || opt;
                const isSaving = savingRcaCode === opt.code;
                const isDeleting = deletingRcaCode === opt.code;
                return (
                  <tr key={opt.code} className="hover:bg-slate-50">
                    <td className="p-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {opt.code}
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={draft.label}
                        onChange={(e) =>
                          setRcaDrafts((prev) => ({
                            ...prev,
                            [opt.code]: { ...draft, label: e.target.value },
                          }))
                        }
                        className="w-full min-w-[160px] px-2 py-1 border border-slate-300 rounded text-xs font-semibold"
                      />
                    </td>
                    <td className="p-2">
                      <select
                        value={draft.fault ? 'YES' : 'NO'}
                        onChange={(e) =>
                          setRcaDrafts((prev) => ({
                            ...prev,
                            [opt.code]: { ...draft, fault: e.target.value === 'YES' },
                          }))
                        }
                        className={`px-2 py-1 border rounded text-xs font-semibold ${
                          draft.fault
                            ? 'bg-red-50 border-red-300 text-red-700'
                            : 'bg-slate-50 border-slate-300 text-slate-700'
                        }`}
                      >
                        <option value="NO">TIDAK (Bebas)</option>
                        <option value="YES">YA (Sanksi Driver)</option>
                      </select>
                    </td>
                    <td className="p-2">
                      <input
                        type="text"
                        value={draft.keterangan}
                        onChange={(e) =>
                          setRcaDrafts((prev) => ({
                            ...prev,
                            [opt.code]: { ...draft, keterangan: e.target.value },
                          }))
                        }
                        className="w-full min-w-[220px] px-2 py-1 border border-slate-300 rounded text-xs"
                      />
                    </td>
                    <td className="p-2 text-right whitespace-nowrap">
                      <div className="inline-flex gap-1.5">
                        <button
                          type="button"
                          disabled={isSaving}
                          onClick={() => handleSaveRcaRow(opt.code)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-300 text-white text-[11px] font-medium"
                        >
                          {isSaving ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Save className="w-3 h-3" />
                          )}
                          Simpan
                        </button>
                        <button
                          type="button"
                          disabled={isDeleting}
                          onClick={() => handleDeleteRcaRow(opt.code, opt.label)}
                          title="Hapus kategori"
                          className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-50"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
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
    </div>
  );
}

