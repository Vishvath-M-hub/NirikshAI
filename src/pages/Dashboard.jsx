import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  Plus,
  RotateCcw,
  UserRoundCheck,
} from 'lucide-react';
import { getDashboardData } from '../api/dashboard.js';
import { resetDemoData } from '../api/applications.js';
import ErrorState from '../components/ui/ErrorState.jsx';
import Loader from '../components/ui/Loader.jsx';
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

export default function Dashboard() {
  const [dashboard, setDashboard] = useState(null);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [resetting, setResetting] = useState(false);

  async function load() {
    setIsLoading(true);
    setError('');
    try {
      const data = await getDashboardData();
      setDashboard(data);
    } catch (loadError) {
      setError(loadError.message);
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  async function handleResetDemo() {
    setResetting(true);
    try {
      await resetDemoData();
      await load();
    } finally {
      setResetting(false);
    }
  }

  if (isLoading) return <Loader />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  const applications = dashboard?.applications ?? [];
  const totalCount = applications.length;
  const actionNeededCount = applications.filter((a) =>
    ['draft', 'issues_found', 'corrections_requested'].includes((a.status || '').toLowerCase()),
  ).length;
  const inPipelineCount = applications.filter((a) =>
    ['ready_for_submission', 'submitted', 'under_review', 'with_processing_official', 'returned_to_aicte'].includes(
      (a.status || '').toLowerCase(),
    ),
  ).length;
  const approvedCount = applications.filter((a) => (a.status || '').toLowerCase() === 'approved').length;

  return (
    <div className="modern-dashboard-layout">
      <div className="dashboard-title-bar" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 className="dashboard-page-title">Institution Dashboard</h1>
          <p className="dashboard-page-desc">
            Upload required PDFs, verify AI compliance reports, and track AICTE &amp; Processing Official stages
          </p>
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <button
            type="button"
            className="modern-secondary-btn"
            onClick={handleResetDemo}
            disabled={resetting}
            title="Reset sample applications to default demo state"
          >
            <RotateCcw size={15} />
            <span>{resetting ? 'Resetting…' : 'Reset Demo Data'}</span>
          </button>
          <Link to="/applications/new" className="modern-primary-action-btn">
            <Plus size={18} />
            <span>New Application</span>
          </Link>
        </div>
      </div>

      {/* 4 KPI Metric Cards */}
      <div className="metric-cards-grid">
        <div className="metric-card border-blue-accent">
          <div className="metric-card-header">
            <span className="metric-icon-box text-blue"><FileText size={18} /></span>
            <span className="metric-card-label">Total Applications</span>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{totalCount}</span>
            <span className="metric-subtext text-muted">Active workspace</span>
          </div>
        </div>

        <div className="metric-card border-amber-accent">
          <div className="metric-card-header">
            <span className="metric-icon-box text-amber"><AlertTriangle size={18} /></span>
            <span className="metric-card-label">Action / Faults</span>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{actionNeededCount}</span>
            <span className="metric-subtext text-muted">Needs fix or upload</span>
          </div>
        </div>

        <div className="metric-card border-purple-accent">
          <div className="metric-card-header">
            <span className="metric-icon-box text-purple"><UserRoundCheck size={18} /></span>
            <span className="metric-card-label">In AICTE Pipeline</span>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{inPipelineCount}</span>
            <span className="metric-subtext text-muted">AICTE / Processing</span>
          </div>
        </div>

        <div className="metric-card border-green-accent">
          <div className="metric-card-header">
            <span className="metric-icon-box text-green"><CheckCircle2 size={18} /></span>
            <span className="metric-card-label">Approved</span>
          </div>
          <div className="metric-card-body">
            <span className="metric-value">{approvedCount}</span>
            <span className="metric-subtext text-muted">Successfully approved</span>
          </div>
        </div>
      </div>

      {/* Recent Applications Card Table */}
      <div className="modern-table-card">
        <div className="table-card-header">
          <h2 className="table-card-title">Recent Applications</h2>
          <Link to="/applications" className="table-card-view-all">
            <span>View All</span>
            <ArrowRight size={14} />
          </Link>
        </div>

        <div className="table-responsive-wrapper">
          <table className="modern-data-table">
            <thead>
              <tr>
                <th style={{ width: '40px' }}>#</th>
                <th>Application ID</th>
                <th>Programme / Type</th>
                <th>Institution</th>
                <th>Status</th>
                <th>Submitted On</th>
                <th style={{ textAlign: 'right' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {applications.length === 0 ? (
                <tr>
                  <td colSpan={7} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                    No applications created yet. Click "+ New Application" to begin.
                  </td>
                </tr>
              ) : (
                applications.slice(0, 8).map((app, index) => {
                  const appIdStr = `APP-2026-000${app.id}`;
                  const programme = app.application_type || app.applicationType || 'Extension of Approval';
                  const inst = app.institution_name || app.institution || app.institutionName || '—';
                  const meta = getStatusMeta(app.status);

                  return (
                    <tr key={app.id}>
                      <td className="text-muted">{index + 1}</td>
                      <td>
                        <Link to={`/applications/${app.id}`} className="app-id-code">
                          {appIdStr}
                        </Link>
                      </td>
                      <td>{programme}</td>
                      <td style={{ fontWeight: 600, color: '#1e293b' }}>{inst}</td>
                      <td>
                        <span
                          className="modern-badge"
                          style={{ background: meta.bg, color: meta.color }}
                        >
                          {meta.label}
                        </span>
                      </td>
                      <td>{formatDate(app.submittedAt || app.created_at)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <Link to={`/applications/${app.id}`} className="action-link-arrow">
                          <span>Open</span>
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
    </div>
  );
}
