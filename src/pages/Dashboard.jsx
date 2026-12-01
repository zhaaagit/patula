import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { getReports } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { exportReport } from '../lib/exportXlsx.js';
import { formatRupiah, formatTanggal } from '../lib/format.js';
import { Button, Card, Input, Spinner, useToast } from '../components/ui/index.js';

function labelPendekTanggal(ymd) {
  if (!ymd || ymd.length < 10) return ymd;
  return `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
}

function formatSumbuY(val) {
  if (val === 0) return '0';
  if (val >= 1_000_000) return `${(val / 1_000_000).toFixed(val % 1_000_000 === 0 ? 0 : 1)} jt`;
  if (val >= 1_000) return `${Math.round(val / 1_000)} rb`;
  return String(val);
}

export default function Dashboard() {
  const { user } = useAuth();
  const toast = useToast();

  const [report, setReport] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [exporting, setExporting] = useState(false);

  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');

  const muatLaporan = useCallback(async (filter = {}) => {
    setLoading(true);
    setError('');
    try {
      const res = await getReports(filter);
      setReport(res);
      setFrom(res.from);
      setTo(res.to);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    muatLaporan();
  }, [muatLaporan]);

  const terapkanPeriode = (e) => {
    e.preventDefault();
    if (from && to && from > to) {
      toast.error('Tanggal awal tidak boleh melebihi tanggal akhir');
      return;
    }
    muatLaporan({ from, to });
  };

  const unduhExcel = async () => {
    setExporting(true);
    try {
      await exportReport(from, to);
      toast.sukses('Laporan Excel berhasil diunduh');
    } catch (err) {
      toast.error(err.message || 'Gagal mengekspor laporan Excel');
    } finally {
      setExporting(false);
    }
  };

  if (!report && loading) {
    return (
      <div className="flex justify-center py-12 text-emerald-800">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  if (error && !report) {
    return <p className="text-sm text-red-600">{error}</p>;
  }

  const { ringkasan, pendapatan_harian, pengeluaran_kategori, rekap_staf, layanan_terlaris, jenis_antar } =
    report;

  const totalOrderMasuk =
    (jenis_antar?.ambil_sendiri || 0) +
    (jenis_antar?.antar_gratis || 0) +
    (jenis_antar?.antar_berbayar || 0);

  const totalAktivitasOrder = ringkasan.order_selesai + ringkasan.order_proses;
  const persenSelesai =
    totalAktivitasOrder > 0 ? Math.round((ringkasan.order_selesai / totalAktivitasOrder) * 100) : 0;

  const totalHakFee = rekap_staf.reduce((s, r) => s + r.fee, 0);
  const totalHakOngkir = rekap_staf.reduce((s, r) => s + r.ongkir, 0);

  return (
    <div className="space-y-5">
      {/* Header Gambaran Usaha & Ekspor */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Gambaran usaha</h1>
          <p className="text-xs text-slate-500">
            Halo, {user?.nama || 'Owner'}. Semua angka penting, tanpa rekap manual.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button onClick={unduhExcel} loading={exporting}>
            + Ekspor Excel
          </Button>
        </div>
      </div>

      {/* Filter Periode Laporan */}
      <Card>
        <form
          onSubmit={terapkanPeriode}
          className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between"
        >
          <div>
            <p className="text-xs font-medium text-slate-500">Periode laporan aktif</p>
            <p className="text-sm font-bold text-slate-900">
              {formatTanggal(report.from)} – {formatTanggal(report.to)}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 sm:items-end">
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
          </div>
        </form>
      </Card>

      {/* 4 Kartu Ringkasan KPI (Figma 06 & 07) */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Pendapatan layanan</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatRupiah(ringkasan.pendapatan)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Dari {ringkasan.order_selesai} order selesai
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Biaya operasional</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatRupiah(ringkasan.total_pengeluaran)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Di luar fee &amp; ongkir</p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Fee teknisi</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">
            {formatRupiah(ringkasan.total_fee)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Total fee seluruh tim</p>
        </Card>

        <div className="rounded-xl bg-emerald-900 p-4 text-white shadow-sm">
          <p className="text-xs font-medium text-emerald-200">Laba bersih</p>
          <p className="mt-1 text-2xl font-bold">{formatRupiah(ringkasan.laba_bersih)}</p>
          <p className="mt-1 text-xs text-emerald-200">Pendapatan − biaya − fee</p>
        </div>
      </div>

      {/* Grafik Tren Pendapatan Harian & Ringkasan Order (Figma 06) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Tren pendapatan harian">
          <p className="mb-3 text-xs text-slate-500">
            Pendapatan diakui pada tanggal order berstatus Selesai
          </p>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={pendapatan_harian}
                margin={{ top: 8, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis
                  dataKey="tanggal"
                  tickFormatter={labelPendekTanggal}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={formatSumbuY}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [formatRupiah(value), 'Pendapatan']}
                  labelFormatter={(label) => `Tanggal ${formatTanggal(label)}`}
                  contentStyle={{
                    borderRadius: '0.5rem',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="pendapatan" fill="#14532d" radius={[4, 4, 0, 0]} maxBarSize={28} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>

        <Card title="Ringkasan order">
          <div className="space-y-4">
            <div>
              <p className="text-3xl font-bold text-slate-900">{totalOrderMasuk}</p>
              <p className="text-xs text-slate-500">total order masuk pada periode ini</p>
            </div>

            <div className="h-2.5 w-full overflow-hidden rounded-full bg-amber-100">
              <div
                className="h-full rounded-full bg-emerald-900 transition-all"
                style={{ width: `${persenSelesai}%` }}
              />
            </div>

            <div className="space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-emerald-900" />
                  Selesai (periode ini)
                </span>
                <span className="font-semibold text-slate-900">{ringkasan.order_selesai} order</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-2 text-slate-700">
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-500" />
                  Sedang proses (saat ini)
                </span>
                <span className="font-semibold text-slate-900">{ringkasan.order_proses} order</span>
              </div>
            </div>

            <div className="space-y-1.5 border-t border-slate-100 pt-3 text-xs text-slate-600">
              <div className="flex justify-between">
                <span>Ambil sendiri</span>
                <span className="font-semibold text-slate-800">{jenis_antar.ambil_sendiri}</span>
              </div>
              <div className="flex justify-between">
                <span>Antar-jemput area gratis</span>
                <span className="font-semibold text-slate-800">{jenis_antar.antar_gratis}</span>
              </div>
              <div className="flex justify-between">
                <span>Antar-jemput luar area</span>
                <span className="font-semibold text-slate-800">{jenis_antar.antar_berbayar}</span>
              </div>
            </div>

            <div className="pt-1">
              <Link
                to="/orders"
                className="inline-flex items-center text-xs font-semibold text-emerald-900 hover:underline"
              >
                Lihat seluruh order →
              </Link>
            </div>
          </div>
        </Card>
      </div>

      {/* Rincian Laba Usaha & Breakdown Pengeluaran + Layanan Terlaris (Figma 07) */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <Card title="Rincian laba usaha">
          <p className="mb-3 text-xs text-slate-500">
            Berdasarkan {ringkasan.order_selesai} order selesai
          </p>
          <div className="space-y-2.5 text-sm">
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Pendapatan layanan</span>
              <span className="font-medium text-slate-900">{formatRupiah(ringkasan.pendapatan)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Biaya operasional</span>
              <span className="font-medium text-red-700">
                − {formatRupiah(ringkasan.total_pengeluaran)}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-slate-600">Fee teknisi</span>
              <span className="font-medium text-red-700">− {formatRupiah(ringkasan.total_fee)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-slate-200 pt-3 text-base font-bold">
              <span className="text-slate-900">Laba bersih</span>
              <span
                className={ringkasan.laba_bersih >= 0 ? 'text-emerald-900' : 'text-red-700'}
              >
                {formatRupiah(ringkasan.laba_bersih)}
              </span>
            </div>
          </div>

          <div className="mt-4 rounded-lg bg-emerald-50 p-3 text-xs leading-relaxed text-emerald-950">
            Ongkir <strong>{formatRupiah(ringkasan.total_ongkir)}</strong> diteruskan 100% ke
            pengantar. Tidak dihitung sebagai pendapatan layanan atau laba usaha.
          </div>
        </Card>

        <div className="space-y-4">
          <Card title="Pengeluaran per kategori">
            {pengeluaran_kategori.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">Belum ada pengeluaran pada periode ini.</p>
            ) : (
              <ul className="space-y-2.5 text-sm">
                {pengeluaran_kategori.map((item) => {
                  const pct =
                    ringkasan.total_pengeluaran > 0
                      ? Math.round((item.nominal / ringkasan.total_pengeluaran) * 100)
                      : 0;
                  return (
                    <li key={item.kategori} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700">{item.kategori}</span>
                        <span className="font-semibold text-slate-900">
                          {formatRupiah(item.nominal)} ({pct}%)
                        </span>
                      </div>
                      <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-emerald-800"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>

          <Card title="Layanan terlaris (Top 5)">
            {layanan_terlaris.length === 0 ? (
              <p className="py-3 text-xs text-slate-500">Belum ada data order selesai.</p>
            ) : (
              <ul className="divide-y divide-slate-100 text-sm">
                {layanan_terlaris.map((lay, idx) => (
                  <li key={lay.id_layanan} className="flex items-center justify-between py-2">
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium text-slate-900">
                        {idx + 1}. {lay.nama_layanan}
                      </p>
                      <p className="text-xs text-slate-500">{lay.jumlah} item selesai</p>
                    </div>
                    <span className="whitespace-nowrap font-semibold text-slate-900">
                      {formatRupiah(lay.pendapatan)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>

      {/* Rekap Kinerja Tim: Fee Teknisi & Ongkir Pengantar (Figma 06 & 07) */}
      <Card title="Kinerja tim — Fee teknisi & ongkir pengantar">
        <p className="mb-3 text-xs text-slate-500">
          Rekap hak fee pengerjaan dan ongkir dari order yang berstatus Selesai
        </p>
        {rekap_staf.length === 0 ? (
          <p className="py-4 text-center text-sm text-slate-500">
            Belum ada distribusi fee maupun ongkir pada periode ini.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-semibold text-slate-500">
                  <th className="py-2.5 pr-3">Pengguna</th>
                  <th className="py-2.5 pr-3 text-right">Fee teknisi</th>
                  <th className="py-2.5 pr-3 text-right">Ongkir</th>
                  <th className="py-2.5 text-right">Total hak</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rekap_staf.map((staf) => (
                  <tr key={staf.id_pengguna} className="hover:bg-slate-50">
                    <td className="py-3 pr-3 font-medium text-slate-900">{staf.nama}</td>
                    <td className="whitespace-nowrap py-3 pr-3 text-right text-slate-700">
                      {formatRupiah(staf.fee)}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 text-right text-slate-700">
                      {formatRupiah(staf.ongkir)}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right font-semibold text-emerald-900">
                      {formatRupiah(staf.fee + staf.ongkir)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-slate-200 font-bold text-slate-900">
                  <td className="py-3 pr-3">Total</td>
                  <td className="whitespace-nowrap py-3 pr-3 text-right">
                    {formatRupiah(totalHakFee)}
                  </td>
                  <td className="whitespace-nowrap py-3 pr-3 text-right">
                    {formatRupiah(totalHakOngkir)}
                  </td>
                  <td className="whitespace-nowrap py-3 text-right text-emerald-900">
                    {formatRupiah(totalHakFee + totalHakOngkir)}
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