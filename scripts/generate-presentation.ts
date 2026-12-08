import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';

const MAROON = '#8C003B';
const GOLD = '#DD9933';
const CHARCOAL = '#191919';
const MUTED = '#525252';
const ALABASTER = '#F7F6F4';
const CARD_BG = '#FFFFFF';
const BORDER = '#D6D3CE';
const SOFT_MAROON = '#F5E6EC';
const SOFT_GOLD = '#FFF4DC';

interface SlideCard {
  title: string;
  body: string[];
  accent?: string;
}

interface SlideSpec {
  number: number;
  tag: string;
  title: string;
  subtitle: string;
  layout: 'hero' | 'cards' | 'flow' | 'table' | 'split';
  cards?: SlideCard[];
  table?: { headers: string[]; rows: string[][]; colWeights: number[] };
  footerNote?: string;
}

const SLIDES: SlideSpec[] = [
  {
    number: 1,
    tag: 'WEEK 8 CAPSTONE PRESENTATION',
    title: 'Centralized Clinic Information System (CCIS)',
    subtitle: 'Digitizing Outpatient Workflows for USTED Health Services (Kumasi/Tanoso & Asante-Mampong)',
    layout: 'hero',
    cards: [
      { title: 'Scope Covered', body: ['5 Integrated Modules', '5 RBAC User Portals', '14-Table SQLite DB'] },
      { title: 'External Service', body: ['Twilio / Mock SMS Sandbox', 'Ghanaian +233 Normalization', 'Non-Blocking SMSLog'] },
      { title: 'Verification & Docs', body: ['16/16 Vitest + Supertest', 'IEEE 830 SRS & UML', 'Risk Register & Sprint Plan'] },
    ],
    footerNote: 'Fill in Group Number, Course Code, and Presenters before Demo Day',
  },
  {
    number: 2,
    tag: '01 · PROBLEM & OBJECTIVES',
    title: 'Why Campus Clinics Need CCIS',
    subtitle: 'Replacing fragmented paper folders and queue blind spots with one auditable clinical workflow',
    layout: 'cards',
    cards: [
      {
        title: 'Campus Clinic Pain Points',
        accent: MAROON,
        body: [
          '• Paper folders cause duplicate or misplaced student health records.',
          '• Reception and doctors lack real-time visibility into waiting queues.',
          '• Handwritten prescriptions risk illegible dosages and pharmacy stockouts.',
          '• Missed appointments due to lack of automated SMS reminders.',
        ],
      },
      {
        title: 'CCIS Core Objectives',
        accent: GOLD,
        body: [
          '• Unique patient IDs (CCIS-PT-YYYY-XXXX) with duplicate screening.',
          '• Enforced queue lifecycle: BOOKED -> CHECKED_IN -> IN_CONSULTATION -> COMPLETED.',
          '• Vitals/BMI, SOAP notes, WHO ICD-10 coding & non-destructive amendments.',
          '• Atomic pharmacy stock depletion + Ghanaian (+233) SMS alerts.',
        ],
      },
    ],
  },
  {
    number: 3,
    tag: '02 · SYSTEM ARCHITECTURE',
    title: 'Three-Tier Layered Architecture & Security',
    subtitle: 'Server-authoritative business logic with strict JWT + 5-role RBAC enforcement',
    layout: 'cards',
    cards: [
      {
        title: 'Tier 1: Presentation (React 19)',
        accent: MAROON,
        body: [
          '• Vite 8 + TypeScript + Tailwind CSS v4',
          '• 5 role-scoped portals: Patient, Receptionist, Doctor, Pharmacist, Admin',
          '• Live polling clinic sync hook & printable visit slips',
        ],
      },
      {
        title: 'Tier 2: API & Logic (Express.js)',
        accent: GOLD,
        body: [
          '• JWT authentication + bcryptjs (10 rounds) + Zod validation',
          '• Strict RBAC middleware (401/403) & HTTP 405 clinical delete block',
          '• Swappable SMS gateway (SMS_PROVIDER=mock | twilio)',
        ],
      },
      {
        title: 'Tier 3: Data (Prisma + SQLite)',
        accent: CHARCOAL,
        body: [
          '• 14 normalized relational models in prisma/schema.prisma',
          '• Atomic $transaction guards for dispensing & amendments',
          '• Immutable AuditLog & deduplicated SMSLog tables',
        ],
      },
    ],
  },
  {
    number: 4,
    tag: '03 · DATABASE & STATE MACHINES',
    title: 'Normalized Schema & Enforced Lifecycles',
    subtitle: 'Preventing invalid transitions, double-booking conflicts, and negative pharmacy inventory',
    layout: 'flow',
    cards: [
      {
        title: 'Appointment & Queue State Machine',
        accent: MAROON,
        body: [
          '1. BOOKED (Patient / Receptionist; backend blocks 30-min overlap with HTTP 409)',
          '2. CHECKED_IN (Receptionist assigns queue position + triggers SMS alert)',
          '3. IN_CONSULTATION (Doctor summons next waiting patient)',
          '4. COMPLETED (Consultation finalized; appointment locked)',
        ],
      },
      {
        title: 'Prescription & Stock State Machine',
        accent: GOLD,
        body: [
          '1. PENDING (Doctor submits multi-item e-prescription from consultation)',
          '2. PARTIALLY_DISPENSED / PENDING_BACKORDER (Partial stock or restock needed)',
          '3. FULFILLED (Full quantity dispensed via Prisma $transaction + pickup SMS)',
          '• Low-stock alerts fire automatically when availableQuantity <= reorderLevel',
        ],
      },
    ],
  },
  {
    number: 5,
    tag: '04 · LIVE DEMO ROADMAP (MIN 2:15–5:15)',
    title: 'Live System Walkthrough — Clinical Flow',
    subtitle: 'End-to-end demonstration across Patient, Receptionist, and Doctor portals',
    layout: 'cards',
    cards: [
      {
        title: '1. Patient Portal (Min 2:15)',
        accent: MAROON,
        body: [
          'Login: kwame.mensah@st.campus.edu.gh',
          '• Book a 30-minute consultation slot',
          '• Inspect simulated +233 SMS confirmation log',
        ],
      },
      {
        title: '2. Receptionist Queue (Min 2:45)',
        accent: GOLD,
        body: [
          'Login: reception@campusclinic.edu.gh',
          '• Run duplicate screen & walk-in registration',
          '• Check in patient -> live queue position + SMS',
        ],
      },
      {
        title: '3. Doctor Consultation (Min 3:15)',
        accent: CHARCOAL,
        body: [
          'Login: dr.asante@campusclinic.edu.gh',
          '• Summon patient, enter Vitals (auto BMI), SOAP & ICD-10',
          '• Finalize, add audited Amendment, send E-Rx',
        ],
      },
    ],
  },
  {
    number: 6,
    tag: '05 · LIVE DEMO ROADMAP (MIN 5:15–7:15)',
    title: 'Live System Walkthrough — Pharmacy & Governance',
    subtitle: 'Closing the loop from electronic prescription dispensing to admin audit trails',
    layout: 'cards',
    cards: [
      {
        title: '4. Campus Pharmacy (Min 5:15)',
        accent: MAROON,
        body: [
          'Login: pharmacy@campusclinic.edu.gh',
          '• Open incoming Rx from consultation',
          '• Execute partial then full dispense',
          '• Verify atomic stock depletion & low-stock alert',
        ],
      },
      {
        title: '5. Admin & Automated QA (Min 6:30)',
        accent: GOLD,
        body: [
          'Login: admin@campusclinic.edu.gh',
          '• Inspect live clinical & pharmacy analytics',
          '• Review immutable AuditLog entries',
          '• Run `npm test` live in terminal (16/16 PASS)',
        ],
      },
    ],
  },
  {
    number: 7,
    tag: '06 · AUTOMATED VERIFICATION',
    title: 'Test Plan & Automated QA Results (16 / 16 PASS)',
    subtitle: 'Vitest + Supertest integration suite executing against Express API & SQLite/Prisma',
    layout: 'table',
    table: {
      headers: ['Area', 'Cases', 'Verified Behaviour'],
      colWeights: [1.3, 0.8, 3.9],
      rows: [
        ['Utilities', 'TC-01..04', 'Ghanaian E.164 (+233) normalization, invalid prefix rejection, BMI bounds'],
        ['Auth & RBAC', 'TC-05..09', 'HTTP 401 unauthenticated/bad login; HTTP 403 cross-role enforcement'],
        ['Registration', 'TC-10..11', 'CCIS-PT-YYYY-XXXX generation, invalid phone 400, duplicate screening'],
        ['Queue Flow', 'TC-12', 'Booking + SMS log, slot overlap prevention (409), check-in & summon'],
        ['Consultations', 'TC-13..14', 'ICD-10 validation (400), SOAP/BMI finalize, HTTP 405 delete block & amend'],
        ['Pharmacy & Gov', 'TC-15..16', 'Partial/full dispense + stock depletion, SMS dedup key, <250 ms admin API'],
      ],
    },
  },
  {
    number: 8,
    tag: '07 · RISK GOVERNANCE & EXTERNAL SERVICE',
    title: 'Risk Register & External SMS Resilience',
    subtitle: 'Proactive technical controls mitigating clinical, operational, and integration failures',
    layout: 'table',
    table: {
      headers: ['ID', 'Identified Risk', 'Mitigation Implemented in CCIS'],
      colWeights: [0.65, 2.1, 3.25],
      rows: [
        ['R-01', 'Duplicate walk-in patient files', 'Pre-registration screening on Campus ID, +233 phone, name/DOB'],
        ['R-02', 'Negative stock on concurrent dispense', 'Atomic Prisma $transaction stock check before decrementing quantity'],
        ['R-03', 'External Twilio SMS gateway outage', 'Swappable MockSmsProvider fallback + non-blocking FAILED SMSLog'],
        ['R-04', 'Tampering with finalized clinical notes', 'RBAC guards, HTTP 405 on DELETE, immutable ConsultationAmendment'],
        ['R-05', 'Accidental DB loss or commit of PHI', '.gitignore blocks prisma/data/*.db; reproducible migrations + seed'],
      ],
    },
  },
  {
    number: 9,
    tag: '08 · TEAM & SPRINT GOVERNANCE',
    title: '8-Week Sprints & 3-Week Role Rotation',
    subtitle: 'Balanced module ownership and rotating leadership across all team members',
    layout: 'table',
    table: {
      headers: ['Member', 'Module Owned', 'Weeks 1–3', 'Weeks 4–6', 'Weeks 7–8'],
      colWeights: [1.0, 2.3, 0.9, 0.9, 0.9],
      rows: [
        ['Kuugbepuo Ametus', 'M1: Registration, Duplicate Check & Queue', 'Lead Dev', 'PM', 'Doc Lead'],
        ['Vincent Amoakohene', 'M2: Consultations, Vitals/BMI & ICD-10', 'PM', 'Lead Dev', 'Tester'],
        ['5240101431-SL', 'M3: E-Prescriptions & Pharmacy Stock', 'Tester', 'Doc Lead', 'PM'],
        ['vincentamoakohene', 'M4: Patient Portal & SMS Sandbox (+233)', 'Doc Lead', 'Tester', 'Lead Dev'],
      ],
    },
  },
  {
    number: 10,
    tag: '09 · CONCLUSION & Q&A',
    title: 'Full Compliance & Ready for Deployment',
    subtitle: 'Thank you — Questions & Live Discussion',
    layout: 'cards',
    cards: [
      {
        title: 'Deliverables Complete',
        accent: MAROON,
        body: [
          '✓ Working 5-module system + SQLite DB + SMS sandbox',
          '✓ IEEE 830 SRS, UML diagrams & DB/API design docs',
          '✓ Risk register, sprint plans & 3-week role rotation',
        ],
      },
      {
        title: 'Verification & Reflections',
        accent: GOLD,
        body: [
          '✓ 16/16 automated Vitest + Supertest cases passing',
          '✓ Individual 1-page reflections linked to course units',
          '✓ Ready for live lecturer demonstration & Q&A',
        ],
      },
    ],
  },
];

