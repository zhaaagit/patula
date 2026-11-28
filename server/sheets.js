// Akses Google Sheets API v4 lewat REST + fetch + Web Crypto (PRD §9, §10, NFR-03 s.d. NFR-05).
// Satu-satunya pintu ke Google Sheets. Jalan di Cloudflare Workers dan Node ≥ 19 (dipakai seed).

const SHEETS_API = 'https://sheets.googleapis.com/v4/spreadsheets';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/spreadsheets';

// Nama sheet dan urutan kolom persis PRD §10. Jangan diubah tanpa persetujuan.
export const SCHEMA = {
  Pengguna: ['id_pengguna', 'nama', 'username', 'password_hash', 'peran', 'no_hp', 'aktif'],
  Pelanggan: ['id_pelanggan', 'nama', 'no_hp', 'alamat', 'dibuat_pada'],
  Layanan: ['id_layanan', 'nama_layanan', 'harga', 'fee_teknisi', 'aktif'],
  Order: [
    'id_order', 'tanggal_masuk', 'id_pelanggan', 'id_penginput', 'id_pengantar', 'jenis_antar',
    'subtotal', 'ongkir', 'total', 'metode_bayar', 'status', 'tanggal_selesai', 'dibuat_pada',
  ],
  Detail_Order: [
    'id_detail', 'id_order', 'id_layanan', 'id_teknisi', 'jenis_barang', 'harga', 'fee_teknisi', 'foto_key',
    'id_barang', 'status_kerja',
  ],
  Fee_Staf: ['id_fee', 'id_order', 'id_pengguna', 'jenis', 'nominal', 'tanggal'],
  Pengeluaran: [
    'id_pengeluaran', 'tanggal', 'kategori', 'nominal', 'keterangan', 'id_pencatat', 'dibuat_pada',
  ],
};

// Tipe kolom saat dibaca. Kolom lain dibaca sebagai teks (mis. no_hp tetap '628…').
const NUMBER_COLUMNS = new Set(['harga', 'fee_teknisi', 'subtotal', 'ongkir', 'total', 'nominal']);
const BOOLEAN_COLUMNS = new Set(['aktif']);

const RETRY_DELAYS_MS = [1000, 2000, 4000]; // NFR-05

export class SheetsError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'SheetsError';
    this.status = status;
  }
}

// ---------------------------------------------------------------------------
// HTTP + retry
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function errorMessage(res) {
  const text = await res.text().catch(() => '');
  try {
    const body = JSON.parse(text);
    return body.error?.message || body.error_description || body.error || text;
  } catch {
    return text || res.statusText;
  }
}

/** fetch dengan retry 429/5xx maks 3× (jeda 1 s, 2 s, 4 s). Error lain langsung dilempar. */
export async function fetchWithRetry(url, init, label = 'Google API') {
  for (let attempt = 0; ; attempt++) {
    let res;
    try {
      res = await fetch(url, init);
    } catch (err) {
      if (attempt < RETRY_DELAYS_MS.length) {
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw new SheetsError(`${label}: koneksi gagal (${err.message})`, 0);
    }
    if (res.ok) return res;
    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < RETRY_DELAYS_MS.length) {
      await res.body?.cancel?.();
      await sleep(RETRY_DELAYS_MS[attempt]);
      continue;
    }
    const msg = await errorMessage(res);
    const hint = retryable ? ` (gagal setelah ${RETRY_DELAYS_MS.length}× coba ulang)` : '';
    throw new SheetsError(`${label} ${res.status}: ${msg}${hint}`, res.status);
  }
}

// ---------------------------------------------------------------------------
// Token service account (JWT RS256)
// ---------------------------------------------------------------------------

const tokenCache = new Map(); // email → { token, expiresAt }

const textEncoder = new TextEncoder();

function base64url(input) {
  const bytes = typeof input === 'string' ? textEncoder.encode(input) : new Uint8Array(input);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function pemToDer(pem) {
  const b64 = String(pem)
    .replace(/\\n/g, '\n') // secret sering disimpan dengan "\n" literal
    .replace(/-----BEGIN [^-]+-----/, '')
    .replace(/-----END [^-]+-----/, '')
    .replace(/\s+/g, '');
  if (!b64) throw new SheetsError('GOOGLE_SA_PRIVATE_KEY kosong atau bukan PEM', 0);
  const bin = atob(b64);
  const der = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) der[i] = bin.charCodeAt(i);
  return der.buffer;
}

