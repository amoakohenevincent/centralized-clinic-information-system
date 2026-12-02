const mongoose = require('mongoose');

const DEFAULT_TIME_SLOTS = [
  { hour: 9, minute: 0, label: '09:00 AM' },
  { hour: 9, minute: 30, label: '09:30 AM' },
  { hour: 10, minute: 0, label: '10:00 AM' },
  { hour: 10, minute: 30, label: '10:30 AM' },
  { hour: 11, minute: 0, label: '11:00 AM' },
  { hour: 14, minute: 0, label: '02:00 PM' },
  { hour: 14, minute: 30, label: '02:30 PM' },
  { hour: 15, minute: 30, label: '03:30 PM' },
];

const DOCTORS = [
  {
    id: 'clinician-123',
    _id: 'doc_664c3a001a90c40134567801',
    title: 'Dr.',
    firstName: 'Kwabena',
    lastName: 'Mensah',
    name: 'Dr. Kwabena Mensah (Internal Medicine & Campus Health)',
    specialization: 'Internal Medicine & University Health',
    medicalLicenseNumber: 'MDC/RN/2014/88319',
  },
  {
    id: 'clinician-456',
    _id: 'doc_664c3a001a90c40134567802',
    title: 'Dr.',
    firstName: 'Akosua Serwaa',
    lastName: 'Boateng',
    name: 'Dr. Akosua Serwaa Boateng (Cardiology & Emergency)',
    specialization: 'Cardiology & Emergency Medicine',
    medicalLicenseNumber: 'MDC/RN/2016/44120',
  },
  {
    id: 'clinician-789',
    _id: 'doc_664c3a001a90c40134567803',
    title: 'Dr.',
    firstName: 'Kwame',
    lastName: 'Osei-Tutu',
    name: 'Dr. Kwame Osei-Tutu (Pediatrics & Family Health)',
    specialization: 'Pediatrics & Family Health',
    medicalLicenseNumber: 'MDC/RN/2018/31095',
  },
];

function createObjectIdString() {
  return new mongoose.Types.ObjectId().toString();
}

function toLocalDateKey(dateValue) {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '';
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
}

function formatTimeLabel(dateValue) {
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return '09:00 AM';
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true });
}

function normalizeStatus(status) {
  if (!status) return 'booked';
  const map = {
    checked_in: 'checked-in',
    in_consultation: 'in-consultation',
    no_show: 'no-show',
  };
  return map[status] || status;
}

function splitName(fullName = '') {
  const parts = String(fullName).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: 'Walk-In', lastName: 'Patient' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts[0], lastName: parts.slice(1).join(' ') };
}

class InMemoryClinicStore {
  constructor() {
    this.reset();
  }

