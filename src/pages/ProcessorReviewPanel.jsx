import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext.jsx';
import { getApplicationById } from '../api/applications.js';
import { returnToAICTE } from '../api/auth.js';
import { getStatusMeta } from '../utils/statusHelpers.js';
import AIReportSummaryCard from '../components/AIReportSummaryCard.jsx';

export default function ProcessorReviewPanel() {
  const { id } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [app, setApp] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recommendation, setRecommendation] = useState('recommend_approve');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState('');

  useEffect(() => {
    if (!user) {
      navigate('/login', { replace: true });
      return;
    }
    if (user.role !== 'processing_official') {
      navigate(user.role === 'aicte_official' ? '/aicte-dashboard' : '/', { replace: true });
      return;
    }
    load();
  }, [id]);

  async function load() {
    setLoading(true);
    setError('');
    try {
      setApp(await getApplicationById(id));
    } catch (e) {
      setError(e.message || 'Failed to load.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSendBack(e) {
    e.preventDefault();
    if (!notes.trim()) {
      setError('Please enter your verification findings before sending back to AICTE.');
      return;
    }
    setSubmitting(true);
    setError('');
    setSuccessMsg('');
    try {
      const updated = await returnToAICTE(id, { recommendation, notes: notes.trim() }, user.token);
      setApp(updated);
      setSuccessMsg('Verification report submitted and sent back to AICTE Officials for final Approve/Reject decision.');
    } catch (err) {
      setError(err.message || 'Failed to send back to AICTE.');
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) return <div style={{ textAlign: 'center', padding: '5rem', color: '#64748b' }}>Loading application…</div>;
  if (error && !app) return <div style={{ padding: '2rem', color: '#dc2626' }}>{error}</div>;

  const status = (app?.status || '').toLowerCase();
  const statusMeta = getStatusMeta(status);
  const canReturn = status === 'with_processing_official';

  return (
    <div style={{ minHeight: '100vh', background: '#f1f5f9' }}>
      <div style={{ background: '#0f2744', color: 'white', padding: '1rem 2rem', display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
        <Link to="/processor-dashboard" style={{ color: 'rgba(255,255,255,0.75)', textDecoration: 'none', fontSize: '0.875rem' }}>
          ← Processing Queue
        </Link>
        <span style={{ opacity: 0.4 }}>|</span>
        <h1 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 700 }}>
          Processing Verification — APP-2026-000{id}
        </h1>
        <span style={{ background: statusMeta.bg, color: statusMeta.color, padding: '0.25rem 0.7rem', borderRadius: 999, fontSize: '0.78rem', fontWeight: 700 }}>
          {statusMeta.label}
        </span>
      </div>

      <div style={{ maxWidth: 1000, margin: '0 auto', padding: '2rem', display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
        {successMsg && (
          <div style={{ background: '#d1fae5', border: '1px solid #6ee7b7', borderRadius: 8, padding: '1rem', color: '#065f46', fontWeight: 600 }}>
            ✓ {successMsg}
          </div>
        )}
        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fca5a5', borderRadius: 8, padding: '1rem', color: '#dc2626' }}>
            {error}
          </div>
        )}

        {/* AICTE Forwarding Context */}
        <div style={{ background: 'white', borderRadius: 10, padding: '1.5rem', boxShadow: '0 1px 6px rgba(0,0,0,0.07)', borderLeft: '4px solid #2563eb' }}>
          <h2 style={{ margin: '0 0 0.75rem', fontSize: '1rem', fontWeight: 700, color: '#1e3a5f' }}>
            Request Received from AICTE Official
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.75rem', fontSize: '0.88rem' }}>
            <div><strong>Institution:</strong> {app?.institutionName || app?.institution}</div>
            <div><strong>Institution Code:</strong> {app?.institutionCode}</div>
            <div><strong>Application Type:</strong> {app?.applicationType}</div>
            <div><strong>Assigned Cell:</strong> {app?.processingCell || 'General Processing Cell'}</div>
          </div>
          {app?.aicteForwardingNotes && (
            <div style={{ marginTop: '0.9rem', padding: '0.75rem', background: '#eff6ff', borderRadius: 6, fontSize: '0.86rem', color: '#1e3a8a' }}>
              <strong>AICTE Instructions:</strong> {app.aicteForwardingNotes}
            </div>
          )}
        </div>

        {/* Full AI Report & Documents */}
        <AIReportSummaryCard app={app} />

        {/* Processing Official Action Form */}
        <div style={{ background: 'white', borderRadius: 10, padding: '1.5rem', boxShadow: '0 1px 6px rgba(0,0,0,0.07)' }}>
          <h2 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 700, color: '#1e3a5f', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
            Submit Processing Verification Back to AICTE
          </h2>

          {!canReturn ? (
            <div style={{ fontSize: '0.88rem', color: '#475569' }}>
              <p style={{ margin: '0 0 0.5rem' }}>
                This application has already been sent back to AICTE (Current status: <strong>{statusMeta.label}</strong>).
              </p>
              {app?.processingNotes && (
                <div style={{ padding: '0.85rem', background: '#eef2ff', borderRadius: 6, color: '#312e81' }}>
                  <strong>Submitted Recommendation ({(app?.processingRecommendation || '').replace(/_/g, ' ')}):</strong>{' '}
                  {app.processingNotes}
                </div>
              )}
            </div>
          ) : (
            <form onSubmit={handleSendBack} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Verification Recommendation
                </label>
                <select
                  value={recommendation}
                  onChange={(e) => setRecommendation(e.target.value)}
                  style={{ width: '100%', padding: '0.65rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.9rem' }}
                >
                  <option value="recommend_approve">Recommend Approval (All norms &amp; physical records verified)</option>
                  <option value="recommend_reject">Recommend Rejection (Substantive non-compliance found)</option>
                  <option value="clarification_needed">Clarification Needed (Request institution corrections)</option>
                </select>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, color: '#334155', marginBottom: 6 }}>
                  Processing Official Verification Notes (required)
                </label>
                <textarea
                  rows={4}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Summarize your verification of the AI report, land/faculty/affiliation records, and justification for your recommendation..."
                  style={{ width: '100%', padding: '0.65rem', border: '1px solid #cbd5e1', borderRadius: 6, fontSize: '0.9rem' }}
                />
              </div>

              <div>
                <button
                  type="submit"
                  disabled={submitting}
                  style={{
                    padding: '0.75rem 1.75rem',
                    background: '#4338ca',
                    color: 'white',
                    border: 'none',
                    borderRadius: 7,
                    fontWeight: 700,
                    fontSize: '0.92rem',
                    cursor: submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? 'Sending Back to AICTE…' : 'Send Back to AICTE for Final Decision →'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
