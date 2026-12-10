import { API_BASE_URL, authHeaders, delay, ENDPOINTS, USE_MOCK } from './client.js';
import {
  findMockApplication,
  loadMockApplications,
  recomputeApplicationVerification,
  resetMockWorkspace,
  saveMockApplications,
  updateMockApplication,
} from './mockStore.js';
import { extractPdfContent } from '../utils/pdfTextExtractor.js';
import { classifyDocumentCategory } from '../utils/aicteChecklist.js';

function normalizeDocument(doc) {
  const sizeKb = doc.sizeKb ?? (doc.file_size ? Math.max(1, Math.round(doc.file_size / 1024)) : 0);
  const uploadedOn = doc.uploadedOn ?? (doc.uploaded_at ? doc.uploaded_at.slice(0, 10) : new Date().toISOString().slice(0, 10));
  return {
    ...doc,
    id: doc.id,
    documentId: doc.id,
    document_id: doc.id,
    name: doc.original_filename ?? doc.name ?? `Document #${doc.id}`,
    original_filename: doc.original_filename ?? doc.name,
    sizeKb,
    uploadedOn,
    status: doc.upload_status ?? doc.status ?? 'Processed',
  };
}

function normalizeApplication(app) {
  const documents = (app.documents ?? []).map(normalizeDocument);
  const institution = app.institution ?? app.institution_name ?? app.institutionName ?? 'Unnamed Institution';
  const institutionCode = app.institution_code ?? app.institutionCode ?? '';
  const applicationType = app.application_type ?? app.applicationType ?? 'New Institution';
  const submittedAt = app.submittedAt ?? (app.submitted_at ? app.submitted_at.slice(0, 10) : null);
  const status = app.status ?? 'draft';

  return {
    ...app,
    id: app.id,
    institution,
    institutionName: institution,
    institutionCode,
    institution_code: institutionCode,
    applicationType,
    application_type: applicationType,
    status,
    submittedAt,
    documentCount: documents.length,
    documents,
    events: app.events ?? [
      { date: app.created_at ?? new Date().toISOString(), label: 'Application created' },
    ],
  };
}

export async function getApplications() {
  if (USE_MOCK) {
    await delay(250);
    return loadMockApplications().map(normalizeApplication);
  }

  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.applications}`, {
    headers: authHeaders(),
  });
  if (!response.ok) throw new Error('Applications could not be loaded. Please check the backend connection.');
  const data = await response.json();
  return (Array.isArray(data) ? data : []).map(normalizeApplication);
}

export async function getApplicationById(id) {
  if (USE_MOCK) {
    await delay(200);
    const application = findMockApplication(id);
    if (!application) throw new Error('Application not found');
    return normalizeApplication(application);
  }

  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.application(encodeURIComponent(id))}`, {
    headers: authHeaders(),
  });
  if (response.status === 404) throw new Error('Application not found');
  if (!response.ok) throw new Error('Application details could not be loaded. Please try again.');
  const data = await response.json();
  return normalizeApplication(data);
}

