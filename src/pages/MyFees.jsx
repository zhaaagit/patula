import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { getMyFees } from '../lib/api.js';
import { formatRupiah, formatTanggal } from '../lib/format.js';
import { Button, Card, Input, Spinner, useToast } from '../components/ui/index.js';

export default function MyFees() {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [filterJenis, setFilterJenis] = useState('semua'); // 'semua' | 'fee' | 'ongkir'

  const muatData = useCallback(async (filter = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await getMyFees(filter);
      setData(res);
      setFrom(res.from);
      setTo(res.to);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muatData();
  }, [muatData]);

  const rincianTampil = useMemo(() => {
    if (!data?.rincian) return [];
    if (filterJenis === 'semua') return data.rincian;
    return data.rincian.filter((r) => r.jenis === filterJenis);
  }, [data, filterJenis]);

  const terapkanFilter = (e) => {
    e.preventDefault();
    if (from && to && from > to) {
      toast.error('Tanggal awal tidak boleh melebihi tanggal akhir');
      return;
    }
    muatData({ from, to });
  };

  if (!data && loading) {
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
      <div>
        <h1 className="text-xl font-bold text-slate-900">Fee &amp; Ongkir Saya</h1>
        <p className="text-xs text-slate-500">
          Akumulasi hak fee pengerjaan dan ongkir antar-jemput dari order yang sudah selesai
        </p>
      </div>

      <Card>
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
          <Button type="submit" variant="secondary" loading={loading}>
            Terapkan
          </Button>
        </form>
      </Card>

      {/* Kartu Ringkasan Hijau sesuai desain Figma 02 */}
      <div className="rounded-xl bg-emerald-900 p-5 text-white shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-wider text-emerald-200">
          FEE &amp; ONGKIR SAYA
        </p>
        <p className="mt-1 text-3xl font-bold tracking-tight">{formatRupiah(data.total)}</p>
        <p className="mt-1 text-xs text-emerald-200">
          {formatTanggal(data.from)} – {formatTanggal(data.to)}
        </p>

        <div className="mt-4 space-y-2 border-t border-emerald-800 pt-4 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-emerald-100">Fee layanan</span>
            <span className="font-semibold">{formatRupiah(data.total_fee)}</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-emerald-100">Ongkir saya</span>
            <span className="font-semibold">{formatRupiah(data.total_ongkir)}</span>
          </div>
        </div>

        <div className="mt-4 rounded-lg bg-emerald-950/60 px-3.5 py-2.5 text-xs leading-relaxed text-emerald-100">
          Hanya kamu yang dapat melihat rincian ini. Fee tercatat saat order berstatus Selesai.
        </div>
      </div>

      <Card title="Rincian hak fee & ongkir">
        <div className="mb-3 flex flex-wrap gap-1.5">
          {[
            { id: 'semua', label: `Semua (${data.rincian.length})` },
            {
              id: 'fee',
              label: `Fee layanan (${data.rincian.filter((r) => r.jenis === 'fee').length})`,
            },
            {
              id: 'ongkir',
              label: `Ongkir (${data.rincian.filter((r) => r.jenis === 'ongkir').length})`,
            },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterJenis(tab.id)}
              className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition ${
                filterJenis === tab.id
                  ? 'bg-emerald-900 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="flex justify-center py-8 text-emerald-800">
            <Spinner className="h-6 w-6" />
          </div>
        ) : rincianTampil.length === 0 ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Belum ada catatan fee atau ongkir pada periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Tanggal Selesai</th>
                  <th className="py-2.5 pr-3">No. Nota</th>
                  <th className="py-2.5 pr-3">Jenis</th>
                  <th className="py-2.5 text-right">Nominal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rincianTampil.map((item) => (
                  <tr key={item.id_fee} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap py-3 pr-3 text-slate-600">
                      {formatTanggal(item.tanggal)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 font-medium">
                      <Link
                        to={`/orders/${encodeURIComponent(item.id_order)}`}
                        className="text-emerald-900 hover:underline"
                      >
                        {item.id_order}
                      </Link>
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                          item.jenis === 'fee'
                            ? 'bg-emerald-100 text-emerald-900'
                            : 'bg-amber-100 text-amber-900'
                        }`}
                      >
                        {item.jenis === 'fee' ? 'Fee layanan' : 'Ongkir'}
                      </span>
                    </td>
                    <td className="whitespace-nowrap py-3 text-right font-semibold text-slate-900">
                      {formatRupiah(item.nominal)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}