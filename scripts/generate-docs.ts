import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  HeadingLevel,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';

const MAROON = '#8C003B';
const MAROON_HEX = '8C003B';
const GOLD = '#DD9933';
const GOLD_HEX = 'DD9933';
const CHARCOAL = '#191919';
const CHARCOAL_HEX = '191919';
const MUTED = '#525252';
const MUTED_HEX = '525252';
const ALABASTER = '#F7F6F4';
const ALABASTER_HEX = 'F7F6F4';
const BORDER_COLOR = '#D6D3CE';
const BORDER_HEX = 'D6D3CE';
const CODE_BG = '#F4F2EE';
const CODE_BG_HEX = 'F4F2EE';

type ContentBlock =
  | { type: 'h1'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'p'; text: string }
  | { type: 'bullet'; items: Array<{ lead?: string; text: string }> }
  | { type: 'numbered'; items: Array<{ lead?: string; text: string }> }
  | { type: 'table'; headers: string[]; rows: string[][]; colWeights?: number[] }
  | { type: 'diagram'; title: string; lines: string[] };

interface AcademicDoc {
  fileBase: string;
  title: string;
  subtitle: string;
  standard: string;
  version: string;
  compact?: boolean;
  metaRows?: Array<[string, string, string, string]>;
  docxMetaRows?: Array<[string, string, string, string]>;
  blocks: ContentBlock[];
}

