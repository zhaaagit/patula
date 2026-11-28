import { useEffect, useMemo } from 'react';
import { Button, Card, Input, Select } from '../ui/index.js';
import { formatRupiah } from '../../lib/format.js';

/** Satu item order: layanan, jenis barang, teknisi (opsional), foto (kamera HP). */
export default function ItemCard({ nomor, item, services, staff, onChange, onRemove, canRemove }) {
  const preview = useMemo(() => (item.file ? URL.createObjectURL(item.file) : null), [item.file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  const layanan = services.find((s) => s.id_layanan === item.id_layanan);

  return (
    <Card
      title={`Item ${nomor}`}
      actions={
        canRemove && (
          <Button variant="ghost" className="!text-red-600" onClick={onRemove}>
            Hapus
          </Button>
        )
      }
    >
      <div className="space-y-3">
        <Select label="Layanan" value={item.id_layanan} onChange={(e) => onChange({ id_layanan: e.target.value })}>
          <option value="">— Pilih layanan —</option>
          {services.map((s) => (
            <option key={s.id_layanan} value={s.id_layanan}>
              {s.nama_layanan} — {formatRupiah(s.harga)}
            </option>
          ))}
        </Select>
        {layanan && <p className="text-sm text-slate-600">Harga: {formatRupiah(layanan.harga)}</p>}
        <Input
          label="Jenis barang"
          placeholder="mis. Sneakers putih"
          maxLength={100}
          value={item.jenis_barang}
          onChange={(e) => onChange({ jenis_barang: e.target.value })}
        />
        <Select label="Teknisi (boleh diisi nanti)" value={item.id_teknisi} onChange={(e) => onChange({ id_teknisi: e.target.value })}>
          <option value="">— Belum ditentukan —</option>
          {staff.map((u) => (
            <option key={u.id_pengguna} value={u.id_pengguna}>
              {u.nama}
            </option>
          ))}
        </Select>
        <div>
          <span className="mb-1 block text-sm font-medium text-slate-700">Foto kondisi awal (opsional)</span>
          {preview && <img src={preview} alt="Pratinjau foto" className="mb-2 h-32 rounded-lg object-cover" />}
          <label className="inline-flex min-h-[44px] cursor-pointer items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-800 hover:bg-slate-50">
            {item.file ? 'Ganti foto' : 'Ambil / pilih foto'}
            <input
              type="file"
              accept="image/*"
              capture="environment"
              className="sr-only"
              onChange={(e) => onChange({ file: e.target.files?.[0] ?? null })}
            />
          </label>
        </div>
      </div>
    </Card>
  );
}
