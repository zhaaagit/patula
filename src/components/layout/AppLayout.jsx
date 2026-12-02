import { useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../../lib/auth.jsx';
import { useToast } from '../ui/Toast.jsx';
import Spinner from '../ui/Spinner.jsx';
import Icon from './Icon.jsx';
import { NAV_MENU, NAV_UTAMA, untukPeran } from './nav.js';
import { prefetch } from './prefetch.js';

const sidebarLink = ({ isActive }) =>
  `flex min-h-[44px] items-center gap-3 rounded-lg px-3 text-sm font-medium ${
    isActive ? 'bg-blue-50 text-blue-700' : 'text-slate-700 hover:bg-slate-100'
  }`;

const bottomLink = ({ isActive }) =>
  `flex min-h-[56px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
    isActive ? 'text-blue-700' : 'text-slate-500'
  }`;

// Mulai unduh chunk/data halaman begitu menu disentuh, supaya klik terasa instan.
const siapkan = (to) => ({
  onMouseEnter: () => prefetch(to),
  onFocus: () => prefetch(to),
  onTouchStart: () => prefetch(to),
});

export function useLogout() {
  const { logout } = useAuth();
  const toast = useToast();
  const [loading, setLoading] = useState(false);
  const jalankan = async () => {
    setLoading(true);
    try {
      await logout();
    } catch (e) {
      toast.error(e.message);
      setLoading(false);
    }
  };
  return { jalankan, loading };
}

export default function AppLayout() {
  const { user } = useAuth();
  const { jalankan, loading } = useLogout();
  const { pathname } = useLocation();
  const utama = untukPeran(NAV_UTAMA, user.peran);
  const menu = untukPeran(NAV_MENU, user.peran);
  // Tab "Menu" aktif juga saat membuka halaman yang hanya terjangkau lewat Menu.
  const menuAktif = ['/menu', ...menu.map((m) => m.to)].some((p) => pathname.startsWith(p));

  return (
    <div className="min-h-screen bg-slate-50 lg:flex">
      {/* Sidebar ≥ 1024 px */}
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white p-3 lg:flex lg:h-screen lg:sticky lg:top-0">
        <div className="px-3 py-3 text-lg font-bold text-blue-700">Patula.co</div>
        <nav className="flex flex-1 flex-col gap-1" aria-label="Navigasi utama">
          {[...utama, ...menu].map((i) => (
            <NavLink key={i.to} to={i.to} className={sidebarLink} {...siapkan(i.to)}>
              <Icon name={i.icon} className="h-5 w-5" />
              {i.label}
            </NavLink>
          ))}
        </nav>
        <div className="border-t border-slate-200 pt-3">
          <p className="truncate px-3 text-sm font-medium text-slate-900">{user.nama}</p>
          <p className="px-3 pb-2 text-xs capitalize text-slate-500">{user.peran}</p>
          <button
            type="button"
            onClick={jalankan}
            disabled={loading}
            className="flex min-h-[44px] w-full items-center gap-3 rounded-lg px-3 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-60"
          >
            {loading ? <Spinner className="h-5 w-5" /> : <Icon name="logout" className="h-5 w-5" />}
            Keluar
          </button>
        </div>
      </aside>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-24 pt-4 lg:px-8 lg:pb-8 lg:pt-6">
        <Outlet />
      </main>

      {/* Bottom navigation < 1024 px */}
      <nav
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        aria-label="Navigasi utama"
      >
        {utama.map((i) => (
          <NavLink key={i.to} to={i.to} className={bottomLink} {...siapkan(i.to)}>
            <Icon name={i.icon} />
            {i.label}
          </NavLink>
        ))}
        <NavLink to="/menu" className={() => bottomLink({ isActive: menuAktif })}>
          <Icon name="menu" />
          Menu
        </NavLink>
      </nav>
    </div>
  );
}
