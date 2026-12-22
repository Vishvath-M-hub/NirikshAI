import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  FileText,
  Send,
  ShieldAlert,
  Sparkles,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import {
  createApplication,
  getApplicationById,
  runCrossDocumentVerification,
  uploadDocument,
} from '../api/applications.js';
import { submitApplication } from '../api/auth.js';
import { useAuth } from '../context/AuthContext.jsx';
import SampleDocumentKit from '../components/SampleDocumentKit.jsx';
import { classifyDocumentCategory, REQUIRED_DOCUMENT_CATEGORIES } from '../utils/aicteChecklist.js';
import { getVerdictBadgeStyle } from '../utils/statusHelpers.js';

const statesList = [
  'Tamil Nadu', 'Karnataka', 'Maharashtra', 'Delhi', 'Uttar Pradesh', 'Gujarat',
  'Andhra Pradesh', 'Telangana', 'Kerala', 'West Bengal', 'Rajasthan', 'Madhya Pradesh',
];

const institutionTypes = [
  'Private-Self Financing',
  'Government',
  'Government Aided',
  'Deemed University',
];

const programmes = [
  'Engineering and Technology',
  'Management',
  'Pharmacy',
  'Architecture and Planning',
  'Computer Applications (MCA)',
];

const INSTITUTION_PRESETS = [
  {
    id: 'kaveri',
    label: 'Kaveri Institute of Engineering & Technology (1-458291021) — Clean',
    institutionCode: '1-458291021',
    institutionName: 'Kaveri Institute of Engineering & Technology',
    institutionType: 'Private-Self Financing',
    state: 'Tamil Nadu',
    district: 'Coimbatore',
    address: 'Avinashi Road, Coimbatore - 641014',
    applicationType: 'Extension of Approval',
    programme: 'Engineering and Technology',
  },
  {
    id: 'nalanda',
    label: 'Nalanda School of Management & Analytics (1-661209331) — Clean',
    institutionCode: '1-661209331',
    institutionName: 'Nalanda School of Management & Analytics',
    institutionType: 'Private-Self Financing',
    state: 'Karnataka',
    district: 'Bengaluru',
    address: 'Outer Ring Road, Bengaluru - 560103',
    applicationType: 'New Institution',
    programme: 'Management',
  },
  {
    id: 'vindhya',
    label: 'Vindhya College of Pharmacy & Research (1-772910442) — Faulty Sample',
    institutionCode: '1-772910442',
    institutionName: 'Vindhya College of Pharmacy & Research',
    institutionType: 'Private-Self Financing',
    state: 'Madhya Pradesh',
    district: 'Indore',
    address: 'AB Road, Indore - 452001',
    applicationType: 'Increase in Intake',
    programme: 'Pharmacy',
  },
  {
    id: 'godavari',
    label: 'Godavari Institute of Architecture & Design (1-994102857) — Faulty Sample',
    institutionCode: '1-994102857',
    institutionName: 'Godavari Institute of Architecture & Design',
    institutionType: 'Private-Self Financing',
    state: 'Andhra Pradesh',
    district: 'Vijayawada',
    address: 'Benz Circle, Vijayawada - 520010',
    applicationType: 'Increase in Intake',
    programme: 'Architecture and Planning',
  },
];

