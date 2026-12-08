# Centralized Clinic Information System (CCIS) — USTED Health Services

A full-stack three-tier web application designed for **USTED Health Services** (University of Skills Training and Entrepreneurial Development — Kumasi/Tanoso and Asante-Mampong Campuses, Ghana) to digitize outpatient clinic workflows from patient registration and live appointment queueing to clinical consultations, electronic prescriptions, pharmacy dispensing, and automated SMS notifications.

---

## Core Features (5 Integrated Modules)

1. **Patient Registration & Duplicate Screening (Receptionist Portal)**
   - Walk-in registration with unique patient numbering (`CCIS-PT-YYYY-XXXX`).
   - Pre-registration duplicate screening across USTED Campus ID, normalized Ghanaian phone (`+233`), and name/DOB.
   - Live clinic waiting queue check-in (`BOOKED -> CHECKED_IN`) with automatic queue position assignment.
2. **Clinical Consultation & EMR Workspace (Doctor Portal)**
   - Real-time clinician queue summoning (`CHECKED_IN -> IN_CONSULTATION`).
   - Physiological vital signs entry with server-validated BMI calculation.
   - Structured SOAP clinical notes, validated WHO ICD-10 diagnosis coding, encounter finalization (`COMPLETED`), HTTP `405` deletion block, and non-destructive audited amendments.
3. **Electronic Prescriptions & Pharmacy Dispensary (Pharmacist Portal)**
   - Multi-item electronic prescriptions linked to consultations.
   - Atomic transactional dispensing (`PENDING -> PARTIALLY_DISPENSED / PENDING_BACKORDER -> FULFILLED`) with stock depletion and low-stock alerts.
4. **Patient Self-Service Portal & External SMS Sandbox**
   - Student/staff self-registration, 30-minute doctor slot booking with backend overlap prevention (`409 Conflict`), and medical/prescription history access.
   - Swappable SMS gateway adapter (`mock` or `twilio` sandbox via `SMS_PROVIDER`) with Ghanaian E.164 (`+233`) phone normalization, deduplication keys, and persistent `SMSLog` records.
5. **System Governance & Analytics (Admin Portal)**
   - Staff account provisioning, 5-role RBAC enforcement (`PATIENT`, `RECEPTIONIST`, `DOCTOR`, `PHARMACIST`, `ADMIN`), immutable `AuditLog` inspection, and live clinical/pharmacy metrics.

---

## Technology Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router v7, Motion, Three.js, Lucide Icons
- **Backend:** Node.js, Express.js, JWT (`jsonwebtoken`), `bcryptjs`, Zod
- **Database:** SQLite via Prisma ORM v6 (14 normalized relational models)
- **External Service:** Twilio SMS Sandbox / Deterministic Mock SMS Provider (`server/src/services/sms/`)
- **Automated Testing:** Vitest + Supertest (`server/tests/ccis.test.ts`)
- **Documentation Tooling:** `docx` + `pdfkit` (`scripts/generate-docs.ts`, `scripts/generate-presentation.ts`)

---

## Quick Start & Local Setup

### Prerequisites
- **Node.js** >= 20 (tested on Node v22)
- **npm** >= 10

### 1. Install dependencies
```bash
npm install
```

### 2. Configure environment variables
Copy `.env.example` to `.env`:
```bash
cp .env.example .env
```
By default, `.env` uses SQLite at `prisma/data/ccis.db` and `SMS_PROVIDER="mock"`. To test with a live Twilio sandbox, set `SMS_PROVIDER="twilio"`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and `TWILIO_PHONE_NUMBER`.

### 3. Initialize & seed the SQLite database
```bash
npx prisma generate
npm run db:migrate
npm run db:seed
```

### 4. Run in development mode
```bash
npm run dev
```
Open **http://localhost:3000** in your browser.

### 5. Run automated tests, type-check & production build
```bash
npm test          # Runs 16 Vitest + Supertest integration & unit tests
npm run lint      # Runs TypeScript type checking (tsc --noEmit)
npm run build     # Builds frontend assets into dist/
```

---

## Seeded Demo Accounts

Default password for all seeded accounts (unless overridden by `DEMO_SEED_PASSWORD` in `.env`): **`ClinicDemo@2026`**

| Role | Email | Portal Scope |
| :--- | :--- | :--- |
| **Administrator** | `admin@campusclinic.edu.gh` | User provisioning, analytics, immutable audit logs |
| **Receptionist** | `reception@campusclinic.edu.gh` | Walk-in registration, duplicate screening, check-in & queue |
| **Doctor 1** | `dr.asante@campusclinic.edu.gh` | Summon queue, vitals/BMI, SOAP, ICD-10, e-prescriptions |
| **Doctor 2** | `dr.serwaa@campusclinic.edu.gh` | Second clinician queue & consultations |
| **Pharmacist** | `pharmacy@campusclinic.edu.gh` | Dispense queue, stock depletion, low-stock alerts |
| **Patient 1** | `kwame.mensah@st.campus.edu.gh` | Book appointments, view own visits, Rx & SMS logs |
| **Patient 2** | `abena.osei@st.campus.edu.gh` | Secondary student patient portal |

---

## Documentation & Week 8 Submission Artifacts

All submission artifacts live in [`docs/`](./docs/):

- **Cover Sheet:** `docs/Submission-Cover-Sheet.pdf` / `.docx`
- **Software Requirements Specification (IEEE 830):** `docs/SRS.pdf` / `.docx`
- **Architecture & UML Design Document:** `docs/Architecture-and-Diagrams.pdf` / `.docx` + vector UML diagrams in `docs/diagrams/`
- **Database Schema & REST API Reference:** `docs/Database-and-API.pdf` / `.docx`
- **Project Management, Risk Register & Test Plan:** `docs/Project-Management-and-Testing.pdf` / `.docx`
- **10-Minute Presentation Slides & Script:** `docs/CCIS-Presentation.pdf` and `docs/Presentation-Speaker-Notes.md`
- **Individual One-Page Reflections:** `docs/reflections/Member-1-Reflection.{pdf,docx}` through `Member-5-Reflection.{pdf,docx}`

To regenerate all documents and slides after updating team names or metadata in `scripts/generate-docs.ts` and `scripts/generate-presentation.ts`:
```bash
npm run docs:generate
```

---

## Team & 3-Week Rotating Governance Roles

Repository: [`https://github.com/amoakohenevincent/centralized-clinic-information-system`](https://github.com/amoakohenevincent/centralized-clinic-information-system)

| Member | Team Contributor | Primary Module Owned | Weeks 1–3 | Weeks 4–6 | Weeks 7–8 |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Member 1** | **Kuugbepuo Ametus** | M1: Registration, Duplicate Check & Queue | Lead Developer | Project Manager | Documentation Lead |
| **Member 2** | **Vincent Amoakohene** | M2: Consultations, Vitals/BMI, SOAP & ICD-10 | Project Manager | Lead Developer | Tester (QA) |
| **Member 3** | **5240101431-SL** *(Adwoa Seidu)* | M3: E-Prescriptions, Pharmacy & Stock Control | Tester (QA) | Documentation Lead | Project Manager |
| **Member 4** | **vincentamoakohene** *(Vince2456)* | M4: Patient Portal, Slot Booking & SMS Sandbox | Documentation Lead | Tester (QA) | Lead Developer |
| **Member 5** *(opt.)* | `[Optional Member 5]` | M5: Admin Analytics, Audit Logs & E2E QA | Co-Doc / QA | Co-PM / Dev | Co-QA / Presenter |
