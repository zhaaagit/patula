import { useState } from 'react';
import { useAuth } from '../lib/auth.jsx';
import { useNavigate } from 'react-router-dom';
import { Button, Card, Input } from '../components/ui/index.js';

export default function Login() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const kirim = async (e) => {
    e.preventDefault();
    setError('');
    if (!username.trim() || !password) return setError('Username dan password wajib diisi');
    setLoading(true);
    try {
      const me = await login(username.trim(), password);
      navigate(me.peran === 'owner' ? '/dashboard' : '/orders', { replace: true });
    } catch (err) {
      setError(err.message);
      setLoading(false);
    }
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 p-4">
      <Card className="w-full max-w-sm">
        <h1 className="mb-1 text-2xl font-bold text-blue-700">Patula.co</h1>
        <p className="mb-4 text-sm text-slate-600">Masuk untuk melanjutkan</p>
        <form onSubmit={kirim} className="space-y-3">
          <Input
            label="Username"
            autoComplete="username"
            autoCapitalize="none"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
          />
          <Input
            label="Password"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
          <Button type="submit" block loading={loading}>
            Masuk
          </Button>
        </form>
      </Card>
    </main>
  );
}
