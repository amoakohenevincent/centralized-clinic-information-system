import fs from 'fs';
import path from 'path';
import PDFDocument from 'pdfkit';
import {
  AlignmentType,
  BorderStyle,
  Document,
  Packer,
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
const CHARCOAL = '#191919';
const CHARCOAL_HEX = '191919';
const MUTED = '#525252';
const ALABASTER = '#F7F6F4';
const ALABASTER_HEX = 'F7F6F4';
const BORDER_HEX = 'D6D3CE';

interface MemberReflectionSpec {
  fileBase: string;
  memberLabel: string;
  moduleOwned: string;
  rolesHeld: string;
  contributionSummary: string;
  unit1Title: string;
  unit1Body: string;
  unit2Title: string;
  unit2Body: string;
  takeaway: string;
}

const MEMBERS: MemberReflectionSpec[] = [
  {
    fileBase: 'Member-1-Reflection',
    memberLabel: 'Kuugbepuo Ametus — Registration & Live Queue Lead',
    moduleOwned: 'M1: Patient Registration, Duplicate Screening, Receptionist Dashboard & Live Clinic Queueing',
    rolesHeld: 'Lead Developer (W1–3), Project Manager (W4–6), Documentation Lead (W7–8)',
    contributionSummary:
      'I owned Module 1 covering student/staff walk-in registration (CCIS-PT-YYYY-XXXX), pre-registration duplicate screening across USTED Campus ID and normalized phone numbers, and the live Receptionist waiting queue. I pushed feature commits for duplicate detection and check-in state transitions, reviewed pull requests during Sprint 2, and verified queue edge cases during Sprint 3 testing.',
    unit1Title: 'Unit 1 — Requirements Engineering & Modeling (SRS & State Machines)',
    unit1Body:
      'Translating front-desk clinic bottlenecks into IEEE 830 functional requirements and an explicit Appointment state machine (BOOKED -> CHECKED_IN -> IN_CONSULTATION -> COMPLETED) prevented ad-hoc status changes. Defining exact duplicate-check rules early in the SRS ensured walk-in registration stayed fast without merging separate patient identities.',
    unit2Title: 'Unit 2 — Software Project Management, Git Workflow & Automated QA',
    unit2Body:
      'Serving as Project Manager in Weeks 1–3 and Tester in Weeks 7–8 showed me how sprint planning, Risk Register controls (R-01 duplicate files), and Vitest + Supertest verification (TC-10 to TC-12) reinforce one another. Testing against real HTTP 409 slot-conflict and duplicate-match responses caught issues manual clicking missed.',
    takeaway:
      'Rotating governance roles taught me that clear requirements and repeatable automated tests are just as critical to reliable campus healthcare software as frontend speed.',
  },
  {
    fileBase: 'Member-2-Reflection',
    memberLabel: 'Vincent Amoakohene — Clinical Consultation & EMR Lead',
    moduleOwned: 'M2: Doctor Consultation Workspace, Vitals/BMI, SOAP Records, WHO ICD-10 Coding & Controlled Amendments',
    rolesHeld: 'Project Manager (W1–3), Lead Developer (W4–6), Tester (W7–8)',
    contributionSummary:
      'I owned Module 2 covering the Doctor consultation workspace, server-validated vital signs and BMI calculation, structured SOAP clinical notes, WHO ICD-10 diagnosis validation, and non-destructive clinical amendments. I contributed backend route handlers, Prisma transaction logic, consultation integration tests, and technical architecture documentation.',
    unit1Title: 'Unit 1 — System Architecture & Data Integrity (Three-Tier Design & Transactions)',
    unit1Body:
      'Applying three-tier architecture principles ensured BMI bounds, WHO ICD-10 code validation, and finalization locks were enforced on the Express/Prisma server rather than relying on browser state. Wrapping finalization and appointment completion in a single Prisma $transaction guaranteed that clinical encounters never end up half-saved.',
    unit2Title: 'Unit 2 — Application Security & Auditability',
    unit2Body:
      'Medical records require strict integrity: enforcing JWT + DOCTOR role guards (HTTP 401/403), blocking DELETE requests with HTTP 405 Method Not Allowed, and recording every post-finalization change in ConsultationAmendment + AuditLog protected clinical history against silent overwrites (Risk R-04).',
    takeaway:
      'Designing clinical software requires security-by-default constraints and clear documentation so every stakeholder trusts the medical record.',
  },
  {
    fileBase: 'Member-3-Reflection',
    memberLabel: '5240101431-SL (Adwoa Seidu) — Pharmacy & E-Prescription Lead',
    moduleOwned: 'M3: Electronic Prescriptions, USTED Pharmacy Formulary, Transactional Dispensing & Low-Stock Alerts',
    rolesHeld: 'Tester (W1–3), Documentation Lead (W4–6), Project Manager (W7–8)',
    contributionSummary:
      'I owned Module 3 linking clinicians directly to the USTED Campus Pharmacy through multi-item electronic prescriptions, medicine inventory management, partial/backorder/full dispensing workflows, and low-stock reorder alerts. I implemented stock movement ledgers, wrote dispensing integration tests (TC-15), and coordinated final Week 8 demo readiness.',
    unit1Title: 'Unit 1 — Database Engineering & Concurrency Control',
    unit1Body:
      'Database concepts around normalization and ACID transactions directly prevented Risk R-02 (negative inventory during concurrent dispensing). Modeling Medicine, Prescription, PrescriptionItem, DispensingRecord, and StockMovement separately gave full traceability of stock before and after every dispense.',
    unit2Title: 'Unit 2 — Software Quality Assurance & Release Governance',
    unit2Body:
      'Holding Tester, Documentation Lead, and final-sprint Project Manager roles taught me to connect automated Vitest verification directly to risk mitigation and SRS traceability. Recording exact test durations and HTTP assertions gave our team confidence ahead of the 10-minute demonstration.',
    takeaway:
      'Atomic database transactions and disciplined end-to-end testing eliminated stock discrepancies and kept pharmacy handoffs reliable.',
  },
  {
    fileBase: 'Member-4-Reflection',
    memberLabel: 'vincentamoakohene (Vince2456) — Patient Portal & External SMS Lead',
    moduleOwned: 'M4: Patient Self-Service Portal, 30-Min Slot Booking, Ghanaian +233 Normalization & SMS Sandbox',
    rolesHeld: 'Documentation Lead (W1–3), Tester (W4–6), Lead Developer (W7–8)',
    contributionSummary:
      'I owned Module 4 covering student/staff self-registration, online 30-minute appointment booking with conflict checks, patient medical/prescription visibility, and the swappable Twilio/Mock SMS gateway with Ghanaian E.164 (+233) normalization and deduplication keys in SMSLog.',
    unit1Title: 'Unit 1 — External Service Integration & Fault-Tolerant Design',
    unit1Body:
      'Integrating an external SMS gateway taught me the adapter pattern: abstracting MockSmsProvider and TwilioSmsProvider behind one interface kept development deterministic offline while remaining ready for live sandbox credentials. Logging FAILED deliveries non-blockingly prevented telecom errors from breaking patient check-in.',
    unit2Title: 'Unit 2 — Access Control, Privacy & Technical Documentation',
    unit2Body:
      'Patient portals must strictly isolate health data: verifying resource ownership on GET /api/patients/:id and consultation endpoints (TC-16, HTTP 403) ensured students can view only their own records. Leading documentation early in Weeks 1–3 also kept our API contracts aligned across all four modules.',
    takeaway:
      'Clean service abstractions and strict ownership checks make external integrations both resilient and safe for sensitive campus health data.',
  },
  {
    fileBase: 'Member-5-Reflection',
    memberLabel: 'Member 5 (Optional) — Admin Analytics & Cross-Module QA Lead',
    moduleOwned: 'M5: Admin User Provisioning, Clinical/Pharmacy Analytics, Immutable Audit Logs & E2E QA',
    rolesHeld: 'Co-Documentation / QA (W1–3), Co-PM / Dev (W4–6), Co-QA / Presenter (W7–8)',
    contributionSummary:
      'I supported Module 5 covering administrator user/role provisioning, live clinical and pharmacy statistics dashboards, immutable AuditLog inspection, responsive UI verification, and cross-module regression testing across all five portals.',
    unit1Title: 'Unit 1 — Security Governance, RBAC & Audit Trails',
    unit1Body:
      'Building the Admin governance layer reinforced the principle of least privilege: only ADMIN accounts can provision staff or inspect system-wide audit logs, while non-admin roles receive HTTP 403 Forbidden (verified by TC-09). Immutable audit records provide accountability across every clinical and inventory action.',
    unit2Title: 'Unit 2 — Software Verification, Performance & Team Collaboration',
    unit2Body:
      'Running cross-viewport UI checks alongside our 16-case Vitest + Supertest API suite (verifying <250 ms admin analytics latency in TC-16) showed how automated backend checks and manual UX walkthroughs complement one another prior to deployment.',
    takeaway:
      'Governance dashboards, automated latency/RBAC checks, and structured Git branching keep multi-developer projects cohesive through delivery.',
  },
];

async function generatePdf(spec: MemberReflectionSpec, outPath: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margins: { top: 40, bottom: 38, left: 48, right: 48 },
      info: {
        Title: `Individual Reflection — ${spec.memberLabel}`,
        Author: 'USTED Health Services — CCIS Team',
      },
    });
    const stream = fs.createWriteStream(outPath);
    doc.pipe(stream);

    const W = doc.page.width;
    const contentW = W - 96;
    const leftX = 48;

    doc.rect(0, 0, W, 92).fill(MAROON);
    doc.rect(0, 92, W, 4).fill(GOLD);

    doc
      .fillColor('#FFC712')
      .font('Helvetica-Bold')
      .fontSize(8)
      .text('WEEK 8 INDIVIDUAL ONE-PAGE REFLECTION (CCIS GROUP PROJECT)', leftX, 18, { width: contentW });
    doc
      .fillColor('#FFFFFF')
      .font('Helvetica-Bold')
      .fontSize(16)
      .text('Individual Project Reflection', leftX, 34, { width: contentW });
    doc
      .fillColor('#F5E6EC')
      .font('Helvetica')
      .fontSize(9.5)
      .text(`${spec.memberLabel}   |   USTED Health Services (CCIS)`, leftX, 58, { width: contentW });

    // Metadata box
    const metaY = 108;
    const metaH = 66;
    doc.roundedRect(leftX, metaY, contentW, metaH, 5).fillAndStroke(ALABASTER, '#D6D3CE');
    doc.rect(leftX, metaY, 4, metaH).fill(GOLD);
    const colMid = leftX + contentW / 2;

    const metaRows: Array<[string, string, string, string]> = [
      ['Student Name:', '___________________________', 'Index Number:', '___________________________'],
      ['Course Code:', '___________________________', 'Group / Lecturer:', '___________________________'],
      ['Roles Held:', spec.rolesHeld.slice(0, 38), 'Date:', '___________________________'],
    ];

    metaRows.forEach((r, idx) => {
      const ry = metaY + 10 + idx * 18;
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MAROON).text(r[0], leftX + 12, ry);
      doc.font('Helvetica').fontSize(8).fillColor(CHARCOAL).text(r[1], leftX + 82, ry);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(MAROON).text(r[2], colMid + 8, ry);
      doc.font('Helvetica').fontSize(8).fillColor(CHARCOAL).text(r[3], colMid + 86, ry);
    });

    doc.y = metaY + metaH + 14;

    const addSection = (heading: string, body: string) => {
      doc.font('Helvetica-Bold').fontSize(10.5).fillColor(MAROON).text(heading, leftX, doc.y, { width: contentW });
      doc.moveDown(0.2);
      doc.font('Helvetica').fontSize(9.3).fillColor(CHARCOAL).text(body, leftX, doc.y, {
        width: contentW,
        align: 'justify',
        lineGap: 1.5,
      });
      doc.moveDown(0.55);
    };

    addSection(`1. Module Contribution & Rotating Governance Roles (${spec.rolesHeld})`, `${spec.moduleOwned}. ${spec.contributionSummary}`);
    addSection(`2. ${spec.unit1Title}`, spec.unit1Body);
    addSection(`3. ${spec.unit2Title}`, spec.unit2Body);
    addSection('4. Key Takeaway', spec.takeaway);

    doc.moveDown(0.5);
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(MUTED)
      .text('Student Signature: ____________________________________      Date: ______________________', leftX, doc.y, {
        width: contentW,
      });

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

