# CCIS — 10-Minute Demo & Presentation Speaker Notes

**Total Time:** 10 minutes (4 min slides + 5 min live demo + 1 min Q&A/wrap-up)  
**Slide Deck:** `docs/CCIS-Presentation.pdf` (10 landscape slides)

---

## Pre-Demo Setup Checklist (Run 5 Minutes Before Presenting)
1. Start the app locally: `npm run dev` (verify `http://localhost:3000` loads).
2. Keep a terminal window ready to run `npm test` on Slide 8 / Min 9.
3. Have seeded login emails ready (Password for all: `ClinicDemo@2026`):
   - Receptionist: `reception@campusclinic.edu.gh`
   - Doctor: `dr.asante@campusclinic.edu.gh`
   - Pharmacist: `pharmacy@campusclinic.edu.gh`
   - Patient: `kwame.mensah@st.campus.edu.gh`
   - Admin: `admin@campusclinic.edu.gh`

---

## Minute-by-Minute Script

### **0:00 – 1:00 | Slides 1–2: Problem & Solution Overview (Speaker 1 — Project Manager)**
- **Slide 1 (Title):** Introduce the team, course, and the **Centralized Clinic Information System (CCIS)** for USTED Health Services (Kumasi/Tanoso & Asante-Mampong Campuses).
- **Slide 2 (Problem & Scope):** Highlight the campus pain points—paper folders, long queue blind spots, manual pharmacy handoffs, and missed follow-ups—and how CCIS solves them with 5 integrated modules, a 14-table SQLite/Prisma database, and an external SMS gateway (`+233` E.164 normalization).

### **1:00 – 2:15 | Slides 3–4: Architecture, UML & Database Design (Speaker 2 — Lead Developer)**
- **Slide 3 (Three-Tier Architecture):** Explain the React + Vite + Tailwind frontend, Express.js + JWT + RBAC middleware layer, and Prisma/SQLite persistence layer—noting that no business rule or SMS secret is trusted to the browser.
- **Slide 4 (Data & State Integrity):** Briefly walk through the 14 normalized tables and the enforced state machines (`BOOKED -> CHECKED_IN -> IN_CONSULTATION -> COMPLETED` and `PENDING -> PARTIALLY_DISPENSED / PENDING_BACKORDER -> FULFILLED`).

### **2:15 – 7:15 | Slide 5–6: Live System Walkthrough (5 Minutes Total)**

#### **2:15 – 3:15 | Part A: Patient Portal & Reception Queue (Speaker 3)**
- Show the **Landing Page** and sign in as **Patient** (`kwame.mensah@st.campus.edu.gh`).
- Book a 30-minute doctor slot (highlight backend double-booking prevention) and show the **SMS Log** simulated confirmation.
- Switch to **Receptionist** (`reception@campusclinic.edu.gh`): run **Duplicate Screening** on a walk-in student with a `024...` Ghanaian phone number, register them (`CCIS-PT-YYYY-XXXX`), and **Check In** the booked patient to assign a live queue position.

#### **3:15 – 5:15 | Part B: Clinical Consultation & Controlled Amendment (Speaker 2)**
- Sign in as **Doctor** (`dr.asante@campusclinic.edu.gh`).
- **Summon** the checked-in patient from the live queue.
- Enter vital signs (show server-computed **BMI**), SOAP clinical notes, attach a validated **WHO ICD-10** code, and **Finalize** the consultation.
- Open the finalized encounter and add a **Controlled Amendment** with a justification reason—emphasizing that original medical text is preserved and `DELETE` is blocked (`HTTP 405`).
- Submit a multi-item **Electronic Prescription** straight to the campus pharmacy.

#### **5:15 – 6:30 | Part C: Pharmacy Dispensing & Stock Depletion (Speaker 4)**
- Sign in as **Pharmacist** (`pharmacy@campusclinic.edu.gh`).
- Locate the incoming prescription in the pharmacy queue.
- Perform a **Partial Dispense** followed by a **Full Dispense**, pointing out atomic `Prisma $transaction` stock deduction, low-stock threshold alerts, and the triggered SMS pickup alert.

#### **6:30 – 7:15 | Part D: Admin Governance & Live Automated Tests (Speaker 1)**
- Sign in as **Administrator** (`admin@campusclinic.edu.gh`) to show live clinical/pharmacy metrics and the immutable **AuditLog** trail.
- Switch to terminal and run `npm test` live to display **16/16 automated Vitest + Supertest tests passing**.

### **7:15 – 9:00 | Slides 7–9: Testing, Risk Register & Team Governance (Speaker 3 & Speaker 4)**
- **Slide 7 (Automated QA):** Summarize the 16 automated tests covering Ghanaian phone normalization, RBAC (`401`/`403`), duplicate screening, slot conflicts (`409`), `405` immutability, atomic dispensing, and SMS deduplication.
- **Slide 8 (Risk Register & External Service):** Highlight Risks `R-01` to `R-05` (duplicate files, negative stock race conditions, SMS downtime fallback via `MockSmsProvider`, unauthorized tampering, and DB backup).
- **Slide 9 (3-Week Role Rotation & Git Collaboration):** Show how the team rotated PM, Lead Dev, Tester, and Documentation Lead across Sprints 1–3 with per-member GitHub commits.

### **9:00 – 10:00 | Slide 10: Conclusion & Q&A (All Members)**
- Summarize compliance with all Week 8 deliverables and invite questions from the lecturer.

