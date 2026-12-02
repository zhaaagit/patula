import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { clearCache, getMe, login as apiLogin, logout as apiLogout } from './api.js';
import Spinner from '../components/ui/Spinner.jsx';

const AuthContext = createContext(null);

/** Memanggil /api/me saat app dibuka. `user` = null berarti belum login. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let batal = false;
    getMe()
      .then((u) => !batal && setUser(u))
      .catch(() => !batal && setUser(null))
      .finally(() => !batal && setLoading(false));
    return () => {
      batal = true;
    };
  }, []);

  // Sesi habis di tengah pemakaian (401 dari endpoint mana pun) → kembali ke login.
  // Cache GET ikut dikosongkan supaya data pengguna lama tidak tampil ke pengguna berikutnya.
  useEffect(() => {
    const onExpired = () => {
      clearCache();
      setUser(null);
    };
    window.addEventListener('patula:unauthorized', onExpired);
    return () => window.removeEventListener('patula:unauthorized', onExpired);
  }, []);

  const login = useCallback(async (username, password) => {
    await apiLogin(username, password);
    const me = await getMe();
    setUser(me);
    return me;
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      clearCache();
      setUser(null);
    }
  }, []);

  const value = useMemo(() => ({ user, loading, login, logout }), [user, loading, login, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam <AuthProvider>');
  return ctx;
}

export function FullScreenSpinner() {
  return (
    <div className="flex min-h-screen items-center justify-center text-blue-600">
      <Spinner className="h-8 w-8" />
    </div>
  );
}

/** Belum login → /login (menyimpan lokasi asal). */
export function RequireAuth() {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenSpinner />;
  if (!user) return <Navigate to="/login" replace state={{ from: location }} />;
  return <Outlet />;
}

/** Peran tidak cocok → /orders. Pembatasan sebenarnya tetap di backend. */
export function RequireRole({ role }) {
  const { user } = useAuth();
  if (user?.peran !== role) return <Navigate to="/orders" replace />;
  return <Outlet />;
}
