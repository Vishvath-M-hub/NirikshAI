import { getSampleDocumentCatalog } from '../../utils/samplePdfGenerator.js';
import {
  analyzeCrossDocumentApplication,
  analyzeSingleDocument,
} from '../../utils/aiDocumentAnalyzer.js';

function buildDocFromSample(id, sampleSpec, uploadedOn) {
  const text = sampleSpec.blankScan ? '' : sampleSpec.lines.join('\n');
  const doc = {
    id,
    documentId: id,
    document_id: id,
    name: sampleSpec.fileName,
    original_filename: sampleSpec.fileName,
    category: sampleSpec.category,
    sizeKb: sampleSpec.blankScan ? 18 : Math.max(42, Math.round(text.length / 8)),
    uploadedOn,
    uploaded_at: `${uploadedOn}T10:30:00`,
    status: 'Processed',
    extractedText: text,
    extractedLines: sampleSpec.lines,
    pdfMetadata: sampleSpec.info || {},
    pageCount: 1,
    isCorrupted: !!sampleSpec.blankScan,
  };
  return doc;
}

function hydrateApplication(app) {
  const analyzedDocs = app.documents.map((doc) => {
    const aiReport = analyzeSingleDocument(doc, app);
    return {
      ...doc,
      aiReport,
      aiVerdict: aiReport.verdict,
      aiVerdictLabel: aiReport.verdictLabel,
    };
  });
  const withDocs = { ...app, documents: analyzedDocs, documentCount: analyzedDocs.length };
  const crossDocReport = analyzeCrossDocumentApplication(withDocs);
  return {
    ...withDocs,
    crossDocReport,
  };
}

