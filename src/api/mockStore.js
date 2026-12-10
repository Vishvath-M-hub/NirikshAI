import { createSeedApplications } from '../data/mock/seedApplications.js';
import {
  analyzeCrossDocumentApplication,
  analyzeSingleDocument,
} from '../utils/aiDocumentAnalyzer.js';

const STORAGE_KEY = 'nirikshai_applications_v2';
const HISTORY_KEY = 'nirikshai_review_history_v2';

function clone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

export function loadMockApplications() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch {
    // fall back to fresh seed
  }
  const seeded = createSeedApplications();
  saveMockApplications(seeded);
  return seeded;
}

export function saveMockApplications(apps) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(apps));
  } catch {
    // ignore quota errors
  }
}

export function resetMockWorkspace() {
  const seeded = createSeedApplications();
  saveMockApplications(seeded);
  try {
    localStorage.removeItem(HISTORY_KEY);
  } catch {}
  return clone(seeded);
}

export function findMockApplication(id) {
  const apps = loadMockApplications();
  return apps.find((a) => String(a.id) === String(id)) || null;
}

export function updateMockApplication(id, updater) {
  const apps = loadMockApplications();
  const idx = apps.findIndex((a) => String(a.id) === String(id));
  if (idx === -1) throw new Error('Application not found');
  const updated = updater(clone(apps[idx]));
  apps[idx] = updated;
  saveMockApplications(apps);
  return clone(updated);
}

/**
 * Re-evaluates all documents & cross-document status on an application.
 * Automatically updates pre-AICTE status ('draft', 'issues_found', 'ready_for_submission')
 * if the application has not yet been submitted to AICTE.
 */
export function recomputeApplicationVerification(app) {
  const docs = (app.documents || []).map((doc) => {
    const aiReport = analyzeSingleDocument(doc, app);
    return {
      ...doc,
      aiReport,
      aiVerdict: aiReport.verdict,
      aiVerdictLabel: aiReport.verdictLabel,
    };
  });
  const nextApp = {
    ...app,
    documents: docs,
    documentCount: docs.length,
  };
  const crossDocReport = analyzeCrossDocumentApplication(nextApp);
  nextApp.crossDocReport = crossDocReport;

  const preSubmissionStatuses = new Set(['draft', 'issues_found', 'ready_for_submission', 'corrections_requested', 'under_review']);
  const currentStatus = (nextApp.status || 'draft').toLowerCase();
  if (preSubmissionStatuses.has(currentStatus) && currentStatus !== 'under_review') {
    if (docs.length === 0) {
      nextApp.status = 'draft';
    } else if (crossDocReport.ready_for_aicte) {
      nextApp.status = 'ready_for_submission';
    } else {
      nextApp.status = 'issues_found';
    }
  }
  return nextApp;
}

export function loadMockReviewHistory() {
  try {
    const raw = localStorage.getItem(HISTORY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch {}
  // Seed initial entries from pre-seeded applications
  const apps = loadMockApplications();
  const initial = [];
  apps.forEach((app) => {
    (app.documents || []).forEach((doc) => {
      if (doc.aiReport) {
        initial.push({
          id: `run-${app.id}-${doc.id}`,
          runTime: doc.aiReport.reviewedAt || app.created_at,
          applicationId: String(app.id),
          documentId: String(doc.id),
          institutionName: app.institutionName || app.institution,
          documentName: doc.name,
          outcome:
            doc.aiReport.verdict === 'unreadable'
              ? 'Completed - no extractable text'
              : 'Completed',
          verdictLabel: doc.aiReport.verdictLabel,
          findingsCounts: doc.aiReport.summary,
        });
      }
    });
  });
  saveMockReviewHistory(initial);
  return initial;
}

export function saveMockReviewHistory(entries) {
  try {
    localStorage.setItem(HISTORY_KEY, JSON.stringify(entries.slice(0, 100)));
  } catch {}
}
