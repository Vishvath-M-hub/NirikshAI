/**
 * Shared status labels and badge styles across Institution, AICTE Official, and Processing Official views.
 */

export const STATUS_META = {
  draft: {
    label: 'Draft',
    bg: '#f1f5f9',
    color: '#475569',
  },
  issues_found: {
    label: 'AI Faults / Missing Data',
    bg: '#fee2e2',
    color: '#b91c1c',
  },
  ready_for_submission: {
    label: 'AI Verified — Ready for AICTE',
    bg: '#d1fae5',
    color: '#065f46',
  },
  submitted: {
    label: 'Submitted to AICTE',
    bg: '#dbeafe',
    color: '#1d4ed8',
  },
  under_review: {
    label: 'Under AICTE Review',
    bg: '#ede9fe',
    color: '#6d28d9',
  },
  with_processing_official: {
    label: 'With Processing Official',
    bg: '#fef3c7',
    color: '#b45309',
  },
  returned_to_aicte: {
    label: 'Returned to AICTE (Decision Pending)',
    bg: '#e0e7ff',
    color: '#4338ca',
  },
  corrections_requested: {
    label: 'Corrections Requested',
    bg: '#ffedd5',
    color: '#c2410c',
  },
  approved: {
    label: 'Approved',
    bg: '#dcfce7',
    color: '#15803d',
  },
  rejected: {
    label: 'Rejected',
    bg: '#fee2e2',
    color: '#991b1b',
  },
};

export function getStatusMeta(status) {
  const key = String(status || 'draft').toLowerCase().replace(/\s+/g, '_');
  return (
    STATUS_META[key] || {
      label: String(status || 'Draft').replace(/_/g, ' '),
      bg: '#f1f5f9',
      color: '#475569',
    }
  );
}

export function getVerdictBadgeStyle(verdict) {
  if (verdict === 'verified') {
    return { bg: '#dcfce7', color: '#15803d', border: '#86efac' };
  }
  if (verdict === 'fraud_risk' || verdict === 'unreadable') {
    return { bg: '#fee2e2', color: '#b91c1c', border: '#fca5a5' };
  }
  if (verdict === 'needs_attention') {
    return { bg: '#fef3c7', color: '#b45309', border: '#fcd34d' };
  }
  return { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
}
