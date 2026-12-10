import { useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileLock2,
  Lock,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';

const SAMPLE_FILES = [
  { name: 'Q4_Financials.pdf', size: '2.4 MB', tag: 'PDF Magic-Byte OK' },
  { name: 'Partner_NDA.docx', size: '840 KB', tag: 'OOXML Verified' },
  { name: 'Network_Diagram.png', size: '1.1 MB', tag: 'PNG Signature OK' },
];

const PIPELINE_STEPS = [
  'Checking binary magic bytes…',
  'Sealing in private GridFS vault…',
  'Appending SHA-256 audit entry…',
];

export default function LandingPage() {
  const { user, loading } = useAuth();
  const [stage, setStage] = useState('idle'); // idle | hovering | uploading | sealed
  const [selectedSample, setSelectedSample] = useState(SAMPLE_FILES[0]);
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const timersRef = useRef([]);

  const clearTimers = () => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  };

  useEffect(() => clearTimers, []);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const startUploadDemo = (sample = selectedSample) => {
    if (stage === 'uploading') return;
    clearTimers();
    setSelectedSample(sample);
    setStage('uploading');
    setProgress(18);
    setStepIndex(0);

    timersRef.current.push(
      setTimeout(() => {
        setProgress(56);
        setStepIndex(1);
      }, 420),
      setTimeout(() => {
        setProgress(88);
        setStepIndex(2);
      }, 900),
      setTimeout(() => {
        setProgress(100);
        setStage('sealed');
      }, 1400)
    );
  };

  const resetDemo = () => {
    clearTimers();
    setProgress(0);
    setStepIndex(0);
    setStage('idle');
  };

  return (
    <div className="landing-shell">
      <header className="landing-nav">
        <div className="landing-nav-inner">
          <Link to="/" className="landing-brand">
            <span className="landing-brand-mark" aria-hidden="true">
              <Lock size={18} />
            </span>
            <span>TrustVault</span>
          </Link>

          <div className="landing-nav-actions">
            <Link to="/login" className="btn btn-secondary">
              Sign In
            </Link>
            <Link to="/register" className="btn btn-primary">
              Get Started <ArrowRight size={16} />
            </Link>
          </div>
        </div>
      </header>

      <main className="landing-main">
        <section className="landing-hero">
          <div className="landing-copy">
            <span className="landing-pill">
              <span className="status-dot" aria-hidden="true" />
              Server-Enforced Document Security
            </span>

            <h1 className="landing-title">
              Share confidential files without losing control.
            </h1>

            <p className="landing-subtitle">
              Upload private documents, grant granular <strong>VIEW</strong> or{' '}
              <strong>DOWNLOAD</strong> permissions, revoke access instantaneously, and prove every
              action with a tamper-evident SHA-256 audit trail.
            </p>

            <div className="landing-cta-row">
              <Link to="/register" className="btn btn-primary landing-cta-primary">
                Create Free Account <ArrowRight size={16} />
              </Link>
              <Link to="/login" className="btn btn-secondary landing-cta-secondary">
                Sign In to Workspace
              </Link>
            </div>

            <div className="landing-trust-strip">
              <span>
                <FileCheck2 size={15} /> Magic-byte verified
              </span>
              <span>
                <ShieldOff size={15} /> Zero public URLs
              </span>
              <span>
                <ShieldCheck size={15} /> Hash-chained audit log
              </span>
            </div>
          </div>

          <div className="landing-stage-wrap">
            <div
              className={`vault-dropzone stage-${stage}`}
              onMouseEnter={() => {
                if (stage === 'idle') setStage('hovering');
              }}
              onMouseLeave={() => {
                if (stage === 'hovering') setStage('idle');
              }}
              onDragOver={(e) => {
                e.preventDefault();
                if (stage === 'idle') setStage('hovering');
              }}
              onDragLeave={() => {
                if (stage === 'hovering') setStage('idle');
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) {
                  startUploadDemo({
                    name: dropped.name,
                    size: `${Math.max(1, Math.round(dropped.size / 1024))} KB`,
                    tag: 'Signature Checked',
                  });
                } else {
                  startUploadDemo();
                }
              }}
            >
              <div className="vault-dropzone-head">
                <span className="vault-chip">
                  <Sparkles size={13} /> Interactive Vault Preview
                </span>
                <span className="vault-state-tag">{stage.toUpperCase()}</span>
              </div>

              <button
                type="button"
                className="vault-interactive-canvas"
                onClick={() => (stage === 'sealed' ? resetDemo() : startUploadDemo())}
                aria-label="Play interactive document vault upload animation"
              >
                <div className="vault-orbit-ring" aria-hidden="true" />

                <div className="vault-folder-scene" aria-hidden="true">
                  <div className="vault-doc-card doc-left">
                    <span className="doc-line short" />
                    <span className="doc-line" />
                    <span className="doc-line" />
                  </div>
                  <div className="vault-doc-card doc-center">
                    <span className="doc-badge">{selectedSample.name.split('.').pop()}</span>
                    <span className="doc-line short" />
                    <span className="doc-line" />
                  </div>
                  <div className="vault-doc-card doc-right">
                    <span className="doc-line short" />
                    <span className="doc-line" />
                  </div>

                  <div className="vault-folder-pocket">
                    <div className="vault-pocket-tab" />
                    <div className="vault-pocket-front">
                      {stage === 'sealed' ? (
                        <CheckCircle2 size={28} className="vault-center-icon sealed" />
                      ) : (
                        <UploadCloud size={28} className="vault-center-icon" />
                      )}
                    </div>
                  </div>
                </div>

                <div className="vault-status-copy">
                  {stage === 'idle' && (
                    <>
                      <strong>Drop a file or click to seal in vault</strong>
                      <span>Private by default · Only accessible by explicit share</span>
                    </>
                  )}
                  {stage === 'hovering' && (
                    <>
                      <strong>Release to validate &amp; lock "{selectedSample.name}"</strong>
                      <span>Ready for magic-byte verification</span>
                    </>
                  )}
                  {stage === 'uploading' && (
                    <>
                      <strong>{PIPELINE_STEPS[stepIndex]}</strong>
                      <div className="vault-progress-track" aria-hidden="true">
                        <div
                          className="vault-progress-fill"
                          style={{ width: `${progress}%` }}
                        />
                      </div>
                      <span>
                        {selectedSample.name} ({selectedSample.size}) · {progress}%
                      </span>
                    </>
                  )}
                  {stage === 'sealed' && (
                    <>
                      <strong>Sealed privately in GridFS Vault</strong>
                      <span>
                        {selectedSample.name} · {selectedSample.tag} · Audit Trail Recorded
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="vault-sample-bar">
                {SAMPLE_FILES.map((sample) => {
                  const active = selectedSample.name === sample.name;
                  return (
                    <button
                      key={sample.name}
                      type="button"
                      className={`vault-sample-pill ${active ? 'active' : ''}`}
                      onClick={() => startUploadDemo(sample)}
                    >
                      {sample.name}
                    </button>
                  );
                })}
                {stage === 'sealed' && (
                  <button type="button" className="vault-reset-btn" onClick={resetDemo}>
                    <RotateCcw size={13} /> Reset
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>

        <section className="landing-features" aria-label="Security guarantees">
          <article className="landing-feature-card">
            <div className="stat-icon">
              <FileLock2 size={20} />
            </div>
            <h3>Private by Default</h3>
            <p>
              Uploads are signature-checked and stored in private MongoDB GridFS—unreachable without
              explicit server authorization.
            </p>
          </article>

          <article className="landing-feature-card">
            <div className="stat-icon">
              <Eye size={20} />
            </div>
            <h3>VIEW vs DOWNLOAD</h3>
            <p>
              Recipients with <code>VIEW</code> stream inline inside a sandboxed preview and are
              blocked from downloading on the server.
            </p>
          </article>

          <article className="landing-feature-card">
            <div className="stat-icon">
              <ShieldOff size={20} />
            </div>
            <h3>Instant Revocation</h3>
            <p>
              Revoking a share updates MongoDB atomically so every previously working link or ID
              stops working on the very next request.
            </p>
          </article>

          <article className="landing-feature-card">
            <div className="stat-icon">
              <ShieldCheck size={20} />
            </div>
            <h3>Hash-Chained Audit</h3>
            <p>
              Every login, upload, view, download, share, and revocation appends a SHA-256 linked
              record that cannot be edited or deleted.
            </p>
          </article>
        </section>
      </main>
    </div>
  );
}
