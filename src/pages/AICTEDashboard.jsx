import { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CheckCircle2,
  Clock3,
  FileCheck2,
  FileText,
  LayoutDashboard,
  LogOut,
  Search,
  Send,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getApplications } from '../api/applications.js';
import NotificationsModal from '../components/layout/NotificationsModal.jsx';
import { getStatusMeta } from '../utils/statusHelpers.js';

function formatDate(value) {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

const AICTE_VISIBLE_STATUSES = new Set([
  'submitted',
  'under_review',
  'with_processing_official',
  'returned_to_aicte',
  'corrections_requested',
  'approved',
  'rejected',
]);

export default function AICTEDashboard() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [applications, setApplications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');
  const [notifOpen, setNotifOpen] = useState(false);

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    if (user.role !== 'aicte_official') {
      navigate(user.role === 'processing_official' ? '/processor-dashboard' : '/', { replace: true });
      return;
    }
    load();
  }, []);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const all = await getApplications();
      setApplications(all.filter((a) => AICTE_VISIBLE_STATUSES.has((a.status || '').toLowerCase())));
    } catch (e) {
      setError(e.message || 'Failed to load applications.');
    } finally {
      setLoading(false);
    }
  }

  const filtered = applications.filter((app) => {
    const matchesSearch =
      !searchTerm ||
      (app.institution_name || app.institution || '').toLowerCase().includes(searchTerm.toLowerCase()) ||
      String(app.id).includes(searchTerm);
    const matchesStatus = statusFilter === 'all' || (app.status || '').toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  });

  const awaitingForward = applications.filter((a) => ['submitted', 'under_review'].includes((a.status || '').toLowerCase())).length;
  const withProcessing = applications.filter((a) => (a.status || '').toLowerCase() === 'with_processing_official').length;
  const readyForDecision = applications.filter((a) => (a.status || '').toLowerCase() === 'returned_to_aicte').length;
  const decided = applications.filter((a) => ['approved', 'rejected'].includes((a.status || '').toLowerCase())).length;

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
          <Link to="/aicte-dashboard" className="dark-nav-item active">
            <LayoutDashboard size={18} strokeWidth={2} />
            <span className="nav-label">AICTE Queue</span>
          </Link>
          <Link to="/ai-review" className="dark-nav-item">
            <FileCheck2 size={18} strokeWidth={2} />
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
            <strong style={{ fontSize: '0.95rem', color: '#0f2744' }}>AICTE Official Scrutiny Portal</strong>
          </div>
          <div className="top-navbar-right">
            <button className="navbar-notification-btn" type="button" onClick={() => setNotifOpen(true)}>
              <Bell size={18} />
              <span className="notification-badge-dot" />
            </button>
            <div className="user-profile-widget">
              <div className="user-avatar-circle" style={{ background: '#7c3aed' }}>
                {user?.username ? user.username.charAt(0).toUpperCase() : 'O'}
              </div>
              <div className="user-profile-info">
                <span className="user-name">{user?.username || 'official1'}</span>
                <span className="user-role-tag">AICTE Official</span>
              </div>
            </div>
          </div>
        </div>

        <main className="nirikshai-page-body">
          <div className="dashboard-title-bar">
            <div>
              <h1 className="dashboard-page-title">AICTE Official Review Dashboard</h1>
              <p className="dashboard-page-desc">
                Inspect AI verification reports, route requests to Processing Officials, and issue final Approve/Reject decisions
              </p>
            </div>
          </div>

          {error && <div className="login-error-alert">{error}</div>}

          {/* 4 Official Stat Cards */}
          <div className="metric-cards-grid" style={{ marginBottom: '1.5rem' }}>
            <div className="metric-card border-blue-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-blue"><FileText size={18} /></span>
                <span className="metric-card-label">New (Needs Forwarding)</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{awaitingForward}</span>
                <span className="metric-subtext text-muted">Assign to cell</span>
              </div>
            </div>

            <div className="metric-card border-amber-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-amber"><Clock3 size={18} /></span>
                <span className="metric-card-label">With Processing Officials</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{withProcessing}</span>
                <span className="metric-subtext text-muted">Under verification</span>
              </div>
            </div>

            <div className="metric-card border-purple-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-purple"><Send size={18} /></span>
                <span className="metric-card-label">Returned (Decide Now)</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{readyForDecision}</span>
                <span className="metric-subtext text-muted">Ready for Approve/Reject</span>
              </div>
            </div>

            <div className="metric-card border-green-accent">
              <div className="metric-card-header">
                <span className="metric-icon-box text-green"><CheckCircle2 size={18} /></span>
                <span className="metric-card-label">Completed Decisions</span>
              </div>
              <div className="metric-card-body">
                <span className="metric-value">{decided}</span>
                <span className="metric-subtext text-muted">Approved / Rejected</span>
              </div>
            </div>
          </div>

          <div className="table-filter-search-bar">
            <div className="search-input-pill">
              <Search size={16} className="text-muted" />
              <input
                type="text"
                placeholder="Search by institution name or application ID..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div style={{ display: 'flex', gap: '0.75rem' }}>
              <select className="modern-select" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
                <option value="all">All AICTE Stages</option>
                <option value="submitted">Submitted (Review AI &amp; Forward)</option>
                <option value="with_processing_official">With Processing Official</option>
                <option value="returned_to_aicte">Returned to AICTE (Final Decision)</option>
                <option value="corrections_requested">Corrections Requested</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
              </select>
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
                    <th>Processing Cell</th>
                    <th>Stage / Status</th>
                    <th>Submitted On</th>
                    <th style={{ textAlign: 'right' }}>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {loading ? (
                    <tr><td colSpan={7} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>Loading queue…</td></tr>
                  ) : filtered.length === 0 ? (
                    <tr>
                      <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                        No applications matching the criteria.
                      </td>
                    </tr>
                  ) : (
                    filtered.map((app, idx) => {
                      const meta = getStatusMeta(app.status);
                      return (
                        <tr key={app.id}>
                          <td className="text-muted">{idx + 1}</td>
                          <td>
                            <Link to={`/aicte-review/${app.id}`} className="app-id-code">
                              APP-2026-000{app.id}
                            </Link>
                          </td>
                          <td style={{ fontWeight: 600, color: '#1e293b' }}>
                            {app.institution_name || app.institution || app.institutionName || '—'}
                          </td>
                          <td className="text-muted">{app.processingCell || 'Not yet assigned'}</td>
                          <td>
                            <span className="modern-badge" style={{ background: meta.bg, color: meta.color }}>
                              {meta.label}
                            </span>
                          </td>
                          <td>{formatDate(app.submittedAt || app.submitted_at || app.created_at)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <Link to={`/aicte-review/${app.id}`} className="action-link-arrow">
                              <span>
                                {(app.status || '').toLowerCase() === 'submitted'
                                  ? 'Inspect AI & Forward'
                                  : (app.status || '').toLowerCase() === 'returned_to_aicte'
                                    ? 'Final Decision'
                                    : 'View'}
                              </span>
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
