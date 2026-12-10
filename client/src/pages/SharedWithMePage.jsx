import { useState } from 'react';
import { useOutletContext } from 'react-router-dom';
import { BellRing, CheckCheck, Download, Eye, RefreshCw } from 'lucide-react';
import { downloadDocumentBlob, formatDateTime, formatFileType } from '../services/format';
import DocumentViewerModal from '../components/DocumentViewerModal';

export default function SharedWithMePage() {
  const {
    inboxDocs,
    inboxLoading,
    inboxError,
    newShareIds,
    newInboxCount,
    refreshInbox,
    markInboxSeen,
  } = useOutletContext();

  const [actionError, setActionError] = useState('');
  const [viewerDoc, setViewerDoc] = useState(null);

  const handleOpenView = (item) => {
    if (newShareIds.has(item.shareId)) {
      markInboxSeen();
    }
    setViewerDoc(item);
  };

  const handleDownload = async (item) => {
    setActionError('');
    if (newShareIds.has(item.shareId)) {
      markInboxSeen();
    }
    try {
      await downloadDocumentBlob(item.documentId, item.originalName);
    } catch (err) {
      setActionError(err?.message || 'Download denied by server');
    }
  };

  const error = actionError || inboxError;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title" style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            Inbox
            {newInboxCount > 0 && (
              <span className="badge badge-signal">
                <span className="signal-pulse-dot" aria-hidden="true" />
                {newInboxCount} New
              </span>
            )}
          </h1>
          <p className="page-desc">
            Documents shared with your account appear here. Permissions are enforced server-side on every request.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          {newInboxCount > 0 && (
            <button type="button" className="btn btn-secondary" onClick={markInboxSeen}>
              <CheckCheck size={15} /> Mark as Read
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={refreshInbox}
            disabled={inboxLoading}
          >
            <RefreshCw size={15} /> Refresh
          </button>
        </div>
      </div>

      {newInboxCount > 0 && (
        <div className="alert alert-signal">
          <BellRing size={18} />
          <span>
            {newInboxCount === 1
              ? 'A new document was shared with you and is highlighted below.'
              : `${newInboxCount} new documents were shared with you and are highlighted below.`}
          </span>
        </div>
      )}

      {error && <div className="alert alert-error">{error}</div>}

      <div className="card">
        {inboxLoading && inboxDocs.length === 0 ? (
          <p style={{ margin: 0 }}>Loading inbox documents...</p>
        ) : inboxDocs.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>
            Your inbox is empty — no documents are currently shared with you.
          </p>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Document Name</th>
                  <th>Sender</th>
                  <th>Permission</th>
                  <th>Received</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {inboxDocs.map((item) => {
                  const isNew = newShareIds.has(item.shareId);
                  return (
                    <tr key={item.shareId} className={isNew ? 'inbox-row-new' : ''}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 600 }}>
                          <span>{item.originalName}</span>
                          {isNew && <span className="badge badge-signal">NEW</span>}
                        </div>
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
                            onClick={() => handleOpenView(item)}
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
                  );
                })}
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
