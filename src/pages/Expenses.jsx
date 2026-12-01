import { useCallback, useEffect, useMemo, useState } from 'react';
import { createExpense, getExpenses } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatRupiah, formatTanggal } from '../lib/format.js';
import { Button, Card, Input, Select, Spinner, useToast } from '../components/ui/index.js';

const KATEGORI_DEFAULT = [
  'Bahan & sabun',
  'Peralatan',
  'Listrik & air',
  'Sewa',
  'Gaji',
  'Transport',
  'Lain-lain',
];

function hariIniWib() {
  return new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);
}

export default function Expenses() {
  const { user } = useAuth();
  const toast = useToast();

  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loadingList, setLoadingList] = useState(true);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const [tampilForm, setTampilForm] = useState(false);
  const [form, setForm] = useState({
    kategori: KATEGORI_DEFAULT[0],
    nominal: '',
    tanggal: hariIniWib(),
    keterangan: '',
  });
  const [formError, setFormError] = useState('');
  const [simpanLoading, setSimpanLoading] = useState(false);

  const muatData = useCallback(async (filter = {}) => {
    setLoadingList(true);
    setError('');
    try {
      const res = await getExpenses(filter);
      setData(res);
      setFrom(res.from);
      setTo(res.to);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    muatData();
  }, [muatData]);

  const daftarKategori = data?.kategori?.length ? data.kategori : KATEGORI_DEFAULT;

  const totalPengeluaran = useMemo(() => {
    if (!data?.expenses) return 0;
    return data.expenses.reduce((sum, item) => sum + item.nominal, 0);
  }, [data]);

  const terapkanFilter = (e) => {
    e.preventDefault();
    if (from && to && from > to) {
      toast.error('Tanggal awal tidak boleh melebihi tanggal akhir');
      return;
    }
    muatData({ from, to });
  };

  const simpanPengeluaran = async (e) => {
    e.preventDefault();
    setFormError('');
    const nominal = Number(form.nominal);
    if (!daftarKategori.includes(form.kategori)) {
      return setFormError('Kategori wajib dipilih');
    }
    if (!Number.isInteger(nominal) || nominal <= 0) {
      return setFormError('Nominal harus angka bulat lebih dari 0');
    }
    if (!form.tanggal) {
      return setFormError('Tanggal wajib diisi');
    }

    setSimpanLoading(true);
    try {
      await createExpense({
        tanggal: form.tanggal,
        kategori: form.kategori,
        nominal,
        keterangan: form.keterangan.trim(),
      });
      toast.sukses('Pengeluaran berhasil dicatat');
      setForm({
        kategori: daftarKategori[0],
        nominal: '',
        tanggal: hariIniWib(),
        keterangan: '',
      });
      setTampilForm(false);
      await muatData({ from, to });
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSimpanLoading(false);
    }
  };

  if (!data && loadingList) {
    return (
      <div className="flex justify-center py-12 text-emerald-800">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  if (error && !data) {
    return <p className="text-sm text-red-600">{error}</p>;
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Pengeluaran</h1>
          <p className="text-xs text-slate-500">
            {user?.peran === 'owner'
              ? 'Seluruh catatan pengeluaran operasional outlet'
              : 'Catatan pengeluaran operasional yang Anda input'}
          </p>
        </div>
        {!tampilForm && (
          <Button
            onClick={() => {
              setFormError('');
              setTampilForm(true);
            }}
          >
            + Catat pengeluaran
          </Button>
        )}
      </div>

      {tampilForm && (
        <Card title="Catat pengeluaran">
          <form onSubmit={simpanPengeluaran} className="space-y-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Select
                label="Kategori"
                value={form.kategori}
                onChange={(e) => setForm({ ...form, kategori: e.target.value })}
              >
                {daftarKategori.map((kat) => (
                  <option key={kat} value={kat}>
                    {kat}
                  </option>
                ))}
              </Select>
              <Input
                label="Nominal (Rp)"
                inputMode="numeric"
                placeholder="50000"
                value={form.nominal}
                onChange={(e) => setForm({ ...form, nominal: e.target.value.replace(/\D/g, '') })}
              />
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Tanggal"
                type="date"
                value={form.tanggal}
                onChange={(e) => setForm({ ...form, tanggal: e.target.value })}
              />
              <Input
                label="Keterangan (opsional)"
                placeholder="Contoh: Pembelian sabun cuci 2 botol"
                value={form.keterangan}
                onChange={(e) => setForm({ ...form, keterangan: e.target.value })}
              />
            </div>

            {formError && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{formError}</p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-slate-500">Dicatat atas nama {user?.nama}</span>
              <div className="flex gap-2">
                <Button type="submit" loading={simpanLoading}>
                  Simpan pengeluaran
                </Button>
                <Button
                  variant="ghost"
                  disabled={simpanLoading}
                  onClick={() => setTampilForm(false)}
                >
                  Batal
                </Button>
              </div>
            </div>
          </form>
        </Card>
      )}

      <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
        <div className="rounded-xl bg-emerald-900 p-5 text-white shadow-sm">
          <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
            Total Pengeluaran
          </p>
          <p className="mt-1 text-2xl font-bold">{formatRupiah(totalPengeluaran)}</p>
          <p className="mt-1 text-xs text-emerald-200">
            {data?.expenses?.length ?? 0} transaksi · {formatTanggal(from)} – {formatTanggal(to)}
          </p>
        </div>

        <Card className="md:col-span-2">
          <form onSubmit={terapkanFilter} className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
            <Input
              label="Dari tanggal"
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
            <Input
              label="Sampai tanggal"
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <Button type="submit" variant="secondary" loading={loadingList}>
              Terapkan
            </Button>
          </form>
        </Card>
      </div>

      <Card title="Pengeluaran operasional">
        {loadingList ? (
          <div className="flex justify-center py-8 text-emerald-800">
            <Spinner className="h-6 w-6" />
          </div>
        ) : data?.expenses?.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Belum ada pengeluaran pada periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Tanggal</th>
                  <th className="py-2.5 pr-3">Kategori</th>
                  <th className="py-2.5 pr-3">Keterangan</th>
                  <th className="py-2.5 pr-3">Dicatat oleh</th>
                  <th className="py-2.5 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.expenses.map((item) => (
                  <tr key={item.id_pengeluaran} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap py-3 pr-3 text-slate-600">
                      {formatTanggal(item.tanggal)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        {item.kategori}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-slate-900">
                      {item.keterangan || <span className="text-slate-400">-</span>}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 text-slate-600">
                      {item.nama_pencatat || '-'}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right font-semibold text-slate-900">
                      {formatRupiah(item.nominal)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 font-bold text-slate-900">
                  <td colSpan={4} className="py-3 pr-3">
                    Total pengeluaran operasional
                  </td>
                  <td className="whitespace-nowrap py-3 text-right text-emerald-900">
                    {formatRupiah(totalPengeluaran)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}