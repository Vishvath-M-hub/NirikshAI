/**
 * Required AICTE documents and processing cell definitions.
 */

export const REQUIRED_DOCUMENT_CATEGORIES = [
  {
    key: 'affiliation_letter',
    label: 'University / Board Affiliation Letter',
    shortLabel: 'Affiliation Letter',
    handbookRef: 'APH Ch. 2, Sec. 2.4',
    description: 'Valid affiliation letter from the affiliating University/Board for the applied academic year and intake.',
  },
  {
    key: 'land_certificate',
    label: 'Land & Building Certificate',
    shortLabel: 'Land Certificate',
    handbookRef: 'APH Ch. 3, Sec. 3.1',
    description: 'Registered land ownership/lease deed and built-up area certificate certified by competent authority.',
  },
  {
    key: 'faculty_statement',
    label: 'Faculty Roster & Qualification Statement',
    shortLabel: 'Faculty Details',
    handbookRef: 'APH Ch. 4, Sec. 4.2',
    description: 'Complete list of full-time faculty with AICTE IDs, PhD qualifications, and cadre ratio compliance.',
  },
  {
    key: 'laboratory_report',
    label: 'Laboratory Infrastructure Report',
    shortLabel: 'Lab Infrastructure',
    handbookRef: 'APH Ch. 3, Sec. 3.3',
    description: 'Inventory of departmental laboratories, equipment, computing terminals, carpet area, and safety calibration.',
  },
  {
    key: 'fire_safety_noc',
    label: 'Fire & Building Safety NOC',
    shortLabel: 'Fire Safety NOC',
    handbookRef: 'APH Ch. 3, Sec. 3.5',
    description: 'Current unexpired Fire & Life Safety No Objection Certificate issued by Municipal/State Fire Service.',
  },
  {
    key: 'financial_proof',
    label: 'Endowment & Financial Solvency Proof',
    shortLabel: 'Financial Proof',
    handbookRef: 'APH Ch. 2, Sec. 2.8',
    description: 'Fixed deposit / endowment fund and audited financial solvency proof attested by bank/CA.',
  },
];

export const PROCESSING_CELLS = [
  {
    id: 'infra_land',
    name: 'Infrastructure & Land Verification Cell',
    officerName: 'Rajesh Verma (Processing Officer)',
    officerUsername: 'processor1',
    focus: 'Land deeds, built-up area, fire safety NOC, and physical campus compliance.',
  },
  {
    id: 'faculty_academic',
    name: 'Faculty & Academic Scrutiny Cell',
    officerName: 'Dr. Meenakshi Iyer (Processing Officer)',
    officerUsername: 'processor1',
    focus: 'Faculty qualifications, cadre ratio, PhD norms, and approved intake verification.',
  },
  {
    id: 'legal_affiliation',
    name: 'Legal & Affiliation Verification Cell',
    officerName: 'Arvind Kulkarni (Processing Officer)',
    officerUsername: 'processor1',
    focus: 'University affiliation authenticity, trust/society registration, and document integrity.',
  },
  {
    id: 'financial_audit',
    name: 'Financial & Compliance Audit Cell',
    officerName: 'Priya Nair (Processing Officer)',
    officerUsername: 'processor1',
    focus: 'Endowment deposits, solvency certificates, and audited balance sheets.',
  },
];

export function classifyDocumentCategory(filename = '', text = '') {
  const fname = filename.toLowerCase();
  const combined = `${fname} ${text.toLowerCase()}`;

  // Check explicit filename/document type keywords first so "Sub-Registrar" doesn't match "registrar"
  if (fname.includes('land') || fname.includes('building') || combined.includes('land ownership') || combined.includes('survey no')) {
    return 'land_certificate';
  }
  if (fname.includes('lab') || combined.includes('laboratory infrastructure') || combined.includes('workstations')) {
    return 'laboratory_report';
  }
  if (fname.includes('faculty') || combined.includes('faculty details') || combined.includes('faculty roster') || combined.includes('cadre')) {
    return 'faculty_statement';
  }
  if (fname.includes('fire') || combined.includes('fire & life safety') || combined.includes('fire & safety') || combined.includes('fire noc')) {
    return 'fire_safety_noc';
  }
  if (fname.includes('endowment') || fname.includes('financial') || combined.includes('endowment') || combined.includes('fixed deposit')) {
    return 'financial_proof';
  }
  if (fname.includes('affiliation') || combined.includes('affiliation') || combined.includes('university')) {
    return 'affiliation_letter';
  }
  return 'supporting_document';
}

export function getCategoryMeta(categoryKey) {
  return (
    REQUIRED_DOCUMENT_CATEGORIES.find((cat) => cat.key === categoryKey) || {
      key: 'supporting_document',
      label: 'Supporting Document',
      shortLabel: 'Supporting',
      handbookRef: 'APH General Norms',
      description: 'Additional supporting compliance document.',
    }
  );
}