  reset() {
    const today = new Date();
    const todayIso = today.toISOString();

    this.patients = [
      {
        _id: '664c3e1b1a90c40134567811',
        userId: 'patient-account-1',
        patientId: 'PAT-2026-0042',
        patientNumber: 'CCIS-PT-2026-0042',
        universityId: '10982341',
        patientType: 'student',
        firstName: 'Kofi',
        lastName: 'Mensah',
        legalName: 'Kofi Mensah',
        preferredName: 'Kofi',
        fullName: 'Kofi Mensah',
        gender: 'male',
        dateOfBirth: '2003-05-14T00:00:00.000Z',
        bloodGroup: 'O+',
        department: 'Department of Computer Science, Legon',
        address: 'Commonwealth Hall, Room B12, University of Ghana',
        phone: '+233240192834',
        phoneNumber: '+233 24 019 2834',
        email: 'kmensah042@st.ug.edu.gh',
      },
      {
        _id: '664c3e1b1a90c40134567812',
        patientId: 'PAT-2026-0089',
        patientNumber: 'CCIS-PT-2026-0089',
        universityId: 'EMP-2018-0419',
        patientType: 'staff',
        firstName: 'Prof. Akua',
        lastName: 'Amponsah-Boateng',
        legalName: 'Prof. Akua Amponsah-Boateng',
        preferredName: 'Prof. Akua',
        fullName: 'Prof. Akua Amponsah-Boateng',
        gender: 'female',
        dateOfBirth: '1981-11-04T00:00:00.000Z',
        bloodGroup: 'A-',
        department: 'Department of Biochemistry, Cell and Molecular Biology',
        address: 'Senior Staff Village, House 14, Legon',
        phone: '+233200187741',
        phoneNumber: '+233 20 018 7741',
        email: 'aamponsah@ug.edu.gh',
      },
      {
        _id: '664c3e1b1a90c40134567813',
        patientId: 'PAT-2026-0105',
        patientNumber: 'CCIS-PT-2026-0105',
        universityId: '10995501',
        patientType: 'student',
        firstName: 'Kwame',
        lastName: 'Osei-Asante',
        legalName: 'Kwame Osei-Asante',
        preferredName: 'Kwame',
        fullName: 'Kwame Osei-Asante',
        gender: 'male',
        dateOfBirth: '2004-02-28T00:00:00.000Z',
        bloodGroup: 'B+',
        department: 'School of Engineering Sciences, Legon',
        address: 'Akuafo Hall, Block D, Legon',
        phone: '+233550149902',
        phoneNumber: '+233 55 014 9902',
        email: 'kosei-asante@st.ug.edu.gh',
      },
    ];

    const slotTime = (h, m) => {
      const d = new Date(today);
      d.setHours(h, m, 0, 0);
      return d.toISOString();
    };

    this.appointments = [
      {
        _id: '664c3f2e1a90c40134567901',
        appointmentNumber: 'APT-2026-0042',
        queueNumber: 1,
        appointmentTime: '09:00 AM',
        appointmentDate: todayIso,
        startsAt: slotTime(9, 0),
        endsAt: slotTime(9, 30),
        appointmentType: 'routine',
        status: 'checked-in',
        reasonForVisit: 'Severe sore throat, high fever and fatigue for 2 days',
        patientId: this.patients[0]._id,
        doctorId: DOCTORS[0].id,
        source: 'patient',
      },
      {
        _id: '664c3f2e1a90c40134567902',
        appointmentNumber: 'APT-2026-0043',
        queueNumber: 2,
        appointmentTime: '09:30 AM',
        appointmentDate: todayIso,
        startsAt: slotTime(9, 30),
        endsAt: slotTime(10, 0),
        appointmentType: 'follow-up',
        status: 'checked-in',
        reasonForVisit: 'Blood pressure routine monitoring and medication refill check',
        patientId: this.patients[1]._id,
        doctorId: DOCTORS[0].id,
        source: 'patient',
      },
      {
        _id: '664c3f2e1a90c40134567903',
        appointmentNumber: 'APT-2026-0044',
        queueNumber: 3,
        appointmentTime: '10:15 AM',
        appointmentDate: todayIso,
        startsAt: slotTime(10, 15),
        endsAt: slotTime(10, 45),
        appointmentType: 'urgent',
        status: 'booked',
        reasonForVisit: 'Acute shortness of breath and wheezing during training at University Stadium',
        patientId: this.patients[2]._id,
        doctorId: DOCTORS[1].id,
        source: 'receptionist',
      },
    ];

    this.nextSeq = 45;
  }

  resolveDoctor(doctorId) {
    return (
      DOCTORS.find((d) => d.id === doctorId || d._id === doctorId) ||
      DOCTORS[0]
    );
  }

  hydrateAppointment(appt) {
    const patient =
      this.patients.find((p) => String(p._id) === String(appt.patientId)) ||
      this.patients[0];
    const doctor = this.resolveDoctor(appt.doctorId);

    return {
      ...appt,
      patientId: patient,
      doctorId: doctor,
      patientName: patient?.legalName || `${patient?.firstName || ''} ${patient?.lastName || ''}`.trim(),
      phone: patient?.phone || patient?.phoneNumber || '',
    };
  }

  getAvailabilityProvider() {
    return {
      getDoctors: async () => DOCTORS.map((d) => ({ id: d.id, name: d.name, specialization: d.specialization })),
      getSlots: async ({ doctorId, from, to }) => {
        const start = new Date(from);
        const end = new Date(to);
        const slots = [];
        const cursor = new Date(start);
        cursor.setHours(0, 0, 0, 0);

        while (cursor <= end) {
          for (const slot of DEFAULT_TIME_SLOTS) {
            const s = new Date(cursor);
            s.setHours(slot.hour, slot.minute, 0, 0);
            const e = new Date(s.getTime() + 30 * 60 * 1000);
            if (s >= start && s < end) {
              slots.push({
                doctorId,
                startsAt: s.toISOString(),
                endsAt: e.toISOString(),
                label: slot.label,
              });
            }
          }
          cursor.setDate(cursor.getDate() + 1);
        }
        return slots;
      },
    };
  }

