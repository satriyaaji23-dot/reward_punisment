'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, LogIn, ShieldCheck, Truck, AlertTriangle } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { fetchOwnProfile } from '@/components/AuthGate';
import ThemeToggle from '@/components/ThemeToggle';
import { homePathForRole, normalizeUsername, usernameToEmail } from '@/lib/auth';

type Mode = 'driver' | 'admin';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [mode, setMode] = useState<Mode>('driver');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [checking, setChecking] = useState(true);
  const [error, setError] = useState(
    searchParams.get('error') === 'inactive'
      ? 'Akun Anda tidak aktif atau belum terhubung. Hubungi admin Control Tower.'
      : ''
  );

  // Jika sudah login, langsung arahkan ke halaman sesuai role
  useEffect(() => {
    if (!isSupabaseConfigured) {
      setChecking(false);
      return;
    }
    supabase.auth.getSession().then(async ({ data }) => {
      if (data.session) {
        const p = await fetchOwnProfile(data.session.user.id);
        if (p?.is_active) {
          router.replace(homePathForRole(p.role));
          return;
        }
      }
      setChecking(false);
    });
  }, [router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!isSupabaseConfigured) {
      setError('Konfigurasi Supabase belum diisi di .env.local.');
      return;
    }
    const uname = normalizeUsername(username);
    if (!uname || !password) {
      setError('Username dan password wajib diisi.');
      return;
    }

    setLoading(true);
    const { data, error: signErr } = await supabase.auth.signInWithPassword({
      email: usernameToEmail(uname),
      password,
    });

    if (signErr || !data.session) {
      setLoading(false);
      setError('Username atau password salah.');
      return;
    }

    const profile = await fetchOwnProfile(data.session.user.id);
    if (!profile || !profile.is_active) {
      await supabase.auth.signOut();
      setLoading(false);
      setError('Akun Anda tidak aktif atau belum terhubung. Hubungi admin Control Tower.');
      return;
    }
    // Tab hanya penanda visual; user selalu diarahkan ke portal sesuai role-nya.
    router.replace(homePathForRole(profile.role));
  }

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Memuat...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[#090e1a] grid grid-cols-1 lg:grid-cols-12 transition-colors">
      <ThemeToggle variant="floating" />

      {/* Left Corporate Red Brand Panel */}
      <aside className="lg:col-span-5 bg-red-700 dark:bg-red-900 text-white px-6 py-8 sm:px-10 lg:px-12 lg:py-14 flex flex-col justify-between relative overflow-hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-10"
          style={{
            backgroundImage:
              'linear-gradient(to right, #ffffff 1px, transparent 1px), linear-gradient(to bottom, #ffffff 1px, transparent 1px)',
            backgroundSize: '36px 36px',
          }}
        />

        <div className="relative z-10 flex items-center gap-3">
          <div className="w-10 h-10 rounded-lg bg-white text-red-700 flex items-center justify-center shadow-sm shrink-0">
            <Truck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs uppercase tracking-wider font-bold text-red-100">
              PT Semen Indonesia Logistik
            </p>
            <p className="text-sm font-semibold text-white">Departemen Control Tower</p>
          </div>
        </div>

        <div className="relative z-10 my-8 lg:my-0 space-y-4">
          <div className="inline-block px-2.5 py-1 rounded bg-red-800/80 border border-red-500/40 text-[11px] font-semibold uppercase tracking-wider text-red-100">
            Operasional Non-Semen
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold leading-tight">
            Sistem Reward &amp; Punishment OTIF
          </h1>
          <p className="text-sm text-red-100 leading-relaxed max-w-md">
            Portal terpadu untuk pemantauan ketepatan waktu pengiriman, verifikasi RCA keterlambatan,
            dan perhitungan insentif bulanan armada Internal maupun Mitra.
          </p>

          <div className="hidden lg:grid grid-cols-1 gap-2.5 pt-4 border-t border-red-600/70 text-xs text-red-100">
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
              <span>Rekapitulasi bulanan dengan jadwal pencairan tanggal 21</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
              <span>Pengajuan RCA &amp; bukti lapangan terhubung langsung ke Control Tower</span>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-1.5 h-1.5 rounded-full bg-white shrink-0" />
              <span>Standar tarif Slide 7 dan mekanisme Zero-Floor transparan</span>
            </div>
          </div>
        </div>

        <p className="relative z-10 hidden lg:block text-[11px] text-red-200/90">
          &copy; {new Date().getFullYear()} PT Semen Indonesia Logistik &bull; Internal Operations
        </p>
      </aside>

      {/* Right White Login Form Panel */}
      <div className="lg:col-span-7 flex items-center justify-center p-5 sm:p-8 lg:p-12">
        <div className="w-full max-w-md">
          <div className="mb-6">
            <h2 className="text-xl sm:text-2xl font-bold text-slate-900 dark:text-white">
              Masuk ke Portal
            </h2>
            <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
              Pilih peran Anda lalu masukkan username dan password.
            </p>
          </div>

          <div className="bg-white rounded-xl shadow-sm border border-slate-200 dark:border-[#2e4161] overflow-hidden">
            <div className="grid grid-cols-2 text-xs sm:text-sm font-semibold border-b border-slate-200 dark:border-[#2e4161] bg-slate-50 dark:bg-[#1b273d]">
              {(
                [
                  { id: 'driver', label: 'Driver', icon: Truck },
                  { id: 'admin', label: 'Admin / Control Tower', icon: ShieldCheck },
                ] as const
              ).map((t) => {
                const Icon = t.icon;
                const active = mode === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setMode(t.id)}
                    className={`flex items-center justify-center gap-1.5 sm:gap-2 px-3 py-3.5 border-b-2 transition ${
                      active
                        ? 'border-red-600 text-red-700 bg-white dark:bg-[#131c2e] dark:text-red-300'
                        : 'border-transparent text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <form onSubmit={handleSubmit} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  {mode === 'driver' ? 'Username Driver' : 'Username Admin'}
                </label>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder={mode === 'driver' ? 'mis. budi.santoso' : 'mis. admin'}
                  className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-600"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">Password</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3.5 py-2.5 pr-10 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div className="flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-sm font-semibold py-2.5 rounded-lg shadow-sm transition"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                Masuk
              </button>

              <p className="text-[11px] text-slate-500 text-center pt-1">
                {mode === 'driver'
                  ? 'Belum punya akun atau lupa password? Hubungi admin Control Tower.'
                  : 'Akun admin baru dibuat oleh admin lain dari menu Kelola Akun.'}
              </p>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
