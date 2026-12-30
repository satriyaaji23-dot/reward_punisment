'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  KeyRound,
  Loader2,
  Power,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  UserPlus,
  Users,
} from 'lucide-react';
import { supabase } from '@/lib/supabase';
import { useAuth } from '@/components/AuthGate';
import { MIN_PASSWORD_LENGTH, type Profile, type Role } from '@/lib/auth';

interface UserRow extends Profile {
  driver: {
    nama_driver: string;
    nopol_terakhir: string | null;
    vendor: { nama_vendor: string } | null;
  } | null;
}

interface DriverOption {
  id: string;
  nama_driver: string;
  nopol_terakhir: string | null;
  otif_vendors: { nama_vendor: string } | null;
}

async function callUsersApi(method: 'GET' | 'POST' | 'PATCH' | 'DELETE', body?: unknown, query = '') {
  const { data } = await supabase.auth.getSession();
  const res = await fetch(`/api/admin/users${query}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${data.session?.access_token ?? ''}`,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request gagal (${res.status})`);
  return json;
}

function suggestUsername(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .join('.')
    .slice(0, 32);
}

function generatePassword(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  const arr = new Uint32Array(10);
  crypto.getRandomValues(arr);
  return Array.from(arr, (n) => chars[n % chars.length]).join('');
}

export default function AccountManager() {
  const { profile: me } = useAuth();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [loadingList, setLoadingList] = useState(true);
  const [listError, setListError] = useState('');
  const [filterRole, setFilterRole] = useState<'ALL' | Role>('ALL');
  const [search, setSearch] = useState('');

  // Form state
  const [role, setRole] = useState<Role>('driver');
  const [driverQuery, setDriverQuery] = useState('');
  const [driverOptions, setDriverOptions] = useState<DriverOption[]>([]);
  const [selectedDriver, setSelectedDriver] = useState<DriverOption | null>(null);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState(generatePassword());
  const [saving, setSaving] = useState(false);
  const [formMsg, setFormMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadUsers = useCallback(async () => {
    setLoadingList(true);
    setListError('');
    try {
      const json = await callUsersApi('GET');
      setUsers(json.users || []);
    } catch (err) {
      setListError((err as Error).message);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const linkedDriverIds = useMemo(
    () => new Set(users.map((u) => u.driver_id).filter(Boolean) as string[]),
    [users]
  );

  // Cari data driver hasil import (debounce)
  useEffect(() => {
    if (role !== 'driver' || selectedDriver) return;
    const q = driverQuery.trim();
    if (q.length < 2) {
      setDriverOptions([]);
      return;
    }
    const t = setTimeout(async () => {
      const { data } = await supabase
        .from('otif_drivers')
        .select('id, nama_driver, nopol_terakhir, otif_vendors(nama_vendor)')
        .ilike('nama_driver', `%${q}%`)
        .order('nama_driver')
        .limit(15);
      setDriverOptions((data as unknown as DriverOption[]) || []);
    }, 300);
    return () => clearTimeout(t);
  }, [driverQuery, role, selectedDriver]);

  function pickDriver(d: DriverOption) {
    setSelectedDriver(d);
    setDriverQuery(d.nama_driver);
    setDriverOptions([]);
    const pretty = d.nama_driver
      .toLowerCase()
      .replace(/\b\w/g, (c) => c.toUpperCase());
    setFullName(pretty);
    setUsername(suggestUsername(d.nama_driver));
  }

  function resetForm() {
    setSelectedDriver(null);
    setDriverQuery('');
    setDriverOptions([]);
    setFullName('');
    setUsername('');
    setPassword(generatePassword());
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setFormMsg(null);
    setSaving(true);
    try {
      await callUsersApi('POST', {
        role,
        username,
        password,
        full_name: fullName,
        driver_id: role === 'driver' ? selectedDriver?.id : null,
      });
      setFormMsg({
        type: 'ok',
        text: `Akun "${username}" berhasil dibuat. Berikan username & password ini ke ${
          role === 'driver' ? 'driver' : 'admin'
        }: ${username} / ${password}`,
      });
      resetForm();
      loadUsers();
    } catch (err) {
      setFormMsg({ type: 'err', text: (err as Error).message });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(u: UserRow) {
    const newPass = window.prompt(
      `Password baru untuk ${u.username} (min. ${MIN_PASSWORD_LENGTH} karakter):`,
      generatePassword()
    );
    if (!newPass) return;
    try {
      await callUsersApi('PATCH', { id: u.id, password: newPass });
      alert(`Password ${u.username} berhasil diubah menjadi: ${newPass}`);
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleToggleActive(u: UserRow) {
    const action = u.is_active ? 'menonaktifkan' : 'mengaktifkan';
    if (!window.confirm(`Yakin ${action} akun ${u.username}?`)) return;
    try {
      await callUsersApi('PATCH', { id: u.id, is_active: !u.is_active });
      loadUsers();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  async function handleDelete(u: UserRow) {
    if (!window.confirm(`Hapus permanen akun ${u.username}? Data shipment tidak ikut terhapus.`)) return;
    try {
      await callUsersApi('DELETE', undefined, `?id=${encodeURIComponent(u.id)}`);
      loadUsers();
    } catch (err) {
      alert((err as Error).message);
    }
  }

  const filteredUsers = users
    .filter((u) => filterRole === 'ALL' || u.role === filterRole)
    .filter((u) => {
      const q = search.trim().toLowerCase();
      if (!q) return true;
      return (
        u.username.includes(q) ||
        u.full_name.toLowerCase().includes(q) ||
        (u.driver?.nama_driver || '').toLowerCase().includes(q)
      );
    });

  const totalAdmin = users.filter((u) => u.role === 'admin').length;
  const totalDriver = users.filter((u) => u.role === 'driver').length;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Form buat akun */}
      <form
        onSubmit={handleCreate}
        className="bg-white rounded-xl border border-slate-200 shadow-sm p-4 sm:p-5 space-y-4 h-fit min-w-0"
      >
        <div className="flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-red-600" />
          <h2 className="text-base font-semibold">Buat Akun Baru</h2>
        </div>

        <div className="grid grid-cols-2 gap-2 text-xs font-medium">
          {(
            [
              { id: 'driver', label: 'Driver', icon: Truck },
              { id: 'admin', label: 'Admin / CT', icon: ShieldCheck },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setRole(t.id);
                  resetForm();
                  setFormMsg(null);
                }}
                className={`flex items-center justify-center gap-1.5 py-2 rounded-lg border ${
                  role === t.id
                    ? 'bg-red-600 border-red-600 text-white'
                    : 'border-slate-300 text-slate-600 hover:bg-slate-50'
                }`}
              >
                <Icon className="w-3.5 h-3.5" /> {t.label}
              </button>
            );
          })}
        </div>

        {role === 'driver' && (
          <div className="relative">
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Hubungkan ke Data Driver (hasil import Excel)
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-3 text-slate-400" />
              <input
                value={driverQuery}
                onChange={(e) => {
                  setDriverQuery(e.target.value);
                  setSelectedDriver(null);
                }}
                placeholder="Ketik minimal 2 huruf nama driver..."
                className="w-full pl-8 pr-3 py-2 border border-slate-300 rounded-lg text-base sm:text-sm"
              />
            </div>
            {selectedDriver && (
              <p className="text-[11px] text-emerald-700 mt-1">
                Terpilih: {selectedDriver.nama_driver} &bull; {selectedDriver.otif_vendors?.nama_vendor}
                {selectedDriver.nopol_terakhir ? ` • ${selectedDriver.nopol_terakhir}` : ''}
              </p>
            )}
            {driverOptions.length > 0 && (
              <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-64 overflow-y-auto">
                {driverOptions.map((d) => {
                  const taken = linkedDriverIds.has(d.id);
                  return (
                    <button
                      key={d.id}
                      type="button"
                      disabled={taken}
                      onClick={() => pickDriver(d)}
                      className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed border-b border-slate-100 last:border-0"
                    >
                      <div className="font-medium text-slate-800">
                        {d.nama_driver} {taken && <span className="text-amber-700">(sudah punya akun)</span>}
                      </div>
                      <div className="text-slate-500">
                        {d.otif_vendors?.nama_vendor} {d.nopol_terakhir ? `• ${d.nopol_terakhir}` : ''}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Nama Lengkap</label>
          <input
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base sm:text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Username</label>
          <input
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
            placeholder="huruf kecil, angka, titik"
            className="w-full px-3 py-2 border border-slate-300 rounded-lg text-base sm:text-sm font-mono"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">Password Awal</label>
          <div className="flex gap-2">
            <input
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="flex-1 min-w-0 px-3 py-2 border border-slate-300 rounded-lg text-base sm:text-sm font-mono"
            />
            <button
              type="button"
              onClick={() => setPassword(generatePassword())}
              className="px-3 py-2 border border-slate-300 rounded-lg text-xs hover:bg-slate-50"
            >
              Acak
            </button>
          </div>
        </div>

        {formMsg && (
          <div
            className={`text-xs rounded-lg p-3 border break-words ${
              formMsg.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {formMsg.text}
          </div>
        )}

        <button
          type="submit"
          disabled={saving || (role === 'driver' && !selectedDriver)}
          className="w-full flex items-center justify-center gap-2 bg-red-600 hover:bg-red-700 disabled:bg-slate-300 text-white text-sm font-semibold py-2.5 rounded-lg"
        >
          {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
          Buat Akun {role === 'driver' ? 'Driver' : 'Admin'}
        </button>
      </form>

      {/* Daftar akun */}
      <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
        <div className="p-4 sm:p-5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Users className="w-5 h-5 text-slate-600" />
            <div>
              <h2 className="text-base font-semibold">Daftar Akun</h2>
              <p className="text-xs text-slate-500">
                {totalAdmin} admin &bull; {totalDriver} driver
              </p>
            </div>
          </div>
          <div className="w-full sm:w-auto flex flex-wrap gap-2 text-xs">
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari akun..."
              className="flex-1 sm:flex-none min-w-[140px] px-3 py-1.5 border border-slate-300 rounded-lg"
            />
            <select
              value={filterRole}
              onChange={(e) => setFilterRole(e.target.value as 'ALL' | Role)}
              className="w-full sm:w-auto border border-slate-300 rounded-lg px-2.5 py-1.5 bg-white"
            >
              <option value="ALL">Semua Role</option>
              <option value="admin">Admin</option>
              <option value="driver">Driver</option>
            </select>
          </div>
        </div>

        {listError && (
          <div className="m-4 sm:m-5 text-xs bg-red-50 border border-red-200 text-red-800 rounded-lg p-3">
            {listError}
          </div>
        )}

        {/* Mobile account cards */}
        <div className="md:hidden divide-y divide-slate-200">
          {loadingList && (
            <div className="p-6 text-center text-xs text-slate-400">
              <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Memuat akun...
            </div>
          )}
          {!loadingList && filteredUsers.length === 0 && (
            <div className="p-6 text-center text-xs text-slate-400">
              Belum ada akun yang sesuai.
            </div>
          )}
          {!loadingList &&
            filteredUsers.map((u) => (
              <div key={u.id} className="p-4 space-y-2.5 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-slate-800 truncate">{u.full_name}</div>
                    <div className="text-slate-500 font-mono text-[11px]">{u.username}</div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span
                      className={`px-2 py-0.5 rounded font-medium text-[10px] ${
                        u.role === 'admin' ? 'bg-slate-800 text-white' : 'bg-blue-100 text-blue-800'
                      }`}
                    >
                      {u.role === 'admin' ? 'ADMIN' : 'DRIVER'}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded font-medium text-[10px] ${
                        u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                      }`}
                    >
                      {u.is_active ? 'Aktif' : 'Nonaktif'}
                    </span>
                  </div>
                </div>

                {u.role === 'driver' && (
                  <div className="text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-2">
                    {u.driver ? (
                      <>
                        <div className="font-medium text-slate-800">{u.driver.nama_driver}</div>
                        <div className="text-slate-500">{u.driver.vendor?.nama_vendor}</div>
                      </>
                    ) : (
                      <span className="text-amber-700">Belum terhubung ke data driver</span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-1.5">
                  <button
                    onClick={() => handleResetPassword(u)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 hover:bg-slate-100 text-[11px]"
                  >
                    <KeyRound className="w-3.5 h-3.5" /> Reset PW
                  </button>
                  {u.id !== me.id && (
                    <>
                      <button
                        onClick={() => handleToggleActive(u)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-slate-300 hover:bg-slate-100 text-[11px]"
                      >
                        <Power className="w-3.5 h-3.5" /> {u.is_active ? 'Nonaktif' : 'Aktifkan'}
                      </button>
                      <button
                        onClick={() => handleDelete(u)}
                        title="Hapus akun"
                        className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
        </div>

        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 text-slate-600 uppercase">
              <tr>
                <th className="p-3">Akun</th>
                <th className="p-3">Role</th>
                <th className="p-3">Data Driver Terhubung</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {loadingList && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    <Loader2 className="w-4 h-4 animate-spin inline mr-2" /> Memuat akun...
                  </td>
                </tr>
              )}
              {!loadingList && filteredUsers.length === 0 && (
                <tr>
                  <td colSpan={5} className="p-6 text-center text-slate-400">
                    Belum ada akun yang sesuai.
                  </td>
                </tr>
              )}
              {!loadingList &&
                filteredUsers.map((u) => (
                  <tr key={u.id} className="hover:bg-slate-50">
                    <td className="p-3">
                      <div className="font-semibold text-slate-800">{u.full_name}</div>
                      <div className="text-slate-500 font-mono">{u.username}</div>
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          u.role === 'admin' ? 'bg-slate-800 text-white' : 'bg-blue-100 text-blue-800'
                        }`}
                      >
                        {u.role === 'admin' ? 'ADMIN' : 'DRIVER'}
                      </span>
                    </td>
                    <td className="p-3">
                      {u.role === 'driver' ? (
                        u.driver ? (
                          <>
                            <div className="font-medium">{u.driver.nama_driver}</div>
                            <div className="text-slate-500">{u.driver.vendor?.nama_vendor}</div>
                          </>
                        ) : (
                          <span className="text-amber-700">Tidak terhubung</span>
                        )
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="p-3">
                      <span
                        className={`px-2 py-0.5 rounded font-medium ${
                          u.is_active ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-600'
                        }`}
                      >
                        {u.is_active ? 'Aktif' : 'Nonaktif'}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="flex justify-end gap-1.5">
                        <button
                          onClick={() => handleResetPassword(u)}
                          title="Reset password"
                          className="p-1.5 rounded border border-slate-300 hover:bg-slate-100"
                        >
                          <KeyRound className="w-3.5 h-3.5" />
                        </button>
                        {u.id !== me.id && (
                          <>
                            <button
                              onClick={() => handleToggleActive(u)}
                              title={u.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                              className="p-1.5 rounded border border-slate-300 hover:bg-slate-100"
                            >
                              <Power className="w-3.5 h-3.5" />
                            </button>
                            <button
                              onClick={() => handleDelete(u)}
                              title="Hapus akun"
                              className="p-1.5 rounded border border-red-200 text-red-600 hover:bg-red-50"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

