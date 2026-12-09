import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Share2, ShieldOff } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { formatDateTime } from '../services/format';
import ConfirmModal from '../components/ConfirmModal';

export default function ShareDocumentPage() {
  const [searchParams] = useSearchParams();
  const initialDocId = searchParams.get('documentId') || '';

  const [ownedDocs, setOwnedDocs] = useState([]);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const [recipientEmail, setRecipientEmail] = useState('');
  const [permission, setPermission] = useState('VIEW');

  const [shares, setShares] = useState([]);
  const [loadingDocs, setLoadingDocs] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [confirmRevoke, setConfirmRevoke] = useState(null);
  const [revoking, setRevoking] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const fetchShares = useCallback(async (docId) => {
    if (!docId) return [];
    try {
      const res = await api.get(`/documents/${docId}/shares`);
      return res.data.shares;
    } catch {
      return [];
    }
  }, []);

  const loadShares = useCallback(
    async (docId) => {
      const list = await fetchShares(docId);
      setShares(list);
    },
    [fetchShares]
  );

  useEffect(() => {
    let active = true;
    async function loadOwned() {
      try {
        const res = await api.get('/documents/owned');
        if (!active) return;
        const docs = res.data.documents;
        setOwnedDocs(docs);
        const chosen =
          docs.find((d) => d.id === initialDocId)?.id || docs[0]?.id || '';
        setSelectedDocId(chosen);
      } catch (err) {
        if (active) setError(extractErrorMessage(err, 'Failed to load documents'));
      } finally {
        if (active) setLoadingDocs(false);
      }
    }
    loadOwned();
    return () => {
      active = false;
    };
  }, [initialDocId]);

  useEffect(() => {
    let active = true;
    fetchShares(selectedDocId).then((list) => {
      if (active) setShares(list);
    });
    return () => {
      active = false;
    };
  }, [selectedDocId, fetchShares]);

  const handleShare = async (e) => {
    e.preventDefault();
    if (!selectedDocId) {
      setError('Please select a document first.');
      return;
    }

    setError('');
    setSuccess('');
    setSubmitting(true);

    try {
      await api.post(`/documents/${selectedDocId}/share`, {
        recipientEmail,
        permission,
      });
      setSuccess(`Shared document with ${recipientEmail} (${permission}).`);
      setRecipientEmail('');
      await loadShares(selectedDocId);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to share document'));
    } finally {
      setSubmitting(false);
    }
  };

  const handlePermissionChange = async (shareId, nextPermission) => {
    setError('');
    setSuccess('');
    try {
      await api.patch(`/documents/${selectedDocId}/shares/${shareId}`, {
        permission: nextPermission,
      });
      setSuccess(`Updated share permission to ${nextPermission}.`);
      await loadShares(selectedDocId);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to update permission'));
    }
  };

  const executeRevoke = async () => {
    if (!confirmRevoke) return;
    setRevoking(true);
    setError('');
    try {
      await api.delete(`/documents/${selectedDocId}/shares/${confirmRevoke.id}`);
      setSuccess(`Access immediately revoked for ${confirmRevoke.recipient?.email}.`);
      setConfirmRevoke(null);
      await loadShares(selectedDocId);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to revoke access'));
    } finally {
      setRevoking(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Share Document</h1>
          <p className="page-desc">
            Grant least-privilege VIEW or DOWNLOAD permissions to verified TrustVault users.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        {loadingDocs ? (
          <p style={{ margin: 0 }}>Loading your owned documents...</p>
        ) : ownedDocs.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>
            Upload a document in My Documents before sharing.
          </p>
        ) : (
          <form onSubmit={handleShare}>
            <div className="filters-bar">
              <div className="form-group">
                <label className="form-label" htmlFor="share-doc">
                  Select Document
                </label>
                <select
                  id="share-doc"
                  className="form-select"
                  value={selectedDocId}
                  onChange={(e) => setSelectedDocId(e.target.value)}
                >
                  {ownedDocs.map((doc) => (
                    <option key={doc.id} value={doc.id}>
                      {doc.originalName}
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="share-email">
                  Recipient Email
                </label>
                <input
                  id="share-email"
                  type="email"
                  className="form-input"
                  value={recipientEmail}
                  onChange={(e) => setRecipientEmail(e.target.value)}
                  required
                  placeholder="colleague@company.com"
                />
              </div>

              <div className="form-group">
                <label className="form-label" htmlFor="share-perm">
                  Permission Level
                </label>
                <select
                  id="share-perm"
                  className="form-select"
                  value={permission}
                  onChange={(e) => setPermission(e.target.value)}
                >
                  <option value="VIEW">VIEW (Read-only stream)</option>
                  <option value="DOWNLOAD">DOWNLOAD (View + Download)</option>
                </select>
              </div>
            </div>

            <button type="submit" className="btn btn-primary" disabled={submitting}>
              <Share2 size={16} />
              {submitting ? 'Sharing...' : 'Share Document'}
            </button>
          </form>
        )}
      </div>

      {selectedDocId && (
        <div className="card">
          <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Share History & Access Control</h2>
          {shares.length === 0 ? (
            <p style={{ margin: 0, color: '#64748b' }}>
              This document has not been shared yet.
            </p>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Recipient</th>
                    <th>Permission</th>
                    <th>Status</th>
                    <th>Shared At</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {shares.map((s) => (
                    <tr key={s.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{s.recipient?.name}</div>
                        <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                          {s.recipient?.email}
                        </div>
                      </td>
                      <td>
                        {s.isActive ? (
                          <select
                            className="form-select"
                            style={{ width: 'auto', padding: '5px 10px' }}
                            value={s.permission}
                            onChange={(e) => handlePermissionChange(s.id, e.target.value)}
                          >
                            <option value="VIEW">VIEW</option>
                            <option value="DOWNLOAD">DOWNLOAD</option>
                          </select>
                        ) : (
                          <span className="badge badge-neutral">{s.permission}</span>
                        )}
                      </td>
                      <td>
                        {s.isActive ? (
                          <span className="badge badge-success">Active</span>
                        ) : (
                          <span className="badge badge-danger">
                            Revoked ({formatDateTime(s.revokedAt)})
                          </span>
                        )}
                      </td>
                      <td>{formatDateTime(s.createdAt)}</td>
                      <td>
                        {s.isActive ? (
                          <button
                            type="button"
                            className="btn btn-danger btn-sm"
                            onClick={() => setConfirmRevoke(s)}
                          >
                            <ShieldOff size={14} /> Revoke
                          </button>
                        ) : (
                          <span style={{ color: '#94a3b8', fontSize: '0.84rem' }}>Revoked</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmRevoke)}
        title="Confirm Immediate Revocation"
        message={`Revoke ${confirmRevoke?.recipient?.email}'s access? Subsequent view or download requests will be rejected immediately.`}
        confirmLabel="Revoke Access"
        danger={true}
        loading={revoking}
        onConfirm={executeRevoke}
        onCancel={() => setConfirmRevoke(null)}
      />
    </div>
  );
}
