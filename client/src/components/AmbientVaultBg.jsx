import workspaceCloudBg from '../assets/workspace-cloud-bg.jpg';

export default function AmbientVaultBg({ variant = 'light' }) {
  const isWorkspace = variant === 'workspace';
  const toneClass = variant === 'dark' ? 'ambient-dark' : 'ambient-light';

  return (
    <div className={`ambient-bg ${toneClass}`} aria-hidden="true">
      {isWorkspace && (
        <img
          src={workspaceCloudBg}
          alt=""
          className="ambient-workspace-img"
          decoding="async"
        />
      )}

      <div className="ambient-orb ambient-orb-a" />
      <div className="ambient-orb ambient-orb-b" />

      <svg
        className="ambient-grid-svg"
        viewBox="0 0 1200 800"
        fill="none"
        preserveAspectRatio="xMidYMid slice"
      >
        <defs>
          <pattern id={`tvMesh-${variant}`} width="48" height="48" patternUnits="userSpaceOnUse">
            <path
              d="M 48 0 L 0 0 0 48"
              stroke="currentColor"
              strokeWidth="0.8"
              strokeOpacity="0.16"
            />
          </pattern>
        </defs>
        <rect width="1200" height="800" fill={`url(#tvMesh-${variant})`} />
      </svg>

      {!isWorkspace && (
        <svg className="ambient-dial-svg" viewBox="0 0 420 420" fill="none">
          <g className="ambient-ring-cw">
            <circle
              cx="210"
              cy="210"
              r="184"
              stroke="currentColor"
              strokeWidth="1.4"
              strokeDasharray="10 10"
              strokeOpacity="0.28"
            />
            <circle cx="210" cy="26" r="5" fill="currentColor" fillOpacity="0.45" />
            <circle cx="394" cy="210" r="4" fill="currentColor" fillOpacity="0.35" />
            <circle cx="210" cy="394" r="5" fill="currentColor" fillOpacity="0.45" />
          </g>

          <g className="ambient-ring-ccw">
            <circle
              cx="210"
              cy="210"
              r="138"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeDasharray="24 12"
              strokeOpacity="0.32"
            />
            <circle cx="72" cy="210" r="4.5" fill="currentColor" fillOpacity="0.45" />
            <circle cx="308" cy="112" r="4" fill="currentColor" fillOpacity="0.38" />
          </g>

          <g className="ambient-shield-float">
            <circle
              cx="210"
              cy="210"
              r="88"
              stroke="currentColor"
              strokeWidth="1.2"
              strokeOpacity="0.22"
            />
            <path
              d="M210 148l-46 19v33c0 30 19.6 55.6 46 62.6 26.4-7 46-32.6 46-62.6v-33l-46-19z"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeOpacity="0.36"
            />
            <rect
              x="192"
              y="200"
              width="36"
              height="28"
              rx="6"
              stroke="currentColor"
              strokeWidth="2"
              strokeOpacity="0.38"
            />
            <path
              d="M199 200v-7a11 11 0 0 1 22 0v7"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
              strokeOpacity="0.38"
            />
          </g>
        </svg>
      )}
    </div>
  );
}
