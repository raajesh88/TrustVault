import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import {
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
import api from '../services/api';
import { useAuth } from '../hooks/useAuth';

export default function DashboardLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [inboxCount, setInboxCount] = useState(0);

  useEffect(() => {
    let active = true;
    api
      .get('/documents/shared-with-me')
      .then((res) => {
        if (active) setInboxCount(res.data.documents?.length || 0);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [location.pathname]);

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const navItems = [
    { to: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/documents', label: 'My Documents', icon: FolderLock },
    { to: '/inbox', label: 'Inbox', icon: Inbox, badge: inboxCount },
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
                onClick={() => setSidebarOpen(false)}
                className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}
              >
                <Icon size={18} />
                <span>{item.label}</span>
                {item.badge > 0 && <span className="nav-badge">{item.badge}</span>}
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
          <span className={`badge ${user?.role === 'admin' ? 'badge-warning' : 'badge-info'}`}>
            <span className="status-dot" aria-hidden="true" />
            {user?.role === 'admin' ? 'Administrator' : 'Authenticated Session'}
          </span>
        </header>

        <main className="page-content">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
