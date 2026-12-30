'use client';

import { useEffect, useState } from 'react';
import { Download, Share, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const DISMISS_KEY = 'otif-pwa-dismissed-at';
const DISMISS_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function isDismissedRecently(): boolean {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (Number.isNaN(ts)) return false;
    return Date.now() - ts < DISMISS_TTL_MS;
  } catch {
    return false;
  }
}

function isRunningStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return (
    window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true
  );
}

function isIosSafari(): boolean {
  if (typeof window === 'undefined') return false;
  const ua = window.navigator.userAgent;
  const isIos = /iphone|ipad|ipod/i.test(ua);
  const isOtherIosBrowser = /CriOS|FxiOS|EdgiOS|OPiOS/i.test(ua);
  const isSafari = /Safari/i.test(ua);
  return isIos && isSafari && !isOtherIosBrowser;
}

export default function PwaManager() {
  const [installPrompt, setInstallPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [showAndroidBanner, setShowAndroidBanner] = useState(false);
  const [showIosBanner, setShowIosBanner] = useState(false);
  const [installing, setInstalling] = useState(false);

  useEffect(() => {
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        // Abaikan jika gagal registrasi service worker di lingkungan tertentu
      });
    }

    if (isRunningStandalone() || isDismissedRecently()) {
      return;
    }

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as BeforeInstallPromptEvent);
      setShowAndroidBanner(true);
      setShowIosBanner(false);
    };

    const handleAppInstalled = () => {
      setInstallPrompt(null);
      setShowAndroidBanner(false);
      setShowIosBanner(false);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);

    if (isIosSafari()) {
      setShowIosBanner(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Abaikan jika localStorage diblokir
    }
    setShowAndroidBanner(false);
    setShowIosBanner(false);
  }

  async function handleInstall() {
    if (!installPrompt) return;
    setInstalling(true);
    try {
      await installPrompt.prompt();
      const choice = await installPrompt.userChoice;
      if (choice.outcome === 'accepted') {
        setShowAndroidBanner(false);
      }
      setInstallPrompt(null);
    } catch {
      setInstallPrompt(null);
      setShowAndroidBanner(false);
    } finally {
      setInstalling(false);
    }
  }

  if (!showAndroidBanner && !showIosBanner) {
    return null;
  }

  return (
    <div
      role="region"
      aria-label="Pasang aplikasi SILOG OTIF"
      className="fixed bottom-3 left-3 right-3 sm:left-auto sm:right-4 sm:max-w-sm z-40 bg-white dark:bg-[#131c2e] border border-slate-200 dark:border-[#2e4161] border-l-4 border-l-red-600 rounded-xl shadow-lg p-3.5 flex items-start gap-3"
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/icons/icon-192.png"
        alt="SILOG OTIF"
        className="w-10 h-10 rounded-xl shrink-0 border border-slate-200 dark:border-slate-700"
      />

      <div className="flex-1 min-w-0">
        <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
          {showAndroidBanner
            ? 'Pasang Aplikasi SILOG OTIF'
            : 'Pasang di Layar Utama iPhone'}
        </p>

        {showAndroidBanner ? (
          <>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 leading-snug">
              Akses lebih cepat langsung dari layar utama HP Anda.
            </p>
            <div className="mt-2.5 flex items-center gap-2">
              <button
                type="button"
                disabled={installing}
                onClick={handleInstall}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-xs font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                {installing ? 'Memasang...' : 'Instal'}
              </button>
              <button
                type="button"
                onClick={dismiss}
                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium text-slate-500 hover:text-slate-800 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition"
              >
                Nanti
              </button>
            </div>
          </>
        ) : (
          <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1 leading-snug">
            Ketuk ikon{' '}
            <Share className="inline w-3 h-3 -mt-0.5 text-red-600 dark:text-red-400" />{' '}
            <strong>Bagikan (Share)</strong> di browser Safari lalu pilih{' '}
            <strong>&lsquo;Tambah ke Layar Utama&rsquo;</strong>.
          </p>
        )}
      </div>

      <button
        type="button"
        onClick={dismiss}
        aria-label="Tutup pemberitahuan pemasangan"
        className="p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded shrink-0"
      >
        <X className="w-4 h-4" />
      </button>
    </div>
  );
}
