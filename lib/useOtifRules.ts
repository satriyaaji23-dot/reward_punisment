'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import {
  DEFAULT_POLICY_SETTINGS,
  DEFAULT_TARIFF_TIERS,
  RCA_OPTIONS,
  type DynamicRules,
  type PolicySettings,
  type RcaOption,
  type TariffTier,
} from '@/lib/calculation';

export function useOtifRules() {
  const [rules, setRules] = useState<DynamicRules>({
    tariffs: DEFAULT_TARIFF_TIERS,
    rcaOptions: RCA_OPTIONS,
    policy: DEFAULT_POLICY_SETTINGS,
  });
  const [loading, setLoading] = useState(true);
  const [policyTableReady, setPolicyTableReady] = useState(true);
  const rtTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const reloadRules = useCallback(async () => {
    if (!isSupabaseConfigured) {
      setLoading(false);
      return;
    }

    const [tariffRes, rcaRes, policyRes] = await Promise.all([
      supabase
        .from('otif_tariff_configs')
        .select('id, skema, min_hari, max_hari, nominal')
        .order('min_hari', { ascending: true }),
      supabase
        .from('otif_rca_master')
        .select('kode_rca, nama_rca, kategori, is_punishment, keterangan')
        .order('is_punishment', { ascending: false })
        .order('nama_rca', { ascending: true }),
      supabase
        .from('otif_policy_settings')
        .select('*')
        .eq('id', 1)
        .maybeSingle(),
    ]);

    const tariffs: TariffTier[] =
      !tariffRes.error && tariffRes.data && tariffRes.data.length > 0
        ? tariffRes.data.map((t) => ({
            id: t.id,
            skema: t.skema as 'SLIDE_12' | 'SLIDE_7',
            min_hari: Number(t.min_hari),
            max_hari: t.max_hari === null ? null : Number(t.max_hari),
            nominal: Number(t.nominal),
          }))
        : DEFAULT_TARIFF_TIERS;

    const rcaOptions: RcaOption[] =
      !rcaRes.error && rcaRes.data && rcaRes.data.length > 0
        ? rcaRes.data.map((r) => ({
            code: r.kode_rca,
            label: r.nama_rca,
            fault: Boolean(r.is_punishment),
            keterangan: r.keterangan || '',
          }))
        : RCA_OPTIONS;

    let policy: PolicySettings = DEFAULT_POLICY_SETTINGS;
    if (policyRes.error) {
      setPolicyTableReady(false);
    } else {
      setPolicyTableReady(true);
      if (policyRes.data) {
        const p = policyRes.data as PolicySettings;
        policy = {
          id: 1,
          skema_slide12_label: p.skema_slide12_label || DEFAULT_POLICY_SETTINGS.skema_slide12_label,
          skema_slide7_label: p.skema_slide7_label || DEFAULT_POLICY_SETTINGS.skema_slide7_label,
          cutoff_start_day: Number(p.cutoff_start_day),
          cutoff_end_day: Number(p.cutoff_end_day),
          payout_day: Number(p.payout_day),
          zero_floor_enabled: Boolean(p.zero_floor_enabled),
          coaching_saldo_lt: Number(p.coaching_saldo_lt),
          coaching_fault_gte: Number(p.coaching_fault_gte),
          sp1_saldo_lte: Number(p.sp1_saldo_lte),
          sp1_fault_gte: Number(p.sp1_fault_gte),
          sp2_saldo_lte: Number(p.sp2_saldo_lte),
          sp2_fault_gte: Number(p.sp2_fault_gte),
          policy_note: p.policy_note ?? null,
          updated_at: p.updated_at,
        };
      }
    }

    setRules({ tariffs, rcaOptions, policy });
    setLoading(false);
  }, []);

  useEffect(() => {
    reloadRules();
  }, [reloadRules]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;

    const scheduleReload = () => {
      if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
      rtTimerRef.current = setTimeout(() => {
        reloadRules();
      }, 300);
    };

    const channel = supabase
      .channel('otif_rules_live')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'otif_tariff_configs' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'otif_rca_master' },
        scheduleReload
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'otif_policy_settings' },
        scheduleReload
      )
      .subscribe();

    return () => {
      if (rtTimerRef.current) clearTimeout(rtTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [reloadRules]);

  return { rules, loading, policyTableReady, reloadRules };
}

