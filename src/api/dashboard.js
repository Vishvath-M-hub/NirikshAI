import mockDashboard from '../data/mock/dashboard.json';
import { getApplications } from './applications.js';
import { USE_MOCK } from './client.js';

export async function getDashboardData() {
  const applications = await getApplications();
  const counts = applications.reduce((totals, application) => {
    const status = (application.status || 'draft').toLowerCase();
    totals[status] = (totals[status] ?? 0) + 1;
    return totals;
  }, {});

  const recentActivity = applications.length
    ? applications.slice(0, 6).map((app) => ({
        id: String(app.id),
        institution: app.institution || app.institution_name || `Application ${app.id}`,
        action: app.events?.[0]?.label || `Status: ${app.status}`,
        timestamp: app.events?.[0]?.date || app.created_at || app.submitted_at || new Date().toISOString(),
      }))
    : USE_MOCK
      ? mockDashboard.activity
      : [];

  return {
    applications,
    metrics: [
      { label: 'Total Applications', value: applications.length, trend: 'Workspace applications' },
      {
        label: 'Pre-Screening / Issues',
        value: (counts['draft'] ?? 0) + (counts['issues_found'] ?? 0) + (counts['corrections_requested'] ?? 0),
        trend: 'Needs action or upload',
      },
      {
        label: 'With AICTE / Processing',
        value:
          (counts['submitted'] ?? 0) +
          (counts['under_review'] ?? 0) +
          (counts['with_processing_official'] ?? 0) +
          (counts['returned_to_aicte'] ?? 0),
        trend: 'In review pipeline',
      },
      { label: 'Approved', value: counts['approved'] ?? 0, trend: 'Completed approval' },
    ],
    recentActivity,
  };
}
