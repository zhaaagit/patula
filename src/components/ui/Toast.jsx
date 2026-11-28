import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';

const ToastContext = createContext(null);

const WARNA = {
  sukses: 'bg-green-600',
  error: 'bg-red-600',
  info: 'bg-slate-800',
};

/** Bungkus aplikasi dengan <ToastProvider>; panggil `const toast = useToast(); toast.sukses('Tersimpan')`. */
export function ToastProvider({ children }) {
  const [items, setItems] = useState([]);
  const seq = useRef(0);

  const tutup = useCallback((id) => setItems((l) => l.filter((t) => t.id !== id)), []);
  const tampil = useCallback(
    (tipe, pesan, ms = 3500) => {
      const id = ++seq.current;
      setItems((l) => [...l, { id, tipe, pesan }]);
      setTimeout(() => tutup(id), ms);
    },
    [tutup]
  );

  const api = useMemo(
    () => ({
      sukses: (m) => tampil('sukses', m),
      error: (m) => tampil('error', m, 5000),
      info: (m) => tampil('info', m),
    }),
    [tampil]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        className="pointer-events-none fixed inset-x-0 top-3 z-50 flex flex-col items-center gap-2 px-3"
        aria-live="polite"
      >
        {items.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => tutup(t.id)}
            className={`pointer-events-auto min-h-[44px] w-full max-w-md rounded-lg px-4 py-2 text-left text-sm font-medium text-white shadow-lg ${WARNA[t.tipe]}`}
          >
            {t.pesan}
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast harus dipakai di dalam <ToastProvider>');
  return ctx;
}
