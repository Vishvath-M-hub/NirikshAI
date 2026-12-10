import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Plus, Search } from 'lucide-react';
import { getApplications } from '../api/applications.js';
import { getStatusMeta } from '../utils/statusHelpers.js';

function formatDate(value) {
  if (!value) return 'Not submitted';
  const cleanDate = value.includes('T') ? value.split('T')[0] : value;
  const d = new Date(`${cleanDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return 'Not submitted';
  return new Intl.DateTimeFormat('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

export default function Applications() {
  const [applications, setApplications] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('All statuses');

  useEffect(() => {
    let isCurrent = true;
    setIsLoading(true);
    setError('');

    getApplications()
      .then((data) => {
        if (isCurrent) setApplications(data || []);
      })
      .catch((loadError) => {
        if (isCurrent) setError(loadError.message);
      })
      .finally(() => {
        if (isCurrent) setIsLoading(false);
      });

    return () => {
      isCurrent = false;
    };
  }, []);

  const filteredApplications = useMemo(() => {
    const normalizedSearch = search.trim().toLocaleLowerCase();
    return applications.filter((application) => {
      const instName = String(application.institution || application.institution_name || application.institutionName || '').toLocaleLowerCase();
      const appIdStr = String(application.id ?? '').toLocaleLowerCase();
      const instCode = String(application.institutionCode || application.institution_code || '').toLocaleLowerCase();
      const matchesSearch =
        !normalizedSearch ||
        instName.includes(normalizedSearch) ||
        appIdStr.includes(normalizedSearch) ||
        instCode.includes(normalizedSearch);

      const appStatus = String(application.status || '').toLowerCase();
      const matchesStatus =
        statusFilter === 'All statuses' || appStatus === statusFilter.toLowerCase();
      return matchesSearch && matchesStatus;
    });
  }, [applications, search, statusFilter]);

  return (
    <div className="modern-dashboard-layout">
      <div className="dashboard-title-bar">
        <div>
          <h1 className="dashboard-page-title">Applications</h1>
          <p className="dashboard-page-desc">Review and manage institution applications, AI screening reports, and AICTE status</p>
        </div>
        <Link to="/applications/new" className="modern-primary-action-btn">
          <Plus size={18} />
          <span>New Application</span>
        </Link>
      </div>

      <div className="table-filter-search-bar">
        <div className="search-input-pill">
          <Search size={16} className="text-muted" />
          <input
            type="text"
            placeholder="Search by institution name, code, or application ID..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
          <select
            className="modern-select"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="All statuses">All Statuses</option>
            <option value="draft">Draft</option>
            <option value="issues_found">AI Faults / Missing Data</option>
            <option value="ready_for_submission">AI Verified — Ready for AICTE</option>
            <option value="submitted">Submitted to AICTE</option>
            <option value="with_processing_official">With Processing Official</option>
            <option value="returned_to_aicte">Returned to AICTE</option>
            <option value="corrections_requested">Corrections Requested</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <span style={{ fontSize: '0.8125rem', color: '#64748b', whiteSpace: 'nowrap' }}>
            {filteredApplications.length} of {applications.length} applications
          </span>
        </div>
      </div>

      <div className="modern-table-card">
        {isLoading ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: '#64748b' }}>
            Loading applications…
          </div>
        ) : error ? (
          <div style={{ textAlign: 'center', padding: '4rem', color: '#dc2626' }}>
            {error}
          </div>
        ) : (
          <div className="table-responsive-wrapper">
            <table className="modern-data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th>Application ID</th>
                  <th>Institution</th>
                  <th>Institution Code</th>
                  <th>Submitted Date</th>
                  <th>Documents</th>
                  <th>Status</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredApplications.length === 0 ? (
                  <tr>
                    <td colSpan={8} style={{ textAlign: 'center', padding: '3rem', color: '#64748b' }}>
                      No matching applications found.
                    </td>
                  </tr>
                ) : (
                  filteredApplications.map((app, index) => {
                    const appIdStr = `APP-2026-000${app.id}`;
                    const inst = app.institution_name || app.institution || '—';
                    const code = app.institution_code || app.institutionCode || '—';
                    const docCount = app.document_count ?? app.documents?.length ?? 0;
                    const dateStr = formatDate(app.submitted_at || app.submittedAt);
                    const meta = getStatusMeta(app.status);

                    return (
                      <tr key={app.id}>
                        <td className="text-muted">{index + 1}</td>
                        <td>
                          <Link to={`/applications/${app.id}`} className="app-id-code">
                            {appIdStr}
                          </Link>
                        </td>
                        <td style={{ fontWeight: 600, color: '#1e293b' }}>{inst}</td>
                        <td className="text-muted">{code}</td>
                        <td>{dateStr}</td>
                        <td>
                          <span style={{ fontWeight: 600, color: '#2563eb' }}>
                            {docCount} {docCount === 1 ? 'doc' : 'docs'}
                          </span>
                        </td>
                        <td>
                          <span className="modern-badge" style={{ background: meta.bg, color: meta.color }}>
                            {meta.label}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <Link to={`/applications/${app.id}`} className="action-link-arrow">
                            <span>View</span>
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
        )}
      </div>
    </div>
  );
}
