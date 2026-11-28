import { useEffect, useMemo } from 'react';
import { Button, Card, Input, Select } from '../ui/index.js';
import { formatRupiah } from '../../lib/format.js';

/**
 * Satu barang (sepatu/tas/topi…) dengan satu atau banyak treatment (BR-15).
 * Jenis barang dan foto diisi sekali per barang; layanan dan teknisi diisi per treatment.
 */
export default function BarangCard({ nomor, barang, services, staff, onChange, onChangeTreatment, onAddTreatment, onRemoveTreatment, onRemove, canRemove }) {
  const preview = useMemo(() => (barang.file ? URL.createObjectURL(barang.file) : null), [barang.file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);

  return (
    <Card
      title={`Barang ${nomor}`}
      actions={
        canRemove && (
          <Button variant="ghost" className="!text-red-600" onClick={onRemove}>
            Hapus barang
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <Input
          label="Jenis barang"
          placeholder="mis. Sneakers putih"
          maxLength={100}
          value={barang.jenis_barang}
          onChange={(e) => onChange({ jenis_barang: e.target.value })}
        />
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Foto kondisi awal (opsional)</span>
          {preview && <img src={preview} alt="Pratinjau foto" className="mb-2 h-32 rounded-lg object-cover" />}
          <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            {barang.file ? 'Ganti foto' : 'Ambil / pilih foto'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => onChange({ file: e.target.files?.[0] ?? null })}
            />
          </label>
        </div>

        {barang.treatments.map((t, i) => {
          const layanan = services.find((s) => s.id_layanan === t.id_layanan);
          return (
            <div key={t.key} className="space-y-3 rounded-lg border border-slate-200 p-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-700">Treatment {i + 1}</span>
                {barang.treatments.length > 1 && (
                  <Button variant="ghost" className="!text-red-600" onClick={() => onRemoveTreatment(t.key)}>
                    Hapus
                  </Button>
                )}
              </div>
              <Select label="Layanan" value={t.id_layanan} onChange={(e) => onChangeTreatment(t.key, { id_layanan: e.target.value })}>
                <option value="">— Pilih layanan —</option>
                {services.map((s) => (
                  <option key={s.id_layanan} value={s.id_layanan}>
                    {s.nama_layanan} — {formatRupiah(s.harga)}
                  </option>
                ))}
              </Select>
              {layanan && <p className="text-sm text-slate-600">Harga: {formatRupiah(layanan.harga)}</p>}
              <Select label="Teknisi (boleh diisi nanti)" value={t.id_teknisi} onChange={(e) => onChangeTreatment(t.key, { id_teknisi: e.target.value })}>
                <option value="">— Belum ditentukan —</option>
                {staff.map((u) => (
                  <option key={u.id_pengguna} value={u.id_pengguna}>
                    {u.nama}
                  </option>
                ))}
              </Select>
            </div>
          );
        })}
        <Button variant="secondary" block onClick={onAddTreatment}>
          + Tambah treatment untuk barang ini
        </Button>
      </div>
    </Card>
  );
}
