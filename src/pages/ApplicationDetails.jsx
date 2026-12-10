import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  getApplicationById,
  removeDocument,
  runCrossDocumentVerification,
  uploadDocument,
} from '../api/applications.js';
import { submitApplication } from '../api/auth.js';
import { useAuth } from '../context/AuthContext.jsx';
import ErrorState from '../components/ui/ErrorState.jsx';
import Loader from '../components/ui/Loader.jsx';
import SampleDocumentKit from '../components/SampleDocumentKit.jsx';
import { getCategoryMeta, REQUIRED_DOCUMENT_CATEGORIES } from '../utils/aicteChecklist.js';
import { getStatusMeta, getVerdictBadgeStyle } from '../utils/statusHelpers.js';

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

export default function ApplicationDetails() {
  const { id } = useParams();
  const { user } = useAuth();
  const [application, setApplication] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState('documents');

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState('');

  const [isUploadingDoc, setIsUploadingDoc] = useState(false);
  const [docUploadError, setDocUploadError] = useState('');
  const fileInputRef = useRef(null);

  const [isVerifying, setIsVerifying] = useState(false);
  const [verificationError, setVerificationError] = useState('');

  useEffect(() => {
    loadApp();
  }, [id]);

  async function loadApp() {
    setIsLoading(true);
    setError('');
    try {
      const data = await getApplicationById(id);
      setApplication(data);
    } catch (err) {
      setError(err.message || 'Failed to load application details.');
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSubmitForReview() {
    setIsSubmitting(true);
    setSubmitError('');
    setSubmitSuccess('');
    try {
      const updated = await submitApplication(id, user?.token);
      setApplication(updated);
      setSubmitSuccess('Application passed AI verification and was sent to AICTE Officials.');
    } catch (err) {
      setSubmitError(err.message || 'Submission failed.');
    } finally {
      setIsSubmitting(false);
    }
  }

  async function handleFileUpload(e) {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    await uploadMultipleFiles(files);
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  async function uploadMultipleFiles(files) {
    setIsUploadingDoc(true);
    setDocUploadError('');
    setSubmitError('');
    try {
      for (const file of files) {
        await uploadDocument(id, file);
      }
      await loadApp();
    } catch (err) {
      setDocUploadError(err.message || 'Upload failed.');
    } finally {
      setIsUploadingDoc(false);
    }
  }

  async function handleDeleteDoc(docId) {
    setIsUploadingDoc(true);
    setDocUploadError('');
    try {
      const updated = await removeDocument(id, docId);
      setApplication(updated);
    } catch (err) {
      setDocUploadError(err.message || 'Failed to remove document.');
    } finally {
      setIsUploadingDoc(false);
    }
  }

  async function handleRunVerification() {
    setIsVerifying(true);
    setVerificationError('');
    try {
      await runCrossDocumentVerification(id);
      await loadApp();
    } catch (err) {
      setVerificationError(err.message || 'Cross-document verification failed.');
    } finally {
      setIsVerifying(false);
    }
  }

  if (isLoading) return <Loader label="Loading application..." />;
  if (error || !application) return <ErrorState message={error || 'Application not found'} />;

  const documents = application.documents || [];
  const crossReport = application.crossDocReport;
  const statusStr = (application.status || 'draft').toLowerCase();
  const statusMeta = getStatusMeta(statusStr);
  const canEditDocs = ['draft', 'issues_found', 'ready_for_submission', 'corrections_requested'].includes(statusStr);
  const readyForAicte = !!crossReport?.ready_for_aicte;
  const appIdFormatted = `APP-2026-000${application.id}`;

  return (
    <div className="application-details-modern-container">
      <Link to="/applications" className="details-back-link">
        <ArrowLeft size={15} />
        <span>Back to Applications</span>
      </Link>

      {/* Header Banner */}
      <div className="details-header-banner" style={{ flexWrap: 'wrap', gap: '1rem' }}>
        <div className="details-header-title-row">
          <div className="details-title-group" style={{ flexWrap: 'wrap' }}>
            <h1 className="details-page-heading">{application.institutionName || application.institution}</h1>
            <span className="modern-badge" style={{ background: statusMeta.bg, color: statusMeta.color }}>
              {statusMeta.label}
            </span>
          </div>
          <p className="details-id-subtext">
            <strong>{appIdFormatted}</strong> · Code: {application.institutionCode || '—'} · {application.applicationType}
          </p>
        </div>

        <div className="details-header-actions">
          {canEditDocs && (
            <button
              type="button"
              className="modern-primary-action-btn"
              disabled={isSubmitting || !readyForAicte}
              onClick={handleSubmitForReview}
              title={
                readyForAicte
                  ? 'All documents verified — send to AICTE Officials'
                  : `Blocked until all ${REQUIRED_DOCUMENT_CATEGORIES.length} required documents pass AI verification`
              }
              style={{
                opacity: !readyForAicte ? 0.55 : 1,
                cursor: !readyForAicte ? 'not-allowed' : 'pointer',
              }}
            >
              <Send size={15} />
              <span>{isSubmitting ? 'Submitting…' : 'Send to AICTE Officials'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Pre-AICTE AI Gate Status Banner */}
      {crossReport && canEditDocs && (
        <div
          style={{
            padding: '0.9rem 1.15rem',
            borderRadius: '8px',
            border: `1px solid ${readyForAicte ? '#86efac' : '#fca5a5'}`,
            background: readyForAicte ? '#f0fdf4' : '#fef2f2',
            color: readyForAicte ? '#065f46' : '#991b1b',
            marginBottom: '1.25rem',
            display: 'flex',
            gap: '10px',
            alignItems: 'flex-start',
          }}
        >
          {readyForAicte ? (
            <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : (
            <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          )}
          <div style={{ flex: 1 }}>
            <strong style={{ display: 'block', fontSize: '0.88rem', marginBottom: '2px' }}>
              {readyForAicte
                ? 'Required Document Categories Complete — Ready for Human Review'
                : 'Submission Blocked — Add the Missing Required Documents'}
            </strong>
            <p style={{ margin: 0, fontSize: '0.82rem', lineHeight: 1.45 }}>{crossReport.final_summary}</p>
          </div>
        </div>
      )}

      {submitSuccess && (
        <div className="login-error-alert" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46', marginBottom: '1rem' }}>
          <span>{submitSuccess}</span>
        </div>
      )}
      {submitError && (
        <div className="login-error-alert" style={{ marginBottom: '1rem' }}>
          <span>{submitError}</span>
        </div>
      )}

      {/* Tabs */}
      <div className="modern-details-tabs-bar" style={{ flexWrap: 'wrap' }}>
        {[
          { key: 'documents', label: `Documents (${documents.length})` },
          { key: 'cross_doc', label: 'AI Pre-Screening Report' },
          { key: 'ai_review', label: 'Per-Document AI Summaries' },
          { key: 'comments', label: 'Official Notes & Decisions' },
          { key: 'history', label: `Workflow Timeline (${application.events?.length || 0})` },
          { key: 'overview', label: 'Overview' },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            className={`details-tab-btn ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab: Documents */}
      {activeTab === 'documents' && (
        <div className="modern-table-card">
          <div className="table-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 className="table-card-title">Uploaded Documents ({documents.length})</h2>
              <p className="table-card-subtitle">
                Every uploaded PDF is automatically read by AI for missing data, fraud indicators, and AICTE compliance
              </p>
            </div>
            {canEditDocs && (
              <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center' }}>
                <button
                  type="button"
                  className="modern-primary-action-btn"
                  style={{ padding: '0.45rem 0.9rem', fontSize: '0.85rem' }}
                  disabled={isUploadingDoc}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Plus size={16} />
                  <span>{isUploadingDoc ? 'Reading PDF…' : 'Upload PDF'}</span>
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf,application/pdf"
                  multiple
                  style={{ display: 'none' }}
                  onChange={handleFileUpload}
                />
              </div>
            )}
          </div>

          {/* Required Document Checklist */}
          {crossReport?.required_checklist && (
            <div style={{ padding: '1rem 1.5rem', borderBottom: '1px solid #e2e8f0', background: '#f8fafc' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', marginBottom: '0.5rem' }}>
                Mandatory AICTE Documents Checklist:
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))', gap: '0.5rem' }}>
                {crossReport.required_checklist.map((item) => {
                  const ok = item.status === 'present_verified';
                  const missing = item.status === 'missing';
                  const uploaded = item.status === 'uploaded';
                  return (
                    <div
                      key={item.key}
                      style={{
                        padding: '0.55rem 0.7rem',
                        borderRadius: '6px',
                        border: `1px solid ${ok ? '#86efac' : missing ? '#cbd5e1' : uploaded ? '#fcd34d' : '#fca5a5'}`,
                        background: ok ? '#f0fdf4' : missing ? '#ffffff' : uploaded ? '#fffbeb' : '#fef2f2',
                        fontSize: '0.76rem',
                      }}
                    >
                      <div style={{ fontWeight: 700, color: ok ? '#15803d' : missing ? '#475569' : uploaded ? '#92400e' : '#b91c1c' }}>
                        {ok ? '✓ ' : missing ? '○ ' : uploaded ? '• ' : '⚠ '}
                        {item.shortLabel}
                      </div>
                      <div style={{ color: '#64748b', marginTop: '2px' }}>{item.verdictLabel}</div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {docUploadError && (
            <div className="login-error-alert" style={{ margin: '1rem' }}>
              <span>{docUploadError}</span>
            </div>
          )}

          <div className="table-responsive-wrapper">
            <table className="modern-data-table">
              <thead>
                <tr>
                  <th style={{ width: '40px' }}>#</th>
                  <th>Document Name</th>
                  <th>Category</th>
                  <th>Upload Date</th>
                  <th>AI Verification Verdict</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2.5rem', color: '#64748b' }}>
                      No documents uploaded yet. Upload PDFs or attach from the Sample Document Kit below.
                    </td>
                  </tr>
                ) : (
                  documents.map((doc, idx) => {
                    const docName = doc.name || doc.original_filename || 'document.pdf';
                    const catMeta = getCategoryMeta(doc.category);
                    const verdict = doc.aiReport?.verdict || doc.aiVerdict;
                    const verdictLabel = doc.aiReport?.verdictLabel || doc.aiVerdictLabel || 'Pending';
                    const badgeStyle = getVerdictBadgeStyle(verdict);

                    return (
                      <tr key={doc.id || idx}>
                        <td className="text-muted">{idx + 1}</td>
                        <td style={{ fontWeight: 600, color: '#1e293b' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <FileText size={15} className="text-blue" />
                            <span>{docName}</span>
                          </div>
                        </td>
                        <td>{catMeta.shortLabel}</td>
                        <td>{formatDate(doc.uploaded_at || doc.uploadedOn)}</td>
                        <td>
                          <span
                            className="modern-badge"
                            style={{
                              background: badgeStyle.bg,
                              color: badgeStyle.color,
                              border: `1px solid ${badgeStyle.border}`,
                            }}
                          >
                            {verdictLabel}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.75rem' }}>
                            <Link
                              to={`/ai-review?applicationId=${application.id}&documentId=${doc.id}`}
                              className="run-review-pill-btn"
                            >
                              <Sparkles size={13} />
                              <span>View AI Report</span>
                            </Link>
                            {canEditDocs && (
                              <button
                                type="button"
                                onClick={() => handleDeleteDoc(doc.id)}
                                disabled={isUploadingDoc}
                                title="Remove document to replace with a fixed version"
                                style={{
                                  background: '#fef2f2',
                                  border: '1px solid #fecaca',
                                  color: '#dc2626',
                                  borderRadius: '6px',
                                  padding: '4px 7px',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {canEditDocs && (
            <div style={{ padding: '0 1.5rem 1.5rem' }}>
              <SampleDocumentKit
                context={application}
                onAttachFiles={uploadMultipleFiles}
                disabled={isUploadingDoc}
                defaultOpen={false}
              />
            </div>
          )}
        </div>
      )}

      {/* Tab: Cross-Document & Pre-Screening Report */}
      {activeTab === 'cross_doc' && (
        <div className="modern-table-card" style={{ padding: '1.5rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <div>
              <h2 className="table-card-title">AI Pre-Screening &amp; Cross-Document Consistency Report</h2>
              <p className="table-card-subtitle">
                Verifies completeness of all {REQUIRED_DOCUMENT_CATEGORIES.length} required PDFs, fraud/tampering indicators, and numeric consistency
              </p>
            </div>
            <button
              type="button"
              className="modern-primary-action-btn"
              disabled={isVerifying || documents.length === 0}
              onClick={handleRunVerification}
            >
              <RefreshCw size={14} />
              <span>{isVerifying ? 'Screening…' : 'Re-Run AI Screening'}</span>
            </button>
          </div>

          {verificationError && (
            <div className="login-error-alert" style={{ marginBottom: '1rem' }}>
              <span>{verificationError}</span>
            </div>
          )}

          {crossReport ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div
                style={{
                  padding: '1rem',
                  borderRadius: '8px',
                  background: crossReport.ready_for_aicte ? '#ecfdf5' : '#fef2f2',
                  border: `1px solid ${crossReport.ready_for_aicte ? '#a7f3d0' : '#fecaca'}`,
                  color: crossReport.ready_for_aicte ? '#065f46' : '#991b1b',
                }}
              >
                <strong>Final Condition Summary: </strong>
                {crossReport.final_summary}
              </div>

              {crossReport.fraud_alerts?.length > 0 && (
                <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
                  <h4 style={{ color: '#991b1b', marginBottom: '0.5rem', fontSize: '0.9rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <ShieldAlert size={16} />
                    Fraud / Tampering Alerts ({crossReport.fraud_alerts.length})
                  </h4>
                  {crossReport.fraud_alerts.map((fa, idx) => (
                    <div key={idx} style={{ fontSize: '0.84rem', color: '#7f1d1d', marginBottom: '4px' }}>
                      <strong>{fa.documentName}:</strong> {fa.issue}
                    </div>
                  ))}
                </div>
              )}

              {crossReport.missing_documents?.length > 0 && (
                <div style={{ padding: '1rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px' }}>
                  <h4 style={{ color: '#92400e', marginBottom: '0.4rem', fontSize: '0.9rem' }}>
                    Missing Mandatory Documents ({crossReport.missing_documents.length})
                  </h4>
                  <ul style={{ margin: '0 0 0 1.25rem', fontSize: '0.84rem', color: '#78350f' }}>
                    {crossReport.missing_documents.map((m) => <li key={m}>{m}</li>)}
                  </ul>
                </div>
              )}

              {crossReport.missing_fields?.length > 0 && (
                <div style={{ padding: '1rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px' }}>
                  <h4 style={{ color: '#92400e', marginBottom: '0.4rem', fontSize: '0.9rem' }}>
                    Missing Fields / Certificate Deficiencies ({crossReport.missing_fields.length})
                  </h4>
                  <ul style={{ margin: '0 0 0 1.25rem', fontSize: '0.84rem', color: '#78350f' }}>
                    {crossReport.missing_fields.map((mf, i) => <li key={i}>{mf}</li>)}
                  </ul>
                </div>
              )}

              {crossReport.discrepancies?.length > 0 && (
                <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
                  <h4 style={{ color: '#991b1b', marginBottom: '0.5rem', fontSize: '0.9rem' }}>
                    Cross-Document Discrepancies ({crossReport.discrepancies.length})
                  </h4>
                  {crossReport.discrepancies.map((item, i) => (
                    <div key={i} style={{ marginBottom: '0.45rem', fontSize: '0.84rem', color: '#7f1d1d' }}>
                      <strong>{item.field}:</strong> {item.issue}
                    </div>
                  ))}
                </div>
              )}

              {crossReport.ready_for_aicte && (
                <div style={{ padding: '1rem', background: '#f0fdf4', border: '1px solid #86efac', borderRadius: '8px', color: '#166534', fontSize: '0.875rem' }}>
                  ✓ Zero fraud alerts, zero missing documents, and zero cross-document conflicts detected.
                </div>
              )}
            </div>
          ) : (
            <p style={{ color: '#64748b' }}>Click "Re-Run AI Screening" to evaluate uploaded documents.</p>
          )}
        </div>
      )}

      {/* Tab: Per-Document AI Summaries */}
      {activeTab === 'ai_review' && (
        <div className="modern-table-card" style={{ padding: '1.5rem' }}>
          <h2 className="table-card-title" style={{ marginBottom: '1rem' }}>
            Individual Document AI Reports ({documents.length})
          </h2>
          {documents.length === 0 ? (
            <p style={{ color: '#64748b' }}>No documents uploaded yet.</p>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
              {documents.map((doc) => {
                const r = doc.aiReport;
                const badge = getVerdictBadgeStyle(r?.verdict);
                return (
                  <div key={doc.id} style={{ border: `1px solid ${badge.border}`, borderRadius: '8px', padding: '1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                      <div>
                        <strong style={{ fontSize: '0.92rem', color: '#0f172a' }}>{doc.name}</strong>
                        <span style={{ fontSize: '0.78rem', color: '#64748b', marginLeft: '8px' }}>
                          {r?.categoryLabel || ''}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className="modern-badge" style={{ background: badge.bg, color: badge.color }}>
                          {r?.verdictLabel || 'Pending'}
                        </span>
                        <Link to={`/ai-review?applicationId=${application.id}&documentId=${doc.id}`} className="action-link-arrow">
                          <span>Inspect Full Report</span>
                          <ArrowRight size={13} />
                        </Link>
                      </div>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.84rem', color: '#475569', lineHeight: 1.5 }}>
                      {r?.conditionSummary || 'Run AI review to generate report.'}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Tab: Official Notes & Decisions */}
      {activeTab === 'comments' && (
        <div className="modern-table-card" style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <h2 className="table-card-title">AICTE &amp; Processing Official Remarks</h2>

          {application.aicteForwardingNotes && (
            <div style={{ padding: '1rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px' }}>
              <strong style={{ fontSize: '0.85rem', color: '#1d4ed8' }}>
                AICTE Forwarding Instructions ({application.processingCell || 'Processing Cell'}):
              </strong>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: '#1e3a8a' }}>
                {application.aicteForwardingNotes}
              </p>
            </div>
          )}

          {application.processingNotes && (
            <div style={{ padding: '1rem', background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: '8px' }}>
              <strong style={{ fontSize: '0.85rem', color: '#4338ca' }}>
                Processing Official Verification Report ({application.processingRecommendation?.replace(/_/g, ' ') || 'Returned'}):
              </strong>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: '#312e81' }}>
                {application.processingNotes}
              </p>
            </div>
          )}

          {application.correction_notes && (
            <div style={{ padding: '1rem', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '8px' }}>
              <strong style={{ fontSize: '0.85rem', color: '#c2410c' }}>AICTE Correction Request:</strong>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: '#7c2d12' }}>
                {application.correction_notes}
              </p>
            </div>
          )}

          {application.rejection_reason && (
            <div style={{ padding: '1rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
              <strong style={{ fontSize: '0.85rem', color: '#b91c1c' }}>AICTE Rejection Reason:</strong>
              <p style={{ margin: '0.35rem 0 0', fontSize: '0.875rem', color: '#7f1d1d' }}>
                {application.rejection_reason}
              </p>
            </div>
          )}

          {!application.aicteForwardingNotes &&
            !application.processingNotes &&
            !application.correction_notes &&
            !application.rejection_reason && (
              <p style={{ color: '#64748b', margin: 0 }}>
                No official AICTE or Processing Official remarks recorded yet.
              </p>
            )}
        </div>
      )}

      {/* Tab: History */}
      {activeTab === 'history' && (
        <div className="modern-table-card" style={{ padding: '1.5rem' }}>
          <h2 className="table-card-title" style={{ marginBottom: '1rem' }}>Application Audit Timeline</h2>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {(application.events || []).map((ev, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '0.75rem',
                  border: '1px solid #e2e8f0',
                  borderRadius: '8px',
                  background: '#f8fafc',
                }}
              >
                <Clock3 size={16} style={{ color: '#2563eb', marginTop: 2, flexShrink: 0 }} />
                <div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 600, color: '#0f172a' }}>{ev.label}</div>
                  <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '2px' }}>
                    {ev.date ? new Date(ev.date).toLocaleString() : '—'}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab: Overview */}
      {activeTab === 'overview' && (
        <div className="modern-table-card" style={{ padding: '1.5rem' }}>
          <h2 className="table-card-title" style={{ marginBottom: '1rem' }}>Institution &amp; Application Information</h2>
          <div className="step-form-grid-2">
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Institution Name</p>
              <p style={{ fontWeight: 600, margin: 0 }}>{application.institution_name || application.institution || '—'}</p>
            </div>
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Institution Code</p>
              <p style={{ fontWeight: 600, margin: 0 }}>{application.institution_code || application.institutionCode || '—'}</p>
            </div>
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Application Type</p>
              <p style={{ fontWeight: 600, margin: 0 }}>{application.application_type || application.applicationType || '—'}</p>
            </div>
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Programme</p>
              <p style={{ fontWeight: 600, margin: 0 }}>{application.programme || 'Engineering and Technology'}</p>
            </div>
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Location</p>
              <p style={{ fontWeight: 600, margin: 0 }}>
                {[application.city, application.state].filter(Boolean).join(', ') || '—'}
              </p>
            </div>
            <div>
              <p className="text-muted" style={{ fontSize: '0.8rem', margin: '0 0 2px' }}>Contact Email</p>
              <p style={{ fontWeight: 600, margin: 0 }}>{application.contactEmail || 'contact@institution.edu'}</p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
