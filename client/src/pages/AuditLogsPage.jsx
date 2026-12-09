import { useEffect, useState } from 'react';
import { CheckCircle2, ShieldAlert, ShieldCheck } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { formatDateTime } from '../services/format';

const ACTIONS = [
  'LOGIN_SUCCESS',
  'DOCUMENT_UPLOAD',
  'DOCUMENT_SHARE',
  'DOCUMENT_REVOKE',
  'DOCUMENT_VIEW',
  'DOCUMENT_DOWNLOAD',
  'DOCUMENT_DELETE',
  'ADMIN_ACTION',
];

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);
  const [ownedDocs, setOwnedDocs] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });

  const [search, setSearch] = useState('');
  const [actionFilter, setActionFilter] = useState('');
  const [documentFilter, setDocumentFilter] = useState('');
  const [sortOrder, setSortOrder] = useState('desc');
  const [page, setPage] = useState(1);

  const [loading, setLoading] = useState(true);
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api
      .get('/documents/owned')
      .then((res) => setOwnedDocs(res.data.documents))
      .catch(() => {});
  }, []);

  useEffect(() => {
    let active = true;
    api
      .get('/audit', {
        params: {
          search: search || undefined,
          action: actionFilter || undefined,
          documentId: documentFilter || undefined,
          sort: sortOrder,
          page,
          limit: 15,
        },
      })
      .then((res) => {
        if (!active) return;
        setLogs(res.data.logs);
        setPagination(res.data.pagination);
        setError('');
      })
      .catch((err) => {
        if (active) setError(extractErrorMessage(err, 'Failed to fetch audit logs'));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [search, actionFilter, documentFilter, sortOrder, page]);

  const handleVerifyChain = async () => {
    setVerifying(true);
    setError('');
    try {
      const res = await api.get('/audit/verify');
      setVerifyResult(res.data);
    } catch (err) {
      setError(extractErrorMessage(err, 'Failed to verify audit chain'));
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Immutable Audit Logs</h1>
          <p className="page-desc">
            Append-only SHA-256 hash-chained ledger. Records cannot be modified or deleted.
          </p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleVerifyChain}
          disabled={verifying}
        >
          <ShieldCheck size={16} />
          {verifying ? 'Verifying Chain...' : 'Verify Audit-Chain Integrity'}
        </button>
      </div>

      {error && <div className="alert alert-error">{error}</div>}

      {verifyResult && (
        <div className={`alert ${verifyResult.valid ? 'alert-success' : 'alert-error'}`}>
          {verifyResult.valid ? <CheckCircle2 size={18} /> : <ShieldAlert size={18} />}
          <div>
            <strong>
              {verifyResult.valid
                ? `Hash Chain Verified (${verifyResult.totalRecords} records intact)`
                : `Audit Chain Integrity Failure (${verifyResult.issues?.length || 0} issue(s) detected)`}
            </strong>
            <div className="mono" style={{ marginTop: 4 }}>
              Latest Hash: {verifyResult.latestHash}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="filters-bar">
          <input
            type="text"
            className="form-input"
            placeholder="Search actor, document, or action..."
            value={search}
            onChange={(e) => {
              setPage(1);
              setSearch(e.target.value);
            }}
          />

          <select
            className="form-select"
            value={actionFilter}
            onChange={(e) => {
              setPage(1);
              setActionFilter(e.target.value);
            }}
          >
            <option value="">All Actions</option>
            {ACTIONS.map((a) => (
              <option key={a} value={a}>
                {a}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            value={documentFilter}
            onChange={(e) => {
              setPage(1);
              setDocumentFilter(e.target.value);
            }}
          >
            <option value="">All Accessible Documents</option>
            {ownedDocs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.originalName}
              </option>
            ))}
          </select>

          <select
            className="form-select"
            value={sortOrder}
            onChange={(e) => {
              setPage(1);
              setSortOrder(e.target.value);
            }}
          >
            <option value="desc">Newest First</option>
            <option value="asc">Oldest First</option>
          </select>
        </div>

        {loading ? (
          <p style={{ margin: 0 }}>Loading audit entries...</p>
        ) : logs.length === 0 ? (
          <p style={{ margin: 0, color: '#64748b' }}>No audit entries match your filters.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Seq</th>
                    <th>Actor</th>
                    <th>Action</th>
                    <th>Document</th>
                    <th>Timestamp (UTC)</th>
                    <th>Event Details & Hash</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((entry) => (
                    <tr key={entry.id}>
                      <td className="mono">#{entry.sequence}</td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{entry.actor?.name || 'Unknown'}</div>
                        <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                          {entry.actor?.email}
                        </div>
                      </td>
                      <td>
                        <span className="badge badge-info">{entry.action}</span>
                      </td>
                      <td>{entry.document?.originalName || '—'}</td>
                      <td>{formatDateTime(entry.timestamp)}</td>
                      <td>
                        <div className="mono" style={{ color: '#334155' }}>
                          {Object.keys(entry.metadata || {}).length > 0
                            ? JSON.stringify(entry.metadata)
                            : '—'}
                        </div>
                        <div className="mono" style={{ color: '#64748b', marginTop: 2 }}>
                          hash: {entry.currentHash.slice(0, 16)}…
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="pagination-bar">
              <span>
                Page {pagination.page} of {pagination.totalPages} ({pagination.total} records)
              </span>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  Previous
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={page >= pagination.totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next
                </button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
