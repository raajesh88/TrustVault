import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, Navigate } from 'react-router-dom';
import {
  ArrowRight,
  CheckCircle2,
  Eye,
  FileCheck2,
  FileLock2,
  Lock,
  Pause,
  Play,
  RotateCcw,
  ShieldCheck,
  ShieldOff,
  Sparkles,
  UploadCloud,
} from 'lucide-react';
import { useAuth } from '../hooks/useAuth';
import AmbientVaultBg from '../components/AmbientVaultBg';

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
  const [sampleIndex, setSampleIndex] = useState(0);
  const [customSample, setCustomSample] = useState(null);
  const [progress, setProgress] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [autoPlay, setAutoPlay] = useState(true);
  const [auditSeq, setAuditSeq] = useState(41);
  const timersRef = useRef([]);

  const selectedSample = customSample || SAMPLE_FILES[sampleIndex];

  const clearTimers = useCallback(() => {
    timersRef.current.forEach((id) => clearTimeout(id));
    timersRef.current = [];
  }, []);

  const runUploadCycle = useCallback(
    (sampleOverride = null, advanceSampleAfter = false) => {
      clearTimers();
      if (sampleOverride) {
        setCustomSample(sampleOverride);
      }
      setStage('hovering');
      setProgress(0);
      setStepIndex(0);

      timersRef.current.push(
        setTimeout(() => {
          setStage('uploading');
          setProgress(22);
          setStepIndex(0);
        }, 550),
        setTimeout(() => {
          setProgress(60);
          setStepIndex(1);
        }, 1050),
        setTimeout(() => {
          setProgress(92);
          setStepIndex(2);
        }, 1550),
        setTimeout(() => {
          setProgress(100);
          setAuditSeq((seq) => seq + 1);
          setStage('sealed');
        }, 2050)
      );

      if (advanceSampleAfter) {
        timersRef.current.push(
          setTimeout(() => {
            setCustomSample(null);
            setSampleIndex((idx) => (idx + 1) % SAMPLE_FILES.length);
            setProgress(0);
            setStepIndex(0);
            setStage('idle');
          }, 3950)
        );
      }
    },
    [clearTimers]
  );

  useEffect(() => {
    if (!autoPlay) return undefined;
    if (stage !== 'idle') return undefined;

    const timerId = setTimeout(() => {
      runUploadCycle(null, true);
    }, 850);

    return () => clearTimeout(timerId);
  }, [autoPlay, stage, runUploadCycle]);

  useEffect(() => clearTimers, [clearTimers]);

  if (!loading && user) {
    return <Navigate to="/dashboard" replace />;
  }

  const handleToggleAutoPlay = () => {
    if (autoPlay) {
      clearTimers();
      setAutoPlay(false);
    } else {
      setAutoPlay(true);
      setStage('idle');
    }
  };

  const handleReset = () => {
    clearTimers();
    setCustomSample(null);
    setProgress(0);
    setStepIndex(0);
    setStage('idle');
  };

  return (
    <div className="landing-shell">
      <AmbientVaultBg variant="light" />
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
                Create Account <ArrowRight size={16} />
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
              onDragOver={(e) => {
                e.preventDefault();
                if (stage === 'idle') {
                  clearTimers();
                  setStage('hovering');
                }
              }}
              onDragLeave={() => {
                if (stage === 'hovering') setStage('idle');
              }}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer?.files?.[0];
                if (dropped) {
                  runUploadCycle(
                    {
                      name: dropped.name,
                      size: `${Math.max(1, Math.round(dropped.size / 1024))} KB`,
                      tag: 'Signature Checked',
                    },
                    autoPlay
                  );
                } else {
                  runUploadCycle(null, autoPlay);
                }
              }}
            >
              <div className="vault-dropzone-head">
                <span className="vault-chip">
                  <Sparkles size={13} /> Live Vault Motion
                </span>
                <div className="vault-head-controls">
                  <button
                    type="button"
                    className="vault-playback-btn"
                    onClick={handleToggleAutoPlay}
                    aria-label={autoPlay ? 'Pause upload preview loop' : 'Play upload preview loop'}
                  >
                    {autoPlay ? <Pause size={12} /> : <Play size={12} />}
                    {autoPlay ? 'Playing' : 'Paused'}
                  </button>
                  <span className="vault-state-tag">{stage.toUpperCase()}</span>
                </div>
              </div>

              <button
                type="button"
                className="vault-interactive-canvas"
                onClick={() => runUploadCycle(null, autoPlay)}
                aria-label="Replay TrustVault upload animation"
              >
                <div className="vault-orbit-ring" aria-hidden="true" />

                <div className="vault-sparkles" aria-hidden="true">
                  <span className="vault-spark s1" />
                  <span className="vault-spark s2" />
                  <span className="vault-spark s3" />
                  <span className="vault-spark s4" />
                  <span className="vault-spark s5" />
                  <span className="vault-spark s6" />
                </div>

                {stage === 'sealed' && (
                  <div className="vault-sealed-badge" aria-hidden="true">
                    <ShieldCheck size={14} /> Audit #{auditSeq} · Sealed
                  </div>
                )}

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
                      <strong>Preparing &ldquo;{selectedSample.name}&rdquo; for verification</strong>
                      <span>Validating extension, MIME &amp; magic bytes</span>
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
                        {selectedSample.name} · {selectedSample.tag}
                      </span>
                    </>
                  )}
                </div>
              </button>

              <div className="vault-sample-bar">
                {SAMPLE_FILES.map((sample, idx) => {
                  const active = !customSample && sampleIndex === idx;
                  return (
                    <button
                      key={sample.name}
                      type="button"
                      className={`vault-sample-pill ${active ? 'active' : ''}`}
                      onClick={() => {
                        setCustomSample(null);
                        setSampleIndex(idx);
                        runUploadCycle(null, autoPlay);
                      }}
                    >
                      {sample.name}
                    </button>
                  );
                })}
                {stage === 'sealed' && (
                  <button type="button" className="vault-reset-btn" onClick={handleReset}>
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
