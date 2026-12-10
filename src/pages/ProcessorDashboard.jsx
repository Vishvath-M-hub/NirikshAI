import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Bell,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  LayoutDashboard,
  LogOut,
  Search,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getApplications } from '../api/applications.js';
import NotificationsModal from '../components/layout/NotificationsModal.jsx';
import { getStatusMeta } from '../utils/statusHelpers.js';

export default function ProcessorDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    if (user.role !== 'processing_official') {
      navigate(user.role === 'aicte_official' ? '/aicte-dashboard' : '/', { replace: true });
      return;
    }
    load();
  }, []);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const all = await getApplications();
      // Processing official sees applications currently assigned to processing OR previously processed by them
      setApplications(
        all.filter(
          (a) =>
            ['with_processing_official', 'returned_to_aicte'].includes((a.status || '').toLowerCase()) ||
            Boolean(a.processingCell),
        ),
      );
    } catch (e) {
      setError(e.message || 'Failed to load processing queue.');
    } finally {
      setLoading(false);
    }
  }

  const filtered = applications.filter(
    (app) =>
      !searchTerm ||
      (app.institutionName || app.institution || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      (app.processingCell || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(app.id).includes(searchTerm),
  );

  const assignedCount = applications.filter((a) => (a.status || '').toLowerCase() === 'with_processing_official').length;
  const returnedCount = applications.filter((a) => (a.status || '').toLowerCase() === 'returned_to_aicte').length;
  const completedCount = applications.filter((a) => ['approved', 'rejected'].includes((a.status || '').toLowerCase())).length;

  return (
    <div className="nirikshai-app-shell">
      <aside className="dark-sidebar">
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

        <nav className="dark-sidebar-nav">
          <Link to="/processor-dashboard" className="dark-nav-item active">
            <LayoutDashboard size={18} strokeWidth={2} />
            <span className="nav-label">Processing Queue</span>
          </Link>
          <Link to="/ai-review" className="dark-nav-item">
            <ClipboardCheck size={18} strokeWidth={2} />
            <span className="nav-label">AI Reports</span>
          </Link>
          <button type="button" className="dark-nav-item" onClick={() => setNotifOpen(true)}>
            <Bell size={18} strokeWidth={2} />
            <span className="nav-label">Notifications</span>
            <span className="nav-red-dot" />
          </button>
        </nav>

        <div className="dark-sidebar-footer">
          <button
            type="button"
            className="dark-nav-item logout-button"
            onClick={() => { logout(); navigate('/login'); }}
          >
            <LogOut size={18} strokeWidth={2} />
            <span className="nav-label">Sign Out</span>
          </button>
        </div>
      </aside>

      <div className="nirikshai-main-container">
        <div className="top-navbar">
          <div className="top-navbar-left">
            <strong style={{ fontSize: '0.95rem', color: '#0f2744' }}>Processing Official Verification Desk</strong>
          </div>
          <div className="top-navbar-right">
            <button className="navbar-notification-btn" type="button" onClick={() => setNotifOpen(true)}>
              <Bell size={18} />
              <span className="notification-badge-dot" />
            </button>
            <div className="user-profile-widget">
              <div className="user-avatar-circle" style={{ background: '#d97706' }}>
                {user?.username ? user.username.charAt(0).toUpperCase() : 'P'}
              </div>
              <div className="user-profile-info">
                <span className="user-name">{user?.username || 'processor1'}</span>
                <span className="user-role-tag">Processing Official</span>
              </div>
            </div>
          </div>
        </div>

        <main className="nirikshai-page-body">
          <div className="dashboard-title-bar">
            <div>
              <h1 className="dashboard-page-title">Assigned Verification Queue</h1>
              <p className="dashboard-page-desc">
                Requests forwarded by AICTE Officials — review documents &amp; AI reports, then send back to AICTE for final decision
              </p>
            </div>
          </div>

          {error && <div className="login-error-alert">{error}</div>}

          <div className="metric-cards-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)', marginBottom: '1.5rem' }}>
            <div className="metric-card border-amber-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-amber"><Clock3 size={18} /></span>
                <span className="metric-card-label">Pending My Verification</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{assignedCount}</span>
                <span className="metric-subtext text-muted">Action required</span>
              </div>
            </div>

            <div className="metric-card border-purple-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-purple"><ClipboardCheck size={18} /></span>
                <span className="metric-card-label">Sent Back to AICTE</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{returnedCount}</span>
                <span className="metric-subtext text-muted">Awaiting AICTE decision</span>
              </div>
            </div>

            <div className="metric-card border-green-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-green"><CheckCircle2 size={18} /></span>
                <span className="metric-card-label">Finalized by AICTE</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{completedCount}</span>
                <span className="metric-subtext text-muted">Approved / Rejected</span>
              </div>
            </div>
          </div>

          <div className="table-filter-search-bar">
            <div className="search-input-pill">
              <Search size={16} className="text-muted" />
              <input
                type="text"
                placeholder="Search by institution, processing cell, or ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
          </div>

          <div className="modern-table-card">
            <div className="table-responsive-wrapper">
              <table className="modern-data-table">
                <thead>
                  <tr>
                    <th style={{ width: '40px' }}>#</th>
                    <th>Application ID</th>
                    <th>Institution</th>
                    <th>Assigned Processing Cell</th>
                    <th>Status</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>Loading queue…</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                        No requests currently assigned to processing officials.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((app, idx) => {
                      const meta = getStatusMeta(app.status);
                      const isPending = (app.status || '').toLowerCase() === 'with_processing_official';
                      return (
                        <tr key={app.id}>
                          <td className="text-muted">{idx + 1}</td>
                          <td>
                            <Link to={`/processor-review/${app.id}`} className="app-id-code">
                              APP-2026-000{app.id}
                            </Link>
                          </td>
                          <td style={{ fontWeight: 600, color: '#1e293b' }}>{app.institutionName || app.institution}</td>
                          <td>{app.processingCell || '—'}</td>
                          <td>
                            <span className="modern-badge" style={{ background: meta.bg, color: meta.color }}>
                              {meta.label}
                            </span>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <Link to={`/processor-review/${app.id}`} className="action-link-arrow">
                              <span>{isPending ? 'Verify & Send Back to AICTE' : 'View'}</span>
                              <ArrowRight size={13} />
                            </Link>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </main>
      </div>

      <NotificationsModal isOpen={notifOpen} onClose={() => setNotifOpen(false)} />
    </div>
  );
}