  // ─── Patient Operations ───
  getPatientForUser(userId) {
    return this.patients.find((p) => p.userId === userId) || null;
  }

  createPatientForUser(userId, body) {
    const existing = this.getPatientForUser(userId);
    if (existing) return existing;
    const { firstName, lastName } = splitName(body.legalName);
    const num = this.patients.length + 43;
    const doc = {
      _id: createObjectIdString(),
      userId,
      patientId: `PAT-2026-0${num}`,
      patientNumber: `CCIS-PT-2026-0${num}`,
      universityId: body.universityId || `1099${1000 + num}`,
      patientType: 'student',
      firstName,
      lastName,
      legalName: body.legalName,
      preferredName: body.preferredName || firstName,
      fullName: body.legalName,
      dateOfBirth: body.dateOfBirth || '2003-01-01',
      phone: body.phone || '',
      phoneNumber: body.phone || '',
      address: body.address || 'Legon Campus, Accra',
      department: 'University of Ghana',
      gender: 'unspecified',
    };
    this.patients.unshift(doc);
    return doc;
  }

  updatePatientForUser(userId, updates) {
    const patient = this.getPatientForUser(userId);
    if (!patient) return null;
    Object.assign(patient, updates);
    if (updates.phone) patient.phoneNumber = updates.phone;
    return patient;
  }

  createWalkInPatient(body) {
    const { firstName, lastName } = splitName(body.legalName);
    const num = this.patients.length + 106;
    const doc = {
      _id: createObjectIdString(),
      patientId: `PAT-2026-${String(num).padStart(4, '0')}`,
      patientNumber: `CCIS-PT-2026-${String(num).padStart(4, '0')}`,
      universityId: body.universityId || `WALK-${num}`,
      patientType: 'walk-in',
      firstName,
      lastName,
      legalName: body.legalName,
      preferredName: body.preferredName || firstName,
      fullName: body.legalName,
      dateOfBirth: body.dateOfBirth || '2002-01-01',
      phone: body.phone || '',
      phoneNumber: body.phone || '',
      address: body.address || 'Accra, Ghana',
      department: 'Campus Walk-In',
      gender: 'unspecified',
    };
    this.patients.unshift(doc);
    return doc;
  }

  searchPatients(query = '') {
    const q = String(query || '').trim().toLowerCase();
    const list = q
      ? this.patients.filter((p) =>
          [p.patientId, p.patientNumber, p.universityId, p.legalName, p.fullName, p.preferredName, p.phone, p.phoneNumber, p.email]
            .filter(Boolean)
            .some((field) => String(field).toLowerCase().includes(q))
        )
      : this.patients;
    return list;
  }

  getPatientById(id) {
    return this.patients.find((p) => String(p._id) === String(id)) || null;
  }

  // ─── Appointment & Queue Operations ───
  bookAppointment(user, body) {
    let patient = null;
    if (body.patientId) {
      patient = this.getPatientById(body.patientId);
    }

    if (!patient && body.patientName) {
      const normalizedName = String(body.patientName).trim().toLowerCase();
      const normalizedPhone = String(body.phone || '').replace(/\s+/g, '');
      patient = this.patients.find(
        (p) =>
          (p.legalName && p.legalName.toLowerCase() === normalizedName) ||
          (normalizedPhone && p.phone && p.phone.replace(/\s+/g, '') === normalizedPhone)
      );
      if (!patient) {
        patient = this.createWalkInPatient({
          legalName: body.patientName,
          phone: body.phone || '',
          preferredName: splitName(body.patientName).firstName,
        });
      }
    }

    if (!patient && user?.id) {
      patient = this.getPatientForUser(user.id) || this.patients[0];
    }

    const startsAtDate = body.startsAt ? new Date(body.startsAt) : new Date();
    const endsAtDate = body.endsAt
      ? new Date(body.endsAt)
      : new Date(startsAtDate.getTime() + 30 * 60 * 1000);

    const dateKey = toLocalDateKey(startsAtDate);
    const sameDayCount = this.appointments.filter(
      (a) => toLocalDateKey(a.startsAt || a.appointmentDate) === dateKey
    ).length;

    const seq = this.nextSeq++;
    const record = {
      _id: createObjectIdString(),
      appointmentNumber: `APT-2026-${String(seq).padStart(4, '0')}`,
      queueNumber: sameDayCount + 1,
      appointmentTime: body.appointmentTime || formatTimeLabel(startsAtDate),
      appointmentDate: startsAtDate.toISOString(),
      startsAt: startsAtDate.toISOString(),
      endsAt: endsAtDate.toISOString(),
      appointmentType: body.appointmentType || 'routine',
      status: body.status ? normalizeStatus(body.status) : 'booked',
      reasonForVisit: body.reasonForVisit || 'General Medical Consultation',
      patientId: patient._id,
      doctorId: body.doctorId || DOCTORS[0].id,
      createdBy: user?.id || 'guest',
      source: user?.role === 'receptionist' ? 'receptionist' : 'patient',
    };

    this.appointments.unshift(record);
    return this.hydrateAppointment(record);
  }

