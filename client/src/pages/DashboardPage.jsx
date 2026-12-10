import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, FileLock2, Inbox, Share2, ShieldCheck } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { formatDateTime } from '../services/format';

export default function DashboardPage() {
  const [stats, setStats] = useState(null);
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const [statsRes, actRes] = await Promise.all([
          api.get('/dashboard/stats'),
          api.get('/dashboard/recent-activity'),
        ]);
        if (active) {
          setStats(statsRes.data.stats);
          setActivities(actRes.data.activities);
        }
      } catch (err) {
        if (active) {
          setError(extractErrorMessage(err, 'Failed to load dashboard overview'));
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Security Dashboard</h1>
          <p className="page-desc">
            Real-time overview of your private documents, active shares, and verified audit trail.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10 }}>
          <Link to="/documents" className="btn btn-primary">
            Upload Document
          </Link>
          <Link to="/share" className="btn btn-secondary">
            Share Access
          </Link>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {loading && <div className="card">Loading live vault metrics...</div>}

      {!loading && stats && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div>
                <div className="stat-label">Total Documents Owned</div>
                <div className="stat-value">{stats.totalDocumentsOwned}</div>
              </div>
              <div className="stat-icon">
                <FileLock2 size={20} />
              </div>
            </div>

            <div className="stat-card">
              <div>
                <div className="stat-label">Shared With Others</div>
                <div className="stat-value">{stats.documentsSharedWithOthers}</div>
              </div>
              <div className="stat-icon">
                <Share2 size={20} />
              </div>
            </div>

            <Link to="/inbox" className="stat-card">
              <div>
                <div className="stat-label">Inbox (Shared With Me)</div>
                <div className="stat-value">{stats.documentsSharedWithMe}</div>
              </div>
              <div className="stat-icon">
                <Inbox size={20} />
              </div>
            </Link>

            <div className="stat-card">
              <div>
                <div className="stat-label">Active Shares</div>
                <div className="stat-value">{stats.activeShares}</div>
              </div>
              <div className="stat-icon">
                <ShieldCheck size={20} />
              </div>
            </div>
          </div>

          <div className="card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
              <h2 style={{ margin: 0, fontSize: '1.1rem', display: 'flex', alignItems: 'center', gap: 8 }}>
                <Activity size={18} color="#0f766e" />
                Recent Security Activity
              </h2>
              <Link to="/audit" style={{ color: '#0f766e', fontSize: '0.88rem', fontWeight: 600 }}>
                View Full Audit Log →
              </Link>
            </div>

            {activities.length === 0 ? (
              <p style={{ color: '#64748b', margin: 0 }}>No recorded activity yet.</p>
            ) : (
              <div className="table-wrap">
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Seq</th>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Document</th>
                      <th>Timestamp</th>
                    </tr>
                  </thead>
                  <tbody>
                    {activities.map((item) => (
                      <tr key={item.id}>
                        <td className="mono">#{item.sequence}</td>
                        <td>
                          <span className="badge badge-info">{item.action}</span>
                        </td>
                        <td>{item.actor?.name || item.actor?.email || 'System'}</td>
                        <td>{item.document?.originalName || 'Account / Session'}</td>
                        <td>{formatDateTime(item.timestamp)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}
