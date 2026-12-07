import { useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { downloadDocumentBlob } from '../services/format';

export default function DocumentViewerModal({ documentItem, canDownload = false, onClose }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [objectUrl, setObjectUrl] = useState('');
  const [textContent, setTextContent] = useState('');

  useEffect(() => {
    if (!documentItem) return undefined;

    let active = true;
    let createdUrl = '';

    async function loadPreview() {
      setLoading(true);
      setError('');
      setTextContent('');
      setObjectUrl('');

      try {
        const docId = documentItem.documentId || documentItem.id;
        const response = await api.get(`/documents/${docId}/view`, {
          responseType: 'blob',
        });

        if (!active) return;

        const mime = documentItem.mimeType || response.data.type;
        if (mime === 'text/plain') {
          const txt = await response.data.text();
          if (active) setTextContent(txt);
        } else if (mime === 'application/pdf' || mime.startsWith('image/')) {
          createdUrl = URL.createObjectURL(response.data);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (active) {
          if (err?.response?.data instanceof Blob) {
            try {
              const text = await err.response.data.text();
              const parsed = JSON.parse(text);
              setError(parsed.error || 'Access denied or document unavailable');
            } catch {
              setError('Access denied or document unavailable');
            }
          } else {
            setError(extractErrorMessage(err, 'Failed to load document preview'));
          }
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPreview();

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [documentItem]);

  if (!documentItem) return null;

  const docId = documentItem.documentId || documentItem.id;
  const mime = documentItem.mimeType || '';

  const handleDownload = async () => {
    try {
      await downloadDocumentBlob(docId, documentItem.originalName);
    } catch (err) {
      setError(extractErrorMessage(err, 'Download denied'));
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-panel modal-lg">
        <div className="modal-header">
          <h3 className="modal-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={18} color="#1e3a8a" />
            {documentItem.originalName}
          </h3>
          <div style={{ display: 'flex', gap: 8 }}>
            {canDownload && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownload}>
                <Download size={15} />
                Download
              </button>
            )}
            <button type="button" className="btn btn-secondary btn-sm" onClick={onClose}>
              <X size={15} />
              Close
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column' }}>
          {loading && <p>Decrypting and streaming authorized document preview...</p>}
          {error && <div className="alert alert-error">{error}</div>}

          {!loading && !error && mime === 'text/plain' && (
            <pre className="preview-text">{textContent}</pre>
          )}

          {!loading && !error && mime === 'application/pdf' && objectUrl && (
            <iframe className="preview-frame" src={objectUrl} title={documentItem.originalName} />
          )}

          {!loading && !error && mime.startsWith('image/') && objectUrl && (
            <img className="preview-image" src={objectUrl} alt={documentItem.originalName} />
          )}

          {!loading &&
            !error &&
            mime !== 'text/plain' &&
            mime !== 'application/pdf' &&
            !mime.startsWith('image/') && (
              <div className="alert alert-info">
                Inline preview is not supported for DOCX files in browser.{' '}
                {canDownload
                  ? 'Use the Download button above to save an authorized copy.'
                  : 'Your share permission is VIEW only; downloading is disabled.'}
              </div>
            )}
        </div>
      </div>
    </div>
  );
}
