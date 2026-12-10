import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Download, Eye, Share2, ShieldOff, Trash2, Upload } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { downloadDocumentBlob, formatBytes, formatDateTime, formatFileType } from '../services/format';
import ConfirmModal from '../components/ConfirmModal';
import DocumentViewerModal from '../components/DocumentViewerModal';

export default function MyDocumentsPage() {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [viewerDoc, setViewerDoc] = useState(null);
  const [manageDoc, setManageDoc] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmRevoke, setConfirmRevoke] = useState(null);
  const [actionBusy, setActionBusy] = useState(false);

  const fetchOwnedDocuments = useCallback(async () => {
    const res = await api.get('/documents/owned');
    return res.data.documents;
  }, []);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const docs = await fetchOwnedDocuments();
      setDocuments(docs);
      return docs;
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to fetch owned documents'));
      return [];
    } finally {
      setLoading(false);
    }
  }, [fetchOwnedDocuments]);

  useEffect(() => {
    let active = true;
    fetchOwnedDocuments()
      .then((docs) => {
        if (!active) return;
        setDocuments(docs);
        setError('');
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to fetch owned documents'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fetchOwnedDocuments]);

  const handleUpload = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    if (!selectedFile) {
      setError('Please choose a file to upload.');
      return;
    }

    setUploading(true);
    setError('');
    setSuccess('');

    try {
      const formData = new FormData();
      formData.append('file', selectedFile);
      await api.post('/documents/upload', formData);
      setSuccess(`"${selectedFile.name}" uploaded securely to private storage.`);
      setSelectedFile(null);
      form.reset();
      await loadDocuments();
    } catch (err) {
      setError(extractErrorMessage(err, 'Document upload failed'));
    } finally {
      setUploading(false);
    }
  };

  const handleDownload = async (doc) => {
    setError('');
    try {
      await downloadDocumentBlob(doc.id, doc.originalName);
    } catch (err) {
      setError(extractErrorMessage(err, 'Download failed'));
    }
  };

  const executeDelete = async () => {
    if (!confirmDelete) return;
    setActionBusy(true);
    setError('');
    try {
      await api.delete(`/documents/${confirmDelete.id}`);
      setSuccess(`"${confirmDelete.originalName}" deleted permanently.`);
      setConfirmDelete(null);
      if (manageDoc?.id === confirmDelete.id) setManageDoc(null);
      await loadDocuments();
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to delete document'));
    } finally {
      setActionBusy(false);
    }
  };

  const executeRevoke = async () => {
    if (!confirmRevoke) return;
    setActionBusy(true);
    setError('');
    try {
      await api.delete(`/documents/${confirmRevoke.docId}/shares/${confirmRevoke.shareId}`);
      setSuccess(`Access immediately revoked for ${confirmRevoke.recipientEmail}.`);
      setConfirmRevoke(null);
      const updatedDocs = await loadDocuments();
      if (manageDoc) {
        const updated = updatedDocs.find((d) => d.id === manageDoc.id) || null;
        setManageDoc(updated);
      }
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to revoke access'));
    } finally {
      setActionBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">My Documents</h1>
          <p className="page-desc">
            Private by default. All uploads are validated by file signature and stored in private storage.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}
      {success && <div className="alert alert-success">{success}</div>}

      <div className="card">
        <h2 style={{ marginTop: 0, fontSize: '1.05rem' }}>Upload New Document</h2>
        <form
          onSubmit={handleUpload}
          style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}
        >
          <input
            type="file"
            accept=".pdf,.docx,.txt,.png,.jpg,.jpeg,.gif,.webp"
            onChange={(e) => setSelectedFile(e.target.files?.[0] || null)}
            className="form-input"
            style={{ flex: 1, minWidth: 240 }}
          />
          <button type="submit" className="btn btn-primary" disabled={uploading}>
            <Upload size={16} />
            {uploading ? 'Uploading...' : 'Upload Securely'}
          </button>
        </form>
        <p style={{ margin: '8px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
          Supported formats: PDF, DOCX, TXT, PNG, JPG, GIF, WEBP (max 10 MB).
        </p>
      </div>

      <div className="card">
        {loading ? (
          <p style={{ margin: 0 }}>Loading your documents...</p>
        ) : documents.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>
            You have not uploaded any documents yet.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Filename</th>
                  <th>File Type</th>
                  <th>Upload Date</th>
                  <th>File Size</th>
                  <th>Sharing Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc.id}>
                    <td style={{ fontWeight: 600 }}>{doc.originalName}</td>
                    <td>
                      <span className="badge badge-neutral">{formatFileType(doc.mimeType)}</span>
                    </td>
                    <td>{formatDateTime(doc.createdAt)}</td>
                    <td>{formatBytes(doc.size)}</td>
                    <td>
                      {doc.activeShareCount > 0 ? (
                        <span className="badge badge-info">
                          Shared ({doc.activeShareCount})
                        </span>
                      ) : (
                        <span className="badge badge-success">Private</span>
                      )}
                    </td>
                    <td>
                      <div className="actions-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setViewerDoc(doc)}
                        >
                          <Eye size={14} /> View
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleDownload(doc)}
                        >
                          <Download size={14} /> Download
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => navigate(`/share?documentId=${doc.id}`)}
                        >
                          <Share2 size={14} /> Share
                        </button>
                        {doc.activeShareCount > 0 && (
                          <button
                            type="button"
                            className="btn btn-secondary btn-sm"
                            onClick={() => setManageDoc(doc)}
                          >
                            <ShieldOff size={14} /> Revoke
                          </button>
                        )}
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          onClick={() => setConfirmDelete(doc)}
                        >
                          <Trash2 size={14} /> Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {manageDoc && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setManageDoc(null)}
        >
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h3 className="modal-title modal-title-row" title={manageDoc.originalName}>
                <span className="modal-title-text">Active Shares — {manageDoc.originalName}</span>
              </h3>
              <button
                type="button"
                className="modal-close-btn"
                onClick={() => setManageDoc(null)}
                aria-label="Close active shares dialog"
              >
                ✕
              </button>
            </div>
            <div className="modal-body">
              {manageDoc.activeShares.length === 0 ? (
                <p style={{ margin: 0, color: '#64748b' }}>No active shares remain.</p>
              ) : (
                <div className="table-wrap">
                  <table className="data-table">
                    <thead>
                      <tr>
                        <th>Recipient</th>
                        <th>Permission</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {manageDoc.activeShares.map((s) => (
                        <tr key={s.id}>
                          <td>
                            <div style={{ fontWeight: 600 }}>{s.recipient?.name}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                              {s.recipient?.email}
                            </div>
                          </td>
                          <td>
                            <span className="badge badge-info">{s.permission}</span>
                          </td>
                          <td>
                            <button
                              type="button"
                              className="btn btn-danger btn-sm"
                              onClick={() =>
                                setConfirmRevoke({
                                  docId: manageDoc.id,
                                  shareId: s.id,
                                  recipientEmail: s.recipient?.email || 'recipient',
                                })
                              }
                            >
                              Revoke Access
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <DocumentViewerModal
        documentItem={viewerDoc}
        canDownload={true}
        onClose={() => setViewerDoc(null)}
      />

      <ConfirmModal
        open={Boolean(confirmDelete)}
        title="Delete Document Permanently"
        message={`Are you sure you want to delete "${confirmDelete?.originalName}"? This purges the stored file and immediately revokes all active shares.`}
        confirmLabel="Delete Permanently"
        danger={true}
        loading={actionBusy}
        onConfirm={executeDelete}
        onCancel={() => setConfirmDelete(null)}
      />

      <ConfirmModal
        open={Boolean(confirmRevoke)}
        title="Revoke Shared Access"
        message={`Immediately revoke access for ${confirmRevoke?.recipientEmail}? Any open URLs or subsequent requests will be rejected immediately by the server.`}
        confirmLabel="Revoke Now"
        danger={true}
        loading={actionBusy}
        onConfirm={executeRevoke}
        onCancel={() => setConfirmRevoke(null)}
      />
    </div>
  );
}
