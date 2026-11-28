import { useEffect, useState } from 'react';
import { createUser, getUsers, updateUser } from '../lib/api.js';
import { Button, Card, Input, Select, Spinner, useToast } from '../components/ui/index.js';

const KOSONG = { nama: '', username: '', password: '', peran: 'staf', no_hp: '' };

export default function Users() {
  const toast = useToast();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [form, setForm] = useState(null); // null = tertutup
  const [formError, setFormError] = useState('');
  const [sibuk, setSibuk] = useState('');
  const [reset, setReset] = useState({ id: null, password: '' });

  useEffect(() => {
    getUsers()
      .then((r) => setUsers(r.users))
      .catch((e) => setError(e.message));
  }, []);

  const ganti = (u) => setUsers((l) => l.map((x) => (x.id_pengguna === u.id_pengguna ? u : x)));

  const tambah = async (e) => {
    e.preventDefault();
    setFormError('');
    if (!form.nama.trim()) return setFormError('Nama wajib diisi');
    if (!/^[a-z0-9._]{3,30}$/.test(form.username)) return setFormError('Username 3–30 karakter: huruf kecil, angka, titik, garis bawah');
    if (form.password.length < 8) return setFormError('Password minimal 8 karakter');
    setSibuk('baru');
    try {
      const u = await createUser({ ...form, nama: form.nama.trim(), no_hp: form.no_hp.trim() || undefined });
      setUsers((l) => [...l, u]);
      setForm(null);
      toast.sukses('Pengguna ditambahkan');
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSibuk('');
    }
  };

  const toggleAktif = async (u) => {
    if (u.aktif && !window.confirm(`Nonaktifkan ${u.nama}?`)) return;
    setSibuk(u.id_pengguna);
    try {
      ganti(await updateUser(u.id_pengguna, { aktif: !u.aktif }));
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSibuk('');
    }
  };

  const simpanReset = async (u) => {
    if (reset.password.length < 8) return toast.error('Password minimal 8 karakter');
    setSibuk(u.id_pengguna);
    try {
      await updateUser(u.id_pengguna, { password: reset.password });
      toast.sukses(`Password ${u.nama} direset`);
      setReset({ id: null, password: '' });
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSibuk('');
    }
  };

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!users) {
    return (
      <div className="flex justify-center py-12 text-blue-600">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold text-slate-900">Pengguna</h1>
        {!form && <Button onClick={() => setForm(KOSONG)}>+ Tambah</Button>}
      </div>

      {form && (
        <Card title="Pengguna baru">
          <form onSubmit={tambah} className="space-y-3">
            <Input label="Nama" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} />
            <Input
              label="Username"
              autoCapitalize="none"
              value={form.username}
              onChange={(e) => setForm({ ...form, username: e.target.value.toLowerCase() })}
            />
            <Input
              label="Password awal"
              type="password"
              autoComplete="new-password"
              hint="Minimal 8 karakter"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
            <Select label="Peran" value={form.peran} onChange={(e) => setForm({ ...form, peran: e.target.value })}>
              <option value="staf">Staf</option>
              <option value="owner">Owner</option>
            </Select>
            <Input label="No. HP (opsional)" inputMode="tel" value={form.no_hp} onChange={(e) => setForm({ ...form, no_hp: e.target.value })} />
            {formError && <p className="text-sm text-red-600">{formError}</p>}
            <div className="flex gap-2">
              <Button type="submit" loading={sibuk === 'baru'}>
                Simpan
              </Button>
              <Button variant="ghost" disabled={sibuk === 'baru'} onClick={() => setForm(null)}>
                Batal
              </Button>
            </div>
          </form>
        </Card>
      )}

      <ul className="space-y-2">
        {users.map((u) => (
          <li key={u.id_pengguna}>
            <Card className={u.aktif ? '' : 'opacity-70'}>
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{u.nama}</p>
                  <p className="text-sm text-slate-600">
                    {u.username} · {u.peran}
                    {u.no_hp && ` · ${u.no_hp}`}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${u.aktif ? 'bg-green-100 text-green-800' : 'bg-slate-200 text-slate-600'}`}>
                  {u.aktif ? 'Aktif' : 'Nonaktif'}
                </span>
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Button variant="secondary" loading={sibuk === u.id_pengguna} onClick={() => toggleAktif(u)}>
                  {u.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                </Button>
                <Button variant="secondary" onClick={() => setReset({ id: u.id_pengguna, password: '' })}>
                  Reset password
                </Button>
              </div>
              {reset.id === u.id_pengguna && (
                <div className="mt-3 flex items-end gap-2">
                  <Input
                    className="flex-1"
                    label="Password baru"
                    type="password"
                    autoComplete="new-password"
                    value={reset.password}
                    onChange={(e) => setReset({ ...reset, password: e.target.value })}
                  />
                  <Button loading={sibuk === u.id_pengguna} onClick={() => simpanReset(u)}>
                    Simpan
                  </Button>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
