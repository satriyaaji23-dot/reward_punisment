// Konfigurasi auth yang dipakai bersama oleh client & server.
// Driver tidak punya email, jadi username dipetakan ke email sintetis
// (tidak pernah dikirimi email karena akun dibuat dengan email_confirm = true).

export type Role = 'admin' | 'driver';

export interface Profile {
  id: string;
  role: Role;
  username: string;
  full_name: string;
  driver_id: string | null;
  is_active: boolean;
  created_at: string;
}

export const AUTH_EMAIL_DOMAIN =
  process.env.NEXT_PUBLIC_AUTH_EMAIL_DOMAIN || 'akun.silog-otif.id';

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,32}$/;
export const MIN_PASSWORD_LENGTH = 8;

export function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

export function usernameToEmail(username: string): string {
  return `${normalizeUsername(username)}@${AUTH_EMAIL_DOMAIN}`;
}

export function homePathForRole(role: Role): string {
  return role === 'admin' ? '/admin' : '/driver';
}

