# NirikshAI Sample Applications Manifest

> **SYNTHETIC — FOR TESTING ONLY**  
> All institutional names, AICTE Permanent IDs, faculty rosters, land survey numbers, and certificates in this directory are purely fictional synthetic records generated for automated verification and workflow testing.

## Summary of Applications & Expected Verification Results

| App ID | Folder | Institution | Programme | Ready for AICTE? | Expected Gate Status |
|---|---|---|---|---|---|
| APP-2026-0001 | `app-01-kaveri-engineering/` | Kaveri Institute of Engineering & Technology | Engineering and Technology | Yes | `ready` |
| APP-2026-0002 | `app-02-vindhya-pharmacy/` | Vindhya College of Pharmacy & Research | Pharmacy | No (Blocked) | `blocked_fraud_risk` |
| APP-2026-0003 | `app-03-nalanda-management/` | Nalanda School of Management & Analytics | Management | Yes | `ready` |
| APP-2026-0004 | `app-04-sahyadri-polytechnic/` | Sahyadri Polytechnic & Technical Academy | Engineering and Technology | Yes | `ready` |
| APP-2026-0005 | `app-05-deccan-technology/` | Deccan Valley Institute of Technology | Engineering and Technology | Yes | `ready` |
| APP-2026-0006 | `app-06-aravalli-mca/` | Aravalli Institute of Applied Sciences | Computer Applications (MCA) | Yes | `ready` |
| APP-2026-0007 | `app-07-godavari-architecture/` | Godavari Institute of Architecture & Design | Architecture and Planning | No (Blocked) | `blocked_fraud_risk` |

---

## Detailed Per-Application Breakdown & Intended Discrepancies

### APP-2026-0001 — Kaveri Institute of Engineering & Technology (`app-01-kaveri-engineering/`)
- **AICTE Code:** `1-458291021` | **Type:** Extension of Approval | **Programme:** Engineering and Technology
- **Expected Gate Status:** `ready` (Ready for AICTE: **YES**)
- **Expected Final Summary:** VERIFIED & READY FOR AICTE — All 6 mandatory document categories (6 total PDFs) passed AI PDF content verification, authority seal checks, and cross-document consistency screening with zero fraud or missing-data flags.

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Verified — Compliant** | AI verification passed for "04_laboratory_infrastructure_report.pdf" (Laboratory Infrastructure Report). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Verified — Compliant** | AI verification passed for "06_endowment_financial_proof.pdf" (Endowment & Financial Solvency Proof). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |

### APP-2026-0002 — Vindhya College of Pharmacy & Research (`app-02-vindhya-pharmacy/`)
- **AICTE Code:** `1-772910442` | **Type:** Increase in Intake | **Programme:** Pharmacy
- **Expected Gate Status:** `blocked_fraud_risk` (Ready for AICTE: **NO**)
- **Expected Final Summary:** BLOCKED FROM AICTE SUBMISSION — Fraud/Tampering Indicators Detected (3 document alert(s), 1 cross-document conflict(s)). The institution must remove/replace tampered or forged PDFs before forwarding to AICTE.
- **Missing Mandatory Documents:** Endowment & Financial Solvency Proof
- **Fraud / Tampering Alerts:**
  - `02_land_building_records.pdf`: PDF metadata or document body exhibits tampering signals (Unverified PDF Patcher v1.2 (Modified)).
  - `02_land_building_records.pdf`: Internal land area contradiction: document claims 3.2 Acres vs 2.15 Acres in different sections.
  - `02_land_building_records.pdf`: Conflicting Survey Numbers within the land certificate: 412/2 vs 418/1.
