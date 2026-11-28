import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { createOrder, getServices, getStaff } from '../lib/api.js';
import { useAuth } from '../lib/auth.jsx';
import { formatRupiah, LABEL_JENIS_ANTAR } from '../lib/format.js';
import { AREA_GRATIS_KETERANGAN } from '../../server/rules.js';
import { Button, Card, Input, Select, Spinner, useToast } from '../components/ui/index.js';
import CustomerPicker from '../components/order/CustomerPicker.jsx';
import BarangCard from '../components/order/BarangCard.jsx';
import { kompresDanUnggah } from '../components/order/photo.js';

let seq = 0;
const treatmentKosong = () => ({ key: ++seq, id_layanan: '', id_teknisi: '' });
const barangKosong = () => ({ key: ++seq, jenis_barang: '', file: null, treatments: [treatmentKosong()] });

export default function OrderNew() {
  const { user } = useAuth();
  const toast = useToast();
  const [services, setServices] = useState([]);
  const [staff, setStaff] = useState([]);
  const [siap, setSiap] = useState(false);
  const [pelanggan, setPelanggan] = useState(null);
  const [barangList, setBarangList] = useState([barangKosong()]);
  const [jenis, setJenis] = useState('ambil_sendiri');
  const [ongkir, setOngkir] = useState('');
  const [pengantar, setPengantar] = useState(user.id_pengguna);
  const [bayar, setBayar] = useState('Cash');
  const [menyimpan, setMenyimpan] = useState(false);
  const [error, setError] = useState('');
  const [hasil, setHasil] = useState(null);
  const kunci = useRef(false); // cegah klik ganda sebelum state sempat berubah

  useEffect(() => {
    Promise.all([getServices(), getStaff()])
      .then(([s, u]) => {
        setServices(s.services);
        setStaff(u.staff);
        setSiap(true);
      })
      .catch((e) => setError(e.message));
  }, []);

  const antar = jenis !== 'ambil_sendiri';
  const berbayar = jenis === 'antar_berbayar';
  // Daftar datar untuk API: satu baris per treatment, dikelompokkan lewat barang_ke (BR-15).
  const items = barangList.flatMap((b, bi) =>
    b.treatments.map((t) => ({ ...t, jenis_barang: b.jenis_barang, barang_ke: bi + 1, barang: b })),
  );
  const subtotal = items.reduce((n, it) => n + (services.find((s) => s.id_layanan === it.id_layanan)?.harga ?? 0), 0);
  const ongkirNum = berbayar ? Number(ongkir) || 0 : 0;
  const total = subtotal + ongkirNum;

  const ubahBarang = (key, patch) => setBarangList((l) => l.map((b) => (b.key === key ? { ...b, ...patch } : b)));
  const ubahTreatment = (keyBarang, keyT, patch) =>
    setBarangList((l) =>
      l.map((b) => (b.key === keyBarang ? { ...b, treatments: b.treatments.map((t) => (t.key === keyT ? { ...t, ...patch } : t)) } : b)),
    );
  const tambahTreatment = (keyBarang) =>
    setBarangList((l) => l.map((b) => (b.key === keyBarang ? { ...b, treatments: [...b.treatments, treatmentKosong()] } : b)));
  const hapusTreatment = (keyBarang, keyT) =>
    setBarangList((l) => l.map((b) => (b.key === keyBarang ? { ...b, treatments: b.treatments.filter((t) => t.key !== keyT) } : b)));

  const validasi = () => {
    if (!pelanggan) return 'Pilih atau tambah pelanggan dulu';
    for (const [bi, b] of barangList.entries()) {
      if (!b.jenis_barang.trim()) return `Barang ${bi + 1}: isi jenis barang`;
      for (const [ti, t] of b.treatments.entries()) {
        if (!t.id_layanan) return `Barang ${bi + 1}, treatment ${ti + 1}: pilih layanan`;
      }
    }
    if (antar && !pengantar) return 'Pilih pengantar';
    if (berbayar && !(Number.isInteger(Number(ongkir)) && Number(ongkir) > 0)) return 'Ongkir harus berupa angka lebih dari 0';
    return '';
  };

  const simpan = async () => {
    if (kunci.current) return;
    const msg = validasi();
    setError(msg);
    if (msg) return;
    kunci.current = true;
    setMenyimpan(true);
    try {
      const r = await createOrder({
        id_pelanggan: pelanggan.id_pelanggan,
        items: items.map((it) => ({
          id_layanan: it.id_layanan,
          jenis_barang: it.jenis_barang.trim(),
          id_teknisi: it.id_teknisi || null,
          barang_ke: it.barang_ke,
        })),
        jenis_antar: jenis,
        ongkir: ongkirNum,
        id_pengantar: antar ? pengantar : null,
        metode_bayar: bayar,
      });
      // Foto tidak memblokir order: kegagalan dicatat lalu bisa diulang.
      // Foto per barang: diunggah lewat treatment pertama barang itu.
      const fotoGagal = [];
      for (const [bi, b] of barangList.entries()) {
        if (!b.file) continue;
        const i = items.findIndex((it) => it.barang_ke === bi + 1);
        try {
          await kompresDanUnggah(r.id_order, r.items[i].id_detail, b.file);
        } catch (e) {
          fotoGagal.push({ idx: bi, id_detail: r.items[i].id_detail, file: b.file, pesan: e.message });
        }
      }
      setHasil({ ...r, fotoGagal });
    } catch (e) {
      setError(e.message);
      kunci.current = false;
    } finally {
      setMenyimpan(false);
    }
  };

  const ulangFoto = async () => {
    setMenyimpan(true);
    const sisa = [];
    for (const f of hasil.fotoGagal) {
      try {
        await kompresDanUnggah(hasil.id_order, f.id_detail, f.file);
      } catch (e) {
        sisa.push({ ...f, pesan: e.message });
      }
    }
    setHasil({ ...hasil, fotoGagal: sisa });
    setMenyimpan(false);
    if (sisa.length === 0) toast.sukses('Semua foto terunggah');
  };

  if (hasil) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-bold text-slate-900">Order tersimpan</h1>
        <Card>
          <p className="text-lg font-semibold">{hasil.id_order}</p>
          <p className="text-sm text-slate-600">{pelanggan.nama}</p>
          <ul className="mt-3 space-y-1 text-sm">
            {items.map((it, i) => (
              <li key={it.key} className="flex justify-between gap-2">
                <span>
                  {i + 1}. {services.find((s) => s.id_layanan === it.id_layanan)?.nama_layanan} – {it.jenis_barang}
                </span>
                <span>{formatRupiah(hasil.items[i].harga)}</span>
              </li>
            ))}
          </ul>
          <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
            <Baris k="Subtotal" v={formatRupiah(hasil.subtotal)} />
            <Baris k="Ongkir" v={formatRupiah(hasil.ongkir)} />
            <Baris k="Total" v={formatRupiah(hasil.total)} tebal />
          </div>
        </Card>
        {hasil.fotoGagal.length > 0 && (
          <Card className="border-amber-300 bg-amber-50">
            <p className="text-sm font-medium text-amber-900">
              {hasil.fotoGagal.length} foto gagal diunggah (order tetap tersimpan).
            </p>
            <p className="text-xs text-amber-800">{hasil.fotoGagal[0].pesan}</p>
            <Button className="mt-2" variant="secondary" loading={menyimpan} onClick={ulangFoto}>
              Coba unggah lagi
            </Button>
          </Card>
        )}
        <Button block onClick={() => window.open(hasil.wa_url, '_blank', 'noopener')}>
          Kirim Nota WA
        </Button>
        <Link to={`/orders/${hasil.id_order}`} className="block">
          <Button variant="secondary" block>
            Lihat detail order
          </Button>
        </Link>
        <Button variant="ghost" block onClick={() => window.location.assign('/orders/baru')}>
          Buat order lagi
        </Button>
      </div>
    );
  }

  if (!siap) {
    return (
      <div className="flex justify-center py-12 text-blue-600">
        {error ? <p className="text-sm text-red-600">{error}</p> : <Spinner className="h-7 w-7" />}
      </div>
    );
  }

  return (
    <div className="space-y-4 pb-4">
      <h1 className="text-xl font-bold text-slate-900">Order Baru</h1>
      <CustomerPicker value={pelanggan} onChange={setPelanggan} />

      {barangList.map((b, i) => (
        <BarangCard
          key={b.key}
          nomor={i + 1}
          barang={b}
          services={services}
          staff={staff}
          canRemove={barangList.length > 1}
          onChange={(p) => ubahBarang(b.key, p)}
          onChangeTreatment={(kt, p) => ubahTreatment(b.key, kt, p)}
          onAddTreatment={() => tambahTreatment(b.key)}
          onRemoveTreatment={(kt) => hapusTreatment(b.key, kt)}
          onRemove={() => setBarangList((l) => l.filter((x) => x.key !== b.key))}
        />
      ))}
      <Button variant="secondary" block onClick={() => setBarangList((l) => [...l, barangKosong()])}>
        + Tambah barang
      </Button>

      <Card title="Antar-jemput">
        <div className="space-y-3">
          <Select label="Jenis" value={jenis} onChange={(e) => setJenis(e.target.value)}>
            {Object.entries(LABEL_JENIS_ANTAR).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          {AREA_GRATIS_KETERANGAN && <p className="text-xs text-slate-500">{AREA_GRATIS_KETERANGAN}</p>}
          {antar && (
            <Select label="Pengantar" value={pengantar} onChange={(e) => setPengantar(e.target.value)}>
              <option value="">— Pilih pengantar —</option>
              {staff.map((u) => (
                <option key={u.id_pengguna} value={u.id_pengguna}>
                  {u.nama}
                </option>
              ))}
            </Select>
          )}
          <Input
            label="Ongkir (Rp)"
            inputMode="numeric"
            disabled={!berbayar}
            value={berbayar ? ongkir : '0'}
            onChange={(e) => setOngkir(e.target.value.replace(/\D/g, ''))}
            hint={berbayar ? 'Ketik sesuai estimasi harga ojol' : 'Terkunci 0 untuk jenis ini'}
          />
        </div>
      </Card>

      <Card title="Pembayaran">
        <Select label="Metode bayar" value={bayar} onChange={(e) => setBayar(e.target.value)}>
          <option value="Cash">Cash</option>
          <option value="QRIS">QRIS</option>
        </Select>
        <div className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-sm">
          <Baris k="Subtotal" v={formatRupiah(subtotal)} />
          <Baris k="Ongkir" v={formatRupiah(ongkirNum)} />
          <Baris k="Total" v={formatRupiah(total)} tebal />
        </div>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}
      <Button block loading={menyimpan} onClick={simpan}>
        {menyimpan ? 'Menyimpan…' : 'Simpan order'}
      </Button>
    </div>
  );
}

function Baris({ k, v, tebal }) {
  return (
    <div className={`flex justify-between ${tebal ? 'text-base font-bold' : ''}`}>
      <span>{k}</span>
      <span>{v}</span>
    </div>
  );
}
