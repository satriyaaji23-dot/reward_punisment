'use client';

import { useCallback, useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

export type ThemeMode = 'light' | 'dark';

const STORAGE_KEY = 'otif-theme';
const THEME_EVENT = 'otif-theme-change';

function readDomTheme(): ThemeMode {
  if (typeof document === 'undefined') return 'light';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function useTheme() {
  // Mulai dengan 'light' saat SSR & render awal agar bebas hydration mismatch, lalu sinkronkan di useEffect
  const [theme, setTheme] = useState<ThemeMode>('light');

  useEffect(() => {
    setTheme(readDomTheme());

    const sync = () => setTheme(readDomTheme());
    const onStorage = (e: StorageEvent) => {
      if (e.key !== STORAGE_KEY) return;
      const nextDark =
        e.newValue === 'dark' ||
        (!e.newValue && window.matchMedia('(prefers-color-scheme: dark)').matches);
      document.documentElement.classList.toggle('dark', nextDark);
      sync();
    };

    window.addEventListener(THEME_EVENT, sync);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(THEME_EVENT, sync);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = readDomTheme() === 'dark' ? 'light' : 'dark';
    document.documentElement.classList.toggle('dark', next === 'dark');
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Abaikan jika storage diblokir
    }
    setTheme(next);
    window.dispatchEvent(new Event(THEME_EVENT));
  }, []);

  return {
    theme,
    isDark: theme === 'dark',
    toggleTheme,
  };
}

export default function ThemeToggle({
  variant = 'header',
}: {
  variant?: 'header' | 'floating';
}) {
  const { isDark, toggleTheme } = useTheme();
  const label = isDark ? 'Ganti ke Mode Terang' : 'Ganti ke Mode Gelap';

  if (variant === 'floating') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        title={label}
        className="fixed top-4 right-4 z-40 inline-flex items-center gap-1.5 p-2 sm:px-3 sm:py-1.5 rounded-lg text-xs font-medium bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 shadow-sm hover:bg-slate-50 dark:hover:bg-slate-700 transition"
      >
        {isDark ? (
          <>
            <Sun className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-amber-400" />
            <span className="hidden sm:inline">Mode Terang</span>
          </>
        ) : (
          <>
            <Moon className="w-4 h-4 sm:w-3.5 sm:h-3.5 text-slate-600" />
            <span className="hidden sm:inline">Mode Gelap</span>
          </>
        )}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      title={label}
      className="flex items-center justify-center min-h-[38px] min-w-[38px] p-2 rounded-lg bg-white hover:bg-slate-100 border border-slate-200 text-slate-700 dark:bg-slate-800 dark:hover:bg-slate-700 dark:border-slate-700 dark:text-slate-200 transition shrink-0"
    >
      {isDark ? <Sun className="w-4 h-4 text-amber-400" /> : <Moon className="w-4 h-4 text-slate-600" />}
    </button>
  );
}

