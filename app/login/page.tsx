'use client';

import { Suspense, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Eye, EyeOff, Loader2, LogIn, Truck, AlertTriangle } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { fetchOwnProfile } from '@/components/AuthGate';
import ThemeToggle from '@/components/ThemeToggle';
import { homePathForRole, normalizeUsername, usernameToEmail } from '@/lib/auth';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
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
    <div className="min-h-[100dvh] bg-slate-50 dark:bg-[#090e1a] grid grid-rows-[auto_1fr] lg:grid-rows-1 grid-cols-1 lg:grid-cols-12 transition-colors">
      <ThemeToggle variant="floating" />

      <aside className="login-brand lg:col-span-6 text-white px-5 py-4 sm:px-12 lg:p-14 flex flex-col justify-between gap-10 overflow-hidden">
        <div className="flex items-center gap-3 pr-14 lg:pr-0">
          <Truck className="w-9 h-9 shrink-0" />
          <div>
            <p className="font-black tracking-widest text-xl">SILOG</p>
            <p className="text-xs text-red-100">PT Semen Indonesia Logistik</p>
          </div>
        </div>
        <div className="hidden lg:block">
          <p className="text-xs uppercase tracking-[0.2em] font-semibold text-red-100">Control Tower / Non-Semen</p>
          <h1 className="mt-5 text-5xl xl:text-6xl tracking-tight font-bold leading-tight">Reward &amp;<br />Punishment OTIF</h1>
          <p className="mt-5 text-red-50 max-w-md leading-relaxed">Pantau ketepatan pengiriman, tindak lanjuti keterlambatan, dan cek insentif bulanan dalam satu portal.</p>
          <svg viewBox="0 0 540 160" className="mt-10 w-full max-w-xl" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
            <path opacity=".3" d="M0 135H540M0 112h106M45 91h61M76 70h30M425 135V65l50-28 50 28v70M445 135V81h60v54M445 94h60m-60 13h60m-60 13h60"/>
            <path fill="white" fillOpacity=".09" d="M120 112V30h195v82zM324 112V57h47l27 39v16z"/>
            <path d="M340 68h25l15 22h-40zM125 121h20m66 0h132m30 0h29v-9H117v9h8"/>
            <path strokeWidth="4" d="M145 56h73m-82 11h64m-48 11h32"/>
            {[160,195,358].map(x => <g key={x}><circle cx={x} cy="121" r="14"/><circle cx={x} cy="121" r="5"/></g>)}
          </svg>
        </div>
        <p className="hidden lg:block text-xs text-red-100">Departemen Control Tower</p>
      </aside>
      <main className="lg:col-span-6 flex items-start sm:items-center justify-center p-4 sm:p-10">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-xl shadow-slate-900/5 p-6 sm:p-10">
          <div className="mb-7">
            <p className="text-xs uppercase tracking-widest text-red-700 font-bold">Portal OTIF</p>
            <h2 className="mt-2 text-3xl tracking-tight font-bold text-slate-900">Selamat datang</h2>
            <p className="text-sm text-slate-500 mt-2">Masuk dengan akun driver atau admin Anda.</p>
          </div>
          <div>
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label htmlFor="username" className="block text-sm font-semibold text-slate-700 mb-2">Username</label>
                <input
                  type="text"
                  autoComplete="username"
                  autoCapitalize="none"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  id="username" required placeholder="Masukkan username"
                  className="w-full border border-slate-300 rounded-lg px-3.5 py-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-600"
                />
              </div>
              <div>
                <label htmlFor="password" className="block text-sm font-semibold text-slate-700 mb-1.5">Kata sandi</label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    id="password" required placeholder="Masukkan kata sandi" autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3.5 py-3 pr-10 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-600"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-0 inset-y-0 px-4 text-slate-400 hover:text-slate-600"
                    aria-label={showPassword ? 'Sembunyikan password' : 'Tampilkan password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {error && (
                <div role="alert" className="flex items-start gap-2 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg p-3">
                  <AlertTriangle className="w-4 h-4 shrink-0 text-red-600" />
                  <span>{error}</span>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-red-300 text-white text-sm font-semibold py-3 rounded-lg shadow-sm transition"
              >
                {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <LogIn className="w-4 h-4" />}
                {loading ? 'Memproses...' : 'Masuk'}
              </button>

              <p className="text-xs text-slate-500 text-center pt-2 leading-relaxed">Lupa kata sandi atau belum punya akun?<br />Hubungi admin Control Tower.</p>
            </form>
          </div>
        </div>
      </main>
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