const DOCUMENTS: AcademicDoc[] = [
  {
    fileBase: 'SRS',
    title: 'Software Requirements Specification (SRS)',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'IEEE Std 830-1998',
    version: 'Version 2.0 (Academic Submission)',
    blocks: [
      { type: 'h1', text: '1. Introduction & Project Overview' },
      {
        type: 'p',
        text: 'The Centralized Clinic Information System (CCIS) is a three-tier web application engineered for USTED Health Services at the University of Skills Training and Entrepreneurial Development (Kumasi/Tanoso and Asante-Mampong Campuses, Ghana). The platform serves students, university staff, front-desk officers, medical doctors, pharmacists, and clinic administrators. All operational, clinical, pharmacy, notification, and governance records persist in a normalized SQLite relational database accessed exclusively through Prisma ORM and an Express.js REST API.',
      },
      { type: 'h2', text: '1.1 Problem Statement' },
      {
        type: 'p',
        text: 'University campus clinics relying on paper folders and manual registers experience prolonged patient waiting times, duplicate or misplaced medical files, limited queue visibility between reception and consultation rooms, manual prescription handoffs, pharmacy stockouts without proactive reorder warnings, and missed follow-up appointments.',
      },
      { type: 'h2', text: '1.2 Project Aim' },
      {
        type: 'p',
        text: 'To design, implement, verify, and document a secure, centralized healthcare management and clinical records suite that digitizes end-to-end USTED outpatient workflows from patient registration and live queueing through clinical consultation, pharmacy dispensing, and automated SMS notifications.',
      },
      { type: 'h2', text: '1.3 Specific Objectives' },
      {
        type: 'numbered',
        items: [
          {
            text: 'Implement unique patient numbering (CCIS-PT-YYYY-XXXX) and manual-review duplicate screening during walk-in and self-service registration.',
          },
          {
            text: 'Provide real-time daily clinic queueing with strictly enforced state transitions (Booked -> Checked In -> In Consultation -> Completed).',
          },
          {
            text: 'Deliver a structured clinical consultation workspace capturing physiological vital signs, server-validated BMI indicators, SOAP notes, WHO ICD-10 diagnoses, and non-destructive audited clinical amendments.',
          },
          {
            text: 'Connect clinicians directly to the USTED Campus Pharmacy through multi-item electronic prescriptions, atomic stock depletion, partial and backorder dispensing, and low-stock threshold alerts.',
          },
          {
            text: 'Integrate a swappable SMS gateway sandbox (Twilio test/sandbox and deterministic Mock adapter) supporting Ghanaian E.164 (+233) mobile number normalization and persistent SQLite notification logs.',
          },
        ],
      },
      { type: 'h2', text: '1.4 Project Scope' },
      {
        type: 'bullet',
        items: [
          {
            lead: 'In Scope:',
            text: 'Patient self-registration and walk-in registration, duplicate screening, online and front-desk appointment booking, live clinic queue, SOAP consultations, vitals and BMI calculation, validated WHO ICD-10 coding, controlled clinical amendments, electronic prescriptions, pharmacy catalogue and inventory dispensing, patient self-service portal, SMS sandbox notifications, five-role RBAC, immutable audit logging, and automated integration testing.',
          },
          {
            lead: 'Out of Scope:',
            text: 'Payment and billing gateways, NHIS/private insurance claims processing, external hospital EHR federation, and live clinical regulatory certification.',
          },
        ],
      },
      { type: 'h1', text: '2. Functional Requirements Summary' },
      {
        type: 'bullet',
        items: [
          {
            lead: 'FR-01 (Patient Registration & Duplicate Screening):',
            text: 'Capture legal and preferred name, date of birth, gender, Ghanaian mobile number, hall/campus address, USTED Campus ID, category (STUDENT/STAFF), and emergency contact; assign a unique CCIS-PT-YYYY-XXXX number; screen potential duplicates by legal name, Campus ID, or normalized phone without automatic record merging.',
          },
          {
            lead: 'FR-02 (Appointment & Queue Management):',
            text: 'Prevent overlapping clinician slot bookings on the backend; enforce appointment states (Booked -> Checked In -> In Consultation -> Completed, plus Cancelled); synchronize live queue positions automatically between reception and consulting doctors.',
          },
          {
            lead: 'FR-03 (Clinical Consultations & Vitals/BMI):',
            text: 'Record blood pressure, heart rate, temperature, SpO2, height, and weight; compute BMI = Weight(kg) / Height(m)^2 with physiological bounds validation (presented strictly as an anthropometric indicator, never as a medical diagnosis); capture structured SOAP notes and validated WHO ICD-10 primary, secondary, and differential diagnoses.',
          },
          {
            lead: 'FR-04 (Controlled Clinical Amendments):',
            text: 'Prohibit deletion (HTTP 405 Method Not Allowed) and silent overwrites of finalized consultation records; require written clinical justification (minimum 10 characters) and persist atomic ConsultationAmendment and AuditLog records while preserving the original finalized text intact.',
          },
          {
            lead: 'FR-05 (Electronic Prescriptions & Pharmacy Dispensing):',
            text: 'Author multi-item prescriptions from consultations; validate live stock prior to dispensing; support full fulfillment, partial dispensing, and Pending Backorder states; deduct inventory atomically inside database transactions; trigger non-confidential SMS collection alerts upon fulfillment.',
          },
          {
            lead: 'FR-06 (Patient Self-Service Portal & SMS Sandbox):',
            text: 'Allow authenticated patients to book or cancel eligible appointments, update permitted contact information, review their own clinical summaries and prescription readiness, and view Ghanaian E.164 SMS logs without exposing confidential diagnostic details via SMS.',
          },
        ],
      },
      { type: 'h1', text: '3. Non-Functional Requirements' },
      {
        type: 'bullet',
        items: [
          {
            lead: 'Performance:',
            text: 'At least 95% of clinical API responses complete within 250 ms under campus network conditions (verified via automated Supertest timing assertions).',
          },
          {
            lead: 'Security & Privacy:',
            text: 'JWT Bearer authentication, bcrypt password hashing (10 salt rounds), server-side RBAC enforcement on all protected routes, Zod schema validation, parameterized Prisma queries, non-wildcard CORS configuration, and zero API secrets exposed in frontend bundles.',
          },
          {
            lead: 'Institutional Design & Responsiveness:',
            text: 'Official USTED brand identity — Maroon (#8C003B), Gold (#DD9933 / #FFC712), Charcoal Ink (#191919), White (#FFFFFF), and Alabaster (#F7F6F4) — with Fraunces display typography, Plus Jakarta Sans UI typography, IBM Plex Mono tabular clinical metrics, and responsive layouts from 375 px mobile to 1440 px desktop.',
          },
          {
            lead: 'Data Integrity & Governance:',
            text: 'SQLite foreign-key enforcement, composite uniqueness constraints, atomic prisma.$transaction boundaries, and immutable system-wide audit trails.',
          },
        ],
      },
      { type: 'h1', text: '4. User Roles and Permissions Matrix' },
      {
        type: 'table',
        headers: ['System Capability', 'Patient', 'Receptionist', 'Doctor', 'Pharmacist', 'Admin'],
        colWeights: [2.8, 0.9, 1.0, 1.0, 1.0, 1.0],
        rows: [
          ['Self-Register & Login', 'Yes', 'Login', 'Login', 'Login', 'Login'],
          ['Walk-In Registration & Duplicate Screen', 'No', 'Yes', 'No', 'No', 'Yes'],
          ['Book / Cancel Appointments', 'Own Only', 'All', 'View', 'No', 'All'],
          ['Check In Patients & Manage Queue', 'No', 'Yes', 'Summon', 'No', 'Yes'],
          ['Record Vitals, SOAP & ICD-10', 'Read Own', 'No', 'Yes', 'No', 'Read / Manage'],
          ['Controlled Clinical Amendments', 'Read Own', 'No', 'Yes', 'No', 'Yes'],
          ['Author Electronic Prescriptions', 'Read Own', 'No', 'Yes', 'Read', 'Read'],
          ['Dispense & Manage Medicine Stock', 'No', 'No', 'Read Catalogue', 'Yes', 'Yes'],
          ['Manage Users, Roles & Audit Logs', 'No', 'No', 'No', 'No', 'Yes'],
        ],
      },
    ],
  },
  {
    fileBase: 'Architecture-and-Diagrams',
    title: 'System Architecture & UML Design Document',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'Three-Tier Architecture & UML 2.5 Specification',
    version: 'Version 2.0 (Academic Submission)',
    blocks: [
      { type: 'h1', text: '1. Three-Tier Layered Architecture' },
      {
        type: 'numbered',
        items: [
          {
            lead: 'Tier 1 — Presentation Layer (React 19 + TypeScript + Vite + Tailwind CSS):',
            text: 'Delivers five role-specific responsive workspaces (Patient Portal, Receptionist Queue, Doctor Consultation, Pharmacist Dispensing, and Administrator Console), client-side form validation via React Hook Form, and an Axios HTTP client carrying JWT Bearer tokens.',
          },
          {
            lead: 'Tier 2 — Application & Business Logic Layer (Node.js + Express.js + TypeScript):',
            text: 'Encapsulates REST API route controllers, JWT authentication and RBAC authorization middleware, Zod request validators, BMI and Ghanaian phone normalizers, audit logging services, and the swappable SMS notification adapter (MockSmsProvider / TwilioSmsProvider).',
          },
          {
            lead: 'Tier 3 — Database & External Service Layer (SQLite + Prisma ORM + Twilio Sandbox):',
            text: 'Provides normalized relational persistence in prisma/data/ccis.db, relational foreign-key constraints, atomic transactions (prisma.$transaction), and outbound Twilio REST API integration for sandbox SMS dispatch.',
          },
        ],
      },
      { type: 'h1', text: '2. SQLite Deployment, Backup & Concurrency Design' },
      {
        type: 'bullet',
        items: [
          {
            lead: 'Persistent Volume Storage:',
            text: 'Store prisma/data/ccis.db on persistent host storage outside ephemeral container layers; exclude runtime .db files containing patient records from Git via .gitignore.',
          },
          {
            lead: 'Automated Online Backups:',
            text: 'Execute daily SQLite online snapshots (sqlite3 ccis.db ".backup backup.db") prior to encrypted off-host archival without requiring clinic downtime.',
          },
          {
            lead: 'Transactional Concurrency Control:',
            text: 'SQLite supports concurrent readers with serialized writers. CCIS encloses pharmacy stock depletion, dispensing record creation, queue position allocation, and controlled clinical amendments inside explicit prisma.$transaction blocks to prevent race-induced negative stock or inconsistent states.',
          },
        ],
      },
      { type: 'h1', text: '3. Swappable SMS Gateway Sandbox Architecture' },
      {
        type: 'bullet',
        items: [
          {
            lead: 'Service Modules:',
            text: 'server/src/services/sms/{phone-number.util.ts, sms.provider.ts, mock-sms.provider.ts, twilio.provider.ts, sms.service.ts}.',
          },
          {
            lead: 'Backend Provider Toggle:',
            text: 'Controlled exclusively via server environment variable SMS_PROVIDER=mock|twilio; no SMS credentials ever reach the browser.',
          },
          {
            lead: 'Ghanaian E.164 Normalization:',
            text: 'Valid local Ghanaian prefixes (024, 054, 055, 059, 020, 050, 027, 057, 026, 056, 023, 028) normalize deterministically to +233XXXXXXXXX, while already normalized +233 numbers are preserved without double-prepending.',
          },
          {
            lead: 'Non-Blocking Fault Tolerance:',
            text: 'External SMS errors are recorded in SMSLog with deliveryStatus = FAILED without interrupting appointment booking, check-in, or medication dispensing.',
          },
        ],
      },
      { type: 'h1', text: '4. UML Use Case Overview' },
      {
        type: 'table',
        headers: ['Primary Actor', 'Authorized System Use Cases', 'External Trigger'],
        colWeights: [1.3, 3.2, 1.3],
        rows: [
          ['Patient (Student / Staff)', 'UC-01 Register & Update Contact Profile; UC-02 Book / Cancel Appointment; UC-03 View Own Medical History & Prescriptions', 'SMS Confirmation on UC-02'],
          ['Receptionist', 'UC-04 Walk-In Registration & Duplicate Screening; UC-05 Check In Patient & Manage Daily Waiting Queue', 'SMS Queue Notice on UC-05'],
          ['Medical Doctor', 'UC-06 Summon Patient & Record Vitals/BMI; UC-07 Record SOAP & ICD-10 Diagnoses; UC-08 Controlled Clinical Amendment; UC-09 Author E-Prescription', 'Routes Rx to Pharmacy Queue'],
          ['Pharmacist', 'UC-10 Dispense Prescription & Deplete Inventory; UC-11 Manage Medicine Catalogue & Low-Stock Alerts', 'SMS Collection Alert on UC-10'],
          ['Administrator', 'UC-12 Provision Staff Accounts, Assign Roles, View Clinical/Pharmacy Analytics & Inspect Immutable Audit Logs', 'System Governance'],
        ],
      },
      { type: 'h1', text: '5. Entity Relationship Diagram (ERD Blueprint)' },
      {
        type: 'diagram',
        title: 'Relational Entity Cardinality (SQLite / Prisma Schema)',
        lines: [
          'User (1) -------- (0..1) Patient                [Account ownership]',
          'Patient (1) ----- (0..N) Appointment            [Books scheduled / walk-in visits]',
          'User/Doctor (1) - (0..N) Appointment            [Assigned consulting clinician]',
          'Appointment (1) - (0..1) Consultation           [Produces clinical encounter]',
          'Consultation (1)- (0..1) VitalSigns             [Records BP, HR, Temp, SpO2, BMI]',
          'Consultation (1)- (0..N) Diagnosis              [WHO ICD-10 coded diagnoses]',
          'Consultation (1)- (0..N) ConsultationAmendment  [Non-destructive audited addenda]',
          'Consultation (1)- (0..N) Prescription           [Electronic prescription header]',
          'Prescription (1)- (1..N) PrescriptionItem       [Individual prescribed medicines]',
          'Medicine (1) ---- (0..N) PrescriptionItem       [Referenced formulary stock item]',
          'Prescription (1)- (0..N) DispensingRecord       [Transactional dispense snapshots]',
          'Medicine (1) ---- (0..N) StockMovement          [Restock / dispense ledger]',
          'User (1) -------- (0..N) AuditLog               [Immutable system governance log]',
          'Patient (1) ----- (0..N) SMSLog                 [Deduplicated SMS notification log]',
        ],
      },
      { type: 'h1', text: '6. Sequence Flow: Clinical Consultation & Controlled Amendment' },
      {
        type: 'diagram',
        title: 'End-to-End Sequence (Doctor UI -> Express API -> SQLite/Prisma)',
        lines: [
          '1. Doctor -> UI:   Enter Vitals (BP, HR, Temp, SpO2, Height, Weight), SOAP & ICD-10',
          '2. UI -> API:      POST /api/consultations { finalize: true, vitals, diagnoses }',
          '3. API Guard:      Verify JWT, DOCTOR role, WHO ICD-10 code validity & BMI bounds',
          '4. API -> SQLite:  $transaction -> Save Consultation(FINALIZED), VitalSigns,',
          '                   Diagnoses, mark Appointment(COMPLETED), insert AuditLog',
          '5. API -> UI:      HTTP 201 Created (Consultation locked against silent overwrite)',
          '',
          '--- Subsequent Controlled Amendment Request ---',
          '6. Doctor -> UI:   Select finalized record, pick field, enter justification (>=10 chars)',
          '7. UI -> API:      PUT /api/consultations/:id/amend { fieldChanged, updatedValue, reason }',
          '8. API -> SQLite:  $transaction -> Preserve original Consultation value untouched,',
          '                   insert ConsultationAmendment(previousValue, updatedValue, reason),',
          '                   insert AuditLog(CONSULTATION_AMENDED)',
          '9. API -> UI:      HTTP 201 Created (Full immutable revision history returned)',
        ],
      },
      { type: 'h1', text: '7. Operational State Machines' },
      {
        type: 'diagram',
        title: 'Appointment & Prescription Lifecycle State Transitions',
        lines: [
          '[APPOINTMENT LIFECYCLE]',
          '  [*] --> BOOKED',
          '  BOOKED -----------(Reception Check-In)----------> CHECKED_IN',
          '  BOOKED -----------(Patient / Reception Cancel)--> CANCELLED --> [*]',
          '  CHECKED_IN -------(Doctor Summon)---------------> IN_CONSULTATION',
          '  CHECKED_IN -------(Reception / Admin Cancel)----> CANCELLED --> [*]',
          '  IN_CONSULTATION --(Doctor Finalize Encounter)---> COMPLETED --> [*]',
          '',
          '[PRESCRIPTION DISPENSING LIFECYCLE]',
          '  [*] --> PENDING',
          '  PENDING --------------(Partial Stock Dispensed)-----> PARTIALLY_DISPENSED',
          '  PENDING --------------(Insufficient Stock Flagged)--> PENDING_BACKORDER',
          '  PENDING --------------(Full Quantity + SMS Sent)----> FULFILLED --> [*]',
          '  PARTIALLY_DISPENSED --(Remaining + SMS Sent)--------> FULFILLED --> [*]',
          '  PARTIALLY_DISPENSED --(Remaining Out of Stock)------> PENDING_BACKORDER',
          '  PENDING_BACKORDER ----(Restock + Full Dispense)-----> FULFILLED --> [*]',
        ],
      },
    ],
  },
  {
    fileBase: 'Database-and-API',
    title: 'Database Design, Data Dictionary & REST API Reference',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'Relational Schema (SQLite / Prisma) & RESTful API Contract',
    version: 'Version 2.0 (Academic Submission)',
    blocks: [
      { type: 'h1', text: '1. Normalized SQLite Schema & Data Dictionary' },
      {
        type: 'p',
        text: 'CCIS persists all application data exclusively in SQLite via Prisma ORM (schema defined in prisma/schema.prisma, persistent database stored at prisma/data/ccis.db). All 14 relational tables enforce referential integrity, domain uniqueness, and query indexing.',
      },
      {
        type: 'table',
        headers: ['Table Name', 'Primary Key', 'Constraints & Indexes', 'Operational Purpose'],
        colWeights: [1.75, 0.75, 1.9, 2.1],
        rows: [
          ['User', 'id (cuid)', 'Unique email, Unique staffId, Index role', 'User credentials (bcrypt 10 rounds) and five-role RBAC assignment'],
          ['Patient', 'id (cuid)', 'Unique patientNumber, campusId, userId; Index normalizedPhone, legalName', 'Centralized USTED student and staff demographics and emergency contacts'],
          ['Appointment', 'id (cuid)', 'Unique appointmentNumber; FK patientId, doctorId; Index (appointmentDate, status)', 'Scheduled and walk-in clinic visits with live daily queue positions'],
          ['Consultation', 'id (cuid)', 'Unique FK appointmentId; FK patientId, doctorId', 'Structured SOAP clinical documentation (DRAFT / FINALIZED)'],
          ['VitalSigns', 'id (cuid)', 'Unique FK consultationId; FK recordedById', 'Physiological vital signs and server-validated BMI indicator'],
          ['Diagnosis', 'id (cuid)', 'FK consultationId; Index icd10Code', 'Validated WHO ICD-10 primary, secondary, and differential diagnoses'],
          ['ConsultationAmendment', 'id (cuid)', 'FK consultationId, amendedById', 'Non-destructive versioned addenda preserving original clinical text'],
          ['Medicine', 'id (cuid)', 'Unique medicineCode; Index name, availableQuantity', 'USTED campus pharmacy formulary, stock levels, reorder levels, expiries'],
          ['Prescription', 'id (cuid)', 'Unique prescriptionNumber; FK consultationId, patientId, doctorId', 'Electronic prescription header and fulfillment lifecycle state'],
          ['PrescriptionItem', 'id (cuid)', 'FK prescriptionId, medicineId', 'Individual prescribed medicines, dosage instructions, dispensed progress'],
          ['DispensingRecord', 'id (cuid)', 'FK prescriptionId, prescriptionItemId, medicineId, pharmacistId', 'Transactional dispensing ledger with stock before/after snapshots'],
          ['StockMovement', 'id (cuid)', 'FK medicineId, performedById', 'Complete inventory restock, dispense, and manual adjustment ledger'],
          ['AuditLog', 'id (cuid)', 'FK userId; Index (entityType, entityId)', 'Immutable system-wide governance, security, and compliance audit trail'],
          ['SMSLog', 'id (cuid)', 'FK patientId; Unique deduplicationKey', 'Outbound SMS delivery and simulation log (MOCK / TWILIO)'],
        ],
      },
      { type: 'h1', text: '2. REST API Endpoint Reference' },
      { type: 'h2', text: '2.1 Authentication Endpoints' },
      {
        type: 'bullet',
        items: [
          { lead: 'POST /api/auth/register:', text: 'Public USTED student/staff patient self-registration (HTTP 201).' },
          { lead: 'POST /api/auth/login:', text: 'Authenticate credentials and issue signed Bearer JWT (HTTP 200).' },
          { lead: 'POST /api/auth/logout:', text: 'Record authenticated sign-out audit event (HTTP 200).' },
          { lead: 'GET /api/auth/me:', text: 'Return active user profile and linked patient record (HTTP 200).' },
          { lead: 'GET /api/auth/doctors:', text: 'List active clinic clinicians and specializations (HTTP 200).' },
        ],
      },
      { type: 'h2', text: '2.2 Patient Registry & Duplicate Screening' },
      {
        type: 'bullet',
        items: [
          { lead: 'GET /api/patients/search?q=:', text: 'Search patients by name, USTED Campus ID, phone, or CCIS patient number (RECEPTIONIST, DOCTOR, PHARMACIST, ADMIN).' },
          { lead: 'POST /api/patients/check-duplicates:', text: 'Run non-merging duplicate detection prior to walk-in registration (RECEPTIONIST, ADMIN).' },
          { lead: 'POST /api/patients:', text: 'Register walk-in patient and generate CCIS-PT-YYYY-XXXX (RECEPTIONIST, ADMIN).' },
          { lead: 'GET /api/patients & GET /api/patients/:id:', text: 'Retrieve directory or individual patient profile with ownership and RBAC guards.' },
          { lead: 'PUT /api/patients/:id:', text: 'Update permitted contact details (PATIENT own record only; RECEPTIONIST, DOCTOR, ADMIN).' },
        ],
      },
      { type: 'h2', text: '2.3 Appointments & Live Clinic Queue' },
      {
        type: 'bullet',
        items: [
          { lead: 'GET /api/appointments/slots?doctorId=&date=:', text: 'Return real-time 30-minute slot availability for a selected clinician.' },
          { lead: 'POST /api/appointments:', text: 'Book appointment with backend slot overlap prevention and SMS confirmation.' },
          { lead: 'GET /api/appointments & GET /api/appointments/:id:', text: 'Role-scoped appointment directory and visit details.' },
          { lead: 'PATCH /api/appointments/:id/check-in:', text: 'Transition BOOKED -> CHECKED_IN, assign daily queue position, and dispatch SMS (RECEPTIONIST, ADMIN).' },
          { lead: 'PATCH /api/appointments/:id/summon:', text: 'Transition CHECKED_IN -> IN_CONSULTATION (DOCTOR, ADMIN).' },
          { lead: 'PATCH /api/appointments/:id/complete:', text: 'Transition IN_CONSULTATION -> COMPLETED (DOCTOR, ADMIN).' },
          { lead: 'PATCH /api/appointments/:id/cancel:', text: 'Cancel eligible appointment (PATIENT own BOOKED, RECEPTIONIST, ADMIN).' },
          { lead: 'GET /api/queue/today & GET /api/queue/doctor/:doctorId:', text: 'Live clinic-wide and doctor-specific waiting queues.' },
        ],
      },
      { type: 'h2', text: '2.4 Clinical Consultations, Vitals, ICD-10 & Amendments' },
      {
        type: 'bullet',
        items: [
          { lead: 'GET /api/consultations/icd10?q=:', text: 'Query searchable validated WHO ICD-10 campus diagnostic dataset.' },
          { lead: 'POST /api/consultations:', text: 'Create/update draft or finalize consultation with vitals, server-computed BMI, and diagnoses (DOCTOR, ADMIN).' },
          { lead: 'GET /api/consultations/:id & /patient/:patientId:', text: 'Inspect clinical history (DOCTOR, ADMIN, or owning PATIENT).' },
          { lead: 'POST / GET /api/consultations/:id/vitals & /diagnoses:', text: 'Record or retrieve structured vital signs and ICD-10 diagnoses.' },
          { lead: 'PUT /api/consultations/:id/amend:', text: 'Record controlled non-destructive amendment with justification and audit entry (DOCTOR, ADMIN).' },
          { lead: 'DELETE /api/consultations/:id:', text: 'Permanently blocked (HTTP 405 Method Not Allowed) to guarantee medical record immutability.' },
        ],
      },
      { type: 'h2', text: '2.5 Prescriptions, Pharmacy, SMS & Administration' },
      {
        type: 'bullet',
        items: [
          { lead: 'Prescriptions:', text: 'POST/GET /api/prescriptions, GET /api/prescriptions/:id, GET /api/prescriptions/patient/:patientId.' },
          { lead: 'Pharmacy & Inventory:', text: 'GET /api/pharmacy/queue, GET/POST/PUT /api/pharmacy/medicines, POST /api/pharmacy/dispense, GET /api/pharmacy/inventory, GET /api/pharmacy/low-stock.' },
          { lead: 'SMS Notifications:', text: 'POST/GET /api/notifications/sms, GET /api/notifications/sms/:id.' },
          { lead: 'System Administration:', text: 'GET /api/admin/dashboard, GET/POST/PATCH /api/admin/users, GET /api/admin/audit-logs, GET /api/admin/appointments, GET /api/admin/clinical-statistics, GET /api/admin/pharmacy-statistics.' },
        ],
      },
    ],
  },
  {
    fileBase: 'Project-Management-and-Testing',
    title: 'Project Management, Risk Register & Test Plan',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'Agile Sprint Plan, Risk Governance & Automated QA Suite',
    version: 'Version 2.0 (Academic Submission)',
    blocks: [
      { type: 'h1', text: '1. Four-Member Team Allocation & Governance Rotation' },
      {
        type: 'table',
        headers: ['Team Member', 'Primary Functional Module Ownership'],
        colWeights: [1.3, 4.5],
        rows: [
          ['Kuugbepuo Ametus', 'Module 1: Patient Registration, Duplicate Detection, Receptionist Dashboard & Live Clinic Queueing'],
          ['Vincent Amoakohene', 'Module 2: Doctor Consultation Workspace, Vitals/BMI, SOAP Records, WHO ICD-10 Coding & Controlled Amendments'],
          ['5240101431-SL', 'Module 3: Electronic Prescriptions, USTED Pharmacy Catalogue, Transactional Dispensing & Low-Stock Alerts'],
          ['vincentamoakohene (Vince2456)', 'Module 4: Patient Self-Service Portal, Online Booking, SMS Sandbox (+233) & Notification Audit Logs'],
        ],
      },
      { type: 'h2', text: '1.1 Rotating Project Governance Roles' },
      {
        type: 'table',
        headers: ['Sprint Period', 'Project Manager', 'Lead Developer', 'Testing Engineer', 'Documentation Lead'],
        colWeights: [1.6, 1.1, 1.1, 1.1, 1.2],
        rows: [
          ['Sprint 1 (Weeks 1–3)', 'Vincent Amoakohene', 'Kuugbepuo Ametus', '5240101431-SL', 'vincentamoakohene'],
          ['Sprint 2 (Weeks 4–6)', 'Kuugbepuo Ametus', 'Vincent Amoakohene', 'vincentamoakohene', '5240101431-SL'],
          ['Sprint 3 (Weeks 7–8)', '5240101431-SL', 'vincentamoakohene', 'Vincent Amoakohene', 'Kuugbepuo Ametus'],
        ],
      },
      { type: 'h1', text: '2. Eight-Week Development Schedule' },
      {
        type: 'bullet',
        items: [
          { lead: 'Week 1:', text: 'Requirements elicitation for USTED Health Services, IEEE 830 SRS authoring, GitHub workflow setup (main, development, feature branches).' },
          { lead: 'Week 2:', text: 'Three-tier architecture design, SQLite ERD, UML sequence/state diagrams, and official USTED Maroon (#8C003B) & Gold (#DD9933) responsive UI design system.' },
          { lead: 'Week 3:', text: 'Prisma SQLite schema authoring, initial database migration, USTED seed dataset (Kumasi/Tanoso & Asante-Mampong campuses), JWT + bcrypt authentication, and RBAC middleware.' },
          { lead: 'Week 4:', text: 'Walk-in and portal patient registration, duplicate screening, backend slot overlap prevention, and receptionist live waiting queue.' },
          { lead: 'Week 5:', text: 'Doctor consultation workspace, vital signs and server-validated BMI calculation, SOAP documentation, WHO ICD-10 dataset, and audited clinical amendments.' },
          { lead: 'Week 6:', text: 'Multi-item electronic prescriptions, pharmacy medicine catalogue, transactional dispensing with stock depletion, partial/backorder states, and low-stock monitoring.' },
          { lead: 'Week 7:', text: 'Swappable Twilio/Mock SMS adapter, Ghanaian +233 phone normalization, automated Vitest + Supertest integration suite, and documentation finalization.' },
          { lead: 'Week 8:', text: 'End-to-end QA verification, responsive cross-viewport audit, SQLite persistence checks, defect resolution, and 10-minute live lecturer demonstration.' },
        ],
      },
      { type: 'h1', text: '3. Project Risk Register' },
      {
        type: 'table',
        headers: ['Risk ID', 'Risk Description', 'Impact', 'Likelihood', 'Mitigation Strategy'],
        colWeights: [0.8, 2.0, 0.8, 0.9, 2.5],
        rows: [
          ['R-01', 'Duplicate patient files created during busy walk-in periods', 'High', 'Medium', 'Mandatory duplicate screening on USTED Campus ID, normalized phone, and name/DOB with manual confirmation'],
          ['R-02', 'Concurrent dispensing causing negative medicine stock', 'High', 'Medium', 'Atomic Prisma $transaction stock checks executed prior to decrementing Medicine.availableQuantity'],
          ['R-03', 'External Twilio SMS gateway downtime during clinic hours', 'Medium', 'Medium', 'Swappable MockSmsProvider fallback plus non-blocking FAILED SMS logging'],
          ['R-04', 'Unauthorized access or tampering with finalized clinical notes', 'Critical', 'Low', 'Server-side JWT + RBAC middleware, HTTP 405 on DELETE, immutable ConsultationAmendment & AuditLog'],
          ['R-05', 'SQLite database loss or accidental commit of patient DB', 'High', 'Low', '.gitignore exclusion of prisma/data/*.db and scheduled online SQLite backup snapshots'],
        ],
      },
      { type: 'h1', text: '4. Automated Test Plan & Recorded Execution Results' },
      {
        type: 'p',
        text: 'Automated verification was executed using Vitest v5.1.2 and Supertest against the live Express REST API and SQLite/Prisma database via npm test (vitest run server/tests/ccis.test.ts). All 16 unit and end-to-end integration test cases passed consecutively with zero failures (100% pass rate, total suite execution time 2.00 s).',
      },
      { type: 'h2', text: '4.1 Test Execution Summary & Recorded Results (16 / 16 Passed)' },
      {
        type: 'table',
        headers: ['ID', 'Module', 'Automated Test Case Verified', 'Time', 'Result'],
        colWeights: [0.65, 1.25, 3.25, 0.65, 0.7],
        rows: [
          ['TC-01', 'Utilities', 'Normalizes local Ghanaian mobile numbers (024/055) to E.164 (+233)', '4 ms', 'PASS'],
          ['TC-02', 'Utilities', 'Preserves already normalized +233 phone numbers without double-prepending', '<1 ms', 'PASS'],
          ['TC-03', 'Utilities', 'Rejects malformed or unsupported Ghanaian mobile prefixes', '1 ms', 'PASS'],
          ['TC-04', 'Utilities', 'Calculates BMI accurately and rejects non-positive physiological inputs', '2 ms', 'PASS'],
          ['TC-05', 'Auth & RBAC', 'Rejects invalid login credentials with HTTP 401 Unauthorized', '103 ms', 'PASS'],
          ['TC-06', 'Auth & RBAC', 'Blocks unauthenticated access to protected clinical queue endpoints (401)', '4 ms', 'PASS'],
          ['TC-07', 'Auth & RBAC', 'Prevents receptionists from creating clinical consultations (403)', '7 ms', 'PASS'],
          ['TC-08', 'Auth & RBAC', 'Prevents doctors from modifying pharmacy medicine inventory (403)', '10 ms', 'PASS'],
          ['TC-09', 'Auth & RBAC', 'Prevents pharmacists from accessing system admin endpoints (403)', '9 ms', 'PASS'],
          ['TC-10', 'Registration', 'Registers walk-in USTED patient (CCIS-PT-YYYY-XXXX) and rejects invalid phone (400)', '20 ms', 'PASS'],
          ['TC-11', 'Registration', 'Detects duplicate patient records by USTED Campus ID or normalized phone', '7 ms', 'PASS'],
          ['TC-12', 'Queue Flow', 'Books appointment with SMS log, blocks slot overlap (409), checks in & summons', '53 ms', 'PASS'],
          ['TC-13', 'Consultation', 'Rejects invented ICD-10 codes (400) and persists finalized SOAP + Vitals + BMI', '30 ms', 'PASS'],
          ['TC-14', 'Amendments', 'Blocks consultation deletion (405) and records non-destructive audited amendment', '15 ms', 'PASS'],
          ['TC-15', 'Pharmacy & SMS', 'Creates e-prescription, dispenses partially then fully, depletes stock & logs SMS', '71 ms', 'PASS'],
          ['TC-16', 'Governance', 'Prevents duplicate SMS by key, enforces patient isolation (403) & <250 ms admin API', '29 ms', 'PASS'],
        ],
      },
      { type: 'h2', text: '4.2 10-Minute Lecturer Demonstration Script' },
      {
        type: 'numbered',
        items: [
          { lead: 'Min 1 (Overview):', text: 'Present the USTED Health Services landing page covering Kumasi (Tanoso) and Asante-Mampong Campus Clinics and institutional branding.' },
          { lead: 'Min 2 (Patient Registration):', text: 'Sign in as Receptionist (reception@campusclinic.edu.gh), run duplicate screening, and register a walk-in student with a local 024... Ghanaian mobile number.' },
          { lead: 'Min 3 (Live Queue):', text: 'Check in a booked patient; observe queue position assignment, SMS notification logging, and live clinician queue visibility.' },
          { lead: 'Min 4–5 (Clinical Consultation):', text: 'Sign in as Doctor (dr.asante@campusclinic.edu.gh), summon the patient, record vitals with automated BMI, complete SOAP notes, attach a validated WHO ICD-10 diagnosis, finalize the encounter, and demonstrate a justified controlled amendment preserving original clinical text.' },
          { lead: 'Min 6–7 (E-Prescription & Pharmacy):', text: 'Submit a multi-item prescription from the consultation; sign in as Pharmacist (pharmacy@campusclinic.edu.gh), dispense partially then fully, and inspect transactional stock depletion and low-stock alerts.' },
          { lead: 'Min 8 (Patient Portal & SMS):', text: 'Sign in as Patient (kwame.mensah@st.campus.edu.gh), book an online slot, inspect authorized medical history, and review simulated SMS delivery logs.' },
          { lead: 'Min 9 (Administration & Automated Tests):', text: 'Sign in as Administrator (admin@campusclinic.edu.gh), inspect live clinical/pharmacy analytics charts and immutable audit logs, then run npm test in the terminal.' },
          { lead: 'Min 10 (Conclusion):', text: 'Summarize the three-tier SQLite/Prisma architecture, team governance rotation, and full compliance with the IEEE 830 SRS.' },
        ],
      },
    ],
  },
  {
    fileBase: 'Submission-Cover-Sheet',
    title: 'Group Project Submission Cover Sheet',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'Week 8 Final Academic Submission',
    version: 'Academic Year 2025/2026',
    compact: true,
    metaRows: [
      ['Institution:', 'USTED (Kumasi / Tanoso & Mampong)', 'Faculty / Dept:', '____________________________'],
      ['Course Code:', '____________________________', 'Group Name / No.:', '____________________________'],
      ['Lecturer:', '____________________________', 'Submission Date:', '____________________________'],
      ['GitHub Repo:', 'github.com/amoakohenevincent/centralized-clinic-information-system', 'Live Demo URL:', '____________________________'],
    ],
    docxMetaRows: [
      ['Institution', 'USTED (Kumasi & Mampong)', 'Faculty / Dept', '[Enter Faculty / Department]'],
      ['Course Code', '[Enter Course Code & Title]', 'Group Name / No.', '[Enter Group Number]'],
      ['Lecturer', '[Enter Lecturer Name]', 'Submission Date', '[DD / MM / YYYY]'],
      ['GitHub Repo', 'https://github.com/amoakohenevincent/centralized-clinic-information-system', 'Live Demo URL', '[Enter Deployed App URL]'],
    ],
    blocks: [
      { type: 'h1', text: '1. Group Members & Rotating Role Declaration' },
      {
        type: 'p',
        text: 'Complete any remaining index numbers and signatures below before submission. Each member rotated through Project Manager (PM), Lead Developer (Dev), Tester (QA), and Documentation Lead (Doc) every three weeks and contributed commits to the shared GitHub repository.',
      },
      {
        type: 'table',
        headers: ['#', 'Student Full Name', 'Index Number', 'Primary Module Owned', 'Roles (S1 / S2 / S3)', 'Signature'],
        colWeights: [0.35, 1.55, 1.1, 1.85, 1.25, 0.9],
        rows: [
          ['1', 'Kuugbepuo Ametus', '[Index Number]', 'M1: Registration & Live Queue', 'Dev / PM / Doc', ''],
          ['2', 'Vincent Amoakohene', '[Index Number]', 'M2: Consultations & ICD-10', 'PM / Dev / QA', ''],
          ['3', '5240101431-SL (Adwoa Seidu)', '5240101431', 'M3: Prescriptions & Pharmacy', 'QA / Doc / PM', ''],
          ['4', 'vincentamoakohene (Vince2456)', '[Index Number]', 'M4: Patient Portal & SMS', 'Doc / QA / Dev', ''],
          ['5', '[Optional Member 5]', '[Index Number]', 'M5: Admin Analytics & QA', '[Roles Held]', ''],
        ],
      },
      { type: 'h1', text: '2. Week 8 Final Submission Checklist' },
      {
        type: 'table',
        headers: ['Check', 'Required Deliverable (Group Project Brief)', 'Submitted Artifact / Evidence'],
        colWeights: [0.6, 2.7, 2.7],
        rows: [
          ['[  ]', 'GitHub repository with commit history from every member', 'Repository URL listed above (main, development & feature branches)'],
          ['[  ]', 'Final SRS, UML diagrams and design document', 'docs/SRS, docs/Architecture-and-Diagrams, docs/Database-and-API, docs/diagrams/*.svg'],
          ['[  ]', 'Test plan with recorded results & automated tests', 'docs/Project-Management-and-Testing (16/16 Vitest + Supertest PASS)'],
          ['[  ]', 'Risk register, sprint plans & 3-week role rotation', 'docs/Project-Management-and-Testing (Sections 1–3, Risks R-01–R-05)'],
          ['[  ]', '10-minute live demo and presentation', 'Working CCIS web app + docs/CCIS-Presentation.pdf + docs/Presentation-Speaker-Notes.md'],
          ['[  ]', 'Individual one-page reflection (each member, >=2 units)', 'docs/reflections/Member-1..5-Reflection.{pdf,docx} (1 signed page per member)'],
        ],
      },
      { type: 'h1', text: '3. Academic Integrity Declaration' },
      {
        type: 'p',
        text: 'We certify that this Centralized Clinic Information System (CCIS) and all accompanying engineering documents represent our team’s original academic work for USTED Health Services, that every listed member contributed to the repository and documentation, and that all external libraries and data sources have been properly acknowledged.',
      },
    ],
  },
  {
    fileBase: 'Individual-Reflection',
    title: 'Individual One-Page Project Reflection',
    subtitle: 'Centralized Clinic Information System (CCIS) — USTED Health Services',
    standard: 'Week 8 Individual Assessment (Links Project to Course Units)',
    version: 'Personalize & Sign Before Submission',
    compact: true,
    metaRows: [
      ['Student Name:', '____________________________', 'Index Number:', '____________________________'],
      ['Programme / Level:', '____________________________', 'Group Name / No.:', '____________________________'],
      ['Course Code:', '____________________________', 'Lecturer:', '____________________________'],
      ['Module Owned:', '____________________________', 'Roles Held:', '____________________________'],
    ],
    docxMetaRows: [
      ['Student Name', '[Enter Your Full Name]', 'Index Number', '[Enter Your Index Number]'],
      ['Programme / Level', '[e.g., BSc IT — Level 300]', 'Group Name / No.', '[Enter Group Number]'],
      ['Course Code', '[Enter Course Code & Title]', 'Lecturer', '[Enter Lecturer Name]'],
      ['Module Owned', '[e.g., M1 / M2 / M3 / M4]', 'Roles Held', '[e.g., PM W1–3, QA W4–6, Dev W7–8]'],
    ],
    blocks: [
      { type: 'h1', text: '1. My Contribution & Rotating Role Experience' },
      {
        type: 'p',
        text: 'As a member of the USTED Centralized Clinic Information System (CCIS) team, I owned [state your assigned module, e.g., Patient Registration & Live Queue / Doctor Consultations & ICD-10 / Pharmacy Dispensing / Patient Portal & SMS Sandbox] and contributed regular feature commits, pull-request reviews, and test fixes to our shared GitHub repository. Rotating governance roles every three weeks across Project Manager, Lead Developer, Tester, and Documentation Lead gave me firsthand perspective on how planning, coding, verification, and technical writing depend on one another during real software delivery.',
      },
      { type: 'h1', text: '2. Link to Course Unit 1 — Requirements Engineering & System Architecture' },
      {
        type: 'p',
        text: 'Applying Software Requirements Specification (IEEE 830) and UML modeling early in Weeks 1–2 transformed broad clinic complaints—long waiting queues, misplaced folders, and manual prescriptions—into verifiable functional requirements, clear actor boundaries, and explicit appointment/prescription state machines. Enforcing a strict three-tier architecture (React + Tailwind presentation layer, Express.js REST API business layer, and SQLite/Prisma data layer) prevented the frontend from bypassing validation rules and allowed all team members to integrate their modules cleanly without breaking shared code.',
      },
      { type: 'h1', text: '3. Link to Course Unit 2 — Database Integrity, Security & Automated Testing' },
      {
        type: 'p',
        text: 'Concepts from Database Engineering, Application Security, and Software Quality Assurance directly shaped our implementation. Modeling 14 normalized SQLite tables with foreign keys, unique patient/campus constraints, and atomic Prisma $transaction blocks eliminated race-condition risks such as negative pharmacy inventory during concurrent dispensing. Server-side JWT authentication, five-role RBAC guards (401/403), HTTP 405 clinical deletion blocks, and audited non-destructive amendments safeguarded medical records. Writing and running our 16-case Vitest and Supertest automated suite (16/16 PASS) revealed a real stale-slot conflict bug on repeated runs, reinforcing the value of repeatable, idempotent automated tests over ad-hoc manual checks.',
      },
      { type: 'h1', text: '4. Link to Course Unit 3 — Project Management, Risk Control & External Services' },
      {
        type: 'p',
        text: 'Weekly sprint tracking and our Risk Register (R-01 to R-05) helped the group anticipate failure modes before demo day. Designing a swappable Mock/Twilio SMS gateway adapter with deterministic Ghanaian E.164 (+233) normalization and non-blocking FAILED logging ensured that clinic check-ins and medication dispensing continued smoothly even without live telecom credentials.',
      },
      { type: 'h1', text: '5. Key Takeaway & Individual Sign-Off' },
      {
        type: 'p',
        text: 'Building CCIS demonstrated that dependable campus software depends as much on disciplined requirements, automated verification, clear Git collaboration, and security-by-default design as on user interface polish. In future iterations, I would expand role-based reporting exports and offline-resilient clinic queue caching.',
      },
      {
        type: 'p',
        text: 'Student Signature: _________________________________        Date: _______________________',
      },
    ],
  },
];

