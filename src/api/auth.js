import { API_BASE_URL, authHeaders, delay, USE_MOCK } from './client.js';
import { recomputeApplicationVerification, updateMockApplication } from './mockStore.js';

async function authRequest(path, { method = 'GET', body, headers = {} } = {}) {
  const opts = {
    method,
    headers: authHeaders({ 'Content-Type': 'application/json', ...headers }),
  };
  if (body !== undefined) opts.body = JSON.stringify(body);
  const res = await fetch(`${API_BASE_URL}${path}`, opts);
  if (!res.ok) {
    let detail = '';
    try {
      const j = await res.json();
      detail = j.detail || '';
    } catch {}
    throw new Error(detail || `Request failed (HTTP ${res.status})`);
  }
  return res.json();
}

export async function loginUser(username, password) {
  if (USE_MOCK) {
    await delay(200);
    if (username === 'institution1' && password === 'inst@2026') {
      return { token: 'mock-token-inst', role: 'institution', username, user_id: 1, institution_id: 1 };
    }
    if (username === 'official1' && password === 'aicte@2026') {
      return { token: 'mock-token-official', role: 'aicte_official', username, user_id: 2, institution_id: null };
    }
    if (username === 'processor1' && password === 'proc@2026') {
      return { token: 'mock-token-processor', role: 'processing_official', username, user_id: 3, institution_id: null };
    }
    throw new Error('Invalid credentials (demo: institution1/inst@2026, official1/aicte@2026, or processor1/proc@2026)');
  }
  return authRequest('/auth/login', { method: 'POST', body: { username, password } });
}

export async function registerDemoUsers() {
  if (USE_MOCK) {
    return { message: 'Mock mode active: institution1, official1, and processor1 are ready to sign in.' };
  }
  return authRequest('/auth/register-demo-users', { method: 'POST' });
}

export async function submitApplication(applicationId, token) {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      const verified = recomputeApplicationVerification(app);
      if (!verified.crossDocReport?.ready_for_aicte) {
        throw new Error(
          verified.crossDocReport?.final_summary ||
            'Cannot submit to AICTE until all required documents pass AI verification.',
        );
      }
      verified.status = 'submitted';
      verified.submittedAt = now.slice(0, 10);
      verified.submitted_at = now;
      verified.events = [
        { date: now, label: 'Submitted to AICTE Officials after passing AI Pre-Screening' },
        ...(verified.events || []),
      ];
      return verified;
    });
  }
  return authRequest(`/applications/${applicationId}/submit`, {
    method: 'PATCH',
    headers: { 'X-Auth-Token': token },
  });
}

export async function forwardToProcessingOfficial(applicationId, { processingCell, processingOfficer, notes }, token) {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      app.status = 'with_processing_official';
      app.processingCell = processingCell;
      app.processingOfficer = processingOfficer || 'processor1';
      app.aicteForwardingNotes = notes || '';
      app.forwardedAt = now;
      app.events = [
        {
          date: now,
          label: `Forwarded by AICTE Official to ${processingCell}${notes ? `: "${notes}"` : ''}`,
        },
        ...(app.events || []),
      ];
      return app;
    });
  }
  return authRequest(`/applications/${applicationId}/forward-processing`, {
    method: 'PATCH',
    body: { processing_cell: processingCell, processing_officer: processingOfficer, notes },
    headers: { 'X-Auth-Token': token },
  });
}

export async function returnToAICTE(applicationId, { recommendation, notes }, token) {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      const recLabel =
        recommendation === 'recommend_approve'
          ? 'Recommend Approval'
          : recommendation === 'recommend_reject'
            ? 'Recommend Rejection'
            : 'Clarification Needed';
      app.status = 'returned_to_aicte';
      app.processingRecommendation = recommendation;
      app.processingNotes = notes;
      app.returnedAt = now;
      app.events = [
        {
          date: now,
          label: `Processing Official completed verification (${recLabel}) and sent back to AICTE`,
        },
        ...(app.events || []),
      ];
      return app;
    });
  }
  return authRequest(`/applications/${applicationId}/return-aicte`, {
    method: 'PATCH',
    body: { recommendation, notes },
    headers: { 'X-Auth-Token': token },
  });
}

export async function approveApplication(applicationId, token, notes = '') {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      app.status = 'approved';
      app.decidedAt = now;
      app.approvalNotes = notes;
      app.events = [
        { date: now, label: 'Final Decision: Approved by AICTE Official' },
        ...(app.events || []),
      ];
      return app;
    });
  }
  return authRequest(`/applications/${applicationId}/approve`, {
    method: 'PATCH',
    body: { reason: notes },
    headers: { 'X-Auth-Token': token },
  });
}

export async function rejectApplication(applicationId, reason, token) {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      app.status = 'rejected';
      app.rejection_reason = reason;
      app.decidedAt = now;
      app.events = [
        { date: now, label: `Final Decision: Rejected by AICTE Official — "${reason}"` },
        ...(app.events || []),
      ];
      return app;
    });
  }
  return authRequest(`/applications/${applicationId}/reject`, {
    method: 'PATCH',
    body: { reason },
    headers: { 'X-Auth-Token': token },
  });
}

export async function requestCorrections(applicationId, notes, token) {
  if (USE_MOCK) {
    await delay(350);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      app.status = 'corrections_requested';
      app.correction_notes = notes;
      app.events = [
        { date: now, label: `AICTE Official requested corrections from Institution: "${notes}"` },
        ...(app.events || []),
      ];
      return app;
    });
  }
  return authRequest(`/applications/${applicationId}/request-corrections`, {
    method: 'PATCH',
    body: { notes },
    headers: { 'X-Auth-Token': token },
  });
}
