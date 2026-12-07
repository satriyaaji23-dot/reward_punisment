'use client';

import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import type { Session } from '@supabase/supabase-js';
import { Loader2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { homePathForRole, type Profile, type Role } from '@/lib/auth';

interface AuthContextValue {
  session: Session;
  profile: Profile;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthGate>.');
  return ctx;
}

export async function fetchOwnProfile(userId: string): Promise<Profile | null> {
  const { data } = await supabase
    .from('otif_profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle<Profile>();
  return data ?? null;
}

// Melindungi halaman berdasarkan role. Keamanan data yang sebenarnya tetap
// dijaga oleh RLS di database; guard ini hanya untuk navigasi/UX.
export default function AuthGate({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    router.replace('/login');
  }, [router]);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      router.replace('/login');
      return;
    }
    let cancelled = false;

    async function resolve(current: Session | null) {
      if (!current) {
        router.replace('/login');
        return;
      }
      const p = await fetchOwnProfile(current.user.id);
      if (cancelled) return;
      if (!p || !p.is_active) {
        await supabase.auth.signOut();
        router.replace('/login?error=inactive');
        return;
      }
      if (p.role !== role) {
        router.replace(homePathForRole(p.role));
        return;
      }
      setSession(current);
      setProfile(p);
      setReady(true);
    }

    supabase.auth.getSession().then(({ data }) => resolve(data.session));

    const { data: sub } = supabase.auth.onAuthStateChange((event, newSession) => {
      if (event === 'SIGNED_OUT') {
        router.replace('/login');
      } else if (event === 'TOKEN_REFRESHED' && newSession) {
        setSession(newSession);
      }
    });

    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [role, router]);

  if (!ready || !session || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-500 gap-2">
        <Loader2 className="w-4 h-4 animate-spin" /> Memeriksa sesi login...
      </div>
    );
  }

  return (
    <AuthContext.Provider value={{ session, profile, signOut }}>{children}</AuthContext.Provider>
  );
}