export async function createApplication(formData) {
  if (USE_MOCK) {
    await delay(300);
    const apps = loadMockApplications();
    const createdAt = new Date().toISOString();
    const newId = apps.length
      ? Math.max(...apps.map((a) => Number(String(a.id).replace(/\D/g, '')) || 0)) + 1
      : 1;
    const institutionName = formData.institutionName || formData.institution || 'Demo Institution';
    const application = {
      ...formData,
      id: newId,
      institution: institutionName,
      institutionName,
      institution_name: institutionName,
      institutionCode: formData.institutionCode || '1-234567189',
      institution_code: formData.institutionCode || '1-234567189',
      applicationType: formData.applicationType || 'Extension of Approval',
      application_type: formData.applicationType || 'Extension of Approval',
      status: 'draft',
      created_at: createdAt,
      submittedAt: null,
      documents: [],
      documentCount: 0,
      events: [{ date: createdAt, label: 'Application created by Institution' }],
    };
    const nextApps = [application, ...apps];
    saveMockApplications(nextApps);
    return normalizeApplication(application);
  }

  const payload = {
    institution_code: (formData.institutionCode || formData.institution_code || '').trim(),
    institution_name: (formData.institutionName || formData.institution || formData.institution_name || '').trim(),
    application_type: (formData.applicationType || formData.application_type || 'New Institution').trim(),
    status: formData.status,
  };

  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.applications}`, {
    method: 'POST',
    headers: authHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    let errorDetail = '';
    try {
      const err = await response.json();
      errorDetail = err.detail ? (typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail)) : '';
    } catch {}
    throw new Error(errorDetail || 'The application could not be saved. Please try again.');
  }
  const created = await response.json();
  return normalizeApplication(created);
}

export async function uploadDocument(applicationId, file) {
  if (USE_MOCK) {
    await delay(400);
    const parsed = await extractPdfContent(file);
    const category = classifyDocumentCategory(file.name, parsed.text);
    const docId = Math.floor(1000 + Math.random() * 9000);
    const now = new Date().toISOString();

    let createdDoc = null;
    updateMockApplication(applicationId, (app) => {
      const doc = {
        id: docId,
        documentId: docId,
        document_id: docId,
        application_id: applicationId,
        name: file.name,
        original_filename: file.name,
        category,
        sizeKb: Math.max(1, Math.round((file.size || 1024) / 1024)),
        uploadedOn: now.slice(0, 10),
        uploaded_at: now,
        status: 'Processed',
        extractedText: parsed.text,
        extractedLines: parsed.lines,
        pdfMetadata: parsed.metadata,
        pageCount: parsed.pageCount,
        isCorrupted: parsed.isCorrupted || !parsed.hasExtractableText,
      };
      app.documents = [...(app.documents || []), doc];
      const recomputed = recomputeApplicationVerification(app);
      const savedDoc = recomputed.documents.find((d) => d.id === docId) || doc;
      createdDoc = savedDoc;
      recomputed.events = [
        {
          date: now,
          label: `Uploaded "${file.name}" — AI Verdict: ${savedDoc.aiVerdictLabel || 'Analyzed'}`,
        },
        ...(recomputed.events || []),
      ];
      return recomputed;
    });

    return createdDoc;
  }

  const payload = new FormData();
  payload.append('file', file);
  payload.append('category', classifyDocumentCategory(file.name, ''));
  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.documents(applicationId)}`, {
    method: 'POST',
    headers: authHeaders(),
    body: payload,
  });
  if (!response.ok) {
    let errorDetail = '';
    try {
      const err = await response.json();
      errorDetail = err.detail ? (typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail)) : '';
    } catch {}
    throw new Error(errorDetail || 'The document could not be uploaded. Please try again.');
  }
  return response.json();
}

export async function removeDocument(applicationId, documentId) {
  if (USE_MOCK) {
    await delay(200);
    const now = new Date().toISOString();
    return updateMockApplication(applicationId, (app) => {
      const removed = (app.documents || []).find((d) => String(d.id) === String(documentId));
      app.documents = (app.documents || []).filter((d) => String(d.id) !== String(documentId));
      const recomputed = recomputeApplicationVerification(app);
      recomputed.events = [
        {
          date: now,
          label: `Removed document "${removed?.name || documentId}" and re-ran AI screening`,
        },
        ...(recomputed.events || []),
      ];
      return recomputed;
    });
  }

  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.documents(applicationId)}/${documentId}`, {
    method: 'DELETE',
    headers: authHeaders(),
  });
  if (!response.ok) throw new Error('Could not remove document.');
  return getApplicationById(applicationId);
}

export async function runCrossDocumentVerification(applicationId) {
  if (USE_MOCK) {
    await delay(450);
    const now = new Date().toISOString();
    const updated = updateMockApplication(applicationId, (app) => {
      const recomputed = recomputeApplicationVerification(app);
      recomputed.events = [
        {
          date: now,
          label: recomputed.crossDocReport?.ready_for_aicte
            ? 'AI Pre-Screening Passed: All required documents verified & consistent'
            : `AI Pre-Screening Flagged Issues: ${recomputed.crossDocReport?.status?.replace(/_/g, ' ')}`,
        },
        ...(recomputed.events || []),
      ];
      return recomputed;
    });
    return updated.crossDocReport;
  }

  const response = await fetch(`${API_BASE_URL}${ENDPOINTS.crossDocumentVerification(applicationId)}`, {
    method: 'POST',
    headers: authHeaders(),
  });
  if (!response.ok) {
    let errorDetail = '';
    try {
      const err = await response.json();
      errorDetail = err.detail ? (typeof err.detail === 'string' ? err.detail : JSON.stringify(err.detail)) : '';
    } catch {}
    throw new Error(errorDetail || 'Cross-document verification failed. Please try again.');
  }
  return response.json();
}

export async function resetDemoData() {
  if (!USE_MOCK) return getApplications();
  await delay(150);
  return resetMockWorkspace().map(normalizeApplication);
}
