// Membaca .dev.vars (format dotenv, sama seperti wrangler) untuk skrip Node.
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const DEFAULT_PATH = fileURLToPath(new URL('../.dev.vars', import.meta.url));

export function parseDevVars(text) {
  const env = {};
  const re = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*("(?:\\.|[^"\\])*"|'[^']*'|[^\n#]*)/gm;
  for (const [, key, raw] of text.matchAll(re)) {
    let value = raw.trim();
    if (value.startsWith('"')) {
      value = value.slice(1, -1).replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\');
    } else if (value.startsWith("'")) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

export function loadDevVars(path = DEFAULT_PATH) {
  if (!existsSync(path)) {
    throw new Error(`File ${path} tidak ditemukan. Salin .dev.vars.example ke .dev.vars lalu isi nilainya.`);
  }
  const env = parseDevVars(readFileSync(path, 'utf8'));
  const missing = ['GOOGLE_SA_EMAIL', 'GOOGLE_SA_PRIVATE_KEY', 'SHEET_ID'].filter((k) => !env[k]);
  if (missing.length) throw new Error(`Variabel belum diisi di .dev.vars: ${missing.join(', ')}`);
  return env;
}
