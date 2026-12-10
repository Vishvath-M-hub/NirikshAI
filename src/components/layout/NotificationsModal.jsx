import { useState, useEffect } from 'react';
import { AlertTriangle, Bell, CheckCircle2, Clock3, FileText, Info, Send, X } from 'lucide-react';
import { getApplications } from '../../api/applications.js';
import { useAuth } from '../../context/AuthContext.jsx';

export default function NotificationsModal({ isOpen, onClose }) {
  const { user } = useAuth();
  const [notifications, setNotifications] = useState([]);

  useEffect(() => {
    if (!isOpen) return;

    getApplications()
      .then((apps) => {
        const events = [];
        const isOfficial = user?.role === 'aicte_official';
        const isProcessor = user?.role === 'processing_official';

        apps.forEach((app) => {
          const appId = `APP-2026-000${app.id}`;
          const inst = app.institution_name || app.institution || 'Institution';
          const status = (app.status || '').toLowerCase();

          if (status === 'issues_found') {
            events.push({
              id: `${app.id}-issues`,
              title: 'AI Pre-Screening Found Faults',
              message: `${appId} (${inst}): AI detected missing documents or fraud/data issues. Must resolve before AICTE submission.`,
              time: 'Action needed',
              icon: AlertTriangle,
              color: '#dc2626',
            });
          } else if (status === 'ready_for_submission') {
            events.push({
              id: `${app.id}-ready`,
              title: 'AI Verification Passed',
              message: `${appId} (${inst}) passed all AI checks and is ready to submit to AICTE Officials.`,
              time: 'Ready',
              icon: CheckCircle2,
              color: '#059669',
            });
          } else if (status === 'submitted') {
            events.push({
              id: `${app.id}-sub`,
              title: isOfficial ? 'New AI-Verified Application Received' : 'Application Submitted to AICTE',
              message: isOfficial
                ? `${inst} submitted ${appId}. Review its AI report and forward to a Processing Official.`
                : `${appId} has been submitted to AICTE Officials with its AI report.`,
              time: 'Recent',
              icon: FileText,
              color: '#2563eb',
            });
          } else if (status === 'with_processing_official') {
            events.push({
              id: `${app.id}-proc`,
              title: isProcessor ? 'Assigned for Processing Verification' : 'With Processing Official',
              message: `${appId} (${inst}) is assigned to ${app.processingCell || 'Processing Cell'} for field/record verification.`,
              time: 'In processing',
              icon: Clock3,
              color: '#d97706',
            });
          } else if (status === 'returned_to_aicte') {
            events.push({
              id: `${app.id}-ret`,
              title: 'Returned by Processing Official to AICTE',
              message: `${appId} (${inst}) returned from ${app.processingCell || 'Processing Official'} for final AICTE Approve/Reject decision.`,
              time: 'Decision pending',
              icon: Send,
              color: '#4338ca',
            });
          } else if (status === 'approved') {
            events.push({
              id: `${app.id}-appr`,
              title: 'Application Approved',
              message: `${appId} (${inst}) has been approved by AICTE Officials.`,
              time: 'Completed',
              icon: CheckCircle2,
              color: '#10b981',
            });
          } else if (status === 'rejected' || status === 'corrections_requested') {
            events.push({
              id: `${app.id}-rej`,
              title: status === 'rejected' ? 'Application Rejected' : 'Corrections Requested',
              message: `${appId} (${inst}): ${app.rejection_reason || app.correction_notes || 'See Application Details for notes.'}`,
              time: 'Action required',
              icon: Info,
              color: '#ef4444',
            });
          }
        });

        if (events.length === 0) {
          events.push({
            id: 'demo-welcome',
            title: 'Workspace Active',
            message: 'All AI screening, processing official routing, and AICTE decision notifications appear here.',
            time: 'Just now',
            icon: Bell,
            color: '#64748b',
          });
        }
        setNotifications(events);
      })
      .catch(() => {});
  }, [isOpen, user]);

  if (!isOpen) return null;

  return (
    <div className="notification-modal-overlay" onClick={onClose}>
      <div className="notification-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="notification-modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Bell size={18} className="text-blue" />
            <h3 style={{ fontSize: '1rem', fontWeight: 700, margin: 0 }}>Application Events</h3>
          </div>
          <button type="button" className="notif-close-btn" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="notification-events-list">
          {notifications.map((n) => {
            const Icon = n.icon;
            return (
              <div key={n.id} className="notification-event-item">
                <div className="notif-icon-circle" style={{ color: n.color, backgroundColor: `${n.color}15` }}>
                  <Icon size={16} />
                </div>
                <div style={{ flex: 1 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
                    <h4 style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1e293b', margin: 0 }}>{n.title}</h4>
                    <span style={{ fontSize: '0.7rem', color: '#94a3b8' }}>{n.time}</span>
                  </div>
                  <p style={{ fontSize: '0.8rem', color: '#475569', margin: '4px 0 0', lineHeight: 1.4 }}>{n.message}</p>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