/** Access token OAuth untuk service account; di-cache sampai 1 menit sebelum kedaluwarsa. */
export async function getAccessToken(env) {
  const email = env.GOOGLE_SA_EMAIL;
  if (!email || !env.GOOGLE_SA_PRIVATE_KEY) {
    throw new SheetsError('GOOGLE_SA_EMAIL atau GOOGLE_SA_PRIVATE_KEY belum diisi', 0);
  }
  const cached = tokenCache.get(email);
  if (cached && Date.now() < cached.expiresAt - 60_000) return cached.token;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToDer(env.GOOGLE_SA_PRIVATE_KEY),
    { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const iat = Math.floor(Date.now() / 1000);
  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = base64url(JSON.stringify({ iss: email, scope: SCOPE, aud: TOKEN_URL, iat, exp: iat + 3600 }));
  const unsigned = `${header}.${claims}`;
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, textEncoder.encode(unsigned));
  const assertion = `${unsigned}.${base64url(signature)}`;

  const res = await fetchWithRetry(
    TOKEN_URL,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion,
      }),
    },
    'Token Google',
  );
  const data = await res.json();
  tokenCache.set(email, { token: data.access_token, expiresAt: Date.now() + data.expires_in * 1000 });
  return data.access_token;
}

/** Hanya untuk tes. */
export function _clearTokenCache() {
  tokenCache.clear();
  sheetIdCache.clear();
}

async function sheetsFetch(env, path, init = {}, label = 'Google Sheets') {
  if (!env.SHEET_ID) throw new SheetsError('SHEET_ID belum diisi', 0);
  const token = await getAccessToken(env);
  const res = await fetchWithRetry(
    `${SHEETS_API}/${encodeURIComponent(env.SHEET_ID)}${path}`,
    {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...init.headers,
      },
    },
    label,
  );
  return res.json();
}

// ---------------------------------------------------------------------------
// Konversi nilai
// ---------------------------------------------------------------------------

const quote = (sheetName) => `'${sheetName.replace(/'/g, "''")}'`;

function columnLetter(index) {
  let s = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) {
    s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  }
  return s;
}

function columnsOf(sheetName) {
  const cols = SCHEMA[sheetName];
  if (!cols) throw new SheetsError(`Sheet tidak dikenal: ${sheetName}`, 0);
  return cols;
}

/** Nilai sel dari API → nilai JS (angka = Number, TRUE/FALSE = boolean). */
export function parseCell(column, value) {
  const empty = value === undefined || value === null || value === '';
  if (BOOLEAN_COLUMNS.has(column)) {
    if (empty) return null;
    if (typeof value === 'boolean') return value;
    const s = String(value).trim().toUpperCase();
    if (s === 'TRUE') return true;
    if (s === 'FALSE') return false;
    return null;
  }
  if (NUMBER_COLUMNS.has(column)) {
    if (empty) return null;
    if (typeof value === 'number') return value;
    const n = Number(String(value).trim());
    return Number.isFinite(n) ? n : null;
  }
  if (empty) return '';
  if (typeof value === 'boolean') return value;
  if (value === 'TRUE' || value === 'FALSE') return value === 'TRUE';
  return String(value); // no_hp, id, tanggal tetap teks
}

/** Nilai JS → nilai untuk ditulis. undefined/null = lewati sel (tidak diubah). */
function toCellValue(sheetName, column, value) {
  if (value === undefined || value === null) return null;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new SheetsError(`${sheetName}.${column}: angka tidak valid`, 0);
    return value;
  }
  if (typeof value === 'boolean' || typeof value === 'string') return value;
  throw new SheetsError(`${sheetName}.${column}: tipe ${typeof value} tidak didukung`, 0);
}

/** Objek baris → array nilai sesuai urutan header. Kunci yang tidak ada di header ditolak. */
function rowToValues(sheetName, row) {
  const cols = columnsOf(sheetName);
  for (const key of Object.keys(row)) {
    if (!cols.includes(key)) throw new SheetsError(`Kolom tidak dikenal di ${sheetName}: ${key}`, 0);
  }
  return cols.map((col) => toCellValue(sheetName, col, row[col]));
}

function rowsFromValues(values = []) {
  const [header = [], ...body] = values;
  const cols = header.map((h) => String(h ?? '').trim());
  const rows = [];
  body.forEach((cells, i) => {
    if (!cells || cells.every((c) => c === '' || c === null || c === undefined)) return; // baris kosong
    const obj = {};
    cols.forEach((col, j) => {
      if (col) obj[col] = parseCell(col, cells[j]);
    });
    // Nomor baris di sheet (1 = header). Tidak ikut JSON.stringify.
    Object.defineProperty(obj, '_row', { value: i + 2, enumerable: false });
    rows.push(obj);
  });
  return rows;
}

// ---------------------------------------------------------------------------
// Baca
// ---------------------------------------------------------------------------

