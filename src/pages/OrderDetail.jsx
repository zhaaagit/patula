import { useCallback, useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { deleteOrder, fotoUrl, getNota, getOrder, getStaff, updateOrder } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatRupiah, formatTanggal, LABEL_JENIS_ANTAR } from '../lib/format.js';
import { Button, Card, Select, Spinner, useToast } from '../components/ui/index.js';
import StatusBadge from '../components/order/StatusBadge.jsx';
import { kompresDanUnggah } from '../components/order/photo.js';

export default function OrderDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const toast = useToast();
  const navigate = useNavigate();
  const [order, setOrder] = useState(null);
  const [staff, setStaff] = useState([]);
  const [error, setError] = useState('');
  const [sibuk, setSibuk] = useState(''); // kunci aksi yang sedang berjalan
  const [fotoVer, setFotoVer] = useState({}); // id_detail → angka untuk memaksa muat ulang gambar

  const muat = useCallback(async () => {
    try {
      // Daftar staf hanya dipakai owner untuk menunjuk/memindahkan teknisi (BR-17).
      const [o, s] = await Promise.all([getOrder(id), user.peran === 'owner' ? getStaff() : null]);
      setOrder(o);
      setStaff(s?.staff ?? []);
    } catch (e) {
      setError(e.message);
    }
  }, [id, user.peran]);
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
  const isOwner = user.peran === 'owner';
  const bisaUbah = !selesai || isOwner;
  const milikSaya = (it) => !!it.id_teknisi && it.id_teknisi === user.id_pengguna;
  const belumTeknisi = order.items.some((it) => !it.id_teknisi);
  // BR-16: treatment ditandai teknisinya; owner menyelesaikan order setelah QA.
  const jumlahSudah = order.items.filter((it) => it.status_kerja === 'Sudah').length;
  const belumDikerjakan = order.items.length - jumlahSudah;
  const bisaTandai = (it) => !selesai && !!it.id_teknisi && (isOwner || it.id_teknisi === user.id_pengguna);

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

  // BR-17: teknisi = akun yang login; backend mengisi id_teknisi dari sesi.
  const ambilJob = (it) =>
    jalankan(`job-${it.id_detail}`, async () => {
      try {
        setOrder(await updateOrder(order.id_order, { items: [{ id_detail: it.id_detail, ambil: true }] }));
        toast.sukses('Job diambil');
      } catch (e) {
        if (e.status === 409) setOrder(await getOrder(order.id_order)); // keduluan orang lain: tampilkan siapa
        throw e;
      }
    });

  const lepasJob = (it) => {
    if (!window.confirm(`Lepas job "${it.nama_layanan}"? Job kembali tersedia untuk teknisi lain.`)) return;
    jalankan(`job-${it.id_detail}`, async () => {
      setOrder(await updateOrder(order.id_order, { items: [{ id_detail: it.id_detail, lepas: true }] }));
      toast.sukses('Job dilepas');
    });
  };

  const ubahStatusKerja = (it, status_kerja) => {
    if (status_kerja === 'Belum' && isOwner && it.id_teknisi !== user.id_pengguna) {
      if (!window.confirm(`Kembalikan "${it.nama_layanan}" ke ${it.nama_teknisi} untuk dikerjakan ulang?`)) return;
    }
    jalankan(`kerja-${it.id_detail}`, async () => {
      setOrder(await updateOrder(order.id_order, { items: [{ id_detail: it.id_detail, status_kerja }] }));
      toast.sukses(status_kerja === 'Sudah' ? 'Ditandai sudah dikerjakan' : 'Dikembalikan ke belum dikerjakan');
    });
  };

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
      status === 'Selesai'
        ? `Hasil semua treatment sudah dicek (QA). Tandai ${order.id_order} selesai?`
        : `Batalkan status Selesai untuk ${order.id_order}?`;
    if (!window.confirm(tanya)) return;
    jalankan('status', async () => {
      setOrder(await updateOrder(order.id_order, { status }));
      toast.sukses(status === 'Selesai' ? 'Order ditandai selesai' : 'Status dikembalikan ke Proses');
    });
  };

  // Hapus order salah input: owner saja, hanya order Proses (order Selesai harus dibatalkan dulu).
  const hapusOrder = () => {
    const jumlah = order.items.length;
    if (
      !window.confirm(
        `Hapus order ${order.id_order} (${jumlah} treatment) secara permanen?\nData order dan baris fee-nya ikut terhapus dan tidak bisa dikembalikan dari aplikasi.`,
      )
    ) {
      return;
    }
    const ketik = window.prompt(`Ketik nomor nota ${order.id_order} untuk konfirmasi hapus:`);
    if (ketik === null) return;
    if (ketik.trim() !== order.id_order) {
      toast.error('Nomor nota tidak cocok, order tidak dihapus');
      return;
    }
    jalankan('hapus', async () => {
      await deleteOrder(order.id_order);
      toast.sukses(`Order ${order.id_order} dihapus`);
      navigate('/orders', { replace: true });
    });
  };

  // BR-15: treatment dikelompokkan per barang; foto milik barang (tersimpan di treatment pertamanya).
  const kelompok = [];
  for (const it of order.items) {
    let g = kelompok.find((x) => x.id_barang === it.id_barang);
    if (!g) kelompok.push((g = { id_barang: it.id_barang, jenis_barang: it.jenis_barang, items: [] }));
    g.items.push(it);
  }

  const gantiFoto = (g, file) =>
    file &&
    jalankan(`foto-${g.id_barang}`, async () => {
      const r = await kompresDanUnggah(order.id_order, g.items[0].id_detail, file);
      setOrder((o) => ({ ...o, items: o.items.map((x) => (x.id_detail === r.id_detail ? { ...x, foto_key: r.foto_key } : x)) }));
      setFotoVer((v) => ({ ...v, [g.id_barang]: Date.now() }));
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

      {kelompok.map((g, gi) => {
        const fotoKey = g.items.find((x) => x.foto_key)?.foto_key;
        return (
          <Card key={g.id_barang} title={`${gi + 1}. ${g.jenis_barang || 'Barang'}`}>
            {fotoKey && (
              <img
                src={`${fotoUrl(fotoKey)}${fotoVer[g.id_barang] ? `?v=${fotoVer[g.id_barang]}` : ''}`}
                alt={`Foto ${g.jenis_barang}`}
                className="max-h-64 rounded-lg object-cover"
                loading="lazy"
              />
            )}
            {bisaUbah && (
              <label className="mt-2 inline-flex min-h-[44px] cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
                {sibuk === `foto-${g.id_barang}` && <Spinner className="h-4 w-4" />}
                {fotoKey ? 'Ganti foto' : 'Tambah foto'}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="sr-only"
                  disabled={!!sibuk}
                  onChange={(e) => {
                    gantiFoto(g, e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            <div className="mt-3 space-y-3">
              {g.items.map((it) => (
                <div key={it.id_detail} className="rounded-lg border border-slate-200 p-3">
                  <div className="flex justify-between gap-2">
                    <p className="text-sm font-medium text-slate-800">{it.nama_layanan}</p>
                    <p className="text-sm font-semibold">{formatRupiah(it.harga)}</p>
                  </div>
                  <StatusKerja status={it.status_kerja} />
                  {it.fee_teknisi !== undefined && (
                    <p className="text-xs text-slate-500">Fee teknisi: {formatRupiah(it.fee_teknisi)}</p>
                  )}
                  <div className="mt-2">
                    {isOwner && !selesai ? (
                      <div className="flex items-end gap-2">
                        <Select
                          className="flex-1"
                          label="Teknisi"
                          value={it.id_teknisi ?? ''}
                          disabled={!!sibuk}
                          onChange={(e) => isiTeknisi(it, e.target.value)}
                        >
                          <option value="">— Belum diambil —</option>
                          {staff.map((u) => (
                            <option key={u.id_pengguna} value={u.id_pengguna}>
                              {u.nama}
                            </option>
                          ))}
                        </Select>
                        {sibuk === it.id_detail && <Spinner className="mb-3 h-5 w-5 text-blue-600" />}
                      </div>
                    ) : (
                      <p className="text-sm">
                        Teknisi: {it.id_teknisi ? (milikSaya(it) ? `${it.nama_teknisi} (Anda)` : it.nama_teknisi ?? '—') : 'belum diambil'}
                      </p>
                    )}
                  </div>
                  {!selesai && !it.id_teknisi && (
                    <Button block className="mt-2" loading={sibuk === `job-${it.id_detail}`} disabled={!!sibuk} onClick={() => ambilJob(it)}>
                      Ambil job
                    </Button>
                  )}
                  {bisaTandai(it) && (
                    <Button
                      block
                      className="mt-2"
                      variant={it.status_kerja === 'Sudah' ? 'secondary' : 'primary'}
                      loading={sibuk === `kerja-${it.id_detail}`}
                      disabled={!!sibuk}
                      onClick={() => ubahStatusKerja(it, it.status_kerja === 'Sudah' ? 'Belum' : 'Sudah')}
                    >
                      {it.status_kerja !== 'Sudah'
                        ? 'Tandai sudah dikerjakan'
                        : isOwner && it.id_teknisi !== user.id_pengguna
                          ? 'Kerjakan ulang'
                          : 'Batalkan tanda dikerjakan'}
                    </Button>
                  )}
                  {!selesai && milikSaya(it) && it.status_kerja !== 'Sudah' && (
                    <Button
                      block
                      className="mt-2"
                      variant="secondary"
                      loading={sibuk === `job-${it.id_detail}`}
                      disabled={!!sibuk}
                      onClick={() => lepasJob(it)}
                    >
                      Lepas job
                    </Button>
                  )}
                </div>
              ))}
            </div>
          </Card>
        );
      })}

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
            <p className="text-sm text-slate-600">
              {jumlahSudah}/{order.items.length} treatment sudah dikerjakan.
              {!isOwner && ' Order diselesaikan owner setelah hasilnya dicek (QA).'}
            </p>
            {isOwner && (
              <>
                {belumTeknisi ? (
                  <p className="text-sm text-amber-700">Masih ada treatment yang belum diambil teknisi.</p>
                ) : (
                  belumDikerjakan > 0 && (
                    <p className="text-sm text-amber-700">
                      Masih ada {belumDikerjakan} treatment yang belum ditandai sudah dikerjakan.
                    </p>
                  )
                )}
                <Button
                  block
                  loading={sibuk === 'status'}
                  disabled={belumTeknisi || belumDikerjakan > 0 || !!sibuk}
                  onClick={() => ubahStatus('Selesai')}
                >
                  Tandai Selesai
                </Button>
              </>
            )}
          </>
        )}
        {selesai && isOwner && (
          <Button block variant="danger" loading={sibuk === 'status'} onClick={() => ubahStatus('Proses')}>
            Batalkan Selesai
          </Button>
        )}
        {!selesai && isOwner && (
          <Button
            block
            variant="danger"
            loading={sibuk === 'hapus'}
            disabled={!!sibuk}
            onClick={hapusOrder}
          >
            Hapus Order
          </Button>
        )}
      </div>
    </div>
  );
}

function StatusKerja({ status }) {
  const sudah = status === 'Sudah';
  return (
    <span
      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${
        sudah ? 'bg-green-100 text-green-800' : 'bg-slate-100 text-slate-600'
      }`}
    >
      {sudah ? 'Sudah dikerjakan' : 'Belum dikerjakan'}
    </span>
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
