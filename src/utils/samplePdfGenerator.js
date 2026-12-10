/**
 * Generates valid, inspectable PDF 1.4 files in-browser for testing & demonstration.
 * Includes a Clean Verified 5-document kit and 6 Problematic/Fraud/Missing-Data samples.
 */

function escapePdfText(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');
}

function buildPdfBytes(lines, info = {}) {
  const safeLines = lines.length > 0 ? lines : [' '];
  const linesPerPage = 44;
  const pages = [];
  for (let i = 0; i < safeLines.length; i += linesPerPage) {
    pages.push(safeLines.slice(i, i + linesPerPage));
  }

  // Object numbering:
  // 1: Catalog, 2: Pages, 3: Font, 4: Info, then for each page: contentObj, pageObj
  const objects = [];
  const pageObjIds = [];

  const firstPageObjId = 5;
  pages.forEach((_, idx) => {
    pageObjIds.push(firstPageObjId + idx * 2 + 1);
  });

  objects.push({
    id: 1,
    body: '<< /Type /Catalog /Pages 2 0 R >>',
  });
  objects.push({
    id: 2,
    body: `<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  });
  objects.push({
    id: 3,
    body: '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  });
  objects.push({
    id: 4,
    body: `<< /Title (${escapePdfText(info.title || 'AICTE Compliance Document')}) /Author (${escapePdfText(info.author || 'Institution Portal')}) /Producer (${escapePdfText(info.producer || 'NirikshAI Official Document Generator')}) /Creator (${escapePdfText(info.creator || 'NirikshAI')}) /CreationDate (${escapePdfText(info.creationDate || 'D:20261025103000+05\'30\'')}) >>`,
  });

  pages.forEach((pageLines, idx) => {
    const contentId = firstPageObjId + idx * 2;
    const pageId = contentId + 1;

    const ops = ['BT', '/F1 10.5 Tf', '50 770 Td', '15 TL'];
    pageLines.forEach((line, lineIdx) => {
      const prefix = lineIdx === 0 ? '' : 'T* ';
      ops.push(`${prefix}(${escapePdfText(line)}) Tj`);
    });
    ops.push('ET');
    const streamStr = ops.join('\n');

    objects.push({
      id: contentId,
      body: `<< /Length ${streamStr.length} >>\nstream\n${streamStr}\nendstream`,
    });
    objects.push({
      id: pageId,
      body: `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
    });
  });

  // Assemble PDF with accurate xref offsets
  let pdf = '%PDF-1.4\n';
  const offsets = [0]; // index 0 is free object

  for (const obj of objects) {
    offsets[obj.id] = pdf.length;
    pdf += `${obj.id} 0 obj\n${obj.body}\nendobj\n`;
  }

  const xrefOffset = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i <= objects.length; i++) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R /Info 4 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;

  return new TextEncoder().encode(pdf);
}

