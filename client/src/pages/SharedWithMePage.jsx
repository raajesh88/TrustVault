import { useEffect, useState } from 'react';
import { Download, Eye } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { downloadDocumentBlob, formatDateTime, formatFileType } from '../services/format';
import DocumentViewerModal from '../components/DocumentViewerModal';

export default function SharedWithMePage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [viewerDoc, setViewerDoc] = useState(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError('');
      try {
        const res = await api.get('/documents/shared-with-me');
        if (active) setItems(res.data.documents);
      } catch (err) {
        if (active) setError(extractErrorMessage(err, 'Failed to load shared documents'));
      } finally {
        if (active) setLoading(false);
      }
    }
    load();
    return () => {
      active = false;
    };
  }, []);

  const handleDownload = async (item) => {
    setError('');
    try {
      await downloadDocumentBlob(item.documentId, item.originalName);
    } catch (err) {
      setError(extractErrorMessage(err, 'Download denied by server'));
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Inbox</h1>
          <p className="page-desc">
            Documents shared with your account appear here. Permissions are enforced server-side on every request.
          </p>
        </div>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {loading ? (
          <p style={{ margin: 0 }}>Loading shared documents...</p>
        ) : items.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>
            Your inbox is empty — no documents are currently shared with you.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document Name</th>
                  <th>Owner</th>
                  <th>Permission</th>
                  <th>Shared Date</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.shareId}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.originalName}</div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        {formatFileType(item.mimeType)}
                      </div>
                    </td>
                    <td>
                      <div>{item.owner?.name}</div>
                      <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                        {item.owner?.email}
                      </div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          item.permission === 'DOWNLOAD' ? 'badge-info' : 'badge-warning'
                        }`}
                      >
                        {item.permission}
                      </span>
                    </td>
                    <td>{formatDateTime(item.sharedAt)}</td>
                    <td>
                      <span className="badge badge-success">Active</span>
                    </td>
                    <td>
                      <div className="actions-row">
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setViewerDoc(item)}
                        >
                          <Eye size={14} /> View
                        </button>
                        {item.permission === 'DOWNLOAD' && (
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => handleDownload(item)}
                          >
                            <Download size={14} /> Download
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <DocumentViewerModal
        documentItem={viewerDoc}
        canDownload={viewerDoc?.permission === 'DOWNLOAD'}
        onClose={() => setViewerDoc(null)}
      />
    </div>
  );
}