- **Cross-Document Discrepancies:**
  - **Land Area Discrepancy Across Documents:** Declared land area does not match across documents: 01_affiliation_letter_intake.pdf (3.2 Acres) vs 02_land_building_records.pdf (2.15 Acres).

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Fraud / Tampering Risk** | BLOCKED — FRAUD / TAMPERING ALERT in "02_land_building_records.pdf": PDF metadata or document body exhibits tampering signals (Unverified PDF Patcher v1.2 (Modified)). Internal land area contradiction: document claims 3.2 Acres vs 2.15 Acres in different sections. Conflicting Survey Numbers within the land certificate: 412/2 vs 418/1. The institution must replace this file with an authentic, untampered official PDF before submission to AICTE. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Faults / Missing Data Found** | ACTION REQUIRED for "03_faculty_details_roster.pdf": Missing authorized signatory signature or official issuing authority seal/stamp. Faculty shortfall: 8 faculty for 180 intake (ratio 1:22.5, violates 1:20 AICTE norm). Missing PhD senior cadre faculty or missing AICTE Faculty IDs. Please resolve these deficiencies and upload an updated PDF before submitting to AICTE. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Faults / Missing Data Found** | ACTION REQUIRED for "04_laboratory_infrastructure_report.pdf": Laboratory shortfall: 4 functional labs reported vs 6 required for sanctioned intake. Laboratory report has missing calibration certificate or omitted carpet/studio area measurements. Please resolve these deficiencies and upload an updated PDF before submitting to AICTE. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Faults / Missing Data Found** | ACTION REQUIRED for "05_fire_safety_noc.pdf": Missing authorized signatory signature or official issuing authority seal/stamp. Document validity or academic year is expired/outdated (31 Mar 2025 (EXPIRED)). Sprinkler pressure pump maintenance flagged as pending re-inspection. Please resolve these deficiencies and upload an updated PDF before submitting to AICTE. |

### APP-2026-0003 — Nalanda School of Management & Analytics (`app-03-nalanda-management/`)
- **AICTE Code:** `1-661209331` | **Type:** New Institution | **Programme:** Management
- **Expected Gate Status:** `ready` (Ready for AICTE: **YES**)
- **Expected Final Summary:** VERIFIED & READY FOR AICTE — All 6 mandatory document categories (6 total PDFs) passed AI PDF content verification, authority seal checks, and cross-document consistency screening with zero fraud or missing-data flags.

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Verified — Compliant** | AI verification passed for "04_laboratory_infrastructure_report.pdf" (Laboratory Infrastructure Report). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Verified — Compliant** | AI verification passed for "06_endowment_financial_proof.pdf" (Endowment & Financial Solvency Proof). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |

### APP-2026-0004 — Sahyadri Polytechnic & Technical Academy (`app-04-sahyadri-polytechnic/`)
- **AICTE Code:** `1-883412009` | **Type:** Extension of Approval | **Programme:** Engineering and Technology
- **Expected Gate Status:** `ready` (Ready for AICTE: **YES**)
- **Expected Final Summary:** VERIFIED & READY FOR AICTE — All 6 mandatory document categories (6 total PDFs) passed AI PDF content verification, authority seal checks, and cross-document consistency screening with zero fraud or missing-data flags.

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Verified — Compliant** | AI verification passed for "04_laboratory_infrastructure_report.pdf" (Laboratory Infrastructure Report). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Verified — Compliant** | AI verification passed for "06_endowment_financial_proof.pdf" (Endowment & Financial Solvency Proof). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |

### APP-2026-0005 — Deccan Valley Institute of Technology (`app-05-deccan-technology/`)
- **AICTE Code:** `1-552019884` | **Type:** Extension of Approval | **Programme:** Engineering and Technology
- **Expected Gate Status:** `ready` (Ready for AICTE: **YES**)
- **Expected Final Summary:** VERIFIED & READY FOR AICTE — All 6 mandatory document categories (6 total PDFs) passed AI PDF content verification, authority seal checks, and cross-document consistency screening with zero fraud or missing-data flags.

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Verified — Compliant** | AI verification passed for "04_laboratory_infrastructure_report.pdf" (Laboratory Infrastructure Report). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Verified — Compliant** | AI verification passed for "06_endowment_financial_proof.pdf" (Endowment & Financial Solvency Proof). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |

