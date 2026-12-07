import { useState } from 'react';
import { Save } from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import api, { extractErrorMessage } from '../services/api';
import { formatDateTime } from '../services/format';

export default function ProfilePage() {
  const { user, setUser } = useAuth();

  const [name, setName] = useState(user?.name || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setSaving(true);

    try {
      const payload = { name };
      if (newPassword) {
        payload.currentPassword = currentPassword;
        payload.newPassword = newPassword;
      }
      const res = await api.put('/users/profile', payload);
      setUser(res.data.user);
      setCurrentPassword('');
      setNewPassword('');
      setSuccess('Profile updated successfully.');
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update profile'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Account Profile</h1>
          <p className="page-desc">Manage your identity and update your password securely.</p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card" style={{ maxWidth: 620 }}>
        <div style={{ marginBottom: 18, paddingBottom: 14, borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Email</div>
          <div style={{ fontWeight: 600, marginBottom: 10 }}>{user?.email}</div>
          <div style={{ display: 'flex', gap: 24, flexWrap: 'wrap' }}>
            <div>
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Role</div>
              <span className="badge badge-info">{user?.role}</span>
            </div>
            <div>
              <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Member Since</div>
              <div style={{ fontSize: '0.9rem' }}>{formatDateTime(user?.createdAt)}</div>
            </div>
          </div>
        </div>

        <form onSubmit={handleSubmit}>
          <div className="form-group">
            <label className="form-label" htmlFor="prof-name">
              Full Name
            </label>
            <input
              id="prof-name"
              type="text"
              className="form-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              minLength={2}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="prof-cur-pw">
              Current Password (only required to change password)
            </label>
            <input
              id="prof-cur-pw"
              type="password"
              className="form-input"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
            />
          </div>

          <div className="form-group">
            <label className="form-label" htmlFor="prof-new-pw">
              New Password (optional)
            </label>
            <input
              id="prof-new-pw"
              type="password"
              className="form-input"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="Min 8 chars, upper, lower, digit, symbol"
            />
          </div>

          <button type="submit" className="btn btn-primary" disabled={saving}>
            <Save size={16} />
            {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </form>
      </div>
    </div>
  );
}