async function generateDocx(spec: MemberReflectionSpec, outPath: string): Promise<void> {
  const makeCell = (text: string, bold: boolean, pct: number, shade?: string) =>
    new TableCell({
      width: { size: pct, type: WidthType.PERCENTAGE },
      shading: shade ? { type: ShadingType.CLEAR, color: 'auto', fill: shade } : undefined,
      margins: { top: 60, bottom: 60, left: 100, right: 100 },
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text,
              bold,
              size: 18,
              color: bold ? MAROON_HEX : CHARCOAL_HEX,
              font: 'Calibri',
            }),
          ],
        }),
      ],
    });

  const metaTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      bottom: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      left: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      right: { style: BorderStyle.SINGLE, size: 6, color: BORDER_HEX },
      insideHorizontal: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
      insideVertical: { style: BorderStyle.SINGLE, size: 4, color: BORDER_HEX },
    },
    rows: [
      new TableRow({
        children: [
          makeCell('Student Name', true, 18, ALABASTER_HEX),
          makeCell('[Enter Full Name]', false, 32),
          makeCell('Index Number', true, 18, ALABASTER_HEX),
          makeCell('[Enter Index Number]', false, 32),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Course Code', true, 18, ALABASTER_HEX),
          makeCell('[Enter Course Code]', false, 32),
          makeCell('Group / Lecturer', true, 18, ALABASTER_HEX),
          makeCell('[Group No. / Lecturer]', false, 32),
        ],
      }),
      new TableRow({
        children: [
          makeCell('Module Owned', true, 18, ALABASTER_HEX),
          makeCell(spec.moduleOwned, false, 32),
          makeCell('Roles Held', true, 18, ALABASTER_HEX),
          makeCell(spec.rolesHeld, false, 32),
        ],
      }),
    ],
  });

  const section = (heading: string, body: string): Paragraph[] => [
    new Paragraph({
      spacing: { before: 160, after: 60 },
      children: [new TextRun({ text: heading, bold: true, size: 22, color: MAROON_HEX, font: 'Calibri' })],
    }),
    new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: { after: 100, line: 260 },
      children: [new TextRun({ text: body, size: 20, color: CHARCOAL_HEX, font: 'Calibri' })],
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: { margin: { top: 720, bottom: 720, left: 900, right: 900 } },
        },
        children: [
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: 'WEEK 8 INDIVIDUAL ONE-PAGE REFLECTION — CCIS',
                bold: true,
                size: 18,
                color: MAROON_HEX,
                font: 'Calibri',
              }),
            ],
          }),
          new Paragraph({
            spacing: { after: 140 },
            children: [
              new TextRun({
                text: `Individual Reflection — ${spec.memberLabel}`,
                bold: true,
                size: 28,
                color: CHARCOAL_HEX,
                font: 'Calibri',
              }),
            ],
          }),
          metaTable,
          ...section('1. My Contribution & Rotating Role Experience', spec.contributionSummary),
          ...section(`2. ${spec.unit1Title}`, spec.unit1Body),
          ...section(`3. ${spec.unit2Title}`, spec.unit2Body),
          ...section('4. Key Takeaway', spec.takeaway),
          new Paragraph({
            spacing: { before: 220 },
            children: [
              new TextRun({
                text: 'Student Signature: ____________________________________     Date: ______________________',
                bold: true,
                size: 20,
                color: CHARCOAL_HEX,
                font: 'Calibri',
              }),
            ],
          }),
        ],
      },
    ],
  });

  const buf = await Packer.toBuffer(doc);
  fs.writeFileSync(outPath, buf);
}

async function main() {
  const outDir = path.resolve(process.cwd(), 'docs/reflections');
  fs.mkdirSync(outDir, { recursive: true });

  for (const spec of MEMBERS) {
    await generatePdf(spec, path.join(outDir, `${spec.fileBase}.pdf`));
    await generateDocx(spec, path.join(outDir, `${spec.fileBase}.docx`));
    console.log(`Generated docs/reflections/${spec.fileBase}.pdf and .docx`);
  }
}

main().catch((err) => {
  console.error('Failed to generate reflections:', err);
  process.exit(1);
});