export function getSampleDocumentCatalog(ctx = {}) {
  const instName = (ctx.institutionName || 'Silver Fern Institute of Engineering').trim();
  const instCode = (ctx.institutionCode || '1-234567189').trim();
  const state = (ctx.state || 'Tamil Nadu').trim();
  const city = (ctx.city || 'Chennai').trim();
  const programme = (ctx.programme || 'Engineering and Technology').trim();

  return [
    // ── Clean / Compliant Kit ──────────────────────────────────────────
    {
      id: 'clean_affiliation',
      group: 'clean',
      category: 'affiliation_letter',
      fileName: 'Affiliation_Letter_Valid_2026.pdf',
      title: 'Valid University Affiliation Letter',
      badge: 'Clean / Verified',
      badgeTone: 'green',
      description: 'Valid 2026-27 university affiliation with matching institution code, 240 intake, and Registrar signature.',
      info: {
        title: 'University Affiliation Letter 2026-27',
        author: 'Anna Technical University Registrar',
        producer: 'University Digital Signer v4.2',
      },
      lines: [
        'OFFICE OF THE REGISTRAR - STATE TECHNICAL UNIVERSITY',
        'OFFICIAL AFFILIATION CONTINUATION LETTER (AY 2026-27)',
        '------------------------------------------------------------------------',
        `Reference No: STU/AFF/2026/${instCode}/4412`,
        'Issue Date: 12 Aug 2026 | Valid Until: 31 Jul 2027',
        '',
        `Institution Name: ${instName}`,
        `AICTE Permanent ID / Institution Code: ${instCode}`,
        `Location: ${city}, ${state}`,
        `Approved Programme: ${programme}`,
        'Sanctioned Intake: 240 Students (UG Engineering)',
        '',
        'Compliance Declarations:',
        '1. The institution holds valid provisional/permanent affiliation for Academic Year 2026-27.',
        '2. Declared campus land area of 5.20 Acres and built-up area of 14,800 sq.m verified.',
        '3. Minimum faculty strength of 28 full-time faculty confirmed for sanctioned intake of 240.',
        '4. All statutory AICTE Approval Process Handbook (Ch. 2, Sec. 2.4) conditions satisfied.',
        '',
        'Digitally Signed & Sealed by: Dr. R. Subramanian, Registrar',
        'Verification Seal: OFFICIAL UNIVERSITY SEAL VERIFIED',
      ],
    },
    {
      id: 'clean_land',
      group: 'clean',
      category: 'land_certificate',
      fileName: 'Land_Building_Certificate_Valid.pdf',
      title: 'Valid Land & Building Certificate',
      badge: 'Clean / Verified',
      badgeTone: 'green',
      description: 'Registered 5.20 Acres non-agricultural deed with 14,800 sq.m built-up area and Tahsildar certification.',
      info: {
        title: 'Land and Building Ownership Certificate',
        author: 'Revenue & Registration Department',
        producer: 'State e-Registration Portal',
      },
      lines: [
        'GOVERNMENT REVENUE & SUB-REGISTRAR OFFICE',
        'LAND OWNERSHIP & BUILT-UP AREA COMPLIANCE CERTIFICATE',
        '------------------------------------------------------------------------',
        `Certificate Ref: REV/LAND/2026/${instCode}/889`,
        'Registration Date: 18 Jul 2026 | Validity: Permanent Ownership Deed',
        '',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        `District / State: ${city}, ${state}`,
        'Survey No: 114/B, Contiguous Plot Category: Non-Agricultural Educational',
        'Total Land Area: 5.20 Acres',
        'Approved Built-up Area: 14,800 sq.m (Instructional + Admin + Amenities)',
        'Sanctioned Intake Supported: 240 Students',
        '',
        'Encumbrance Status: Free from all mortgages, liens, or litigation.',
        'Land Use Conversion Order: Approved for Technical Institution use (APH Ch. 3, Sec. 3.1).',
        '',
        'Authorized Signatory: Tahsildar & Sub-Registrar, Land Records',
        'Official Stamp: VERIFIED REVENUE SEAL',
      ],
    },
    {
      id: 'clean_faculty',
      group: 'clean',
      category: 'faculty_statement',
      fileName: 'Faculty_Roster_Statement_Valid.pdf',
      title: 'Valid Faculty Roster Statement',
      badge: 'Clean / Verified',
      badgeTone: 'green',
      description: '28 full-time faculty (6 PhDs, 22 M.Tech) for 240 intake (1:8.5 ratio) with valid AICTE Faculty IDs.',
      info: {
        title: 'Faculty Roster and Qualification Statement',
        author: 'Principal / Dean Office',
        producer: 'AICTE Faculty Portal Export',
      },
      lines: [
        `FACULTY ROSTER & CADRE QUALIFICATION STATEMENT - ${instName}`,
        '------------------------------------------------------------------------',
        `Reference No: FAC/AICTE/2026/${instCode}`,
        'Academic Year: 2026-27 | Valid Until: 30 Jun 2027',
        '',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        `Programme: ${programme}`,
        'Sanctioned Intake: 240 Students',
        'Total Full-Time Faculty: 28 Faculty Members',
        'Faculty-Student Ratio: 1:8.6 (Compliant with AICTE APH Ch. 4, Sec. 4.2)',
        'PhD Qualified Professors/Assoc. Professors: 6 PhDs',
        'PG Qualified Assistant Professors: 22 M.Tech / M.E.',
        '',
        'Sample Verified AICTE Faculty IDs:',
        '1. AICTE-FAC-104821 - Dr. S. Venkatesh (Professor, PhD)',
        '2. AICTE-FAC-104822 - Dr. K. Ananya (Professor, PhD)',
        '3. AICTE-FAC-104823 - Dr. M. Praveen (Assoc. Prof, PhD)',
        '4. AICTE-FAC-104824 - Prof. A. Deepika (Asst. Prof, M.Tech)',
        '',
        'Authorized Signatory: Principal & Head of Institution',
        'Institutional Seal: ATTESTED & VERIFIED',
      ],
    },
    {
      id: 'clean_fire',
      group: 'clean',
      category: 'fire_safety_noc',
      fileName: 'Fire_Safety_NOC_Valid_2028.pdf',
      title: 'Valid Fire & Building Safety NOC',
      badge: 'Clean / Verified',
      badgeTone: 'green',
      description: 'Unexpired Fire & Life Safety NOC valid through 2028, signed by Chief Fire Officer.',
      info: {
        title: 'Fire and Building Safety NOC',
        author: 'State Fire & Rescue Services',
        producer: 'Fire Dept Digital Registry',
      },
      lines: [
        'STATE FIRE & RESCUE SERVICES DEPARTMENT',
        'NO OBJECTION CERTIFICATE (FIRE & LIFE SAFETY)',
        '------------------------------------------------------------------------',
        `NOC Certificate No: FIRE/NOC/2026/${instCode}/319`,
        'Inspection Date: 05 Sep 2026 | Valid Until: 04 Sep 2028',
        '',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        `Premises Location: ${city}, ${state}`,
        'Built-up Area Inspected: 14,800 sq.m (Academic & Hostel Blocks)',
        '',
        'Safety Inspection Result:',
        '- Hydrant & sprinkler pressure test: PASSED',
        '- Emergency exits & staircase width compliance: PASSED',
        '- NBC Part IV & AICTE APH Ch. 3, Sec. 3.5 compliance: COMPLIANT',
        '',
        'Authorized Signatory: Chief Fire Officer, Municipal Fire Authority',
        'Official Stamp: STATE FIRE SERVICE VERIFIED SEAL',
      ],
    },
    {
      id: 'clean_financial',
      group: 'clean',
      category: 'financial_proof',
      fileName: 'Endowment_Financial_Proof_Valid.pdf',
      title: 'Valid Endowment & Solvency Proof',
      badge: 'Clean / Verified',
      badgeTone: 'green',
      description: 'Rs. 1,50,00,000 joint Fixed Deposit & audited solvency certificate attested by Bank Manager.',
      info: {
        title: 'Endowment Fund & Financial Solvency Certificate',
        author: 'State Bank Institutional Branch',
        producer: 'Bank Digital Attestation',
      },
      lines: [
        'NATIONALIZED BANK - INSTITUTIONAL ENDOWMENT & SOLVENCY CERTIFICATE',
        '------------------------------------------------------------------------',
        `Bank Ref No: SBI/ENDOW/2026/${instCode}/774`,
        'Issue Date: 20 Sep 2026 | Maturity / Valid Until: 20 Sep 2031',
        '',
        `Account / Trust Name: ${instName} Educational Trust`,
        `Institution Code: ${instCode}`,
        'Endowment Fixed Deposit Amount: Rs. 1,50,00,000 (1.50 Crore INR)',
        'Operational Reserve Liquidity: Rs. 85,00,000',
        'Joint Pledge Status: Pledged jointly with AICTE Regional Officer (APH Ch. 2, Sec. 2.8)',
        '',
        'Audited Balance Sheet Status: Surplus operational cashflow verified by Chartered Accountant.',
        '',
        'Authorized Signatory: Chief Bank Manager & Statutory Auditor',
        'Bank Seal: OFFICIAL BANK VERIFICATION STAMP',
      ],
    },

    // ── Problematic / Fraud / Missing-Data Sample Documents ──────────────
    {
      id: 'fraud_land_mismatch',
      group: 'problem',
      category: 'land_certificate',
      fileName: 'Land_Certificate_TAMPERED_Mismatch.pdf',
      title: 'Tampered Land Deed (Area & Survey Conflict)',
      badge: 'Fraud / Tampering',
      badgeTone: 'red',
      description: 'Summary claims 5.50 Acres, but Schedule B shows 1.85 Acres, conflicting Survey No., and suspicious PDF editor metadata.',
      info: {
        title: 'Land Ownership Certificate',
        author: 'Unknown Editor',
        producer: 'Unverified PDF Patcher v1.2 (Modified)',
        creator: 'Manual Text Overwrite Tool',
      },
      lines: [
        'LAND OWNERSHIP & BUILT-UP AREA CERTIFICATE',
        '------------------------------------------------------------------------',
        'Certificate Ref: REV/LAND/TEMP/000',
        'Registration Date: 11 Feb 2023 | Validity: Unconfirmed',
        '',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        'Executive Summary Total Land Area: 5.50 Acres',
        'Survey No (Header): 114/B',
        '',
        '--- SCHEDULE B: ACTUAL REGISTERED LAND PARCEL ---',
        'Measured Registered Area: 1.85 Acres',
        'Survey No (Schedule B): 88/A (Disputed Agricultural Parcel)',
        'Approved Built-up Area: 4,200 sq.m (Insufficient for 240 intake)',
        'Encumbrance Note: Land partially mortgaged under commercial loan.',
        '',
        'Note: Document values altered after initial export.',
      ],
    },
    {
      id: 'fraud_affiliation_forged',
      group: 'problem',
      category: 'affiliation_letter',
      fileName: 'Affiliation_Letter_FORGED_InvalidCode.pdf',
      title: 'Forged Affiliation Letter (Code & Seal Fault)',
      badge: 'Fraud Risk',
      badgeTone: 'red',
      description: 'Invalid placeholder Ref No., wrong Institution Code (1-999999999), outdated AY 2022-23, and no Registrar signature.',
      info: {
        title: 'Affiliation Letter Draft',
        author: 'Anonymous',
        producer: 'PDF Editor Patcher',
      },
      lines: [
        'PROVISIONAL UNIVERSITY AFFILIATION LETTER',
        '------------------------------------------------------------------------',
        'Reference No: UNIV/FAKE/000',
        'Issue Date: 05 Jun 2022 | Academic Year: 2022-23',
        '',
        `Institution Name: ${instName}`,
        'AICTE Institution Code: 1-999999999',
        'Sanctioned Intake: 360 Students',
        'Declared Land Area: 6.00 Acres',
        '',
        'Status: Provisional draft copy - NOT FOR OFFICIAL SUBMISSION.',
        'Registrar Signature: [MISSING SIGNATURE]',
        'University Seal: [MISSING OFFICIAL SEAL]',
      ],
    },
    {
      id: 'missing_fire_expired',
      group: 'problem',
      category: 'fire_safety_noc',
      fileName: 'Fire_Safety_NOC_EXPIRED_NoSeal.pdf',
      title: 'Expired Fire NOC (Missing Authority Seal)',
      badge: 'Expired / Incomplete',
      badgeTone: 'amber',
      description: 'Expired on 14 Feb 2025 and missing Chief Fire Officer signature & official stamp.',
      info: {
        title: 'Fire Safety NOC 2024',
        author: 'Local Fire Station',
        producer: 'Scanner Utility',
      },
      lines: [
        'MUNICIPAL FIRE & SAFETY NOC',
        '------------------------------------------------------------------------',
        `NOC Certificate No: FIRE/2024/${instCode}/091`,
        'Inspection Date: 15 Feb 2024 | Valid Until: 14 Feb 2025 (EXPIRED)',
        '',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        'Remarks: Sprinkler pressure pump maintenance pending re-inspection.',
        '',
        'Authorized Signatory: [PENDING SIGNATURE]',
        'Official Stamp: [NO SEAL ATTACHED]',
      ],
    },
    {
      id: 'missing_faculty_shortfall',
      group: 'problem',
      category: 'faculty_statement',
      fileName: 'Faculty_Statement_INCOMPLETE_Shortfall.pdf',
      title: 'Incomplete Faculty Roster (Shortfall & No PhDs)',
      badge: 'Missing Data',
      badgeTone: 'amber',
      description: 'Lists only 11 faculty for 240 intake (violates 1:20 ratio), 0 PhDs reported, and missing AICTE Faculty IDs.',
      info: {
        title: 'Faculty Roster Incomplete',
        author: 'Admin Desk',
        producer: 'Spreadsheet Export',
      },
      lines: [
        `FACULTY ROSTER STATEMENT - ${instName}`,
        '------------------------------------------------------------------------',
        'Academic Year: 2026-27',
        `Institution Name: ${instName}`,
        `Institution Code: ${instCode}`,
        'Sanctioned Intake: 240 Students',
        'Total Full-Time Faculty: 11 Faculty Members',
        'PhD Qualified Faculty: 0 PhDs (Missing mandatory senior cadre)',
        'AICTE Faculty IDs: Not Provided / Pending Registration',
        '',
        'Signatory: Administrative Clerk (Principal attestation missing)',
      ],
    },
    {
      id: 'deficient_financial',
      group: 'problem',
      category: 'financial_proof',
      fileName: 'Endowment_Proof_DEFICIENT_LowBalance.pdf',
      title: 'Deficient Endowment Proof (Low Balance)',
      badge: 'Non-Compliant',
      badgeTone: 'amber',
      description: 'Fixed deposit is only Rs. 35,00,000 (below Rs. 1 Cr norm) and pledged to an individual instead of the Trust.',
      info: {
        title: 'Financial Solvency Certificate',
        author: 'Branch Office',
        producer: 'PDF Export',
      },
      lines: [
        'BANK FIXED DEPOSIT & SOLVENCY STATEMENT',
        '------------------------------------------------------------------------',
        'Bank Ref No: BANK/FD/2026/112',
        'Issue Date: 01 Oct 2026 | Valid Until: 01 Oct 2027',
        '',
        'Account Holder: Private Individual Account (Not Institution Trust)',
        `Institution Code: ${instCode}`,
        'Endowment Fixed Deposit Amount: Rs. 35,00,000 (35 Lakhs INR)',
        'Joint AICTE Pledge: Not Pledged',
        '',
        'Bank Manager Attestation: Missing Official Bank Stamp',
      ],
    },
    {
      id: 'unreadable_scan',
      group: 'problem',
      category: 'supporting_document',
      fileName: 'Corrupted_Blank_Scan.pdf',
      title: 'Unreadable / Blank Scan PDF',
      badge: 'No Extractable Text',
      badgeTone: 'red',
      description: 'Simulates an un-OCR-ed blank/corrupted PDF with zero extractable text.',
      info: {
        title: 'Scanned Document',
        author: 'Scanner',
        producer: 'Raw Image Scan',
      },
      lines: [],
      blankScan: true,
    },
  ];
}

export function createSamplePdfFile(sampleSpec) {
  const bytes = sampleSpec.blankScan
    ? new TextEncoder().encode(
        '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n',
      )
    : buildPdfBytes(sampleSpec.lines, sampleSpec.info);

  return new File([bytes], sampleSpec.fileName, { type: 'application/pdf' });
}

export function downloadSamplePdf(sampleSpec) {
  const file = createSamplePdfFile(sampleSpec);
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = sampleSpec.fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