### APP-2026-0006 — Aravalli Institute of Applied Sciences (`app-06-aravalli-mca/`)
- **AICTE Code:** `1-334901275` | **Type:** Extension of Approval | **Programme:** Computer Applications (MCA)
- **Expected Gate Status:** `ready` (Ready for AICTE: **YES**)
- **Expected Final Summary:** VERIFIED & READY FOR AICTE — All 6 mandatory document categories (6 total PDFs) passed AI PDF content verification, authority seal checks, and cross-document consistency screening with zero fraud or missing-data flags.

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Verified — Compliant** | AI verification passed for "04_laboratory_infrastructure_report.pdf" (Laboratory Infrastructure Report). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Verified — Compliant** | AI verification passed for "06_endowment_financial_proof.pdf" (Endowment & Financial Solvency Proof). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |

### APP-2026-0007 — Godavari Institute of Architecture & Design (`app-07-godavari-architecture/`)
- **AICTE Code:** `1-994102857` | **Type:** Increase in Intake | **Programme:** Architecture and Planning
- **Expected Gate Status:** `blocked_fraud_risk` (Ready for AICTE: **NO**)
- **Expected Final Summary:** BLOCKED FROM AICTE SUBMISSION — Fraud/Tampering Indicators Detected (1 document alert(s), 1 cross-document conflict(s)). The institution must remove/replace tampered or forged PDFs before forwarding to AICTE.
- **Fraud / Tampering Alerts:**
  - `06_endowment_financial_proof.pdf`: Endowment deposit is held in a Private Individual account instead of the Institution/Trust name.
- **Cross-Document Discrepancies:**
  - **Sanctioned Intake Mismatch:** Conflicting intake figures across documents: 01_affiliation_letter_intake.pdf (120) vs 03_faculty_details_roster.pdf (80).

| Document File | Category | Expected Verdict | Expected Summary |
|---|---|---|---|
| `01_affiliation_letter_intake.pdf` | `affiliation_letter` | **Verified — Compliant** | AI verification passed for "01_affiliation_letter_intake.pdf" (University / Board Affiliation Letter). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `02_land_building_records.pdf` | `land_certificate` | **Verified — Compliant** | AI verification passed for "02_land_building_records.pdf" (Land & Building Certificate). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `03_faculty_details_roster.pdf` | `faculty_statement` | **Verified — Compliant** | AI verification passed for "03_faculty_details_roster.pdf" (Faculty Roster & Qualification Statement). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `04_laboratory_infrastructure_report.pdf` | `laboratory_report` | **Faults / Missing Data Found** | ACTION REQUIRED for "04_laboratory_infrastructure_report.pdf": Laboratory report has missing calibration certificate or omitted carpet/studio area measurements. Please resolve these deficiencies and upload an updated PDF before submitting to AICTE. |
| `05_fire_safety_noc.pdf` | `fire_safety_noc` | **Verified — Compliant** | AI verification passed for "05_fire_safety_noc.pdf" (Fire & Building Safety NOC). All extracted fields, authority signatures, and AICTE Approval Process Handbook norms are satisfied with no fraud or missing-data flags. |
| `06_endowment_financial_proof.pdf` | `financial_proof` | **Fraud / Tampering Risk** | BLOCKED — FRAUD / TAMPERING ALERT in "06_endowment_financial_proof.pdf": Endowment deposit is held in a Private Individual account instead of the Institution/Trust name. The institution must replace this file with an authentic, untampered official PDF before submission to AICTE. |

### Edge Case — `edge-case-unreadable/00_corrupted_blank_scan.pdf`
- **Expected Verdict:** `unreadable` (**No Extractable Text**)
- **Purpose:** Verifies graceful rejection / HTTP 422 handling for image-only or blank scans.
