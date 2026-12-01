import { useEffect, useMemo, useState } from 'react';
import { createService, getServices, updateService } from '../lib/api.js';
import { formatRupiah } from '../lib/format.js';
import { Button, Card, Input, Spinner, useToast } from '../components/ui/index.js';

const FORM_KOSONG = { nama_layanan: '', harga: '', fee_teknisi: '' };
const hitungFee30 = (harga) => Math.round((harga * 0.3) / 100) * 100;

export default function Services() {
  const toast = useToast();
  const [services, setServices] = useState(null);
  const [error, setError] = useState('');
  const [cari, setCari] = useState('');
  const [filterStatus, setFilterStatus] = useState('semua'); // 'semua' | 'aktif' | 'nonaktif'

  const [formBaru, setFormBaru] = useState(null);
  const [errorBaru, setErrorBaru] = useState('');

  const [editId, setEditId] = useState(null);
  const [formEdit, setFormEdit] = useState(FORM_KOSONG);
  const [errorEdit, setErrorEdit] = useState('');

  const [sibuk, setSibuk] = useState('');

  useEffect(() => {
    getServices({ all: true })
      .then((r) => setServices(r.services))
      .catch((e) => setError(e.message));
  }, []);

  const layananTampil = useMemo(() => {
    if (!services) return [];
    const q = cari.trim().toLowerCase();
    return services.filter((s) => {
      if (filterStatus === 'aktif' && !s.aktif) return false;
      if (filterStatus === 'nonaktif' && s.aktif) return false;
      if (q && !s.nama_layanan.toLowerCase().includes(q) && !s.id_layanan.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [services, cari, filterStatus]);

  const gantiItem = (updated) => {
    setServices((prev) => prev.map((x) => (x.id_layanan === updated.id_layanan ? updated : x)));
  };

  const simpanBaru = async (e) => {
    e.preventDefault();
    setErrorBaru('');
    const nama_layanan = formBaru.nama_layanan.trim();
    const harga = Number(formBaru.harga);
    const feeStr = String(formBaru.fee_teknisi ?? '').trim();

    if (!nama_layanan) return setErrorBaru('Nama layanan wajib diisi');
    if (!Number.isInteger(harga) || harga <= 0) return setErrorBaru('Harga harus angka bulat lebih dari 0');

    const payload = { nama_layanan, harga };
    if (feeStr !== '') {
      const fee_teknisi = Number(feeStr);
      if (!Number.isInteger(fee_teknisi) || fee_teknisi < 0) {
        return setErrorBaru('Fee teknisi harus angka bulat ≥ 0');
      }
      if (fee_teknisi > harga) {
        return setErrorBaru('Fee teknisi tidak boleh melebihi harga');
      }
      payload.fee_teknisi = fee_teknisi;
    }

    setSibuk('baru');
    try {
      const created = await createService(payload);
      setServices((prev) => [...prev, created]);
      setFormBaru(null);
      toast.sukses('Layanan berhasil ditambahkan');
    } catch (err) {
      setErrorBaru(err.message);
    } finally {
      setSibuk('');
    }
  };

  const mulaiEdit = (s) => {
    setEditId(s.id_layanan);
    setErrorEdit('');
    setFormEdit({
      nama_layanan: s.nama_layanan,
      harga: String(s.harga),
      fee_teknisi: String(s.fee_teknisi),
    });
  };

  const simpanEdit = async (e, id) => {
    e.preventDefault();
    setErrorEdit('');
    const nama_layanan = formEdit.nama_layanan.trim();
    const harga = Number(formEdit.harga);
    const fee_teknisi = Number(formEdit.fee_teknisi);

    if (!nama_layanan) return setErrorEdit('Nama layanan wajib diisi');
    if (!Number.isInteger(harga) || harga <= 0) return setErrorEdit('Harga harus angka bulat lebih dari 0');
    if (!Number.isInteger(fee_teknisi) || fee_teknisi < 0) {
      return setErrorEdit('Fee teknisi harus angka bulat ≥ 0');
    }
    if (fee_teknisi > harga) {
      return setErrorEdit('Fee teknisi tidak boleh melebihi harga');
    }

    setSibuk(id);
    try {
      const updated = await updateService(id, { nama_layanan, harga, fee_teknisi });
      gantiItem(updated);
      setEditId(null);
      toast.sukses('Perubahan layanan disimpan');
    } catch (err) {
      setErrorEdit(err.message);
    } finally {
      setSibuk('');
    }
  };

  const toggleAktif = async (s) => {
    if (s.aktif && !window.confirm(`Nonaktifkan layanan "${s.nama_layanan}"?`)) return;
    setSibuk(s.id_layanan);
    try {
      const updated = await updateService(s.id_layanan, { aktif: !s.aktif });
      gantiItem(updated);
      toast.sukses(updated.aktif ? 'Layanan diaktifkan kembali' : 'Layanan dinonaktifkan');
    } catch (err) {
      toast.error(err.message);
    } finally {
      setSibuk('');
    }
  };

  if (error) return <p className="text-sm text-red-600">{error}</p>;
  if (!services) {
    return (
      <div className="flex justify-center py-12 text-emerald-800">
        <Spinner className="h-7 w-7" />
      </div>
    );
  }

  const previewHargaBaru = Number(formBaru?.harga);
  const saranFeeBaru = Number.isInteger(previewHargaBaru) && previewHargaBaru > 0 ? hitungFee30(previewHargaBaru) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">Layanan &amp; Harga</h1>
          <p className="text-xs text-slate-500">
            Kelola daftar treatment sepatu dan besaran fee teknisi ({services.length} layanan)
          </p>
        </div>
        {!formBaru && (
          <Button
            onClick={() => {
              setFormBaru(FORM_KOSONG);
              setErrorBaru('');
            }}
          >
            + Tambah layanan
          </Button>
        )}
      </div>

      {formBaru && (
        <Card title="Layanan baru">
          <form onSubmit={simpanBaru} className="space-y-3">
            <Input
              label="Nama layanan"
              placeholder="Contoh: Deep Clean Kids"
              value={formBaru.nama_layanan}
              onChange={(e) => setFormBaru({ ...formBaru, nama_layanan: e.target.value })}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Input
                label="Harga (Rp)"
                inputMode="numeric"
                placeholder="25000"
                value={formBaru.harga}
                onChange={(e) => setFormBaru({ ...formBaru, harga: e.target.value.replace(/\D/g, '') })}
              />
              <Input
                label="Fee teknisi (opsional)"
                inputMode="numeric"
                placeholder={saranFeeBaru ? String(saranFeeBaru) : 'Otomatis 30%'}
                hint={
                  saranFeeBaru
                    ? `Kosongkan untuk otomatis 30% (${formatRupiah(saranFeeBaru)})`
                    : 'Default 30% dari harga dibulatkan ke ratusan terdekat'
                }
                value={formBaru.fee_teknisi}
                onChange={(e) => setFormBaru({ ...formBaru, fee_teknisi: e.target.value.replace(/\D/g, '') })}
              />
            </div>
            {errorBaru && (
              <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorBaru}</p>
            )}
            <div className="flex gap-2">
              <Button type="submit" loading={sibuk === 'baru'}>
                Simpan
              </Button>
              <Button variant="ghost" disabled={sibuk === 'baru'} onClick={() => setFormBaru(null)}>
                Batal
              </Button>
            </div>
          </form>
        </Card>
      )}

      <Card>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div className="flex-1">
            <Input
              label="Cari layanan"
              placeholder="Ketik nama layanan atau kode (LAY-001)..."
              value={cari}
              onChange={(e) => setCari(e.target.value)}
            />
          </div>
          <div className="flex gap-1.5">
            {[
              { id: 'semua', label: 'Semua' },
              { id: 'aktif', label: 'Aktif' },
              { id: 'nonaktif', label: 'Nonaktif' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterStatus(tab.id)}
                className={`min-h-[44px] rounded-lg px-3 py-2 text-xs font-semibold transition ${
                  filterStatus === tab.id
                    ? 'bg-emerald-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </Card>

      {layananTampil.length === 0 ? (
        <Card>
          <p className="py-6 text-center text-sm text-slate-500">Tidak ada layanan yang sesuai filter.</p>
        </Card>
      ) : (
        <ul className="space-y-2">
          {layananTampil.map((s) => {
            const sedangEdit = editId === s.id_layanan;
            const persenFee = s.harga > 0 ? Math.round((s.fee_teknisi / s.harga) * 100) : 0;

            return (
              <li key={s.id_layanan}>
                <Card className={s.aktif ? '' : 'opacity-70'}>
                  {sedangEdit ? (
                    <form onSubmit={(e) => simpanEdit(e, s.id_layanan)} className="space-y-3">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                          Ubah Layanan · {s.id_layanan}
                        </span>
                      </div>
                      <Input
                        label="Nama layanan"
                        value={formEdit.nama_layanan}
                        onChange={(e) => setFormEdit({ ...formEdit, nama_layanan: e.target.value })}
                      />
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <Input
                          label="Harga (Rp)"
                          inputMode="numeric"
                          value={formEdit.harga}
                          onChange={(e) =>
                            setFormEdit({ ...formEdit, harga: e.target.value.replace(/\D/g, '') })
                          }
                        />
                        <div className="space-y-1">
                          <Input
                            label="Fee teknisi (Rp)"
                            inputMode="numeric"
                            value={formEdit.fee_teknisi}
                            onChange={(e) =>
                              setFormEdit({ ...formEdit, fee_teknisi: e.target.value.replace(/\D/g, '') })
                            }
                          />
                          {Number(formEdit.harga) > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setFormEdit({
                                  ...formEdit,
                                  fee_teknisi: String(hitungFee30(Number(formEdit.harga))),
                                })
                              }
                              className="text-xs font-medium text-emerald-800 hover:underline"
                            >
                              Set fee 30% ({formatRupiah(hitungFee30(Number(formEdit.harga)))})
                            </button>
                          )}
                        </div>
                      </div>
                      {errorEdit && (
                        <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{errorEdit}</p>
                      )}
                      <div className="flex gap-2">
                        <Button type="submit" loading={sibuk === s.id_layanan}>
                          Simpan
                        </Button>
                        <Button
                          variant="ghost"
                          disabled={sibuk === s.id_layanan}
                          onClick={() => setEditId(null)}
                        >
                          Batal
                        </Button>
                      </div>
                    </form>
                  ) : (
                    <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-slate-900">{s.nama_layanan}</p>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600">
                            {s.id_layanan}
                          </span>
                          <span
                            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                              s.aktif
                                ? 'bg-emerald-100 text-emerald-900'
                                : 'bg-slate-200 text-slate-600'
                            }`}
                          >
                            {s.aktif ? 'Aktif' : 'Nonaktif'}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-600">
                          <span>
                            Harga: <strong className="text-slate-900">{formatRupiah(s.harga)}</strong>
                          </span>
                          <span>
                            Fee teknisi:{' '}
                            <strong className="text-emerald-900">{formatRupiah(s.fee_teknisi)}</strong>{' '}
                            <span className="text-xs text-slate-500">({persenFee}%)</span>
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-2">
                        <Button variant="secondary" onClick={() => mulaiEdit(s)}>
                          Ubah
                        </Button>
                        <Button
                          variant="secondary"
                          loading={sibuk === s.id_layanan}
                          onClick={() => toggleAktif(s)}
                        >
                          {s.aktif ? 'Nonaktifkan' : 'Aktifkan'}
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}