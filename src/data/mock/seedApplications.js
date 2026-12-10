import mockApplications from './applications.json' with { type: 'json' };
import {
  analyzeCrossDocumentApplication,
  analyzeSingleDocument,
} from '../../utils/aiDocumentAnalyzer.js';

function hydrateApplication(app) {
  const analyzedDocs = (app.documents || []).map((doc) => {
    const lines = doc.extractedLines || [];
    const text = lines.join('\n');
    const hydratedDoc = {
      ...doc,
      documentId: doc.id,
      document_id: doc.id,
      original_filename: doc.name,
      uploaded_at: `${doc.uploadedOn}T10:30:00`,
      extractedText: text,
      extractedLines: lines,
      pageCount: doc.pageCount || 1,
      isCorrupted: !!doc.isCorrupted,
    };
    const aiReport = analyzeSingleDocument(hydratedDoc, app);
    return {
      ...hydratedDoc,
      aiReport,
      aiVerdict: aiReport.verdict,
      aiVerdictLabel: aiReport.verdictLabel,
    };
  });

  const hydratedApp = {
    ...app,
    institutionName: app.institution,
    institution_name: app.institution,
    institution_code: app.institutionCode,
    application_type: app.applicationType,
    documents: analyzedDocs,
    documentCount: analyzedDocs.length,
  };

  return {
    ...hydratedApp,
    crossDocReport: analyzeCrossDocumentApplication(hydratedApp),
  };
}

export function createSeedApplications() {
  return mockApplications.map(hydrateApplication);
}
