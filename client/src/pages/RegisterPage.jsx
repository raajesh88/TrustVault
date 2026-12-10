import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router-dom';
import { ShieldPlus } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import { extractErrorMessage } from '../services/api';
import AmbientVaultBg from '../components/AmbientVaultBg';

export default function RegisterPage() {
  const { user, loading, register } = useAuth();
  const navigate = useNavigate();

  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    confirmPassword: '',
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleChange = (field) => (e) => {
    setForm((prev) => ({ ...prev, [field]: e.target.value }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (form.password !== form.confirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setSubmitting(true);
    try {
      await register(form);
      navigate('/login', { state: { registered: true } });
    } catch (err) {
      setError(extractErrorMessage(err, 'Registration failed'));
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
            <ShieldPlus size={22} />
          </div>
          <div>
            <h1 className="auth-title">Create Account</h1>
            <p className="auth-subtitle">Join TrustVault with server-enforced access control</p>
          </div>
        </div>

        {error && <div className="alert alert-error">{error}</div>}

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="reg-name">
              Full Name
            </label>
            <input
              id="reg-name"
              type="text"
              className="form-input"
              value={form.name}
              onChange={handleChange('name')}
              required
              minLength={2}
              placeholder="Jane Doe"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-email">
              Email Address
            </label>
            <input
              id="reg-email"
              type="email"
              className="form-input"
              value={form.email}
              onChange={handleChange('email')}
              required
              placeholder="jane@company.com"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-password">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              className="form-input"
              value={form.password}
              onChange={handleChange('password')}
              required
              minLength={8}
              placeholder="Min 8 chars, upper, lower, digit, symbol"
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="reg-confirm">
              Confirm Password
            </label>
            <input
              id="reg-confirm"
              type="password"
              className="form-input"
              value={form.confirmPassword}
              onChange={handleChange('confirmPassword')}
              required
              placeholder="Re-enter your password"
            />
          </div>

          <button
            type="submit"
            className="btn btn-primary"
            style={{ width: '100%', padding: '11px 16px' }}
            disabled={submitting}
          >
            {submitting ? 'Creating Account...' : 'Register'}
          </button>
        </form>

        <p style={{ marginTop: 20, marginBottom: 0, textAlign: 'center', fontSize: '0.9rem', color: '#475569' }}>
          Already have an account?{' '}
          <Link to="/login" style={{ color: '#ea580c', fontWeight: 600 }}>
            Sign in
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
