import { useEffect, useState } from 'react';
import { Download, FileText, X } from 'lucide-react';
import api, { decodeBlobError, extractErrorMessage } from '../services/api';
import { downloadDocumentBlob } from '../services/format';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

function buildSandboxedDocxDocument(bodyHtml) {
  const safeContent =
    bodyHtml && bodyHtml.trim()
      ? bodyHtml
      : '<p style="color:#64748b;">This document contains no extractable text content.</p>';

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      http-equiv="Content-Security-Policy"
      content="default-src 'none'; style-src 'unsafe-inline'; img-src data:;"
    />
    <style>
      body {
        margin: 0;
        padding: 28px 32px;
        font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
        color: #0f172a;
        background: #ffffff;
        line-height: 1.6;
        font-size: 14.5px;
      }
      h1, h2, h3, h4 {
        color: #111827;
        margin-top: 1.2em;
        margin-bottom: 0.45em;
        line-height: 1.25;
      }
      p { margin: 0 0 0.85em; }
      ul, ol { margin: 0 0 0.9em; padding-left: 1.4em; }
      table {
        width: 100%;
        border-collapse: collapse;
        margin: 1em 0;
        font-size: 13.5px;
      }
      th, td {
        border: 1px solid #cbd5e1;
        padding: 8px 10px;
        text-align: left;
      }
      th { background: #f8fafc; font-weight: 600; }
      img { max-width: 100%; height: auto; }
    </style>
  </head>
  <body>${safeContent}</body>
</html>`;
}

export default function DocumentViewerModal({ documentItem, canDownload = false, onClose }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [objectUrl, setObjectUrl] = useState('');
  const [textContent, setTextContent] = useState('');
  const [docxSrcDoc, setDocxSrcDoc] = useState('');

  useEffect(() => {
    if (!documentItem) return undefined;

    let active = true;
    let createdUrl = '';

    async function loadPreview() {
      setLoading(true);
      setError('');
      setTextContent('');
      setObjectUrl('');
      setDocxSrcDoc('');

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
        } else if (mime === DOCX_MIME) {
          const arrayBuffer = await response.data.arrayBuffer();
          const mammothModule = await import('mammoth');
          const mammoth = mammothModule.default || mammothModule;
          const result = await mammoth.convertToHtml({ arrayBuffer });
          if (active) {
            setDocxSrcDoc(buildSandboxedDocxDocument(result.value));
          }
        } else if (mime === 'application/pdf' || mime.startsWith('image/')) {
          createdUrl = URL.createObjectURL(response.data);
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (active) {
          setError(await decodeBlobError(err, 'Failed to load document preview'));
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

  useEffect(() => {
    if (!documentItem) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [documentItem, onClose]);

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

  const isPreviewable =
    mime === 'text/plain' ||
    mime === DOCX_MIME ||
    mime === 'application/pdf' ||
    mime.startsWith('image/');

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true" onClick={onClose}>
      <div className="modal-panel modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3 className="modal-title modal-title-row" title={documentItem.originalName}>
            <FileText size={18} color="#ea580c" style={{ flexShrink: 0 }} />
            <span className="modal-title-text">{documentItem.originalName}</span>
          </h3>
          <div className="modal-header-actions">
            {canDownload && (
              <button type="button" className="btn btn-primary btn-sm" onClick={handleDownload}>
                <Download size={15} />
                Download
              </button>
            )}
            <button
              type="button"
              className="modal-close-btn"
              onClick={onClose}
              aria-label="Close document preview"
              title="Close (Esc)"
            >
              <X size={18} strokeWidth={2.5} />
            </button>
          </div>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column' }}>
          {loading && <p>Streaming authorized document preview...</p>}
          {error && <div className="alert alert-error">{error}</div>}

          {!loading && !error && mime === 'text/plain' && (
            <pre className="preview-text">{textContent}</pre>
          )}

          {!loading && !error && mime === DOCX_MIME && docxSrcDoc && (
            <iframe
              className="preview-frame"
              sandbox=""
              srcDoc={docxSrcDoc}
              title={documentItem.originalName}
            />
          )}

          {!loading && !error && mime === 'application/pdf' && objectUrl && (
            <iframe className="preview-frame" src={objectUrl} title={documentItem.originalName} />
          )}

          {!loading && !error && mime.startsWith('image/') && objectUrl && (
            <img className="preview-image" src={objectUrl} alt={documentItem.originalName} />
          )}

          {!loading && !error && !isPreviewable && (
            <div className="alert alert-info">
              Inline preview is not supported for this file format in browser.{' '}
              {canDownload
                ? 'Use the Download button below to save an authorized copy.'
                : 'Your share permission is VIEW only; downloading is disabled.'}
            </div>
          )}
        </div>

        <div className="modal-footer">
          {canDownload && (
            <button type="button" className="btn btn-primary" onClick={handleDownload}>
              <Download size={15} />
              Download
            </button>
          )}
          <button type="button" className="btn btn-secondary" onClick={onClose}>
            <X size={15} />
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
