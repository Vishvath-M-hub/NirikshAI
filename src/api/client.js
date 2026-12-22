export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:8000';
export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false';
export const REQUEST_TIMEOUT_MS = 90000;

export const ENDPOINTS = {
  applications: '/applications',
  application: (applicationId) => `/applications/${applicationId}`,
  documents: (applicationId) => `/applications/${applicationId}/documents`,
  ragReview: (applicationId, documentId) => `/applications/${applicationId}/documents/${documentId}/rag-review`,
  crossDocumentVerification: (applicationId) => `/applications/${applicationId}/cross-document-verification`,
};

export function authHeaders(extraHeaders = {}) {
  try {
    const raw = localStorage.getItem('aicte_auth');
    const parsed = raw ? JSON.parse(raw) : null;
    if (parsed?.token) {
      return { 'X-Auth-Token': parsed.token, ...extraHeaders };
    }
  } catch {
    // ignore storage parse errors
  }
  return { ...extraHeaders };
}

export const getAuthHeaders = authHeaders;

export const delay = (duration = 800) =>
  new Promise((resolve) => window.setTimeout(resolve, duration));
