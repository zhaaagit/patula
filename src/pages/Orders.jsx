import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getOrders } from '../lib/api.js';
import { formatRupiah, formatTanggal } from '../lib/format.js';
import { Card, Input, Spinner } from '../components/ui/index.js';
import StatusBadge from '../components/order/StatusBadge.jsx';

const TAB = [
  { key: 'Proses', label: 'Proses', filter: { status: 'Proses' } },
  // BR-17: teknisi mengambil job sendiri
  { key: 'tersedia', label: 'Job tersedia', filter: { job: 'tersedia' } },
  { key: 'jobsaya', label: 'Job saya', filter: { job: 'saya' } },
  { key: 'Selesai', label: 'Selesai', filter: { status: 'Selesai' } },
  { key: 'saya', label: 'Antar-jemput saya', filter: { pengantar: 'me' } },
];

export default function Orders() {
  const [tab, setTab] = useState('Proses');
  const [q, setQ] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [orders, setOrders] = useState(null);
  const [memuat, setMemuat] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let batal = false;
    setMemuat(true);
    setError('');
    const t = setTimeout(
      async () => {
        try {
          const f = TAB.find((x) => x.key === tab).filter;
          const r = await getOrders({ ...f, q: q.trim(), from, to });
          if (!batal) setOrders(r.orders);
        } catch (e) {
          if (!batal) setError(e.message);
        } finally {
          if (!batal) setMemuat(false);
        }
      },
      q ? 350 : 0
    );
    return () => {
      batal = true;
      clearTimeout(t);
    };
  }, [tab, q, from, to]);

  // Daftar lama tetap tampil saat filter berganti supaya layar tidak berkedip;
  // spinner hanya muncul pada pemuatan pertama.
  const tampilMemuat = memuat && orders === null;

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Order</h1>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-200 p-1" role="tablist">
        {TAB.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`min-h-[44px] flex-1 shrink-0 whitespace-nowrap rounded-lg px-3 text-sm font-semibold ${
              tab === t.key ? 'bg-white text-blue-700 shadow' : 'text-slate-600'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <Input
        type="search"
        placeholder="Cari no. nota, nama, atau no. HP"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Cari order"
      />
      <div className="grid grid-cols-2 gap-2">
        <Input label="Dari tanggal" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} />
        <Input label="Sampai tanggal" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} />
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}
      {tampilMemuat && (
        <div className="flex justify-center py-8 text-blue-600">
          <Spinner className="h-7 w-7" />
        </div>
      )}
      {orders?.length === 0 && !tampilMemuat && <p className="py-8 text-center text-slate-500">Tidak ada order.</p>}
      <ul className={`space-y-2 transition-opacity ${memuat && orders ? 'opacity-60' : ''}`}>
        {orders?.map((o) => (
          <li key={o.id_order}>
            <Link to={`/orders/${o.id_order}`} className="block">
              <Card className="hover:border-blue-300">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{o.id_order}</p>
                    <p className="truncate text-sm text-slate-700">{o.pelanggan?.nama}</p>
                  </div>
                  <StatusBadge status={o.status} />
                </div>
                <p className="mt-1 truncate text-sm text-slate-500">
                  {o.jumlah_item} item · {o.ringkasan_item}
                </p>
                {o.status === 'Proses' && (
                  <p className={`text-xs ${o.jumlah_sudah === o.jumlah_item ? 'font-semibold text-green-700' : 'text-slate-500'}`}>
                    {o.jumlah_sudah === o.jumlah_item
                      ? 'Semua treatment sudah dikerjakan · menunggu QA owner'
                      : `${o.jumlah_sudah}/${o.jumlah_item} treatment dikerjakan`}
                  </p>
                )}
                {o.status === 'Proses' && (o.jumlah_tersedia > 0 || o.jumlah_job_saya > 0) && (
                  <p className="text-xs font-semibold text-blue-700">
                    {[
                      o.jumlah_tersedia > 0 && `${o.jumlah_tersedia} job belum diambil`,
                      o.jumlah_job_saya > 0 && `${o.jumlah_job_saya} job saya belum dikerjakan`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                )}
                <div className="mt-1 flex justify-between text-sm">
                  <span className="text-slate-500">{formatTanggal(o.tanggal_masuk)}</span>
                  <span className="font-semibold">{formatRupiah(o.total)}</span>
                </div>
              </Card>
            </Link>
          </li>
        ))}
      </ul>

      <Link
        to="/orders/baru"
        className="fixed bottom-20 right-4 z-30 inline-flex min-h-[48px] items-center rounded-full bg-blue-600 px-5 font-semibold text-white shadow-lg hover:bg-blue-700 lg:bottom-6 lg:right-6"
      >
        + Order Baru
      </Link>
    </div>
  );
}
