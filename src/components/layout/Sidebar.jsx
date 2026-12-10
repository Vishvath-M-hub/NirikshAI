import { NavLink, useNavigate } from 'react-router-dom';
import {
  Bell,
  ClipboardCheck,
  FilePlus2,
  Files,
  History,
  LayoutDashboard,
  LogIn,
  LogOut,
  Sparkles,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.jsx';

export default function Sidebar({ collapsed, mobileOpen, onNavigate, onOpenNotifications }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  function handleLogout() {
    logout();
    navigate('/login');
    onNavigate?.();
  }

  const isOfficial = user?.role === 'aicte_official';
  const isProcessor = user?.role === 'processing_official';
  const dashboardPath = isOfficial
    ? '/aicte-dashboard'
    : isProcessor
      ? '/processor-dashboard'
      : '/';

  return (
    <aside className={`dark-sidebar${collapsed ? ' is-collapsed' : ''}${mobileOpen ? ' is-mobile-open' : ''}`}>
      <div className="sidebar-brand-header">
        <div className="brand-logo-icon">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <circle cx="12" cy="12" r="10" stroke="#f59e0b" strokeWidth="2.5" />
            <path d="M12 6v12M6 12h12" stroke="#3b82f6" strokeWidth="2" strokeLinecap="round" />
            <circle cx="12" cy="12" r="3" fill="#f59e0b" />
          </svg>
        </div>
        <div className="brand-logo-text">
          <span className="brand-name-dark">Niriksh<span className="brand-name-accent">AI</span></span>
        </div>
      </div>

      <nav className="dark-sidebar-nav" aria-label="Main navigation">
        <NavLink
          to={dashboardPath}
          end
          title="Dashboard"
          className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
          onClick={onNavigate}
        >
          <LayoutDashboard size={18} strokeWidth={2} />
          <span className="nav-label">Dashboard</span>
        </NavLink>

        {!isProcessor && (
          <NavLink
            to="/applications"
            end
            title="Applications"
            className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
            onClick={onNavigate}
          >
            <Files size={18} strokeWidth={2} />
            <span className="nav-label">Applications</span>
          </NavLink>
        )}

        {isProcessor && (
          <NavLink
            to="/processor-dashboard"
            end
            title="Processing Queue"
            className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
            onClick={onNavigate}
          >
            <ClipboardCheck size={18} strokeWidth={2} />
            <span className="nav-label">Processing Queue</span>
          </NavLink>
        )}

        {!isOfficial && !isProcessor && (
          <NavLink
            to="/applications/new"
            title="New Application"
            className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
            onClick={onNavigate}
          >
            <FilePlus2 size={18} strokeWidth={2} />
            <span className="nav-label">New Application</span>
          </NavLink>
        )}

        <NavLink
          to="/ai-review"
          title="AI Review"
          className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
          onClick={onNavigate}
        >
          <Sparkles size={18} strokeWidth={2} />
          <span className="nav-label">AI Review</span>
        </NavLink>

        <NavLink
          to="/review-history"
          title="Review History"
          className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
          onClick={onNavigate}
        >
          <History size={18} strokeWidth={2} />
          <span className="nav-label">Review History</span>
        </NavLink>

        <button
          type="button"
          className="dark-nav-item"
          title="Notifications"
          onClick={() => {
            onOpenNotifications?.();
            onNavigate?.();
          }}
        >
          <Bell size={18} strokeWidth={2} />
          <span className="nav-label">Notifications</span>
          <span className="nav-red-dot" />
        </button>
      </nav>

      <div className="dark-sidebar-footer">
        {user ? (
          <button
            type="button"
            className="dark-nav-item logout-button"
            onClick={handleLogout}
          >
            <LogOut size={18} strokeWidth={2} />
            <span className="nav-label">Sign Out</span>
          </button>
        ) : (
          <NavLink
            to="/login"
            className={({ isActive }) => `dark-nav-item${isActive ? ' active' : ''}`}
            onClick={onNavigate}
          >
            <LogIn size={18} strokeWidth={2} />
            <span className="nav-label">Sign In</span>
          </NavLink>
        )}
      </div>
    </aside>
  );
}
