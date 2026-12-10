import { Link } from 'react-router-dom';
import { CheckCircle2, FileText, ShieldAlert, AlertTriangle } from 'lucide-react';
import { getVerdictBadgeStyle } from '../utils/statusHelpers.js';

export default function AIReportSummaryCard({ app }) {
  const docs = app?.documents || [];
  const crossReport = app?.crossDocReport;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Executive AI Pre-Screening Summary */}
      <div style={{ background: 'white', borderRadius: 10, padding: '1.5rem', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}>
        <h2 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 700, color: '#1e3a5f', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
          Generated AI Verification Report
        </h2>

        {crossReport ? (
          <div
            style={{
              padding: '0.9rem 1.1rem',
              borderRadius: 8,
              background: crossReport.ready_for_aicte ? '#ecfdf5' : '#fef2f2',
              border: `1px solid ${crossReport.ready_for_aicte ? '#a7f3d0' : '#fecaca'}`,
              color: crossReport.ready_for_aicte ? '#065f46' : '#991b1b',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              marginBottom: '1rem',
            }}
          >
            {crossReport.ready_for_aicte ? (
              <CheckCircle2 size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            ) : (
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: 2 }} />
            )}
            <div>
              <strong style={{ display: 'block', fontSize: '0.88rem', marginBottom: 2 }}>
                {crossReport.ready_for_aicte ? 'AI Screening Verdict: Verified & Consistent' : 'AI Screening Verdict: Issues / Flags Present'}
              </strong>
              <p style={{ margin: 0, fontSize: '0.83rem', lineHeight: 1.45 }}>{crossReport.final_summary}</p>
            </div>
          </div>
        ) : (
          <p style={{ color: '#64748b', fontSize: '0.85rem', marginBottom: '1rem' }}>
            Cross-document AI summary not yet generated.
          </p>
        )}

        {crossReport?.discrepancies?.length > 0 && (
          <div style={{ padding: '0.75rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: 6, marginBottom: '1rem', fontSize: '0.82rem', color: '#92400e' }}>
            <strong style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} /> Cross-Document Discrepancies:
            </strong>
            <ul style={{ margin: '0.35rem 0 0 1.2rem' }}>
              {crossReport.discrepancies.map((d, idx) => (
                <li key={idx}><strong>{d.field}:</strong> {d.issue}</li>
              ))}
            </ul>
          </div>
        )}

        {/* Documents Table with Per-Document AI Summaries */}
        <h3 style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', fontWeight: 700, color: '#334155' }}>
          Submitted PDFs &amp; Individual AI Findings ({docs.length})
        </h3>
        {docs.length === 0 ? (
          <p style={{ color: '#94a3b8', fontStyle: 'italic', margin: 0 }}>No documents uploaded.</p>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            {docs.map((doc) => {
              const r = doc.aiReport;
              const badge = getVerdictBadgeStyle(r?.verdict);
              return (
                <div
                  key={doc.id}
                  style={{
                    border: `1px solid ${badge.border}`,
                    borderRadius: 8,
                    padding: '0.8rem 1rem',
                    background: '#f8fafc',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <FileText size={15} style={{ color: '#2563eb' }} />
                      <strong style={{ fontSize: '0.85rem', color: '#0f172a' }}>{doc.original_filename || doc.name}</strong>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>({r?.categoryLabel || 'Document'})</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span style={{ background: badge.bg, color: badge.color, padding: '2px 8px', borderRadius: 999, fontSize: '0.72rem', fontWeight: 700 }}>
                        {r?.verdictLabel || doc.status}
                      </span>
                      <Link
                        to={`/ai-review?applicationId=${app?.id}&documentId=${doc.id}`}
                        style={{ color: '#1d4ed8', fontSize: '0.78rem', textDecoration: 'none', fontWeight: 600 }}
                      >
                        Inspect AI Report →
                      </Link>
                    </div>
                  </div>
                  <p style={{ margin: 0, fontSize: '0.8rem', color: '#475569', lineHeight: 1.4 }}>
                    {r?.conditionSummary || 'No AI summary recorded.'}
                  </p>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
