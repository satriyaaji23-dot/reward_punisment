import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Profile } from '@/lib/auth';

// Client dengan service role key. HANYA dipakai di route handler server.
// Jangan pernah import file ini dari komponen 'use client'.
export function getSupabaseAdmin(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY belum diisi di .env.local / Environment Variables Vercel.'
    );
  }
  return createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

// Memastikan request berasal dari admin aktif. Token diambil dari header
// Authorization: Bearer <access_token> yang dikirim oleh client.
export async function requireAdmin(
  request: Request
): Promise<{ admin: SupabaseClient; profile: Profile } | { error: string; status: number }> {
  const authHeader = request.headers.get('authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
  if (!token) return { error: 'Tidak ada sesi login.', status: 401 };

  let admin: SupabaseClient;
  try {
    admin = getSupabaseAdmin();
  } catch (err) {
    return { error: (err as Error).message, status: 500 };
  }

  const { data: userData, error: userErr } = await admin.auth.getUser(token);
  if (userErr || !userData.user) return { error: 'Sesi tidak valid.', status: 401 };

  const { data: profile } = await admin
    .from('otif_profiles')
    .select('*')
    .eq('id', userData.user.id)
    .maybeSingle<Profile>();

  if (!profile || profile.role !== 'admin' || !profile.is_active) {
    return { error: 'Hanya admin yang dapat melakukan aksi ini.', status: 403 };
  }
  return { admin, profile };
}
