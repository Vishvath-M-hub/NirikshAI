import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileText,
  Play,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { getApplications } from '../api/applications.js';
import { runReview } from '../api/review.js';
import { getVerdictBadgeStyle } from '../utils/statusHelpers.js';

export default function AIReview() {
  const { id: routeAppId } = useParams();
  const [searchParams] = useSearchParams();
  const queryAppId = searchParams.get('applicationId') || routeAppId || '';
  const queryDocId = searchParams.get('documentId') || searchParams.get('docId') || '';

  const [applications, setApplications] = useState([]);
  const [selectedAppId, setSelectedAppId] = useState(queryAppId);
  const [selectedDocId, setSelectedDocId] = useState(queryDocId);
  const [activeTab, setActiveTab] = useState('findings'); // 'findings' | 'regulations' | 'summary'
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState({});

  const [isLoadingApps, setIsLoadingApps] = useState(true);
  const [runState, setRunState] = useState('idle'); // 'idle' | 'loading' | 'success' | 'error'
  const [result, setResult] = useState(null);
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    let active = true;
    getApplications()
      .then((data) => {
        if (!active) return;
        const list = data || [];
        setApplications(list);

        const targetApp =
          (queryAppId && list.find((a) => String(a.id) === String(queryAppId))) || list[0];
        if (targetApp) {
          const nextAppId = String(targetApp.id);
          setSelectedAppId(nextAppId);
          const targetDoc =
            (queryDocId && targetApp.documents?.find((d) => String(d.id) === String(queryDocId))) ||
            targetApp.documents?.[0];
          if (targetDoc) {
            const nextDocId = String(targetDoc.id);
            setSelectedDocId(nextDocId);
            // If the document already has a computed report, show it right away, or run fresh
            if (targetDoc.aiReport) {
              setResult(targetDoc.aiReport);
              setRunState('success');
            }
          }
        }
      })
      .finally(() => {
        if (active) setIsLoadingApps(false);
      });
    return () => {
      active = false;
    };
  }, [queryAppId, queryDocId]);

  const currentApp = applications.find((a) => String(a.id) === String(selectedAppId));
  const currentDoc = currentApp?.documents?.find((d) => String(d.id) === String(selectedDocId));
  const docName = result?.documentName || currentDoc?.name || currentDoc?.original_filename || 'Select a document';

  async function handleExecuteReview(appIdOverride, docIdOverride) {
    const appId = appIdOverride ?? selectedAppId;
    const docId = docIdOverride ?? selectedDocId;
    if (!appId || !docId) return;

    setRunState('loading');
    setErrorMessage('');
    try {
      const res = await runReview(appId, docId, { documentName: currentDoc?.name });
      setResult(res);
      setRunState('success');
      setExpandedEvidenceIds({});
    } catch (err) {
      setErrorMessage(err.message || 'Review failed.');
      setRunState('error');
    }
  }

  function handleSelectApp(newAppId) {
    setSelectedAppId(newAppId);
    const app = applications.find((a) => String(a.id) === String(newAppId));
    const firstDoc = app?.documents?.[0];
    if (firstDoc) {
      setSelectedDocId(String(firstDoc.id));
      if (firstDoc.aiReport) {
        setResult(firstDoc.aiReport);
        setRunState('success');
      } else {
        setResult(null);
        setRunState('idle');
      }
    } else {
      setSelectedDocId('');
      setResult(null);
      setRunState('idle');
    }
  }

  function handleSelectDoc(newDocId) {
    setSelectedDocId(newDocId);
    const doc = currentApp?.documents?.find((d) => String(d.id) === String(newDocId));
    if (doc?.aiReport) {
      setResult(doc.aiReport);
      setRunState('success');
    } else {
      setResult(null);
      setRunState('idle');
    }
  }

  function toggleEvidence(id) {
    setExpandedEvidenceIds((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  const findings = result?.findings || [];
  const references = result?.references || [];
  const extractedFields = result?.extractedFields || [];

  const compliantCount =
    result?.summary?.compliant ??
    findings.filter((f) => f.category === 'compliant' || (f.status || '').toLowerCase().includes('match')).length;
  const attentionCount =
    result?.summary?.needsAttention ??
    findings.filter((f) => f.severity === 'warning' || (f.status || '').toLowerCase().includes('needs')).length;
  const criticalCount =
    (result?.summary?.fraudRisk ?? 0) + (result?.summary?.missingData ?? 0) - attentionCount > 0
      ? (result?.summary?.fraudRisk ?? 0) + (result?.summary?.missingData ?? 0) - attentionCount
      : findings.filter(
          (f) =>
            f.severity === 'fraud' ||
            f.severity === 'critical' ||
            (f.status || '').toLowerCase().includes('insufficient'),
        ).length;

  const verdictStyle = getVerdictBadgeStyle(result?.verdict);

  return (
    <div className="ai-review-split-workspace">
      <Link
        to={selectedAppId ? `/applications/${selectedAppId}` : '/applications'}
        className="details-back-link"
        style={{ marginBottom: '0.75rem' }}
      >
        <ArrowLeft size={15} />
        <span>Back to Application</span>
      </Link>

      {/* Title & Document Status Header */}
      <div className="review-hero-header">
        <div className="review-hero-title-group" style={{ flexWrap: 'wrap' }}>
          <h1 className="review-hero-title">
            AI PDF Report: <span style={{ fontWeight: 700 }}>{docName}</span>
          </h1>
          {result?.verdictLabel && (
            <span
              className="modern-badge"
              style={{
                background: verdictStyle.bg,
                color: verdictStyle.color,
                border: `1px solid ${verdictStyle.border}`,
                fontSize: '0.78rem',
              }}
            >
              {result.verdictLabel}
            </span>
          )}
        </div>
        <p className="review-hero-desc">
          Content-level PDF extraction, fraud &amp; tampering screening, and AICTE Approval Process Handbook verification
        </p>
      </div>

      {/* Selector Bar */}
      <div className="review-controls-bar" style={{ marginBottom: '1rem' }}>
        <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <select
            className="modern-select"
            value={selectedAppId}
            disabled={isLoadingApps}
            onChange={(e) => handleSelectApp(e.target.value)}
          >
            {applications.map((app) => (
              <option key={app.id} value={app.id}>
                App #{app.id} — {app.institution || app.institution_name}
              </option>
            ))}
          </select>

          <select
            className="modern-select"
            value={selectedDocId}
            disabled={!currentApp?.documents?.length}
            onChange={(e) => handleSelectDoc(e.target.value)}
          >
            {currentApp?.documents?.length ? (
              currentApp.documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  Doc #{doc.id}: {doc.name || doc.original_filename}
                </option>
              ))
            ) : (
              <option value="">No documents uploaded in this application</option>
            )}
          </select>

          <button
            type="button"
            className="modern-primary-action-btn"
            disabled={runState === 'loading' || !selectedDocId}
            onClick={() => handleExecuteReview()}
          >
            <Play size={15} />
            <span>{runState === 'loading' ? 'Reading PDF & Analyzing…' : 'Run / Re-Run AI Review'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="login-error-alert" style={{ marginBottom: '1.25rem' }}>
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Overall Condition Summary Banner */}
      {result?.conditionSummary && (
        <div
          style={{
            padding: '1rem 1.25rem',
            borderRadius: '8px',
            border: `1px solid ${verdictStyle.border}`,
            background: verdictStyle.bg,
            color: verdictStyle.color,
            marginBottom: '1.25rem',
            display: 'flex',
            gap: '10px',
            alignItems: 'flex-start',
          }}
        >
          {result.verdict === 'verified' ? (
            <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : result.verdict === 'fraud_risk' || result.verdict === 'unreadable' ? (
            <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          ) : (
            <AlertTriangle size={20} style={{ flexShrink: 0, marginTop: 2 }} />
          )}
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '3px' }}>
              <strong style={{ fontSize: '0.9rem' }}>
                Final AI Condition Summary ({result.categoryLabel || 'Document'})
              </strong>
              {result.extractionConfidence !== undefined && result.extractionConfidence !== null && (
                <span
                  style={{
                    fontSize: '0.72rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: '999px',
                    background: 'rgba(255,255,255,0.7)',
                    border: '1px solid currentColor',
                  }}
                >
                  Extraction Confidence: {result.extractionConfidence}%
                </span>
              )}
            </div>
            <p style={{ margin: 0, fontSize: '0.85rem', lineHeight: 1.5 }}>{result.conditionSummary}</p>
            {result.decisionTrace?.length > 0 && (
              <div style={{ marginTop: '0.65rem', paddingTop: '0.6rem', borderTop: '1px solid rgba(0,0,0,0.08)' }}>
                <strong style={{ fontSize: '0.76rem', display: 'block', marginBottom: '4px' }}>
                  How AI Decided This (Explainability &amp; Safety Trace):
                </strong>
                <ul style={{ margin: 0, paddingLeft: '1.1rem', fontSize: '0.76rem', lineHeight: 1.45 }}>
                  {result.decisionTrace.map((t, idx) => (
                    <li key={idx}>
                      <strong>{t.step}:</strong> {t.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Metric Summary Pills */}
      <div className="findings-metric-pills-row">
        <div className="finding-pill pill-compliant">
          <div className="pill-circle text-green"><Check size={16} /></div>
          <div>
            <span className="pill-number">{compliantCount}</span>
            <span className="pill-text">Compliant Checks</span>
          </div>
        </div>

        <div className="finding-pill pill-attention">
          <div className="pill-circle text-amber">!</div>
          <div>
            <span className="pill-number">{attentionCount}</span>
            <span className="pill-text">Needs Attention / Missing</span>
          </div>
        </div>

        <div className="finding-pill pill-noncompliant">
          <div className="pill-circle text-red"><X size={16} /></div>
          <div>
            <span className="pill-number">{Math.max(0, criticalCount)}</span>
            <span className="pill-text">Fraud / Critical Faults</span>
          </div>
        </div>
      </div>

      {/* Tabs */}
      <div className="modern-details-tabs-bar" style={{ marginBottom: '1.25rem' }}>
        <button
          type="button"
          className={`details-tab-btn ${activeTab === 'findings' ? 'active' : ''}`}
          onClick={() => setActiveTab('findings')}
        >
          Findings [{findings.length}]
        </button>
        <button
          type="button"
          className={`details-tab-btn ${activeTab === 'regulations' ? 'active' : ''}`}
          onClick={() => setActiveTab('regulations')}
        >
          Handbook Regulations [{references.length}]
        </button>
        <button
          type="button"
          className={`details-tab-btn ${activeTab === 'summary' ? 'active' : ''}`}
          onClick={() => setActiveTab('summary')}
        >
          Extracted PDF Fields &amp; Summary [{extractedFields.length}]
        </button>
      </div>

      {/* Tab Content */}
      {!result ? (
        <div className="review-col-card" style={{ padding: '2.5rem', textAlign: 'center', color: '#64748b' }}>
          <Sparkles size={28} style={{ marginBottom: '0.5rem', color: '#2563eb' }} />
          <p style={{ margin: 0 }}>
            Select an application and PDF document above, then click <strong>Run / Re-Run AI Review</strong> to inspect its report.
          </p>
        </div>
      ) : activeTab === 'findings' ? (
        <div className="review-col-card" style={{ width: '100%' }}>
          <div className="review-col-header">
            <h3 className="review-col-title">AI Analysis Findings &amp; Fraud Screening</h3>
            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
              Reviewed {result.reviewedAt ? new Date(result.reviewedAt).toLocaleString() : 'Just now'}
            </span>
          </div>

          <div className="analysis-results-list">
            {findings.length === 0 ? (
              <p style={{ color: '#64748b', margin: 0 }}>No findings recorded for this document.</p>
            ) : (
              findings.map((finding) => {
                const isFraud = finding.severity === 'fraud' || finding.category === 'fraud';
                const isCritical = finding.severity === 'critical';
                const isWarn = finding.severity === 'warning' || finding.status === 'Needs review';
                const isExpanded = !!expandedEvidenceIds[finding.id];
                const hbRef = finding.handbookReferences?.[0];

                return (
                  <div
                    key={finding.id}
                    className={`analysis-finding-card ${isWarn ? 'border-amber-soft' : ''}`}
                    style={
                      isFraud || isCritical
                        ? { borderColor: '#fca5a5', background: '#fef2f2' }
                        : undefined
                    }
                  >
                    <div className="finding-card-head">
                      {isFraud || isCritical ? (
                        <ShieldAlert size={18} style={{ color: '#dc2626', flexShrink: 0, marginTop: 2 }} />
                      ) : isWarn ? (
                        <div className="attention-indicator" style={{ flexShrink: 0 }}>!</div>
                      ) : (
                        <CheckCircle2 size={18} className="text-emerald-green" style={{ flexShrink: 0, marginTop: 2 }} />
                      )}
                      <div style={{ flex: 1 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                          <h4 className="finding-title">{finding.title || finding.status}</h4>
                          <span
                            style={{
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '999px',
                              background: isFraud || isCritical ? '#fee2e2' : isWarn ? '#fef3c7' : '#dcfce7',
                              color: isFraud || isCritical ? '#991b1b' : isWarn ? '#92400e' : '#15803d',
                            }}
                          >
                            {isFraud ? 'Fraud / Tampering Risk' : isCritical ? 'Critical Fault' : isWarn ? 'Missing / Needs Fix' : 'Verified'}
                          </span>
                        </div>
                        <p className="finding-summary-text">{finding.description || finding.explanation}</p>
                        {finding.explanation && finding.description && finding.explanation !== finding.description && (
                          <p style={{ fontSize: '0.78rem', color: '#64748b', marginTop: '4px' }}>
                            {finding.explanation}
                          </p>
                        )}
                        {hbRef && (
                          <div className="finding-handbook-citation">
                            <BookOpen size={13} />
                            <span>
                              Handbook Ref: {hbRef.chunkId} {hbRef.sourcePage ? `· Page ${hbRef.sourcePage}` : ''}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {finding.evidence && (
                      <>
                        <button
                          type="button"
                          className="show-evidence-btn"
                          onClick={() => toggleEvidence(finding.id)}
                        >
                          <span>{isExpanded ? 'Hide PDF evidence' : 'Show PDF evidence'}</span>
                          {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                        </button>
                        {isExpanded && (
                          <div
                            style={{
                              marginTop: '0.6rem',
                              padding: '0.65rem 0.85rem',
                              background: '#f8fafc',
                              border: '1px solid #e2e8f0',
                              borderRadius: '6px',
                              fontSize: '0.78rem',
                              color: '#334155',
                              fontFamily: 'monospace',
                            }}
                          >
                            <strong>Extracted Quote (Page {finding.page || 1}):</strong> {finding.evidence}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      ) : activeTab === 'regulations' ? (
        <div className="review-col-card" style={{ width: '100%' }}>
          <div className="review-col-header">
            <h3 className="review-col-title">Retrieved AICTE Approval Process Handbook Clauses</h3>
          </div>
          <div className="analysis-results-list">
            {references.length === 0 ? (
              <p style={{ color: '#64748b', margin: 0 }}>No handbook references retrieved.</p>
            ) : (
              references.map((ref) => (
                <div key={ref.id} className="analysis-finding-card">
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                    <strong style={{ fontSize: '0.9rem', color: '#0f172a' }}>{ref.title}</strong>
                    <span style={{ fontSize: '0.75rem', color: '#2563eb', fontWeight: 600 }}>
                      Page {ref.page || '—'} {ref.relevance ? `· Relevance ${ref.relevance}` : ''}
                    </span>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.83rem', color: '#475569', lineHeight: 1.5 }}>
                    {ref.excerpt}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      ) : (
        <div className="review-col-card" style={{ width: '100%', padding: '1.25rem' }}>
          <h3 className="review-col-title" style={{ marginBottom: '1rem' }}>
            Extracted Key Fields from PDF ({extractedFields.length})
          </h3>
          {extractedFields.length === 0 ? (
            <p style={{ color: '#64748b', fontSize: '0.875rem' }}>
              No structured fields could be extracted from this PDF.
            </p>
          ) : (
            <div className="table-responsive-wrapper">
              <table className="modern-data-table">
                <thead>
                  <tr>
                    <th>Field</th>
                    <th>Extracted Value</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {extractedFields.map((field, idx) => (
                    <tr key={`${field.name}-${idx}`}>
                      <td style={{ fontWeight: 600, color: '#0f172a' }}>{field.name}</td>
                      <td>{field.value}</td>
                      <td className="text-muted">{field.page ? `Page ${field.page}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(result.fraudIndicators?.length > 0 || result.missingData?.length > 0) && (
            <div style={{ marginTop: '1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: '1rem' }}>
              {result.fraudIndicators?.length > 0 && (
                <div style={{ padding: '0.9rem', background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '8px' }}>
                  <strong style={{ color: '#991b1b', fontSize: '0.85rem' }}>Fraud / Tampering Alerts</strong>
                  <ul style={{ margin: '0.4rem 0 0 1.2rem', fontSize: '0.8rem', color: '#7f1d1d' }}>
                    {result.fraudIndicators.map((f, i) => <li key={i}>{f}</li>)}
                  </ul>
                </div>
              )}
              {result.missingData?.length > 0 && (
                <div style={{ padding: '0.9rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px' }}>
                  <strong style={{ color: '#92400e', fontSize: '0.85rem' }}>Missing Data / Deficiencies</strong>
                  <ul style={{ margin: '0.4rem 0 0 1.2rem', fontSize: '0.8rem', color: '#78350f' }}>
                    {result.missingData.map((m, i) => <li key={i}>{m}</li>)}
                  </ul>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
