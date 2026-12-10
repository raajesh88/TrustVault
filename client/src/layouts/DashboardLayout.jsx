import { useCallback, useEffect, useMemo, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
  BellRing,
  FileText,
  FolderLock,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Share2,
  Shield,
  ShieldCheck,
  UserCircle,
} from 'lucide-react';
import api, { extractErrorMessage } from '../services/api';
import { useAuth } from '../hooks/useAuth';
import AmbientVaultBg from '../components/AmbientVaultBg';

function readSeenTimestamp(key) {
  if (!key) return 0;
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function writeSeenTimestamp(key, value) {
  if (!key) return;
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const seenStorageKey = user?.id ? `trustvault_inbox_seen_${user.id}` : null;
  const [inboxDocs, setInboxDocs] = useState([]);
  const [inboxLoading, setInboxLoading] = useState(true);
  const [inboxError, setInboxError] = useState('');
  const [seenAt, setSeenAt] = useState(() => readSeenTimestamp(seenStorageKey));

  const fetchSharedInbox = useCallback(async () => {
    const res = await api.get('/documents/shared-with-me');
    return res.data.documents || [];
  }, []);

  const refreshInbox = useCallback(async () => {
    setInboxLoading(true);
    setInboxError('');
    try {
      const docs = await fetchSharedInbox();
      setInboxDocs(docs);
    } catch (err) {
      setInboxError(extractErrorMessage(err, 'Failed to load inbox documents'));
    } finally {
      setInboxLoading(false);
    }
  }, [fetchSharedInbox]);

  useEffect(() => {
    let active = true;

    const syncInbox = () => {
      fetchSharedInbox()
        .then((docs) => {
          if (!active) return;
          setInboxDocs(docs);
          setInboxError('');
          setInboxLoading(false);
        })
        .catch((err) => {
          if (!active) return;
          setInboxError(extractErrorMessage(err, 'Failed to load inbox documents'));
          setInboxLoading(false);
        });
    };

    syncInbox();
    const intervalId = window.setInterval(syncInbox, 15000);
    window.addEventListener('focus', syncInbox);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', syncInbox);
    };
  }, [fetchSharedInbox, location.pathname]);

  const newShareIds = useMemo(() => {
    const ids = new Set();
    for (const doc of inboxDocs) {
      const sharedMs = new Date(doc.sharedAt).getTime();
      if (Number.isFinite(sharedMs) && sharedMs > seenAt) {
        ids.add(doc.shareId);
      }
    }
    return ids;
  }, [inboxDocs, seenAt]);

  const newInboxCount = newShareIds.size;

  const markInboxSeen = useCallback(() => {
    const latestSharedMs = inboxDocs.reduce((maxMs, doc) => {
      const ms = new Date(doc.sharedAt).getTime();
      return Number.isFinite(ms) && ms > maxMs ? ms : maxMs;
    }, 0);
    const nextSeen = Math.max(Date.now(), latestSharedMs);
    writeSeenTimestamp(seenStorageKey, nextSeen);
    setSeenAt(nextSeen);
  }, [inboxDocs, seenStorageKey]);

  useEffect(() => {
    if (location.pathname !== '/inbox' || newInboxCount === 0) {
      return undefined;
    }
    const timerId = window.setTimeout(() => {
      markInboxSeen();
    }, 3000);
    return () => window.clearTimeout(timerId);
  }, [location.pathname, newInboxCount, markInboxSeen]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/documents', label: 'My Documents', icon: FolderLock },
    {
      to: '/inbox',
      label: 'Inbox',
      icon: Inbox,
      badge: inboxDocs.length,
      hasNew: newInboxCount > 0,
      newCount: newInboxCount,
    },
    { to: '/share', label: 'Share Document', icon: Share2 },
    { to: '/audit', label: 'Audit Logs', icon: ShieldCheck },
    { to: '/profile', label: 'Profile', icon: UserCircle },
  ];

  if (user?.role === 'admin') {
    navItems.push({ to: '/admin', label: 'Admin Console', icon: Shield });
  }

  return (
    <div className="app-layout">
      <div
        className={`sidebar-overlay ${sidebarOpen ? 'open' : ''}`}
        onClick={() => setSidebarOpen(false)}
      />

      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <div className="sidebar-logo">
            <FileText size={22} color="#2dd4bf" />
            <span>TrustVault</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => {
                  setSidebarOpen(false);
                  if (location.pathname === '/inbox' && item.to !== '/inbox' && newInboxCount > 0) {
                    markInboxSeen();
                  }
                }}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.hasNew && (
                  <>
                    <span
                      className="nav-signal-dot"
                      title={`${item.newCount} new shared document(s)`}
                      aria-label={`${item.newCount} new shared document(s)`}
                    />
                    <span className="nav-badge nav-badge-alert">
                      {item.newCount} new
                    </span>
                  </>
                )}
              </NavLink>
            );
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-chip">
            <div className="user-chip-name">{user?.name}</div>
            <div className="user-chip-email">{user?.email}</div>
          </div>
          <button type="button" className="nav-item" onClick={handleLogout}>
            <LogOut size={18} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      <div className="main-area">
        <AmbientVaultBg variant="workspace" />
        <header className="topbar">
          <div className="topbar-left">
            <button
              type="button"
              className="mobile-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <Menu size={20} />
            </button>
            <span style={{ fontWeight: 600, color: '#0f172a' }}>
              Secure Document Sharing System
            </span>
          </div>

          <div className="topbar-right">
            {newInboxCount > 0 && location.pathname !== '/inbox' && (
              <button
                type="button"
                className="inbox-signal-pill"
                onClick={() => navigate('/inbox')}
              >
                <span className="signal-pulse-dot" aria-hidden="true" />
                <BellRing size={14} />
                <span>
                  {newInboxCount === 1
                    ? '1 new document in Inbox'
                    : `${newInboxCount} new documents in Inbox`}
                </span>
              </button>
            )}
            <span className={`badge ${user?.role === 'admin' ? 'badge-warning' : 'badge-info'}`}>
              <span className="status-dot" aria-hidden="true" />
              {user?.role === 'admin' ? 'Administrator' : 'Authenticated Session'}
            </span>
          </div>
        </header>

        <main className="page-content">
          <Outlet
            context={{
              inboxDocs,
              inboxLoading,
              inboxError,
              newShareIds,
              newInboxCount,
              refreshInbox,
              markInboxSeen,
            }}
          />
        </main>
      </div>
    </div>
  );
}
