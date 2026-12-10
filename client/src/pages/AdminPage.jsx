import { useCallback, useEffect, useState } from 'react';
import { Shield, Trash2 } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { formatBytes, formatDateTime, formatFileType } from '../services/format';
import ConfirmModal from '../components/ConfirmModal';

export default function AdminPage() {
  const [overview, setOverview] = useState(null);
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [busy, setBusy] = useState(false);

  const fetchAdminData = useCallback(async () => {
    const [ovRes, docsRes] = await Promise.all([
      api.get('/admin/overview'),
      api.get('/admin/documents'),
    ]);
    return {
      overview: ovRes.data.overview,
      documents: docsRes.data.documents,
    };
  }, []);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAdminData();
      setOverview(data.overview);
      setDocuments(data.documents);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to load admin overview'));
    } finally {
      setLoading(false);
    }
  }, [fetchAdminData]);

  useEffect(() => {
    let active = true;
    fetchAdminData()
      .then((data) => {
        if (!active) return;
        setOverview(data.overview);
        setDocuments(data.documents);
        setError('');
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to load admin overview'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchAdminData]);

  const executeAdminDelete = async () => {
    if (!confirmDelete) return;
    setBusy(true);
    setError('');
    try {
      await api.delete(`/documents/${confirmDelete.id}`);
      setSuccess(`Administratively removed "${confirmDelete.originalName}" (action audited).`);
      setConfirmDelete(null);
      await loadAdminData();
    } catch (err) {
      setError(extractErrorMessage(err, 'Admin delete failed'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={22} color="#0f766e" />
            Administrator Console
          </h1>
          <p className="page-desc">
            Restricted system-wide oversight. All administrative operations are recorded in the audit chain.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}
      {loading && <div className="card">Loading system overview...</div>}

      {!loading && overview && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div>
                <div className="stat-label">Registered Users</div>
                <div className="stat-value">{overview.totalUsers}</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-label">Active Documents</div>
                <div className="stat-value">{overview.totalDocuments}</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-label">Active Shares</div>
                <div className="stat-value">{overview.totalActiveShares}</div>
              </div>
            </div>
            <div className="stat-card">
              <div>
                <div className="stat-label">Audit Records</div>
                <div className="stat-value">{overview.totalAuditLogs}</div>
              </div>
            </div>
          </div>

          <div className="card">
            <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>System Document Inventory</h2>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Filename</th>
                    <th>Owner</th>
                    <th>Type</th>
                    <th>Size</th>
                    <th>Uploaded</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {documents.map((doc) => (
                    <tr key={doc.id}>
                      <td style={{ fontWeight: 600 }}>{doc.originalName}</td>
                      <td>
                        <div>{doc.owner?.name}</div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {doc.owner?.email}
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-neutral">{formatFileType(doc.mimeType)}</span>
                      </td>
                      <td>{formatBytes(doc.size)}</td>
                      <td>{formatDateTime(doc.createdAt)}</td>
                      <td>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setConfirmDelete(doc)}
                        >
                          <Trash2 size={14} /> Remove
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Administrative Document Removal"
        message={`Remove "${confirmDelete?.originalName}"? This audited action purges the stored file and revokes all shares.`}
        confirmLabel="Remove Document"
        danger={true}
        loading={busy}
        onConfirm={executeAdminDelete}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