  listAppointmentsForPatient(userId) {
    const patient = this.getPatientForUser(userId) || this.patients[0];
    return this.appointments
      .filter((a) => String(a.patientId) === String(patient._id))
      .sort((a, b) => new Date(b.startsAt) - new Date(a.startsAt))
      .map((a) => this.hydrateAppointment(a));
  }

  listSchedule({ from, to, doctorId } = {}) {
    const fromTime = from ? new Date(from).getTime() : 0;
    const toTime = to ? new Date(to).getTime() : Number.MAX_SAFE_INTEGER;
    const fromKey = from ? toLocalDateKey(from) : '';

    return this.appointments
      .filter((a) => {
        const apptTime = new Date(a.startsAt || a.appointmentDate).getTime();
        const matchesRange =
          (apptTime >= fromTime && apptTime < toTime) ||
          (fromKey && toLocalDateKey(a.startsAt || a.appointmentDate) === fromKey);
        if (!matchesRange) return false;
        if (doctorId && a.doctorId !== doctorId) return false;
        return true;
      })
      .sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt))
      .map((a) => this.hydrateAppointment(a));
  }

  updateAppointmentStatus(id, nextStatus) {
    const appt = this.appointments.find((a) => String(a._id) === String(id));
    if (!appt) return null;
    appt.status = normalizeStatus(nextStatus);
    return this.hydrateAppointment(appt);
  }

  cancelAppointment(id, reason) {
    const appt = this.appointments.find((a) => String(a._id) === String(id));
    if (!appt) return null;
    appt.status = 'cancelled';
    if (reason) appt.cancellationReason = String(reason).trim().slice(0, 500);
    return this.hydrateAppointment(appt);
  }

  getDashboardStats() {
    const todayKey = toLocalDateKey(new Date());
    const todayAppts = this.appointments.filter(
      (a) => toLocalDateKey(a.startsAt || a.appointmentDate) === todayKey
    );
    const awaitingConsultation = todayAppts.filter((a) => a.status === 'checked-in').length;
    const completedToday = todayAppts.filter((a) => a.status === 'completed').length;
    const upcomingAppointments = this.appointments.filter(
      (a) =>
        toLocalDateKey(a.startsAt || a.appointmentDate) >= todayKey &&
        ['booked', 'scheduled', 'checked-in'].includes(a.status)
    ).length;

    return {
      todayAppointments: todayAppts.length,
      upcomingAppointments,
      awaitingConsultation,
      completedToday,
      totalConsultations: 142 + completedToday,
    };
  }

  getAppointmentQueue({ status = 'all', date } = {}) {
    const filterDate = date && date !== 'all' ? date : '';

    return this.appointments
      .filter((a) => {
        if (filterDate && toLocalDateKey(a.startsAt || a.appointmentDate) !== filterDate) {
          return false;
        }
        if (status && status !== 'all') {
          const target = normalizeStatus(status);
          if (target === 'scheduled' || target === 'booked') {
            return a.status === 'booked' || a.status === 'scheduled';
          }
          return a.status === target;
        }
        return true;
      })
      .sort((a, b) => (a.queueNumber || 999) - (b.queueNumber || 999))
      .map((a) => this.hydrateAppointment(a));
  }
}

module.exports = new InMemoryClinicStore();

