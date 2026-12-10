import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildPdfBytes, buildBlankScanPdfBytes } from '../src/utils/pdfBuilder.js';
import { analyzeSingleDocument, analyzeCrossDocumentApplication } from '../src/utils/aiDocumentAnalyzer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const appsJsonPath = path.join(rootDir, 'src', 'data', 'mock', 'applications.json');
const outBaseDir = path.join(rootDir, 'public', 'sample-applications');

const apps = JSON.parse(fs.readFileSync(appsJsonPath, 'utf-8'));

fs.mkdirSync(outBaseDir, { recursive: true });

const manifestEntries = [];

for (const app of apps) {
  const folderName = app.folder || `app-0${app.id}`;
  const appDir = path.join(outBaseDir, folderName);
  fs.mkdirSync(appDir, { recursive: true });

  const hydratedDocs = [];

  for (const doc of app.documents || []) {
    const pdfBytes = doc.isCorrupted
      ? buildBlankScanPdfBytes()
      : buildPdfBytes(doc.extractedLines || [], doc.pdfMetadata || {});
    const fileOutPath = path.join(appDir, doc.name);
    fs.writeFileSync(fileOutPath, pdfBytes);

    const report = analyzeSingleDocument(
      {
        ...doc,
        extractedText: (doc.extractedLines || []).join('\n'),
        pageCount: 1,
      },
      app,
    );
    hydratedDocs.push({ ...doc, aiReport: report });
  }

  const crossReport = analyzeCrossDocumentApplication({ ...app, documents: hydratedDocs });

  manifestEntries.push({
    applicationId: app.id,
    applicationCode: app.applicationCode,
    folder: folderName,
    syntheticLabel: 'SYNTHETIC — FOR TESTING ONLY',
    institution: app.institution,
    institutionCode: app.institutionCode,
    programme: app.programme,
    applicationType: app.applicationType,
    initialStatus: app.status,
    expectedGateStatus: crossReport.gate_status,
    expectedReadyForAicte: crossReport.ready_for_aicte,
    expectedFinalSummary: crossReport.final_summary,
    missingDocuments: crossReport.missing_documents,
    fraudAlerts: crossReport.fraud_alerts,
    missingFields: crossReport.missing_fields,
    crossDocumentDiscrepancies: crossReport.discrepancies,
    documents: hydratedDocs.map((d) => ({
      fileName: d.name,
      relativePath: `public/sample-applications/${folderName}/${d.name}`,
      category: d.category,
      expectedVerdict: d.aiReport.verdict,
      expectedVerdictLabel: d.aiReport.verdictLabel,
      expectedConditionSummary: d.aiReport.conditionSummary,
    })),
  });
}

// Also generate a standalone unreadable blank scan sample in a shared edge-cases folder
const edgeDir = path.join(outBaseDir, 'edge-case-unreadable');
fs.mkdirSync(edgeDir, { recursive: true });
fs.writeFileSync(path.join(edgeDir, '00_corrupted_blank_scan.pdf'), buildBlankScanPdfBytes());

const manifestJson = {
  syntheticLabel: 'SYNTHETIC — FOR TESTING ONLY',
  generatedAt: new Date().toISOString(),
  totalApplications: manifestEntries.length,
  applications: manifestEntries,
  edgeCases: [
    {
      fileName: '00_corrupted_blank_scan.pdf',
      relativePath: 'public/sample-applications/edge-case-unreadable/00_corrupted_blank_scan.pdf',
      expectedVerdict: 'unreadable',
      expectedVerdictLabel: 'No Extractable Text',
      notes: 'Simulates an un-OCR-ed or blank PDF with zero extractable text tokens.',
    },
  ],
};

fs.writeFileSync(path.join(outBaseDir, 'manifest.json'), JSON.stringify(manifestJson, null, 2));

const mdLines = [
  '# NirikshAI Sample Applications Manifest',
  '',
  '> **SYNTHETIC — FOR TESTING ONLY**  ',
  '> All institutional names, AICTE Permanent IDs, faculty rosters, land survey numbers, and certificates in this directory are purely fictional synthetic records generated for automated verification and workflow testing.',
  '',
  '## Summary of Applications & Expected Verification Results',
  '',
  '| App ID | Folder | Institution | Programme | Ready for AICTE? | Expected Gate Status |',
  '|---|---|---|---|---|---|',
  ...manifestEntries.map(
    (e) =>
      `| ${e.applicationCode} | \`${e.folder}/\` | ${e.institution} | ${e.programme} | ${e.expectedReadyForAicte ? 'Yes' : 'No (Blocked)'} | \`${e.expectedGateStatus}\` |`,
  ),
  '',
  '---',
  '',
  '## Detailed Per-Application Breakdown & Intended Discrepancies',
  '',
];

for (const entry of manifestEntries) {
  mdLines.push(`### ${entry.applicationCode} — ${entry.institution} (\`${entry.folder}/\`)`);
  mdLines.push(`- **AICTE Code:** \`${entry.institutionCode}\` | **Type:** ${entry.applicationType} | **Programme:** ${entry.programme}`);
  mdLines.push(`- **Expected Gate Status:** \`${entry.expectedGateStatus}\` (Ready for AICTE: **${entry.expectedReadyForAicte ? 'YES' : 'NO'}**)`);
  mdLines.push(`- **Expected Final Summary:** ${entry.expectedFinalSummary}`);
  if (entry.missingDocuments.length) {
    mdLines.push(`- **Missing Mandatory Documents:** ${entry.missingDocuments.join(', ')}`);
  }
  if (entry.fraudAlerts.length) {
    mdLines.push(`- **Fraud / Tampering Alerts:**`);
    entry.fraudAlerts.forEach((f) => mdLines.push(`  - \`${f.documentName}\`: ${f.issue}`));
  }
  if (entry.crossDocumentDiscrepancies.length) {
    mdLines.push(`- **Cross-Document Discrepancies:**`);
    entry.crossDocumentDiscrepancies.forEach((d) => mdLines.push(`  - **${d.field}:** ${d.issue}`));
  }
  mdLines.push('');
  mdLines.push('| Document File | Category | Expected Verdict | Expected Summary |');
  mdLines.push('|---|---|---|---|');
  for (const d of entry.documents) {
    mdLines.push(`| \`${d.fileName}\` | \`${d.category}\` | **${d.expectedVerdictLabel}** | ${d.expectedConditionSummary} |`);
  }
  mdLines.push('');
}

mdLines.push('### Edge Case — `edge-case-unreadable/00_corrupted_blank_scan.pdf`');
mdLines.push('- **Expected Verdict:** `unreadable` (**No Extractable Text**)');
mdLines.push('- **Purpose:** Verifies graceful rejection / HTTP 422 handling for image-only or blank scans.');
mdLines.push('');

fs.writeFileSync(path.join(outBaseDir, 'MANIFEST.md'), mdLines.join('\n'));
console.log(`Generated ${manifestEntries.length} application folders + MANIFEST.md + manifest.json in ${outBaseDir}`);
