import { Link } from 'react-router-dom';
import { useAuth } from '../lib/auth.jsx';
import Card from '../components/ui/Card.jsx';
import Button from '../components/ui/Button.jsx';
import Icon from '../components/layout/Icon.jsx';
import { NAV_MENU, untukPeran } from '../components/layout/nav.js';
import { useLogout } from '../components/layout/AppLayout.jsx';

// Halaman "Menu" (HP): Layanan, Pengguna (owner), Logout. Di laptop menu ini ada di sidebar.
export default function Menu() {
  const { user } = useAuth();
  const { jalankan, loading } = useLogout();
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-bold text-slate-900">Menu</h1>
      <Card>
        <p className="font-medium text-slate-900">{user.nama}</p>
        <p className="text-sm capitalize text-slate-500">{user.peran}</p>
      </Card>
      {untukPeran(NAV_MENU, user.peran).map((i) => (
        <Link
          key={i.to}
          to={i.to}
          className="flex min-h-[44px] items-center gap-3 rounded-xl border border-slate-200 bg-white p-4 font-medium text-slate-800 shadow-sm"
        >
          <Icon name={i.icon} />
          {i.label}
        </Link>
      ))}
      <Button variant="danger" block loading={loading} onClick={jalankan}>
        Keluar
      </Button>
    </div>
  );
}
