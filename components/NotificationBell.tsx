'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  CheckCheck,
  CheckCircle2,
  Info,
  Megaphone,
  Send,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthGate';

export type NotificationKind =
  | 'INFO'
  | 'ANNOUNCEMENT'
  | 'SUBMISSION'
  | 'VERIFIED'
  | 'REJECTED';

export interface NotificationRow {
  id: string;
  user_id: string;
  kind: NotificationKind;
  title: string;
  body: string | null;
  shipment_id: string | null;
  is_read: boolean;
  created_at: string;
}

interface Props {
  onNavigateShipment?: (shipmentId: string) => void;
}

const KIND_STYLE: Record<
  NotificationKind,
  { badge: string; label: string; Icon: typeof Info }
> = {
  INFO: {
    badge: 'bg-slate-100 text-slate-700',
    label: 'Info',
    Icon: Info,
  },
  ANNOUNCEMENT: {
    badge: 'bg-indigo-100 text-indigo-700',
    label: 'Pengumuman',
    Icon: Megaphone,
  },
  SUBMISSION: {
    badge: 'bg-amber-100 text-amber-800',
    label: 'Ajuan RCA',
    Icon: Send,
  },
  VERIFIED: {
    badge: 'bg-emerald-100 text-emerald-700',
    label: 'Diverifikasi',
    Icon: CheckCircle2,
  },
  REJECTED: {
    badge: 'bg-red-100 text-red-700',
    label: 'Ditolak',
    Icon: XCircle,
  },
};

function formatTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function NotificationBell({ onNavigateShipment }: Props) {
  const { profile } = useAuth();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<NotificationRow | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const loadNotifications = useCallback(async () => {
    const { data } = await supabase
      .from('otif_notifications')
      .select('id, user_id, kind, title, body, shipment_id, is_read, created_at')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false })
      .limit(30);
    setItems((data as NotificationRow[]) || []);
  }, [profile.id]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications]);

  // Close popover on outside click or Escape key
  useEffect(() => {
    if (!open) return;
    function handleMouseDown(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') setOpen(false);
    }
    document.addEventListener('mousedown', handleMouseDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleMouseDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  // Realtime subscription
  useEffect(() => {
    const channel = supabase
      .channel(`otif_notifications_${profile.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'otif_notifications',
          filter: `user_id=eq.${profile.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as NotificationRow;
            setItems((prev) => {
              const filtered = prev.filter((n) => n.id !== incoming.id);
              return [incoming, ...filtered].slice(0, 30);
            });
            setToast(incoming);
            if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
            toastTimerRef.current = setTimeout(() => {
              setToast(null);
            }, 5000);
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as NotificationRow;
            setItems((prev) => prev.map((n) => (n.id === updated.id ? updated : n)));
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setItems((prev) => prev.filter((n) => n.id !== oldRow.id));
            }
          }
        }
      )
      .subscribe();

    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [profile.id]);

  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);

  async function markAllRead() {
    if (unreadCount === 0) return;
    setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
    await supabase
      .from('otif_notifications')
      .update({ is_read: true })
      .eq('user_id', profile.id)
      .eq('is_read', false);
  }

  async function handleClickItem(n: NotificationRow) {
    if (!n.is_read) {
      setItems((prev) =>
        prev.map((item) => (item.id === n.id ? { ...item, is_read: true } : item))
      );
      await supabase
        .from('otif_notifications')
        .update({ is_read: true })
        .eq('id', n.id);
    }
    if (n.shipment_id && onNavigateShipment) {
      setOpen(false);
      onNavigateShipment(n.shipment_id);
    }
  }

  async function handleDeleteItem(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    setItems((prev) => prev.filter((n) => n.id !== id));
    await supabase.from('otif_notifications').delete().eq('id', id);
  }

  return (
    <>
      <div className="relative" ref={containerRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label="Notifikasi"
          className="relative flex items-center justify-center min-h-[38px] min-w-[38px] p-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 transition"
        >
          <Bell className="w-4 h-4" />
          {unreadCount > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center leading-none">
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>

        {open && (
          <>
            <div
              className="fixed inset-0 z-40 bg-slate-900/30 sm:hidden"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div className="fixed inset-x-3 top-[60px] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-96 bg-white text-slate-900 rounded-xl shadow-xl border border-slate-200 z-50 overflow-hidden max-h-[75dvh] flex flex-col">
              <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between gap-2 bg-slate-50">
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800">Notifikasi</p>
                  <p className="text-[11px] text-slate-500">
                    {unreadCount > 0 ? `${unreadCount} belum dibaca` : 'Semua sudah dibaca'}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllRead}
                      className="flex items-center gap-1 text-[11px] font-medium text-red-600 hover:text-red-700"
                    >
                      <CheckCheck className="w-3.5 h-3.5" /> Tandai semua dibaca
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    aria-label="Tutup notifikasi"
                    className="p-1 text-slate-400 hover:text-slate-700 rounded-lg"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

            <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
              {items.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  Belum ada notifikasi.
                </div>
              ) : (
                items.map((n) => {
                  const meta = KIND_STYLE[n.kind] || KIND_STYLE.INFO;
                  const Icon = meta.Icon;
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleClickItem(n)}
                      className={`px-4 py-3 flex items-start gap-2.5 transition ${
                        n.shipment_id && onNavigateShipment ? 'cursor-pointer' : ''
                      } ${n.is_read ? 'bg-white hover:bg-slate-50' : 'bg-red-50/50 hover:bg-red-50'}`}
                    >
                      <span className={`p-1.5 rounded-lg shrink-0 mt-0.5 ${meta.badge}`}>
                        <Icon className="w-3.5 h-3.5" />
                      </span>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${meta.badge}`}>
                            {meta.label}
                          </span>
                          <span className="text-[10px] text-slate-400 whitespace-nowrap">
                            {formatTime(n.created_at)}
                          </span>
                        </div>
                        <p className="text-xs font-semibold text-slate-800 mt-1 flex items-center gap-1.5">
                          {!n.is_read && (
                            <span className="w-2 h-2 rounded-full bg-red-600 shrink-0" />
                          )}
                          <span className="truncate">{n.title}</span>
                        </p>
                        {n.body && (
                          <p className="text-[11px] text-slate-600 mt-0.5 line-clamp-2">
                            {n.body}
                          </p>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={(e) => handleDeleteItem(e, n.id)}
                        title="Hapus notifikasi"
                        className="p-1 text-slate-400 hover:text-red-600 rounded shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
            </div>
          </>
        )}
      </div>

      {toast && (
        <div className="fixed bottom-4 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-sm z-50 bg-slate-900 text-white rounded-xl shadow-2xl border border-slate-700 p-3.5 flex items-start gap-3">
          <div className="p-1.5 rounded-lg bg-red-600/20 text-red-400 shrink-0 mt-0.5">
            <Bell className="w-4 h-4" />
          </div>
          <div
            className={`flex-1 min-w-0 ${toast.shipment_id && onNavigateShipment ? 'cursor-pointer' : ''}`}
            onClick={() => {
              const target = toast;
              setToast(null);
              handleClickItem(target);
            }}
          >
            <p className="text-xs font-semibold">{toast.title}</p>
            {toast.body && <p className="text-[11px] text-slate-300 mt-0.5 line-clamp-2">{toast.body}</p>}
          </div>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Tutup notifikasi"
            className="text-slate-400 hover:text-white shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}
    </>
  );
}