function drawSlide(doc: PDFKit.PDFDocument, slide: SlideSpec, totalSlides: number) {
  const W = doc.page.width; // 841.89 (A4 landscape)
  const H = doc.page.height; // 595.28
  const marginX = 44;
  const contentW = W - marginX * 2;

  doc.rect(0, 0, W, H).fill(ALABASTER);

  if (slide.layout === 'hero') {
    doc.rect(0, 0, W, 250).fill(MAROON);
    doc.rect(0, 250, W, 6).fill(GOLD);

    doc
      .fillColor('#FFC712')
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(slide.tag, marginX, 44, { width: contentW });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(28)
      .text(slide.title, marginX, 74, { width: contentW });

    doc
      .fillColor('#F5E6EC')
      .font('Helvetica')
      .fontSize(13.5)
      .text(slide.subtitle, marginX, 152, { width: contentW });

    const cards = slide.cards || [];
    const gap = 16;
    const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
    const cardY = 286;
    const cardH = 195;

    cards.forEach((c, idx) => {
      const cx = marginX + idx * (cardW + gap);
      doc.roundedRect(cx, cardY, cardW, cardH, 8).fillAndStroke(CARD_BG, BORDER);
      doc.rect(cx, cardY, cardW, 6).fill(idx === 1 ? GOLD : MAROON);
      doc
        .fillColor(MAROON)
        .font('Helvetica-Bold')
        .fontSize(13)
        .text(c.title, cx + 16, cardY + 22, { width: cardW - 32 });

      let by = cardY + 54;
      c.body.forEach((line) => {
        doc
          .fillColor(CHARCOAL)
          .font('Helvetica')
          .fontSize(11.5)
          .text(line, cx + 16, by, { width: cardW - 32 });
        by += 26;
      });
    });

    if (slide.footerNote) {
      doc
        .fillColor(MUTED)
        .font('Helvetica-Oblique')
        .fontSize(10)
        .text(slide.footerNote, marginX, H - 56, { width: contentW });
    }
  } else {
    // Standard content header bar
    doc.rect(0, 0, W, 94).fill(MAROON);
    doc.rect(0, 94, W, 4).fill(GOLD);

    doc
      .fillColor('#FFC712')
      .font('Helvetica-Bold')
      .fontSize(9.5)
      .text(slide.tag, marginX, 18, { width: contentW });

    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(20.5)
      .text(slide.title, marginX, 34, { width: contentW });

    doc
      .fillColor('#F5E6EC')
      .font('Helvetica')
      .fontSize(11)
      .text(slide.subtitle, marginX, 64, { width: contentW });

    const bodyTop = 120;

    if (slide.layout === 'cards' || slide.layout === 'flow') {
      const cards = slide.cards || [];
      const gap = 16;
      const cardW = (contentW - gap * (cards.length - 1)) / cards.length;
      const cardH = 395;

      cards.forEach((c, idx) => {
        const cx = marginX + idx * (cardW + gap);
        const accent = c.accent || MAROON;
        doc.roundedRect(cx, bodyTop, cardW, cardH, 8).fillAndStroke(CARD_BG, BORDER);
        doc.rect(cx, bodyTop, cardW, 7).fill(accent);
        doc
          .fillColor(accent === GOLD ? CHARCOAL : accent)
          .font('Helvetica-Bold')
          .fontSize(13.5)
          .text(c.title, cx + 18, bodyTop + 22, { width: cardW - 36 });

        let by = bodyTop + 58;
        c.body.forEach((line) => {
          const h = doc
            .font('Helvetica')
            .fontSize(11.5)
            .heightOfString(line, { width: cardW - 36, lineGap: 3 });
          doc
            .fillColor(CHARCOAL)
            .font('Helvetica')
            .fontSize(11.5)
            .text(line, cx + 18, by, { width: cardW - 36, lineGap: 3 });
          by += h + 16;
        });
      });
    } else if (slide.layout === 'table' && slide.table) {
      const { headers, rows, colWeights } = slide.table;
      const totalWeight = colWeights.reduce((a, b) => a + b, 0);
      const colWidths = colWeights.map((w) => (w / totalWeight) * contentW);

      let y = bodyTop + 6;
      const headerH = 34;
      doc.rect(marginX, y, contentW, headerH).fill(MAROON);
      let cx = marginX;
      headers.forEach((h, i) => {
        doc
          .fillColor('#FFFFFF')
          .font('Helvetica-Bold')
          .fontSize(11)
          .text(h, cx + 10, y + 10, { width: colWidths[i] - 20 });
        cx += colWidths[i];
      });
      y += headerH;

      rows.forEach((row, rIdx) => {
        const rowH = Math.max(
          40,
          ...row.map((cell, cIdx) =>
            doc.font('Helvetica').fontSize(10.5).heightOfString(cell, { width: colWidths[cIdx] - 20 }) + 20
          )
        );
        doc.rect(marginX, y, contentW, rowH).fill(rIdx % 2 === 0 ? CARD_BG : SOFT_MAROON);
        doc.rect(marginX, y, contentW, rowH).strokeColor(BORDER).lineWidth(0.6).stroke();

        let rcx = marginX;
        row.forEach((cell, cIdx) => {
          doc
            .fillColor(cIdx === 0 ? MAROON : CHARCOAL)
            .font(cIdx === 0 ? 'Helvetica-Bold' : 'Helvetica')
            .fontSize(10.5)
            .text(cell, rcx + 10, y + 10, { width: colWidths[cIdx] - 20 });
          rcx += colWidths[cIdx];
        });
        y += rowH;
      });
    }
  }

  // Slide Footer
  doc
    .moveTo(marginX, H - 34)
    .lineTo(W - marginX, H - 34)
    .strokeColor(BORDER)
    .lineWidth(0.8)
    .stroke();
  doc
    .fillColor(MUTED)
    .font('Helvetica')
    .fontSize(8.5)
    .text('USTED Health Services — Centralized Clinic Information System (CCIS)', marginX, H - 24, {
      width: contentW - 80,
    });
  doc
    .fillColor(MAROON)
    .font('Helvetica-Bold')
    .fontSize(9)
    .text(`Slide ${slide.number} / ${totalSlides}`, W - marginX - 75, H - 24, {
      width: 75,
      align: 'right',
    });
}

async function main() {
  const outPath = path.resolve(process.cwd(), 'docs/CCIS-Presentation.pdf');
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      layout: 'landscape',
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
      info: {
        Title: 'CCIS — 10-Minute Group Project Presentation',
        Author: 'USTED Health Services — CCIS Team',
      },
    });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    SLIDES.forEach((slide, idx) => {
      if (idx > 0) doc.addPage();
      drawSlide(doc, slide, SLIDES.length);
    });

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });

  console.log('Generated docs/CCIS-Presentation.pdf (10 slides)');
}

main().catch((err) => {
  console.error('Failed to generate presentation:', err);
  process.exit(1);
});