export default function NewApplication() {
  const { user } = useAuth();
  const [activeStep, setActiveStep] = useState(1);
  const [selectedPreset, setSelectedPreset] = useState('kaveri');

  // Form State (defaults to Kaveri so app-01-kaveri-engineering PDFs pass immediately)
  const [institutionCode, setInstitutionCode] = useState('1-458291021');
  const [institutionName, setInstitutionName] = useState('Kaveri Institute of Engineering & Technology');
  const [institutionType, setInstitutionType] = useState('Private-Self Financing');
  const [state, setState] = useState('Tamil Nadu');
  const [district, setDistrict] = useState('Coimbatore');
  const [address, setAddress] = useState('Avinashi Road, Coimbatore - 641014');

  const [applicationType, setApplicationType] = useState('Extension of Approval');
  const [programme, setProgramme] = useState('Engineering and Technology');

  function applyPreset(presetId) {
    setSelectedPreset(presetId);
    const p = INSTITUTION_PRESETS.find((item) => item.id === presetId);
    if (!p) return;
    setInstitutionCode(p.institutionCode);
    setInstitutionName(p.institutionName);
    setInstitutionType(p.institutionType);
    setState(p.state);
    setDistrict(p.district);
    setAddress(p.address);
    setApplicationType(p.applicationType);
    setProgramme(p.programme);
  }

  // Documents & Pre-Screening State
  const [files, setFiles] = useState([]);
  const [isUploading, setIsUploading] = useState(false);
  const [createdApp, setCreatedApp] = useState(null);
  const [isSubmittingToAicte, setIsSubmittingToAicte] = useState(false);
  const [submittedToAicte, setSubmittedToAicte] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [dpdpaConsent, setDpdpaConsent] = useState(false);
  const fileInputRef = useRef(null);

  function handleFileSelect(e) {
    const selected = Array.from(e.target.files || []);
    if (!selected.length) return;
    setFiles((prev) => [...prev, ...selected]);
    e.target.value = '';
  }

  function handleAttachSampleFiles(sampleFiles) {
    setFiles((prev) => {
      const existingNames = new Set(prev.map((f) => f.name));
      const fresh = sampleFiles.filter((f) => !existingNames.has(f.name));
      return [...prev, ...fresh];
    });
  }

  function handleRemoveFile(index) {
    setFiles((prev) => prev.filter((_, i) => i !== index));
  }

  // Live checklist preview from selected filenames before upload
  const detectedCategories = new Set(files.map((f) => classifyDocumentCategory(f.name, '')));

  async function handleCreateAndVerify() {
    if (files.length === 0) {
      setErrorMsg('Please upload at least one PDF document (or attach from the Sample Document Kit below) before running AI pre-screening.');
      return;
    }
    if (!dpdpaConsent) {
      setErrorMsg('Please confirm the DPDPA 2023 Data Privacy & Consent notice before uploading documents for AI verification.');
      return;
    }
    setIsUploading(true);
    setErrorMsg('');
    try {
      const newApp = await createApplication({
        institutionName,
        institutionCode,
        applicationType,
        programme,
        state,
        city: district,
        address,
        institutionType,
        contactName: 'Dean / Principal',
        contactEmail: 'contact@institution.edu',
      });

      for (const file of files) {
        await uploadDocument(newApp.id, file);
      }

      await runCrossDocumentVerification(newApp.id);
      const fullApp = await getApplicationById(newApp.id);
      setCreatedApp(fullApp);
      setActiveStep(4);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to create and screen application.');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSendToAicte() {
    if (!createdApp) return;
    setIsSubmittingToAicte(true);
    setErrorMsg('');
    try {
      const updated = await submitApplication(createdApp.id, user?.token);
      setCreatedApp(updated);
      setSubmittedToAicte(true);
    } catch (err) {
      setErrorMsg(err.message || 'Could not submit application to AICTE.');
    } finally {
      setIsSubmittingToAicte(false);
    }
  }

  const crossReport = createdApp?.crossDocReport;
  const readyForAicte = !!crossReport?.ready_for_aicte;

  return (
    <div className="new-application-page-container">
      <div className="new-app-title-bar">
        <h1 className="new-app-heading">New Application</h1>
        <p className="new-app-subheading">
          Submit required PDFs for automated AI fraud &amp; completeness screening prior to AICTE submission
        </p>
      </div>

      {/* 4-Step Stepper */}
      <div className="stepper-horizontal-bar">
        <div className={`step-item ${activeStep >= 1 ? 'completed active' : ''}`}>
          <div className="step-circle">{activeStep > 1 ? <Check size={14} /> : '1'}</div>
          <div className="step-label-group">
            <span className="step-title">Institution Details</span>
            <span className="step-desc">Basic information</span>
          </div>
        </div>

        <div className="step-connector" />

        <div className={`step-item ${activeStep >= 2 ? 'completed active' : ''}`}>
          <div className="step-circle">{activeStep > 2 ? <Check size={14} /> : '2'}</div>
          <div className="step-label-group">
            <span className="step-title">Application Details</span>
            <span className="step-desc">Type and programme</span>
          </div>
        </div>

        <div className="step-connector" />

        <div className={`step-item ${activeStep >= 3 ? 'completed active' : ''}`}>
          <div className="step-circle">{activeStep > 3 ? <Check size={14} /> : '3'}</div>
          <div className="step-label-group">
            <span className="step-title">Upload Documents</span>
            <span className="step-desc">{REQUIRED_DOCUMENT_CATEGORIES.length} required PDFs</span>
          </div>
        </div>

        <div className="step-connector" />

        <div className={`step-item ${activeStep >= 4 ? 'completed active' : ''}`}>
          <div className="step-circle">{submittedToAicte ? <Check size={14} /> : '4'}</div>
          <div className="step-label-group">
            <span className="step-title">AI Pre-Check &amp; Submit</span>
            <span className="step-desc">Verify &amp; send to AICTE</span>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="login-error-alert" style={{ marginBottom: '1.5rem' }}>
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Step 1: Institution Details */}
      {activeStep === 1 && (
        <div className="form-step-card">
          <h2 className="step-section-heading">Institution Information</h2>
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '0.85rem 1rem',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '8px',
            }}
          >
            <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, color: '#1e3a5f', marginBottom: '6px' }}>
              Quick Institution Preset (match the sample folder you are uploading):
            </label>
            <select
              value={selectedPreset}
              onChange={(e) => applyPreset(e.target.value)}
              style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '6px', border: '1px solid #93c5fd', fontSize: '0.85rem' }}
            >
              {INSTITUTION_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>{p.label}</option>
              ))}
            </select>
          </div>
          <div className="step-form-grid-2">
            <div className="form-group-modern">
              <label>Institution Code <span className="req">*</span></label>
              <input
                type="text"
                value={institutionCode}
                onChange={(e) => setInstitutionCode(e.target.value)}
                placeholder="1-234567189"
                required
              />
            </div>

            <div className="form-group-modern">
              <label>Institution Name <span className="req">*</span></label>
              <input
                type="text"
                value={institutionName}
                onChange={(e) => setInstitutionName(e.target.value)}
                placeholder="Institution Name"
                required
              />
            </div>

            <div className="form-group-modern">
              <label>Institution Type <span className="req">*</span></label>
              <select value={institutionType} onChange={(e) => setInstitutionType(e.target.value)}>
                {institutionTypes.map((t) => (
                  <option key={t} value={t}>{t}</option>
                ))}
              </select>
            </div>

            <div className="form-group-modern">
              <label>State <span className="req">*</span></label>
              <select value={state} onChange={(e) => setState(e.target.value)}>
                {statesList.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>

            <div className="form-group-modern">
              <label>District <span className="req">*</span></label>
              <input
                type="text"
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                placeholder="Chennai"
                required
              />
            </div>

            <div className="form-group-modern">
              <label>Address <span className="req">*</span></label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="OMR, Chennai - 600119"
                required
              />
            </div>
          </div>

          <div className="step-actions-footer">
            <button
              type="button"
              className="modern-primary-action-btn"
              onClick={() => setActiveStep(2)}
            >
              <span>Next</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Step 2: Application Details */}
      {activeStep === 2 && (
        <div className="form-step-card">
          <h2 className="step-section-heading">Application &amp; Programme Details</h2>
          <div className="step-form-grid-2">
            <div className="form-group-modern">
              <label>Application Type <span className="req">*</span></label>
              <select value={applicationType} onChange={(e) => setApplicationType(e.target.value)}>
                <option value="Extension of Approval">Extension of Approval</option>
                <option value="New Institution">New Institution</option>
                <option value="Increase in Intake">Increase in Intake</option>
              </select>
            </div>

            <div className="form-group-modern">
              <label>Programme <span className="req">*</span></label>
              <select value={programme} onChange={(e) => setProgramme(e.target.value)}>
                {programmes.map((p) => (
                  <option key={p} value={p}>{p}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="step-actions-footer">
            <button type="button" className="modern-secondary-btn" onClick={() => setActiveStep(1)}>
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
            <button type="button" className="modern-primary-action-btn" onClick={() => setActiveStep(3)}>
              <span>Next</span>
              <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {/* Step 3: Upload Required Documents */}
      {activeStep === 3 && (
        <div className="form-step-card">
          <h2 className="step-section-heading">Upload Required AICTE Documents</h2>
          <p className="step-section-desc" style={{ color: '#64748b', fontSize: '0.875rem', marginBottom: '1rem' }}>
            All {REQUIRED_DOCUMENT_CATEGORIES.length} mandatory documents must be uploaded and verified by AI before the request can reach AICTE officials.
          </p>

          {/* Mandatory Checklist Preview */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
              gap: '0.6rem',
              marginBottom: '1.25rem',
            }}
          >
            {REQUIRED_DOCUMENT_CATEGORIES.map((cat) => {
              const attached = detectedCategories.has(cat.key);
              return (
                <div
                  key={cat.key}
                  style={{
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    border: `1px solid ${attached ? '#86efac' : '#e2e8f0'}`,
                    background: attached ? '#f0fdf4' : '#ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  {attached ? (
                    <CheckCircle2 size={16} style={{ color: '#16a34a', flexShrink: 0 }} />
                  ) : (
                    <div style={{ width: 16, height: 16, borderRadius: '50%', border: '2px solid #cbd5e1', flexShrink: 0 }} />
                  )}
                  <div>
                    <div style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>{cat.shortLabel}</div>
                    <div style={{ fontSize: '0.7rem', color: '#64748b' }}>{cat.handbookRef}</div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="modern-dropzone" onClick={() => fileInputRef.current?.click()}>
            <UploadCloud size={40} className="text-blue-500" />
            <p className="dropzone-primary-text">Click to browse PDF files from your computer</p>
            <p className="dropzone-subtext">The AI will read each PDF, check missing data &amp; fraud indicators, and generate a summary report.</p>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pdf,application/pdf"
              multiple
              style={{ display: 'none' }}
              onChange={handleFileSelect}
            />
          </div>

          {files.length > 0 && (
            <div className="uploaded-files-list" style={{ marginTop: '1rem' }}>
              <h3 style={{ fontSize: '0.9rem', fontWeight: 600, margin: '0 0 0.5rem' }}>
                Selected Documents ({files.length}):
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {files.map((f, i) => (
                  <div
                    key={`${f.name}-${i}`}
                    className="uploaded-file-row"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.55rem 0.85rem',
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <FileText size={16} className="text-blue" />
                      <span style={{ fontSize: '0.85rem', fontWeight: 500 }}>{f.name}</span>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        ({Math.max(1, Math.round(f.size / 1024))} KB)
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveFile(i)}
                      style={{ background: 'none', border: 'none', color: '#dc2626', cursor: 'pointer' }}
                      aria-label="Remove file"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Sample PDF Kit for testing Clean vs Faulty/Fraud docs */}
          <SampleDocumentKit
            context={{ institutionName, institutionCode, state, city: district, programme }}
            onAttachFiles={handleAttachSampleFiles}
            defaultOpen={true}
          />

          <label
            style={{
              marginTop: '1.25rem',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '10px',
              padding: '0.85rem 1rem',
              background: '#f8fafc',
              border: `1px solid ${dpdpaConsent ? '#86efac' : '#cbd5e1'}`,
              borderRadius: '8px',
              cursor: 'pointer',
              fontSize: '0.82rem',
              color: '#334155',
            }}
          >
            <input
              type="checkbox"
              checked={dpdpaConsent}
              onChange={(e) => setDpdpaConsent(e.target.checked)}
              style={{ marginTop: '2px' }}
            />
            <span>
              <strong>DPDPA 2023 Consent &amp; Privacy Notice:</strong> I confirm authorized institutional consent to process uploaded faculty, infrastructure, and compliance records for AICTE verification. Personal identifiers (Aadhaar, PAN, personal phone/email) are automatically masked prior to external AI analysis.
            </span>
          </label>

          <div className="step-actions-footer">
            <button type="button" className="modern-secondary-btn" onClick={() => setActiveStep(2)}>
              <ArrowLeft size={16} />
              <span>Back</span>
            </button>
            <button
              type="button"
              className="modern-primary-action-btn"
              disabled={isUploading}
              onClick={handleCreateAndVerify}
            >
              <Sparkles size={16} />
              <span>{isUploading ? 'AI Reading PDFs & Verifying…' : 'Upload & Run AI Pre-Screening'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Step 4: AI Pre-Screening Report & Gate before AICTE */}
      {activeStep === 4 && createdApp && (
        <div className="form-step-card">
          {submittedToAicte ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center' }}>
              <div style={{ display: 'inline-flex', padding: '1rem', background: '#ecfdf5', borderRadius: '50%', color: '#059669', marginBottom: '1rem' }}>
                <CheckCircle2 size={48} />
              </div>
              <h2 style={{ fontSize: '1.5rem', fontWeight: 700, color: '#1e293b' }}>
                Sent to AICTE Officials Successfully!
              </h2>
              <p style={{ color: '#64748b', maxWidth: 540, margin: '0.5rem auto 1.5rem' }}>
                Application #{createdApp.id} passed AI verification and has been forwarded along with its AI compliance report to AICTE Officials.
              </p>
              <div style={{ display: 'flex', gap: '1rem', justifyContent: 'center', flexWrap: 'wrap' }}>
                <Link to={`/applications/${createdApp.id}`} className="modern-primary-action-btn">
                  <span>View Application &amp; Timeline</span>
                </Link>
                <Link to="/applications" className="modern-secondary-btn">
                  <span>Back to Applications</span>
                </Link>
              </div>
            </div>
          ) : (
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '1rem', flexWrap: 'wrap', marginBottom: '1.25rem' }}>
                <div>
                  <h2 className="step-section-heading" style={{ marginBottom: '0.25rem' }}>
                    AI Pre-Screening Condition Summary — Application #{createdApp.id}
                  </h2>
                  <p style={{ fontSize: '0.85rem', color: '#64748b', margin: 0 }}>
                    {createdApp.institutionName} ({createdApp.institutionCode})
                  </p>
                </div>
                <span
                  style={{
                    padding: '0.35rem 0.85rem',
                    borderRadius: '999px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: readyForAicte ? '#dcfce7' : '#fee2e2',
                    color: readyForAicte ? '#15803d' : '#b91c1c',
                  }}
                >
                  {readyForAicte ? 'Complete — Ready for Human Review' : 'Blocked — Required Documents Missing'}
                </span>
              </div>

              {/* Required document completeness summary */}
              <div
                style={{
                  padding: '1rem 1.25rem',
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
                {readyForAicte ? <CheckCircle2 size={20} style={{ flexShrink: 0, marginTop: 2 }} /> : <ShieldAlert size={20} style={{ flexShrink: 0, marginTop: 2 }} />}
                <div>
                  <strong style={{ display: 'block', marginBottom: '4px' }}>
                    {readyForAicte ? 'Required Document Categories Complete' : 'Cannot Submit Until Required Documents Are Added'}
                  </strong>
                  <p style={{ margin: 0, fontSize: '0.875rem', lineHeight: 1.5 }}>
                    {crossReport?.final_summary}
                  </p>
                </div>
              </div>

              {/* Missing Documents */}
              {crossReport?.missing_documents?.length > 0 && (
                <div style={{ marginBottom: '1rem', padding: '0.9rem 1rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px' }}>
                  <strong style={{ color: '#92400e', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <AlertTriangle size={15} />
                    Missing Mandatory Documents ({crossReport.missing_documents.length}):
                  </strong>
                  <ul style={{ margin: '0.4rem 0 0 1.25rem', fontSize: '0.83rem', color: '#78350f' }}>
                    {crossReport.missing_documents.map((docLabel) => (
                      <li key={docLabel}>{docLabel}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Per-Document AI Verdict Cards */}
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, marginBottom: '0.75rem', color: '#0f172a' }}>
                Per-Document AI Verification Reports ({createdApp.documents?.length || 0})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem', marginBottom: '1.5rem' }}>
                {(createdApp.documents || []).map((doc) => {
                  const report = doc.aiReport;
                  const style = getVerdictBadgeStyle(report?.verdict);
                  return (
                    <div
                      key={doc.id}
                      style={{
                        border: `1px solid ${style.border}`,
                        borderRadius: '8px',
                        padding: '0.9rem 1rem',
                        background: '#ffffff',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.45rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <FileText size={16} className="text-blue" />
                          <strong style={{ fontSize: '0.875rem', color: '#0f172a' }}>{doc.name}</strong>
                          <span style={{ fontSize: '0.75rem', color: '#64748b' }}>({report?.categoryLabel})</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span
                            style={{
                              background: style.bg,
                              color: style.color,
                              fontSize: '0.74rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '999px',
                            }}
                          >
                            {report?.verdictLabel}
                          </span>
                          <Link
                            to={`/ai-review?applicationId=${createdApp.id}&documentId=${doc.id}`}
                            className="action-link-arrow"
                          >
                            <span>Full Report</span>
                            <ArrowRight size={12} />
                          </Link>
                        </div>
                      </div>
                      <p style={{ margin: 0, fontSize: '0.82rem', color: '#475569', lineHeight: 1.45 }}>
                        {report?.conditionSummary}
                      </p>
                    </div>
                  );
                })}
              </div>

              <div className="step-actions-footer">
                <Link to={`/applications/${createdApp.id}`} className="modern-secondary-btn">
                  <span>{readyForAicte ? 'View Full Application' : 'Fix / Replace Documents'}</span>
                </Link>
                <button
                  type="button"
                  className="modern-primary-action-btn"
                  disabled={!readyForAicte || isSubmittingToAicte}
                  onClick={handleSendToAicte}
                  style={{ opacity: !readyForAicte ? 0.5 : 1, cursor: !readyForAicte ? 'not-allowed' : 'pointer' }}
                >
                  <Send size={15} />
                  <span>{isSubmittingToAicte ? 'Sending to AICTE…' : 'Send Application to AICTE Officials'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
