// Membuat akun admin pertama.
// Pemakaian (dari folder project):
//   node --env-file=.env.local scripts/create-admin.mjs <username> <password> "<Nama Lengkap>"
// Contoh:
//   node --env-file=.env.local scripts/create-admin.mjs admin RahasiaKuat123 "Admin Control Tower"

import { createClient } from '@supabase/supabase-js';

const [, , rawUsername, password, fullName = 'Admin Control Tower'] = process.argv;
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const domain = process.env.NEXT_PUBLIC_AUTH_EMAIL_DOMAIN || 'akun.silog-otif.id';

if (!url || !serviceKey) {
  console.error('NEXT_PUBLIC_SUPABASE_URL dan SUPABASE_SERVICE_ROLE_KEY wajib ada di .env.local');
  process.exit(1);
}
if (!rawUsername || !password) {
  console.error('Pemakaian: node --env-file=.env.local scripts/create-admin.mjs <username> <password> "<Nama>"');
  process.exit(1);
}

const username = rawUsername.trim().toLowerCase();
if (!/^[a-z0-9._-]{3,32}$/.test(username)) {
  console.error('Username 3-32 karakter: huruf kecil, angka, titik, minus, atau underscore.');
  process.exit(1);
}
if (password.length < 8) {
  console.error('Password minimal 8 karakter.');
  process.exit(1);
}

const admin = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const { data: created, error: createErr } = await admin.auth.admin.createUser({
  email: `${username}@${domain}`,
  password,
  email_confirm: true,
  app_metadata: { role: 'admin' },
  user_metadata: { full_name: fullName, username },
});
if (createErr) {
  console.error('Gagal membuat user:', createErr.message);
  process.exit(1);
}

const { error: profileErr } = await admin.from('otif_profiles').insert({
  id: created.user.id,
  role: 'admin',
  username,
  full_name: fullName,
});
if (profileErr) {
  await admin.auth.admin.deleteUser(created.user.id);
  console.error('Gagal menyimpan profil:', profileErr.message);
  console.error('Pastikan supabase/002_auth_roles.sql sudah dijalankan.');
  process.exit(1);
}

console.log(`Admin "${username}" berhasil dibuat. Silakan login di /login.`);

