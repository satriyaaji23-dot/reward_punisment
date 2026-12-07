import { NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/supabaseAdmin';
import {
  MIN_PASSWORD_LENGTH,
  USERNAME_PATTERN,
  normalizeUsername,
  usernameToEmail,
  type Role,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

function fail(error: string, status = 400) {
  return NextResponse.json({ error }, { status });
}

// GET: daftar semua akun beserta nama driver yang terhubung
export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return fail(auth.error, auth.status);

  const { data, error } = await auth.admin
    .from('otif_profiles')
    .select('*, driver:otif_drivers(nama_driver, nopol_terakhir, vendor:otif_vendors(nama_vendor))')
    .order('role', { ascending: true })
    .order('full_name', { ascending: true });
  if (error) return fail(error.message, 500);
  return NextResponse.json({ users: data });
}

// POST: buat akun baru (admin atau driver)
export async function POST(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return fail(auth.error, auth.status);

  const body = (await request.json().catch(() => null)) as {
    role?: Role;
    username?: string;
    password?: string;
    full_name?: string;
    driver_id?: string | null;
  } | null;
  if (!body) return fail('Body request tidak valid.');

  const role = body.role;
  const username = normalizeUsername(body.username || '');
  const password = body.password || '';
  const fullName = (body.full_name || '').trim();
  const driverId = role === 'driver' ? body.driver_id || null : null;

  if (role !== 'admin' && role !== 'driver') return fail('Role harus admin atau driver.');
  if (!USERNAME_PATTERN.test(username))
    return fail('Username 3-32 karakter: huruf kecil, angka, titik, minus, atau underscore.');
  if (password.length < MIN_PASSWORD_LENGTH)
    return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
  if (!fullName) return fail('Nama lengkap wajib diisi.');
  if (role === 'driver' && !driverId) return fail('Pilih data driver yang akan dihubungkan.');

  const { admin } = auth;

  const { data: sameUsername } = await admin
    .from('otif_profiles')
    .select('id')
    .eq('username', username)
    .maybeSingle();
  if (sameUsername) return fail('Username sudah dipakai.');

  if (driverId) {
    const { data: driverRow } = await admin
      .from('otif_drivers')
      .select('id')
      .eq('id', driverId)
      .maybeSingle();
    if (!driverRow) return fail('Data driver tidak ditemukan.');
    const { data: sameDriver } = await admin
      .from('otif_profiles')
      .select('id')
      .eq('driver_id', driverId)
      .maybeSingle();
    if (sameDriver) return fail('Driver ini sudah memiliki akun.');
  }

  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: usernameToEmail(username),
    password,
    email_confirm: true,
    app_metadata: { role },
    user_metadata: { full_name: fullName, username },
  });
  if (createErr || !created.user) return fail(createErr?.message || 'Gagal membuat akun.', 500);

  const { error: profileErr } = await admin.from('otif_profiles').insert({
    id: created.user.id,
    role,
    username,
    full_name: fullName,
    driver_id: driverId,
  });
  if (profileErr) {
    await admin.auth.admin.deleteUser(created.user.id);
    return fail(`Gagal menyimpan profil: ${profileErr.message}`, 500);
  }

  return NextResponse.json({ ok: true, id: created.user.id });
}

// PATCH: reset password dan/atau aktif-nonaktifkan akun
export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return fail(auth.error, auth.status);

  const body = (await request.json().catch(() => null)) as {
    id?: string;
    password?: string;
    is_active?: boolean;
  } | null;
  if (!body?.id) return fail('ID akun wajib diisi.');
  if (body.id === auth.profile.id && body.is_active === false)
    return fail('Anda tidak dapat menonaktifkan akun sendiri.');

  const { admin } = auth;

  if (body.password !== undefined) {
    if (body.password.length < MIN_PASSWORD_LENGTH)
      return fail(`Password minimal ${MIN_PASSWORD_LENGTH} karakter.`);
    const { error } = await admin.auth.admin.updateUserById(body.id, { password: body.password });
    if (error) return fail(error.message, 500);
  }

  if (body.is_active !== undefined) {
    const { error: banErr } = await admin.auth.admin.updateUserById(body.id, {
      ban_duration: body.is_active ? 'none' : '876000h',
    });
    if (banErr) return fail(banErr.message, 500);
    const { error } = await admin
      .from('otif_profiles')
      .update({ is_active: body.is_active })
      .eq('id', body.id);
    if (error) return fail(error.message, 500);
  }

  return NextResponse.json({ ok: true });
}

// DELETE: hapus akun (profil ikut terhapus via ON DELETE CASCADE)
export async function DELETE(request: Request) {
  const auth = await requireAdmin(request);
  if ('error' in auth) return fail(auth.error, auth.status);

  const id = new URL(request.url).searchParams.get('id');
  if (!id) return fail('ID akun wajib diisi.');
  if (id === auth.profile.id) return fail('Anda tidak dapat menghapus akun sendiri.');

  const { error } = await auth.admin.auth.admin.deleteUser(id);
  if (error) return fail(error.message, 500);
  return NextResponse.json({ ok: true });
}