export function createSeedApplications() {
  // 1. Ready for Submission (All 5 clean docs verified by AI)
  const app1Ctx = {
    id: 1,
    institution: 'Silver Fern Institute of Engineering',
    institutionName: 'Silver Fern Institute of Engineering',
    institution_name: 'Silver Fern Institute of Engineering',
    institutionCode: '1-458291021',
    institution_code: '1-458291021',
    state: 'Maharashtra',
    city: 'Pune',
    institutionType: 'Private-Self Financing',
    applicationType: 'Extension of Approval',
    application_type: 'Extension of Approval',
    programme: 'Engineering and Technology',
    contactName: 'Dr. Ramesh Deshmukh',
    contactEmail: 'principal@silverfern.edu.in',
    created_at: '2026-10-20T09:00:00',
    submittedAt: null,
    status: 'ready_for_submission',
    events: [
      { date: '2026-10-24T15:10:00', label: 'AI Pre-Screening Passed: All 5 mandatory documents verified & consistent' },
      { date: '2026-10-24T14:10:00', label: '5 PDF documents uploaded' },
      { date: '2026-10-20T09:00:00', label: 'Application created by Institution' },
    ],
  };
  const cat1 = getSampleDocumentCatalog(app1Ctx);
  app1Ctx.documents = cat1
    .filter((s) => s.group === 'clean')
    .map((s, idx) => buildDocFromSample(101 + idx, s, '2026-10-24'));

  // 2. Issues Found (Tampered Land Deed + Expired Fire NOC + Faculty Shortfall + Missing Financial Proof)
  const app2Ctx = {
    id: 2,
    institution: 'Westlake College of Pharmacy',
    institutionName: 'Westlake College of Pharmacy',
    institution_name: 'Westlake College of Pharmacy',
    institutionCode: '1-772910442',
    institution_code: '1-772910442',
    state: 'Tamil Nadu',
    city: 'Coimbatore',
    institutionType: 'Private-Self Financing',
    applicationType: 'Increase in Intake',
    application_type: 'Increase in Intake',
    programme: 'Pharmacy',
    contactName: 'Dr. Kavitha Rajan',
    contactEmail: 'dean@westlakepharmacy.edu.in',
    created_at: '2026-10-19T10:00:00',
    submittedAt: null,
    status: 'issues_found',
    events: [
      { date: '2026-10-22T15:40:00', label: 'AI Pre-Screening Blocked: Fraud/Tampering indicators & missing documents detected' },
      { date: '2026-10-20T12:05:00', label: '4 PDF documents uploaded' },
      { date: '2026-10-19T10:00:00', label: 'Application created by Institution' },
    ],
  };
  const cat2 = getSampleDocumentCatalog(app2Ctx);
  const pick2 = (id) => cat2.find((s) => s.id === id);
  app2Ctx.documents = [
    buildDocFromSample(201, pick2('clean_affiliation'), '2026-10-20'),
    buildDocFromSample(202, pick2('fraud_land_mismatch'), '2026-10-20'),
    buildDocFromSample(203, pick2('missing_faculty_shortfall'), '2026-10-20'),
    buildDocFromSample(204, pick2('missing_fire_expired'), '2026-10-20'),
  ];

  // 3. Submitted to AICTE (Clean AI Report ready for AICTE Official to inspect & assign to Processing Official)
  const app3Ctx = {
    id: 3,
    institution: 'Pinecrest School of Management',
    institutionName: 'Pinecrest School of Management',
    institution_name: 'Pinecrest School of Management',
    institutionCode: '1-661209331',
    institution_code: '1-661209331',
    state: 'Karnataka',
    city: 'Bengaluru',
    institutionType: 'Private-Self Financing',
    applicationType: 'New Institution',
    application_type: 'New Institution',
    programme: 'Management',
    contactName: 'Prof. Arvind Rao',
    contactEmail: 'director@pinecrest.edu.in',
    created_at: '2026-10-18T08:45:00',
    submittedAt: '2026-10-23',
    submitted_at: '2026-10-23T11:35:00',
    status: 'submitted',
    events: [
      { date: '2026-10-23T11:35:00', label: 'Submitted to AICTE Officials after passing AI Pre-Screening' },
      { date: '2026-10-22T13:15:00', label: 'AI Pre-Screening Passed (5/5 documents verified)' },
      { date: '2026-10-18T08:45:00', label: 'Application created by Institution' },
    ],
  };
  const cat3 = getSampleDocumentCatalog(app3Ctx);
  app3Ctx.documents = cat3
    .filter((s) => s.group === 'clean')
    .map((s, idx) => buildDocFromSample(301 + idx, s, '2026-10-22'));

  // 4. Forwarded by AICTE to Processing Official
  const app4Ctx = {
    id: 4,
    institution: 'Cobalt Ridge Technical Academy',
    institutionName: 'Cobalt Ridge Technical Academy',
    institution_name: 'Cobalt Ridge Technical Academy',
    institutionCode: '1-883412009',
    institution_code: '1-883412009',
    state: 'Gujarat',
    city: 'Ahmedabad',
    institutionType: 'Government Aided',
    applicationType: 'New Institution',
    application_type: 'New Institution',
    programme: 'Engineering and Technology',
    contactName: 'Dr. Bhavin Patel',
    contactEmail: 'registrar@cobaltridge.edu.in',
    created_at: '2026-10-14T08:30:00',
    submittedAt: '2026-10-18',
    submitted_at: '2026-10-18T10:15:00',
    status: 'with_processing_official',
    processingCell: 'Infrastructure & Land Verification Cell',
    processingOfficer: 'processor1',
    aicteForwardingNotes: 'AI report looks clean. Please verify contiguous land survey boundaries and fire safety compliance before final sign-off.',
    forwardedAt: '2026-10-21T09:15:00',
    events: [
      { date: '2026-10-21T09:15:00', label: 'Forwarded by AICTE Official to Infrastructure & Land Verification Cell' },
      { date: '2026-10-18T10:15:00', label: 'Submitted to AICTE Officials after AI Pre-Screening' },
      { date: '2026-10-14T08:30:00', label: 'Application created by Institution' },
    ],
  };
  const cat4 = getSampleDocumentCatalog(app4Ctx);
  app4Ctx.documents = cat4
    .filter((s) => s.group === 'clean')
    .map((s, idx) => buildDocFromSample(401 + idx, s, '2026-10-16'));

  // 5. Returned by Processing Official back to AICTE for Final Approve / Reject
  const app5Ctx = {
    id: 5,
    institution: 'Redwood Valley Engineering College',
    institutionName: 'Redwood Valley Engineering College',
    institution_name: 'Redwood Valley Engineering College',
    institutionCode: '1-552019884',
    institution_code: '1-552019884',
    state: 'Telangana',
    city: 'Hyderabad',
    institutionType: 'Private-Self Financing',
    applicationType: 'Extension of Approval',
    application_type: 'Extension of Approval',
    programme: 'Engineering and Technology',
    contactName: 'Dr. Srinivas Reddy',
    contactEmail: 'dean@redwoodvalley.edu.in',
    created_at: '2026-10-12T09:10:00',
    submittedAt: '2026-10-15',
    submitted_at: '2026-10-15T11:00:00',
    status: 'returned_to_aicte',
    processingCell: 'Faculty & Academic Scrutiny Cell',
    processingOfficer: 'processor1',
    aicteForwardingNotes: 'Confirm faculty cadre PhD count and university affiliation continuity for 240 intake.',
    forwardedAt: '2026-10-16T14:00:00',
    processingRecommendation: 'recommend_approve',
    processingNotes:
      'Cross-checked AI-extracted faculty roster (28 full-time faculty, 6 PhDs) and university affiliation letter against regional records. All physical & statutory norms verified compliant. Returning to AICTE for final approval.',
    returnedAt: '2026-10-25T16:20:00',
    events: [
      { date: '2026-10-25T16:20:00', label: 'Processing Official completed verification (Recommend Approval) and sent back to AICTE' },
      { date: '2026-10-16T14:00:00', label: 'Forwarded by AICTE Official to Faculty & Academic Scrutiny Cell' },
      { date: '2026-10-15T11:00:00', label: 'Submitted to AICTE Officials after AI Pre-Screening' },
      { date: '2026-10-12T09:10:00', label: 'Application created by Institution' },
    ],
  };
  const cat5 = getSampleDocumentCatalog(app5Ctx);
  app5Ctx.documents = cat5
    .filter((s) => s.group === 'clean')
    .map((s, idx) => buildDocFromSample(501 + idx, s, '2026-10-14'));

  // 6. Fully Approved after Processing Official Review
  const app6Ctx = {
    id: 6,
    institution: 'Brightwater Institute of Applied Science',
    institutionName: 'Brightwater Institute of Applied Science',
    institution_name: 'Brightwater Institute of Applied Science',
    institutionCode: '1-334901275',
    institution_code: '1-334901275',
    state: 'Rajasthan',
    city: 'Jaipur',
    institutionType: 'Government',
    applicationType: 'Extension of Approval',
    application_type: 'Extension of Approval',
    programme: 'Computer Applications (MCA)',
    contactName: 'Prof. Neeraj Sharma',
    contactEmail: 'office@brightwater.ac.in',
    created_at: '2026-10-05T10:00:00',
    submittedAt: '2026-10-08',
    submitted_at: '2026-10-08T10:00:00',
    status: 'approved',
    processingCell: 'Legal & Affiliation Verification Cell',
    processingOfficer: 'processor1',
    aicteForwardingNotes: 'Verify trust deed and university affiliation validity.',
    processingRecommendation: 'recommend_approve',
    processingNotes: 'Affiliation and financial endowment verified in order. Recommended for approval.',
    decidedAt: '2026-10-19T12:00:00',
    events: [
      { date: '2026-10-19T12:00:00', label: 'Final Decision: Approved by AICTE Official' },
      { date: '2026-10-15T15:30:00', label: 'Processing Official returned recommendation to AICTE' },
      { date: '2026-10-10T11:00:00', label: 'Forwarded by AICTE Official to Legal & Affiliation Verification Cell' },
      { date: '2026-10-08T10:00:00', label: 'Submitted to AICTE Officials after AI Pre-Screening' },
      { date: '2026-10-05T10:00:00', label: 'Application created by Institution' },
    ],
  };
  const cat6 = getSampleDocumentCatalog(app6Ctx);
  app6Ctx.documents = cat6
    .filter((s) => s.group === 'clean')
    .map((s, idx) => buildDocFromSample(601 + idx, s, '2026-10-07'));

  return [app1Ctx, app2Ctx, app3Ctx, app4Ctx, app5Ctx, app6Ctx].map(hydrateApplication);
}
