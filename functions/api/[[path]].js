// Router catch-all untuk semua endpoint /api/* (PRD §11).
// Tahap 1: semua endpoint membalas 501. Handler diisi bertahap (Tahap 4–8).

export function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers },
  });
}

const notImplemented = () => json({ error: 'Endpoint belum dibuat' }, 501);

// [method, pola path (tanpa awalan /api/), handler]
const routes = [
  ['POST', 'login', notImplemented],
  ['POST', 'logout', notImplemented],
  ['GET', 'me', notImplemented],

  ['GET', 'services', notImplemented],
  ['POST', 'services', notImplemented],
  ['PATCH', 'services/:id', notImplemented],

  ['GET', 'customers', notImplemented],
  ['POST', 'customers', notImplemented],

  ['GET', 'orders', notImplemented],
  ['POST', 'orders', notImplemented],
  ['GET', 'orders/:id', notImplemented],
  ['PATCH', 'orders/:id', notImplemented],
  ['GET', 'orders/:id/nota', notImplemented],

  ['POST', 'upload', notImplemented],
  ['GET', 'foto/*', notImplemented],

  ['GET', 'expenses', notImplemented],
  ['POST', 'expenses', notImplemented],

  ['GET', 'fees/me', notImplemented],

  ['GET', 'reports', notImplemented],
  ['GET', 'reports/export', notImplemented],

  ['GET', 'users', notImplemented],
  ['POST', 'users', notImplemented],
  ['PATCH', 'users/:id', notImplemented],
];

// Cocokkan path dengan pola. ':x' = satu segmen, '*' di akhir = sisa path (untuk kunci foto).
function matchPath(pattern, path) {
  const p = pattern.split('/');
  const s = path.split('/');
  const params = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i] === '*') {
      const rest = s.slice(i).join('/');
      if (!rest) return null;
      params.rest = rest;
      return params;
    }
    if (i >= s.length) return null;
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(s[i]);
    else if (p[i] !== s[i]) return null;
  }
  return p.length === s.length ? params : null;
}

export async function onRequest(context) {
  const { request } = context;
  const url = new URL(request.url);
  const path = url.pathname.replace(/^\/api\/?/, '').replace(/\/+$/, '');

  let pathFound = false;
  for (const [method, pattern, handler] of routes) {
    const params = matchPath(pattern, path);
    if (!params) continue;
    pathFound = true;
    if (method !== request.method) continue;
    try {
      return await handler({ ...context, url, params });
    } catch (err) {
      console.error(err);
      return json({ error: 'Terjadi kesalahan di server' }, 500);
    }
  }
  if (pathFound) return json({ error: 'Metode tidak diizinkan' }, 405);
  return json({ error: 'Endpoint tidak ditemukan' }, 404);
}
