// Routing lengkap PRD §12.
import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, RequireAuth, RequireRole, useAuth, FullScreenSpinner } from './lib/auth.jsx';
import { ToastProvider } from './components/ui/Toast.jsx';
import AppLayout from './components/layout/AppLayout.jsx';
import Login from './pages/Login.jsx';
import Orders from './pages/Orders.jsx';
import OrderNew from './pages/OrderNew.jsx';
import OrderDetail from './pages/OrderDetail.jsx';
import Expenses from './pages/Expenses.jsx';
import MyFees from './pages/MyFees.jsx';
import Dashboard from './pages/Dashboard.jsx';
import Services from './pages/Services.jsx';
import Users from './pages/Users.jsx';
import Menu from './pages/Menu.jsx';

// Sudah login tapi membuka /login → langsung ke daftar order.
function LoginRoute() {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenSpinner />;
  return user ? <Navigate to="/orders" replace /> : <Login />;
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
              <Route path="/expenses" element={<Expenses />} />
              <Route path="/fees" element={<MyFees />} />
              <Route path="/menu" element={<Menu />} />
              <Route element={<RequireRole role="owner" />}>
                <Route path="/dashboard" element={<Dashboard />} />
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
