import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { fotoUrl, getNota, getOrder, getStaff, updateOrder } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatRupiah, formatTanggal, LABEL_JENIS_ANTAR } from '../lib/format.js';
import { Button, Card, Select, Spinner, useToast } from '../components/ui/index.js';
import StatusBadge from '../components/order/StatusBadge.jsx';
import { kompresDanUnggah } from '../components/order/photo.js';

export default function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const [order, setOrder] = useState(null);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState('');
  const [sibuk, setSibuk] = useState(''); // kunci aksi yang sedang berjalan
  const [fotoVer, setFotoVer] = useState({}); // id_detail → angka untuk memaksa muat ulang gambar

  const muat = useCallback(async () => {
    try {
      const [o, s] = await Promise.all([getOrder(id), getStaff()]);
      setOrder(o);
      setStaff(s.staff);
    } catch (e) {
      setError(e.message);
    }
  }, [id]);
  useEffect(() => {
    muat();
  }, [muat]);

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!order) {
    return (
      <div className="flex justify-center py-12 text-blue-600">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  const selesai = order.status === 'Selesai';
  const bisaUbah = !selesai || user.peran === 'owner';
  const belumTeknisi = order.items.some((it) => !it.id_teknisi);

  const jalankan = async (kunci, fn) => {
    setSibuk(kunci);
    try {
      await fn();
    } catch (e) {
      toast.error(e.message);
    } finally {
      setSibuk('');
    }
  };

  const isiTeknisi = (it, idTeknisi) =>
    jalankan(it.id_detail, async () => {
      setOrder(await updateOrder(order.id_order, { items: [{ id_detail: it.id_detail, id_teknisi: idTeknisi || null }] }));
      toast.sukses('Teknisi disimpan');
    });

  const kirimNota = () =>
    jalankan('nota', async () => {
      const w = window.open('', '_blank'); // dibuka dulu agar tidak diblokir pop-up
      try {
        const { wa_url } = await getNota(order.id_order);
        if (w) w.location.href = wa_url;
        else window.location.href = wa_url;
      } catch (e) {
        w?.close();
        throw e;
      }
    });

  const ubahStatus = (status) => {
    const tanya =
      status === 'Selesai' ? `Tandai ${order.id_order} selesai?` : `Batalkan status Selesai untuk ${order.id_order}?`;
    if (!window.confirm(tanya)) return;
    jalankan('status', async () => {
      setOrder(await updateOrder(order.id_order, { status }));
      toast.sukses(status === 'Selesai' ? 'Order ditandai selesai' : 'Status dikembalikan ke Proses');
    });
  };

  const gantiFoto = (it, file) =>
    file &&
    jalankan(`foto-${it.id_detail}`, async () => {
      const r = await kompresDanUnggah(order.id_order, it.id_detail, file);
      setOrder((o) => ({ ...o, items: o.items.map((x) => (x.id_detail === it.id_detail ? { ...x, foto_key: r.foto_key } : x)) }));
      setFotoVer((v) => ({ ...v, [it.id_detail]: Date.now() }));
      toast.sukses('Foto tersimpan');
    });

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">{order.id_order}</h1>
        <StatusBadge status={order.status} />
      </div>

      <Card title="Pelanggan">
        <p className="font-semibold">{order.pelanggan.nama}</p>
        <p className="text-sm text-slate-600">{order.pelanggan.no_hp}</p>
        {order.pelanggan.alamat && <p className="text-sm text-slate-600">{order.pelanggan.alamat}</p>}
        <p className="mt-2 text-xs text-slate-500">
          Masuk {formatTanggal(order.tanggal_masuk)}
          {selesai && ` · Selesai ${formatTanggal(order.tanggal_selesai)}`} · Diinput {order.nama_penginput}
        </p>
      </Card>

      {order.items.map((it, i) => (
        <Card key={it.id_detail} title={`${i + 1}. ${it.nama_layanan}`}>
          <p className="text-sm text-slate-700">{it.jenis_barang}</p>
          <p className="text-sm font-semibold">{formatRupiah(it.harga)}</p>
          {it.fee_teknisi !== undefined && (
            <p className="text-xs text-slate-500">Fee teknisi: {formatRupiah(it.fee_teknisi)}</p>
          )}
          {it.foto_key && (
            <img
              src={`${fotoUrl(it.foto_key)}${fotoVer[it.id_detail] ? `?v=${fotoVer[it.id_detail]}` : ''}`}
              alt={`Foto ${it.jenis_barang}`}
              className="mt-2 max-h-64 rounded-lg object-cover"
              loading="lazy"
            />
          )}
          <div className="mt-3 space-y-2">
            {bisaUbah ? (
              <div className="flex items-end gap-2">
                <Select
                  className="flex-1"
                  label="Teknisi"
                  value={it.id_teknisi ?? ''}
                  disabled={sibuk === it.id_detail}
                  onChange={(e) => isiTeknisi(it, e.target.value)}
                >
                  <option value="">— Belum ditentukan —</option>
                  {staff.map((u) => (
                    <option key={u.id_pengguna} value={u.id_pengguna}>
                      {u.nama}
                    </option>
                  ))}
                </Select>
                {sibuk === it.id_detail && <Spinner className="mb-3 h-5 w-5 text-blue-600" />}
              </div>
            ) : (
              <p className="text-sm">Teknisi: {it.nama_teknisi ?? '—'}</p>
            )}
            {bisaUbah && (
              <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                {sibuk === `foto-${it.id_detail}` && <Spinner className="h-4 w-4" />}
                {it.foto_key ? 'Ganti foto' : 'Tambah foto'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  disabled={!!sibuk}
                  onChange={(e) => {
                    gantiFoto(it, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
          </div>
        </Card>
      ))}

      <Card title="Pembayaran">
        <div className="space-y-1 text-sm">
          <Baris k="Antar-jemput" v={LABEL_JENIS_ANTAR[order.jenis_antar]} />
          {order.nama_pengantar && <Baris k="Pengantar" v={order.nama_pengantar} />}
          <Baris k="Subtotal" v={formatRupiah(order.subtotal)} />
          <Baris k="Ongkir" v={formatRupiah(order.ongkir)} />
          <Baris k="Metode" v={order.metode_bayar} />
          <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-bold">
            <span>Total</span>
            <span>{formatRupiah(order.total)}</span>
          </div>
        </div>
      </Card>

      <div className="space-y-2">
        <Button block variant="secondary" loading={sibuk === 'nota'} onClick={kirimNota}>
          Kirim Nota WA
        </Button>
        {order.status === 'Proses' && (
          <>
            {belumTeknisi && <p className="text-sm text-amber-700">Isi teknisi semua item dulu sebelum menandai selesai.</p>}
            <Button block loading={sibuk === 'status'} disabled={belumTeknisi || !!sibuk} onClick={() => ubahStatus('Selesai')}>
              Tandai Selesai
            </Button>
          </>
        )}
        {selesai && user.peran === 'owner' && (
          <Button block variant="danger" loading={sibuk === 'status'} onClick={() => ubahStatus('Proses')}>
            Batalkan Selesai
          </Button>
        )}
      </div>
    </div>
  );
}

function Baris({ k, v }) {
  return (
    <div className="flex justify-between gap-2">
      <span className="text-slate-600">{k}</span>
      <span>{v}</span>
    </div>
  );
}
