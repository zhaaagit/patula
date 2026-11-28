# NOTES — untuk A2

- **Layanan (API Tahap 5):** backend kini menolak nama layanan dobel (`409 { error: 'Nama layanan sudah dipakai' }`, tanpa beda huruf besar/kecil, termasuk layanan nonaktif) dan `fee_teknisi` > `harga` (`400 { error: 'Fee teknisi tidak boleh melebihi harga' }`). Form di `src/pages/Services` sebaiknya menampilkan `error` ini.
- `src/lib/mock.js` (`createService`/`updateService`) belum meniru dua aturan di atas; sesuaikan agar `npm run dev` berperilaku sama dengan backend.
