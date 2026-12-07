'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { supabase, isSupabaseConfigured } from '@/lib/supabase';
import { fetchOwnProfile } from '@/components/AuthGate';
import { homePathForRole } from '@/lib/auth';

export default function HomeRedirect() {
  const router = useRouter();

  useEffect(() => {
    if (!isSupabaseConfigured) {
      router.replace('/login');
      return;
    }
    supabase.auth.getSession().then(async ({ data }) => {
      if (!data.session) {
        router.replace('/login');
        return;
      }
      const p = await fetchOwnProfile(data.session.user.id);
      router.replace(p?.is_active ? homePathForRole(p.role) : '/login');
    });
  }, [router]);

  return (
    <div className="min-h-screen flex items-center justify-center text-sm text-slate-500 gap-2">
      <Loader2 className="w-4 h-4 animate-spin" /> Mengarahkan...
    </div>
  );
}