/**
 * Satu panggilan values:batchGet untuk beberapa sheet.
 * @returns {Promise<Record<string, object[]>>} { NamaSheet: [objek per baris berdasarkan header] }.
 * Setiap objek punya properti tak-terhitung `_row` (nomor baris di sheet) untuk batchUpdate.
 */
export async function batchGet(env, sheetNames) {
  if (!sheetNames?.length) return {};
  const params = new URLSearchParams({
    valueRenderOption: 'UNFORMATTED_VALUE',
    dateTimeRenderOption: 'FORMATTED_STRING',
    majorDimension: 'ROWS',
  });
  for (const name of sheetNames) params.append('ranges', quote(name));
  const data = await sheetsFetch(env, `/values:batchGet?${params}`, {}, 'Sheets batchGet');
  const result = {};
  sheetNames.forEach((name, i) => {
    result[name] = rowsFromValues(data.valueRanges?.[i]?.values);
  });
  return result;
}

// ---------------------------------------------------------------------------
// Tulis
// ---------------------------------------------------------------------------

/** Tambah baris di akhir sheet (1 request). rows = array objek. */
export async function appendRows(env, sheetName, rows) {
  if (!rows?.length) return null;
  const values = rows.map((r) => rowToValues(sheetName, r).map((v) => (v === null ? '' : v)));
  const params = new URLSearchParams({ valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' });
  return sheetsFetch(
    env,
    `/values/${encodeURIComponent(`${quote(sheetName)}!A1`)}:append?${params}`,
    { method: 'POST', body: JSON.stringify({ majorDimension: 'ROWS', values }) },
    `Sheets append ${sheetName}`,
  );
}

/**
 * Ubah baris yang sudah ada (1 request untuk semua sheet).
 * data = [{ sheet, row, values: {kolom: nilai} }]; `row` = nomor baris sheet (mis. obj._row).
 * Kolom yang tidak disebut tidak diubah.
 */
export async function batchUpdate(env, data) {
  if (!data?.length) return null;
  const body = {
    valueInputOption: 'RAW',
    data: data.map((d) => ({
      range: `${quote(d.sheet)}!A${checkRow(d.row)}`,
      majorDimension: 'ROWS',
      values: [rowToValues(d.sheet, d.values)], // null = sel dilewati oleh API
    })),
  };
  return sheetsFetch(
    env,
    '/values:batchUpdate',
    { method: 'POST', body: JSON.stringify(body) },
    'Sheets batchUpdate',
  );
}

function checkRow(row) {
  if (!Number.isInteger(row) || row < 2) throw new SheetsError(`Nomor baris tidak valid: ${row}`, 0);
  return row;
}

// sheetId numerik tidak berubah, jadi cukup diambil sekali per isolate.
const sheetIdCache = new Map(); // SHEET_ID → { NamaSheet: sheetId }

/** Daftar sheet di spreadsheet: { NamaSheet: sheetId }. */
export async function getSheetIds(env, { refresh = false } = {}) {
  if (!refresh && sheetIdCache.has(env.SHEET_ID)) return sheetIdCache.get(env.SHEET_ID);
  const data = await sheetsFetch(env, '?fields=sheets.properties(sheetId,title)', {}, 'Sheets metadata');
  const ids = Object.fromEntries((data.sheets || []).map((s) => [s.properties.title, s.properties.sheetId]));
  sheetIdCache.set(env.SHEET_ID, ids);
  return ids;
}

function cellData(value) {
  if (value === null) return {};
  if (typeof value === 'number') return { userEnteredValue: { numberValue: value } };
  if (typeof value === 'boolean') return { userEnteredValue: { boolValue: value } };
  return { userEnteredValue: { stringValue: value } }; // teks apa adanya, bukan rumus
}

/**
 * Tulis ke beberapa sheet sekaligus dengan request seminimal mungkin.
 *   append: { NamaSheet: [objek baris] }
 *   update: [{ sheet, row, values }]   (sama seperti batchUpdate)
 *   remove: [{ sheet, row }]           (hapus baris; nomor baris = obj._row saat dibaca)
 * Hanya satu sheet di-append tanpa update/remove → 1 values:append.
 * Hanya update → 1 values:batchUpdate.
 * Selain itu → 1 spreadsheets:batchUpdate (atomik; sheetId di-cache). Penghapusan dikirim
 * paling akhir, dari baris paling bawah, supaya nomor baris update/append tidak bergeser.
 */
export async function batchWrite(env, { append = {}, update = [], remove = [] } = {}) {
  const appendEntries = Object.entries(append).filter(([, rows]) => rows?.length);
  if (!appendEntries.length && !update.length && !remove.length) return null;
  if (!update.length && !remove.length && appendEntries.length === 1) return appendRows(env, ...appendEntries[0]);
  if (!appendEntries.length && !remove.length) return batchUpdate(env, update);

  // Validasi semua data sebelum request apa pun dikirim.
  const prepared = appendEntries.map(([sheet, rows]) => [sheet, rows.map((r) => rowToValues(sheet, r))]);
  const preparedUpdates = update.map((u) => ({ ...u, row: checkRow(u.row), cells: rowToValues(u.sheet, u.values) }));

  const removals = remove.map((r) => ({ ...r, row: checkRow(r.row) }));
  const ids = await getSheetIds(env);
  const sheetId = (name) => {
    if (ids[name] === undefined) throw new SheetsError(`Sheet tidak ditemukan di spreadsheet: ${name}`, 0);
    return ids[name];
  };

  const requests = [];
  for (const u of preparedUpdates) {
    // Pecah jadi potongan kolom berurutan yang diisi, supaya kolom lain tidak terhapus.
    let start = -1;
    for (let c = 0; c <= u.cells.length; c++) {
      const filled = c < u.cells.length && u.cells[c] !== null;
      if (filled && start < 0) start = c;
      if (!filled && start >= 0) {
        requests.push({
          updateCells: {
            start: { sheetId: sheetId(u.sheet), rowIndex: u.row - 1, columnIndex: start },
            rows: [{ values: u.cells.slice(start, c).map(cellData) }],
            fields: 'userEnteredValue',
          },
        });
        start = -1;
      }
    }
  }
  for (const [sheet, rows] of prepared) {
    requests.push({
      appendCells: {
        sheetId: sheetId(sheet),
        rows: rows.map((cells) => ({ values: cells.map(cellData) })),
        fields: 'userEnteredValue',
      },
    });
  }
  for (const r of removals.sort((a, b) => b.row - a.row)) {
    requests.push({
      deleteDimension: { range: { sheetId: sheetId(r.sheet), dimension: 'ROWS', startIndex: r.row - 1, endIndex: r.row } },
    });
  }
  return sheetsFetch(
    env,
    ':batchUpdate',
    { method: 'POST', body: JSON.stringify({ requests }) },
    'Sheets batchWrite',
  );
}

// ---------------------------------------------------------------------------
// Struktur sheet (dipakai seed)
// ---------------------------------------------------------------------------

/**
 * Pastikan ke-7 sheet ada dan baris 1 berisi header persis PRD §10.
 * Sheet yang belum ada dibuat; header kosong diisi; header berbeda → error (tidak ditimpa).
 * @returns {{ created: string[], headersWritten: string[] }}
 */
export async function ensureSheets(env) {
  const names = Object.keys(SCHEMA);
  const ids = await getSheetIds(env, { refresh: true });
  const missing = names.filter((n) => ids[n] === undefined);
  if (missing.length) {
    await sheetsFetch(
      env,
      ':batchUpdate',
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: { properties: { title, gridProperties: { frozenRowCount: 1 } } },
          })),
        }),
      },
      'Sheets addSheet',
    );
    await getSheetIds(env, { refresh: true });
  }

  const params = new URLSearchParams({ valueRenderOption: 'UNFORMATTED_VALUE' });
  for (const n of names) params.append('ranges', `${quote(n)}!1:1`);
  const data = await sheetsFetch(env, `/values:batchGet?${params}`, {}, 'Sheets baca header');

  const toWrite = [];
  names.forEach((name, i) => {
    const header = (data.valueRanges?.[i]?.values?.[0] || []).map((h) => String(h).trim());
    const expected = SCHEMA[name];
    if (header.every((h) => h === '')) {
      toWrite.push({
        range: `${quote(name)}!A1:${columnLetter(expected.length - 1)}1`,
        majorDimension: 'ROWS',
        values: [expected],
      });
    } else if (header.length < expected.length && header.every((h, j) => h === expected[j])) {
      // Kolom baru ditambah di akhir (mis. status_kerja, BR-16): tulis header yang kurang saja.
      toWrite.push({
        range: `${quote(name)}!${columnLetter(header.length)}1:${columnLetter(expected.length - 1)}1`,
        majorDimension: 'ROWS',
        values: [expected.slice(header.length)],
      });
    } else if (header.length !== expected.length || header.some((h, j) => h !== expected[j])) {
      throw new SheetsError(
        `Header sheet ${name} tidak sesuai PRD §10.\n  Ada   : ${header.join(', ')}\n  Harus : ${expected.join(', ')}`,
        0,
      );
    }
  });
  if (toWrite.length) {
    await sheetsFetch(
      env,
      '/values:batchUpdate',
      { method: 'POST', body: JSON.stringify({ valueInputOption: 'RAW', data: toWrite }) },
      'Sheets tulis header',
    );
  }
  return { created: missing, headersWritten: toWrite.map((d) => d.range.split('!')[0].replace(/'/g, '')) };
}
