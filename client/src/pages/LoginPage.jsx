import { useState } from 'react';
import { Link, Navigate, useLocation, useNavigate } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { extractErrorMessage } from '../services/api';
import AmbientVaultBg from '../components/AmbientVaultBg';

export default function LoginPage() {
  const { user, loading, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const registeredBanner = Boolean(location.state?.registered);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate('/dashboard');
    } catch (err) {
      setError(extractErrorMessage(err, 'Invalid email or password'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="auth-shell">
      <AmbientVaultBg variant="dark" />
      <div className="auth-card">
        <div className="auth-brand">
          <div className="auth-brand-icon">
            <Lock size={22} />
          </div>
          <div>
            <h1 className="auth-title">TrustVault</h1>
            <p className="auth-subtitle">Sign in to your encrypted document workspace</p>
          </div>
        </div>

        {registeredBanner && !error && (
          <div className="alert alert-success">
            Account created successfully. Please sign in to continue.
          </div>
        )}
        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="login-email">
              Email Address
            </label>
            <input
              id="login-email"
              type="email"
              className="form-input"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              autoComplete="email"
              placeholder="you@company.com"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="login-password">
              Password
            </label>
            <input
              id="login-password"
              type="password"
              className="form-input"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              placeholder="Enter your password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={submitting}
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: '0.9rem', color: '#475569' }}>
          Need an account?{' '}
          <Link to="/register" style={{ color: '#ea580c', fontWeight: 600 }}>
            Create one
          </Link>
        </p>
        <p style={{ marginTop: 10, marginBottom: 0, textAlign: 'center', fontSize: '0.84rem' }}>
          <Link to="/" style={{ color: '#64748b' }}>
            ← Back to TrustVault home
          </Link>
        </p>
      </div>
    </div>
  );
}
