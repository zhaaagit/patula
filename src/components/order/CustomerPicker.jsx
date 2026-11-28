import { useEffect, useState } from 'react';
import { createCustomer, searchCustomers } from '../../lib/api.js';
import { Button, Card, Input, Spinner, useToast } from '../ui/index.js';

/** Cari pelanggan (≥ 2 huruf) atau tambah baru. 409 → tawarkan pelanggan lama. */
export default function CustomerPicker({ value, onChange }) {
  const toast = useToast();
  const [q, setQ] = useState('');
  const [hasil, setHasil] = useState([]);
  const [mencari, setMencari] = useState(false);
  const [baru, setBaru] = useState(false);
  const [form, setForm] = useState({ nama: '', no_hp: '', alamat: '' });
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState('');
  const [existing, setExisting] = useState(null);

  useEffect(() => {
    const kata = q.trim();
    if (kata.length < 2) {
      setHasil([]);
      return undefined;
    }
    let batal = false;
    const t = setTimeout(async () => {
      setMencari(true);
      try {
        const r = await searchCustomers(kata);
        if (!batal) setHasil(r.customers);
      } catch (e) {
        if (!batal) toast.error(e.message);
      } finally {
        if (!batal) setMencari(false);
      }
    }, 350);
    return () => {
      batal = true;
      clearTimeout(t);
    };
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  if (value) {
    return (
      <Card title="Pelanggan">
        <p className="font-semibold text-slate-900">{value.nama}</p>
        <p className="text-sm text-slate-600">{value.no_hp}</p>
        {value.alamat && <p className="text-sm text-slate-600">{value.alamat}</p>}
        <Button variant="secondary" className="mt-3" onClick={() => onChange(null)}>
          Ganti pelanggan
        </Button>
      </Card>
    );
  }

  const pilih = (c) => {
    onChange(c);
    setQ('');
    setHasil([]);
    setBaru(false);
    setExisting(null);
  };

  const simpan = async (e) => {
    e.preventDefault();
    setError('');
    setExisting(null);
    if (!form.nama.trim()) return setError('Nama wajib diisi');
    if (!form.no_hp.trim()) return setError('No. HP wajib diisi');
    setMenyimpan(true);
    try {
      pilih(await createCustomer({ nama: form.nama.trim(), no_hp: form.no_hp.trim(), alamat: form.alamat.trim() }));
    } catch (err) {
      if (err.status === 409 && err.data?.existing) {
        setExisting(err.data.existing);
        setError('No. HP ini sudah terdaftar.');
      } else {
        setError(err.message);
      }
    } finally {
      setMenyimpan(false);
    }
  };

  return (
    <Card title="Pelanggan">
      {!baru ? (
        <div className="space-y-3">
          <Input
            label="Cari nama atau no. HP"
            placeholder="Ketik minimal 2 karakter"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          {mencari && <Spinner className="h-5 w-5 text-blue-600" />}
          {hasil.length > 0 && (
            <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
              {hasil.map((c) => (
                <li key={c.id_pelanggan}>
                  <button
                    type="button"
                    onClick={() => pilih(c)}
                    className="min-h-[44px] w-full px-3 py-2 text-left hover:bg-slate-50"
                  >
                    <span className="font-medium">{c.nama}</span>
                    <span className="block text-sm text-slate-500">{c.no_hp}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {!mencari && q.trim().length >= 2 && hasil.length === 0 && (
            <p className="text-sm text-slate-500">Pelanggan tidak ditemukan.</p>
          )}
          <Button
            variant="secondary"
            onClick={() => {
              setBaru(true);
              setForm((f) => ({ ...f, nama: /\d/.test(q) ? f.nama : q, no_hp: /\d/.test(q) ? q : f.no_hp }));
            }}
          >
            + Pelanggan baru
          </Button>
        </div>
      ) : (
        <form onSubmit={simpan} className="space-y-3">
          <Input label="Nama" value={form.nama} onChange={(e) => setForm({ ...form, nama: e.target.value })} />
          <Input
            label="No. HP"
            inputMode="tel"
            placeholder="08xxxxxxxxxx"
            value={form.no_hp}
            onChange={(e) => setForm({ ...form, no_hp: e.target.value })}
          />
          <Input label="Alamat (opsional)" value={form.alamat} onChange={(e) => setForm({ ...form, alamat: e.target.value })} />
          {error && <p className="text-sm text-red-600">{error}</p>}
          {existing && (
            <div className="rounded-lg bg-amber-50 p-3 text-sm">
              <p>
                Terdaftar atas nama <b>{existing.nama}</b> ({existing.no_hp}).
              </p>
              <Button className="mt-2" onClick={() => pilih(existing)}>
                Pakai pelanggan ini
              </Button>
            </div>
          )}
          <div className="flex gap-2">
            <Button type="submit" loading={menyimpan}>
              Simpan pelanggan
            </Button>
            <Button variant="ghost" onClick={() => setBaru(false)} disabled={menyimpan}>
              Batal
            </Button>
          </div>
        </form>
      )}
    </Card>
  );
}
