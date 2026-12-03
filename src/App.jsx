// Routing lengkap PRD §12.
import { lazy, Suspense } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth, RequireRole, useAuth, FullScreenSpinner } from './lib/auth.jsx';
import { ToastProvider } from './components/ui/Toast.jsx';
import Spinner from './components/ui/Spinner.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import Login from './pages/Login.jsx';
import Orders from './pages/Orders.jsx';
import OrderNew from './pages/OrderNew.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import Expenses from './pages/Expenses.jsx';
import MyFees from './pages/MyFees.jsx';
import Services from './pages/Services.jsx';
import Users from './pages/Users.jsx';
import Menu from './pages/Menu.jsx';

// Dashboard memuat Recharts (±426 kB) yang hanya dipakai owner, jadi dipisah dari bundle
// awal: unduhan pertama tetap kecil dan chunk ini baru diambil saat /dashboard dibuka.
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));

// Sudah login tapi membuka /login → langsung ke daftar order.
function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenSpinner />;
  return user ? <Navigate to="/orders" replace /> : <Login />;
}

/** Cadangan sementara chunk Dashboard diunduh (hanya terjadi pada kunjungan pertama). */
function MemuatHalaman() {
  return (
    <div className="flex justify-center py-12 text-blue-600">
      <Spinner className="h-7 w-7" />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<LoginRoute />} />
          <Route element={<RequireAuth />}>
            <Route element={<AppLayout />}>
              <Route path="/" element={<Navigate to="/orders" replace />} />
              <Route path="/orders" element={<Orders />} />
              <Route path="/orders/baru" element={<OrderNew />} />
              <Route path="/orders/:id" element={<OrderDetail />} />
              <Route path="/fees" element={<MyFees />} />
              <Route path="/menu" element={<Menu />} />
              <Route element={<RequireRole role="owner" />}>
                <Route path="/expenses" element={<Expenses />} />
                <Route
                  path="/dashboard"
                  element={
                    <Suspense fallback={<MemuatHalaman />}>
                      <Dashboard />
                    </Suspense>
                  }
                />
                <Route path="/services" element={<Services />} />
                <Route path="/users" element={<Users />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<Navigate to="/orders" replace />} />
        </Routes>
      </AuthProvider>
    </ToastProvider>
  );
}