// ============================================================================
// PDF GENERATOR (pdfkit)
// ============================================================================
async function generatePdf(docSpec: AcademicDoc, outPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 64, bottom: 56, left: 52, right: 52 },
      bufferPages: true,
      info: {
        Title: docSpec.title,
        Author: 'USTED Health Services — CCIS Project Team',
        Subject: docSpec.subtitle,
      },
    });

    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const pageWidth = doc.page.width;
    const contentWidth = pageWidth - doc.page.margins.left - doc.page.margins.right;
    const leftX = doc.page.margins.left;

    const ensureSpace = (needed: number) => {
      const bottomLimit = doc.page.height - doc.page.margins.bottom - 12;
      if (doc.y + needed > bottomLimit) {
        doc.addPage();
      }
    };

    // Cover Banner on Page 1 (dynamically sized so multi-line titles never overlap subtitle)
    const titleFontSize = 17.5;
    const titleY = 42;
    const titleHeight = doc
      .font('Helvetica-Bold')
      .fontSize(titleFontSize)
      .heightOfString(docSpec.title, { width: contentWidth });
    const subtitleY = titleY + titleHeight + 8;
    const standardY = subtitleY + 18;
    const bannerHeight = Math.max(126, Math.ceil(standardY + 24));

    doc.rect(0, 0, pageWidth, bannerHeight).fill(MAROON);
    doc.rect(0, bannerHeight, pageWidth, 5).fill(GOLD);

    doc
      .fillColor('#FFC712')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text('UNIVERSITY OF SKILLS TRAINING AND ENTREPRENEURIAL DEVELOPMENT (USTED)', leftX, 24, {
        width: contentWidth,
      });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(titleFontSize)
      .text(docSpec.title, leftX, titleY, { width: contentWidth });

    doc
      .fillColor('#F5E6EC')
      .font('Helvetica')
      .fontSize(10.5)
      .text(docSpec.subtitle, leftX, subtitleY, { width: contentWidth });

    doc
      .fillColor('#FFC712')
      .font('Helvetica')
      .fontSize(8.5)
      .text(`${docSpec.standard}   |   ${docSpec.version}`, leftX, standardY, { width: contentWidth });

    // Academic Submission Metadata Card
    const metaRows: Array<[string, string, string, string]> = docSpec.metaRows || [
      ['Institution:', 'USTED (Kumasi / Tanoso & Mampong)', 'System:', 'Centralized Clinic Information System'],
      ['Student / Group:', '____________________________', 'Index Number(s):', '____________________________'],
      ['Course Code:', '____________________________', 'Lecturer:', '____________________________'],
    ];
    const metaY = bannerHeight + (docSpec.compact ? 14 : 20);
    const metaRowStep = docSpec.compact ? 17 : 20;
    const metaH = 16 + metaRows.length * metaRowStep;
    doc
      .roundedRect(leftX, metaY, contentWidth, metaH, 4)
      .fillAndStroke(ALABASTER, BORDER_COLOR);

    const colMid = leftX + contentWidth / 2;
    metaRows.forEach((row, idx) => {
      const ry = metaY + 10 + idx * metaRowStep;
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(MAROON).text(row[0], leftX + 12, ry, { lineBreak: false });
      doc.font('Helvetica').fontSize(8.2).fillColor(CHARCOAL).text(row[1], leftX + 94, ry, { lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(8.2).fillColor(MAROON).text(row[2], colMid + 10, ry, { lineBreak: false });
      doc.font('Helvetica').fontSize(8.2).fillColor(CHARCOAL).text(row[3], colMid + 92, ry, { lineBreak: false });
    });

    doc.y = metaY + metaH + (docSpec.compact ? 12 : 20);

    // Render Blocks
    for (let bIdx = 0; bIdx < docSpec.blocks.length; bIdx++) {
      const block = docSpec.blocks[bIdx];
      const nextBlock = docSpec.blocks[bIdx + 1];
      if (block.type === 'h1') {
        let minNeeded = 68;
        if (nextBlock?.type === 'diagram') {
          minNeeded = Math.min(280, 44 + 36 + nextBlock.lines.length * 12.5);
        } else if (nextBlock?.type === 'table') {
          minNeeded = 110;
        }
        ensureSpace(minNeeded);
        doc.moveDown(docSpec.compact ? 0.15 : 0.4);
        doc
          .font('Helvetica-Bold')
          .fontSize(docSpec.compact ? 11.2 : 13)
          .fillColor(MAROON)
          .text(block.text, leftX, doc.y, {
            width: contentWidth,
          });
        const lineY = doc.y + 2.5;
        doc.moveTo(leftX, lineY).lineTo(leftX + contentWidth, lineY).strokeColor(GOLD).lineWidth(1.2).stroke();
        doc.y = lineY + (docSpec.compact ? 6 : 9);
      } else if (block.type === 'h2') {
        ensureSpace(32);
        doc.moveDown(0.25);
        doc.font('Helvetica-Bold').fontSize(10.5).fillColor(CHARCOAL).text(block.text, leftX, doc.y, {
          width: contentWidth,
        });
        doc.moveDown(0.25);
      } else if (block.type === 'p') {
        ensureSpace(docSpec.compact ? 24 : 36);
        doc
          .font('Helvetica')
          .fontSize(docSpec.compact ? 8.9 : 9.5)
          .fillColor(CHARCOAL)
          .text(block.text, leftX, doc.y, {
            width: contentWidth,
            lineGap: docSpec.compact ? 2.1 : 3,
            align: 'justify',
          });
        doc.moveDown(docSpec.compact ? 0.35 : 0.5);
      } else if (block.type === 'bullet' || block.type === 'numbered') {
        block.items.forEach((item, idx) => {
          ensureSpace(26);
          const prefix = block.type === 'bullet' ? '•' : `${idx + 1}.`;
          const itemY = doc.y;
          doc
            .font('Helvetica-Bold')
            .fontSize(9.5)
            .fillColor(MAROON)
            .text(prefix, leftX + 4, itemY, { width: 16 });

          if (item.lead) {
            doc
              .font('Helvetica-Bold')
              .fontSize(9.5)
              .fillColor(CHARCOAL)
              .text(`${item.lead} `, leftX + 20, itemY, {
                width: contentWidth - 20,
                continued: true,
                lineGap: 2.5,
              });
            doc.font('Helvetica').fillColor(CHARCOAL).text(item.text, {
              width: contentWidth - 20,
              lineGap: 2.5,
            });
          } else {
            doc
              .font('Helvetica')
              .fontSize(9.5)
              .fillColor(CHARCOAL)
              .text(item.text, leftX + 20, itemY, { width: contentWidth - 20, lineGap: 2.5 });
          }
          doc.moveDown(0.28);
        });
        doc.moveDown(0.25);
      } else if (block.type === 'table') {
        const weights = block.colWeights || block.headers.map(() => 1);
        const totalWeight = weights.reduce((a, b) => a + b, 0);
        const colWidths = weights.map((w) => (w / totalWeight) * contentWidth);

        const drawHeaderRow = () => {
          let maxH = 22;
          block.headers.forEach((h, i) => {
            const hHeight = doc
              .font('Helvetica-Bold')
              .fontSize(8.2)
              .heightOfString(h, { width: colWidths[i] - 10 });
            if (hHeight + 12 > maxH) maxH = hHeight + 12;
          });
          ensureSpace(maxH + 24);
          const y = doc.y;
          doc.rect(leftX, y, contentWidth, maxH).fill(MAROON);
          let cx = leftX;
          block.headers.forEach((h, i) => {
            doc
              .font('Helvetica-Bold')
              .fontSize(8.2)
              .fillColor('#FFFFFF')
              .text(h, cx + 5, y + 6, { width: colWidths[i] - 10 });
            cx += colWidths[i];
          });
          doc.y = y + maxH;
        };

        drawHeaderRow();

        block.rows.forEach((row, rIdx) => {
          let rowH = 18;
          row.forEach((cell, cIdx) => {
            const cHeight = doc
              .font(cIdx === 0 ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(8.2)
              .heightOfString(cell, { width: colWidths[cIdx] - 10 });
            if (cHeight + 10 > rowH) rowH = cHeight + 10;
          });

          const bottomLimit = doc.page.height - doc.page.margins.bottom - 14;
          if (doc.y + rowH > bottomLimit) {
            doc.addPage();
            drawHeaderRow();
          }

          const y = doc.y;
          const bg = rIdx % 2 === 1 ? ALABASTER : '#FFFFFF';
          doc.rect(leftX, y, contentWidth, rowH).fill(bg);
          doc.rect(leftX, y, contentWidth, rowH).strokeColor(BORDER_COLOR).lineWidth(0.5).stroke();

          let cx = leftX;
          row.forEach((cell, cIdx) => {
            if (cIdx > 0) {
              doc.moveTo(cx, y).lineTo(cx, y + rowH).strokeColor(BORDER_COLOR).lineWidth(0.5).stroke();
            }
            doc
              .font(cIdx === 0 ? 'Helvetica-Bold' : 'Helvetica')
              .fontSize(8.2)
              .fillColor(CHARCOAL)
              .text(cell, cx + 5, y + 5, { width: colWidths[cIdx] - 10 });
            cx += colWidths[cIdx];
          });

          doc.y = y + rowH;
        });

        doc.moveDown(0.7);
      } else if (block.type === 'diagram') {
        const lineHeight = 12.5;
        const boxH = 26 + block.lines.length * lineHeight + 10;
        ensureSpace(boxH + 8);
        const y = doc.y;
        doc.roundedRect(leftX, y, contentWidth, boxH, 4).fillAndStroke(CODE_BG, BORDER_COLOR);
        doc
          .font('Helvetica-Bold')
          .fontSize(8.5)
          .fillColor(MAROON)
          .text(block.title, leftX + 10, y + 8, { width: contentWidth - 20 });

        let ly = y + 24;
        for (const line of block.lines) {
          doc
            .font('Courier')
            .fontSize(7.8)
            .fillColor(CHARCOAL)
            .text(line || ' ', leftX + 10, ly, { width: contentWidth - 20 });
          ly += lineHeight;
        }
        doc.y = y + boxH + 12;
      }
    }

    // Add running header (page 2+) and footer (all pages) without triggering page breaks
    const range = doc.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i++) {
      doc.switchToPage(i);
      const pageNum = i - range.start + 1;
      const savedBottomMargin = doc.page.margins.bottom;
      const savedTopMargin = doc.page.margins.top;
      doc.page.margins.bottom = 0;
      doc.page.margins.top = 0;

      if (pageNum > 1) {
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor(MAROON)
          .text('USTED Health Services — CCIS', leftX, 26, {
            width: contentWidth / 2,
            lineBreak: false,
          });
        doc
          .font('Helvetica')
          .fontSize(8)
          .fillColor(MUTED)
          .text(docSpec.title, leftX + contentWidth / 2, 26, {
            width: contentWidth / 2,
            align: 'right',
            lineBreak: false,
          });
        doc
          .moveTo(leftX, 40)
          .lineTo(leftX + contentWidth, 40)
          .strokeColor(BORDER_COLOR)
          .lineWidth(0.75)
          .stroke();
      }

      const footerY = doc.page.height - 34;
      doc
        .moveTo(leftX, footerY - 8)
        .lineTo(leftX + contentWidth, footerY - 8)
        .strokeColor(BORDER_COLOR)
        .lineWidth(0.75)
        .stroke();
      doc
        .font('Helvetica')
        .fontSize(8)
        .fillColor(MUTED)
        .text(
          'University of Skills Training and Entrepreneurial Development (USTED) · Academic Submission',
          leftX,
          footerY,
          { width: contentWidth * 0.78, lineBreak: false }
        );
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(MAROON)
        .text(`Page ${pageNum} of ${range.count}`, leftX + contentWidth * 0.78, footerY, {
          width: contentWidth * 0.22,
          align: 'right',
          lineBreak: false,
        });

      doc.page.margins.bottom = savedBottomMargin;
      doc.page.margins.top = savedTopMargin;
    }

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

// ============================================================================
// WORD DOCUMENT GENERATOR (docx)
// ============================================================================
async function generateDocx(docSpec: AcademicDoc, outPath: string): Promise<void> {
  const children: Array<Paragraph | Table> = [];

  // Institutional Title Banner Table
  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: MAROON_HEX },
        left: { style: BorderStyle.NONE, size: 0, color: MAROON_HEX },
        right: { style: BorderStyle.NONE, size: 0, color: MAROON_HEX },
        bottom: { style: BorderStyle.SINGLE, size: 24, color: GOLD_HEX },
      },
      rows: [
        new TableRow({
          children: [
            new TableCell({
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: MAROON_HEX },
              margins: { top: 220, bottom: 220, left: 260, right: 260 },
              children: [
                new Paragraph({
                  spacing: { after: 80 },
                  children: [
                    new TextRun({
                      text: 'UNIVERSITY OF SKILLS TRAINING AND ENTREPRENEURIAL DEVELOPMENT (USTED)',
                      bold: true,
                      size: 17,
                      color: 'FFC712',
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 80 },
                  children: [
                    new TextRun({
                      text: docSpec.title,
                      bold: true,
                      size: 36,
                      color: 'FFFFFF',
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  spacing: { after: 60 },
                  children: [
                    new TextRun({
                      text: docSpec.subtitle,
                      size: 21,
                      color: 'F5E6EC',
                      font: 'Calibri',
                    }),
                  ],
                }),
                new Paragraph({
                  children: [
                    new TextRun({
                      text: `${docSpec.standard}   |   ${docSpec.version}`,
                      size: 17,
                      color: 'FFC712',
                      font: 'Calibri',
                    }),
                  ],
                }),
              ],
            }),
          ],
        }),
      ],
    })
  );

  children.push(new Paragraph({ spacing: { before: 160, after: 80 } }));

  // Editable Academic Submission Cover Details Table
  const metaCellBorders = {
    top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    left: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    right: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
  };

  const makeMetaRow = (k1: string, v1: string, k2: string, v2: string) =>
    new TableRow({
      children: [
        new TableCell({
          width: { size: 18, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: ALABASTER_HEX },
          borders: metaCellBorders,
          margins: { top: 80, bottom: 80, left: 120, right: 100 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: k1, bold: true, size: 18, color: MAROON_HEX, font: 'Calibri' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 32, type: WidthType.PERCENTAGE },
          borders: metaCellBorders,
          margins: { top: 80, bottom: 80, left: 120, right: 100 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: v1, size: 18, color: CHARCOAL_HEX, font: 'Calibri' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 18, type: WidthType.PERCENTAGE },
          shading: { type: ShadingType.CLEAR, color: 'auto', fill: ALABASTER_HEX },
          borders: metaCellBorders,
          margins: { top: 80, bottom: 80, left: 120, right: 100 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: k2, bold: true, size: 18, color: MAROON_HEX, font: 'Calibri' })],
            }),
          ],
        }),
        new TableCell({
          width: { size: 32, type: WidthType.PERCENTAGE },
          borders: metaCellBorders,
          margins: { top: 80, bottom: 80, left: 120, right: 100 },
          children: [
            new Paragraph({
              children: [new TextRun({ text: v2, size: 18, color: CHARCOAL_HEX, font: 'Calibri' })],
            }),
          ],
        }),
      ],
    });

  const docxMeta = docSpec.docxMetaRows || [
    ['Institution', 'USTED (Kumasi & Mampong)', 'System', 'Centralized Clinic Info System'],
    ['Student / Group', '[Enter Full Name(s)]', 'Index Number(s)', '[Enter Index Number(s)]'],
    ['Course Code', '[Enter Course Code & Title]', 'Lecturer', '[Enter Lecturer Name]'],
  ];

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: docxMeta.map(([k1, v1, k2, v2]) => makeMetaRow(k1, v1, k2, v2)),
    })
  );

  children.push(new Paragraph({ spacing: { after: 140 } }));

  // Content Blocks
  for (const block of docSpec.blocks) {
    if (block.type === 'h1') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_1,
          spacing: { before: 280, after: 120 },
          border: {
            bottom: { style: BorderStyle.SINGLE, size: 8, color: GOLD_HEX, space: 4 },
          },
          children: [
            new TextRun({
              text: block.text,
              bold: true,
              size: 26,
              color: MAROON_HEX,
              font: 'Calibri',
            }),
          ],
        })
      );
    } else if (block.type === 'h2') {
      children.push(
        new Paragraph({
          heading: HeadingLevel.HEADING_2,
          spacing: { before: 180, after: 80 },
          children: [
            new TextRun({
              text: block.text,
              bold: true,
              size: 22,
              color: CHARCOAL_HEX,
              font: 'Calibri',
            }),
          ],
        })
      );
    } else if (block.type === 'p') {
      children.push(
        new Paragraph({
          alignment: AlignmentType.JUSTIFIED,
          spacing: { after: 130, line: 276 },
          children: [
            new TextRun({
              text: block.text,
              size: 20,
              color: CHARCOAL_HEX,
              font: 'Calibri',
            }),
          ],
        })
      );
    } else if (block.type === 'bullet' || block.type === 'numbered') {
      block.items.forEach((item, idx) => {
        const runs: TextRun[] = [
          new TextRun({
            text: block.type === 'bullet' ? '•  ' : `${idx + 1}.  `,
            bold: true,
            size: 20,
            color: MAROON_HEX,
            font: 'Calibri',
          }),
        ];
        if (item.lead) {
          runs.push(
            new TextRun({
              text: `${item.lead} `,
              bold: true,
              size: 20,
              color: CHARCOAL_HEX,
              font: 'Calibri',
            })
          );
        }
        runs.push(
          new TextRun({
            text: item.text,
            size: 20,
            color: CHARCOAL_HEX,
            font: 'Calibri',
          })
        );
        children.push(
          new Paragraph({
            indent: { left: 320, hanging: 200 },
            spacing: { after: 90, line: 264 },
            children: runs,
          })
        );
      });
    } else if (block.type === 'table') {
      const weights = block.colWeights || block.headers.map(() => 1);
      const totalWeight = weights.reduce((a, b) => a + b, 0);
      const pcts = weights.map((w) => Math.round((w / totalWeight) * 100));

      const headerRow = new TableRow({
        tableHeader: true,
        children: block.headers.map(
          (h, idx) =>
            new TableCell({
              width: { size: pcts[idx], type: WidthType.PERCENTAGE },
              shading: { type: ShadingType.CLEAR, color: 'auto', fill: MAROON_HEX },
              borders: metaCellBorders,
              margins: { top: 90, bottom: 90, left: 100, right: 100 },
              children: [
                new Paragraph({
                  children: [
                    new TextRun({ text: h, bold: true, size: 18, color: 'FFFFFF', font: 'Calibri' }),
                  ],
                }),
              ],
            })
        ),
      });

      const bodyRows = block.rows.map(
        (row, rIdx) =>
          new TableRow({
            children: row.map(
              (cell, cIdx) =>
                new TableCell({
                  width: { size: pcts[cIdx], type: WidthType.PERCENTAGE },
                  shading:
                    rIdx % 2 === 1
                      ? { type: ShadingType.CLEAR, color: 'auto', fill: ALABASTER_HEX }
                      : undefined,
                  borders: metaCellBorders,
                  margins: { top: 80, bottom: 80, left: 100, right: 100 },
                  children: [
                    new Paragraph({
                      children: [
                        new TextRun({
                          text: cell,
                          bold: cIdx === 0,
                          size: 18,
                          color: CHARCOAL_HEX,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ],
                })
            ),
          })
      );

      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [headerRow, ...bodyRows],
        })
      );
      children.push(new Paragraph({ spacing: { after: 140 } }));
    } else if (block.type === 'diagram') {
      children.push(
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: [
                new TableCell({
                  shading: { type: ShadingType.CLEAR, color: 'auto', fill: CODE_BG_HEX },
                  borders: metaCellBorders,
                  margins: { top: 120, bottom: 120, left: 160, right: 160 },
                  children: [
                    new Paragraph({
                      spacing: { after: 80 },
                      children: [
                        new TextRun({
                          text: block.title,
                          bold: true,
                          size: 18,
                          color: MAROON_HEX,
                          font: 'Calibri',
                        }),
                      ],
                    }),
                    ...block.lines.map(
                      (line) =>
                        new Paragraph({
                          spacing: { after: 20, line: 220 },
                          children: [
                            new TextRun({
                              text: line || ' ',
                              size: 16,
                              color: CHARCOAL_HEX,
                              font: 'Consolas',
                            }),
                          ],
                        })
                    ),
                  ],
                }),
              ],
            }),
          ],
        })
      );
      children.push(new Paragraph({ spacing: { after: 140 } }));
    }
  }

  const wordDoc = new Document({
    creator: 'USTED Health Services — CCIS Project Team',
    title: docSpec.title,
    description: docSpec.subtitle,
    sections: [
      {
        properties: {
          page: {
            margin: { top: 1080, bottom: 1080, left: 1080, right: 1080 },
          },
        },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                border: {
                  bottom: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX, space: 4 },
                },
                children: [
                  new TextRun({
                    text: `USTED Health Services (CCIS)  ·  ${docSpec.title}`,
                    size: 16,
                    color: MUTED_HEX,
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                border: {
                  top: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX, space: 4 },
                },
                children: [
                  new TextRun({
                    text: 'University of Skills Training and Entrepreneurial Development (USTED)   |   Page ',
                    size: 16,
                    color: MUTED_HEX,
                    font: 'Calibri',
                  }),
                  new TextRun({ children: [PageNumber.CURRENT], bold: true, size: 16, color: MAROON_HEX }),
                  new TextRun({ text: ' of ', size: 16, color: MUTED_HEX }),
                  new TextRun({ children: [PageNumber.TOTAL_PAGES], bold: true, size: 16, color: MAROON_HEX }),
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const buffer = await Packer.toBuffer(wordDoc);
  fs.writeFileSync(outPath, buffer);
}

async function main() {
  const docsDir = path.resolve(process.cwd(), 'docs');
  if (!fs.existsSync(docsDir)) {
    fs.mkdirSync(docsDir, { recursive: true });
  }

  for (const spec of DOCUMENTS) {
    const pdfOut = path.join(docsDir, `${spec.fileBase}.pdf`);
    const docxOut = path.join(docsDir, `${spec.fileBase}.docx`);
    await generatePdf(spec, pdfOut);
    await generateDocx(spec, docxOut);
    console.log(`Generated ${spec.fileBase}.pdf and ${spec.fileBase}.docx`);
  }
}

main().catch((err) => {
  console.error('Failed to generate docs:', err);
  process.exit(1);
});
