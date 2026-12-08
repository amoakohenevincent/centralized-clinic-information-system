import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { normalizeGhanaianPhoneNumber } from './phone-number.util';
import { SmsProvider } from './sms.provider';
import { MockSmsProvider } from './mock-sms.provider';
import { TwilioSmsProvider } from './twilio.provider';

export type SmsMessageType =
  | 'APPOINTMENT_BOOKED'
  | 'APPOINTMENT_CONFIRMED'
  | 'PATIENT_CHECKED_IN'
  | 'PRESCRIPTION_READY'
  | 'MANUAL_NOTICE';

export interface DispatchSmsInput {
  patientId?: string;
  appointmentId?: string;
  prescriptionId?: string;
  phoneNumber: string;
  messageType: SmsMessageType;
  messageContent: string;
  deduplicationKey?: string;
  forceProvider?: 'mock' | 'twilio';
}

export class SmsService {
  private getProvider(forceProvider?: 'mock' | 'twilio'): SmsProvider {
    const mode = forceProvider || (process.env.SMS_PROVIDER || env.SMS_PROVIDER).toLowerCase();
    if (mode === 'twilio') {
      return new TwilioSmsProvider();
    }
    return new MockSmsProvider();
  }

  /**
   * Sends or simulates an SMS notification and persists the record in SQLite.
   * Never throws into caller clinical workflows if the external gateway fails.
   */
  async dispatch(input: DispatchSmsInput) {
    // 1. Duplicate notification prevention
    if (input.deduplicationKey) {
      const existing = await prisma.sMSLog.findUnique({
        where: { deduplicationKey: input.deduplicationKey },
      });
      if (existing && (existing.deliveryStatus === 'SENT' || existing.deliveryStatus === 'SIMULATED')) {
        return { duplicatePrevented: true, log: existing };
      }
    }

    const provider = this.getProvider(input.forceProvider);

    // 2. Validate & normalize Ghanaian phone number
    const phoneCheck = normalizeGhanaianPhoneNumber(input.phoneNumber);
    if (!phoneCheck.valid || !phoneCheck.normalized) {
      const failedLog = await prisma.sMSLog.create({
        data: {
          patientId: input.patientId ?? null,
          appointmentId: input.appointmentId ?? null,
          prescriptionId: input.prescriptionId ?? null,
          phoneNumber: input.phoneNumber,
          messageType: input.messageType,
          messageContent: input.messageContent,
          provider: provider.name,
          deliveryStatus: 'FAILED',
          errorMessage: phoneCheck.error || 'Invalid phone number.',
        },
      });
      return { duplicatePrevented: false, log: failedLog };
    }

    // 3. Dispatch via configured provider with graceful error handling
    try {
      const result = await provider.send({
        to: phoneCheck.normalized,
        body: input.messageContent,
      });

      const log = await prisma.sMSLog.create({
        data: {
          patientId: input.patientId ?? null,
          appointmentId: input.appointmentId ?? null,
          prescriptionId: input.prescriptionId ?? null,
          phoneNumber: phoneCheck.normalized,
          messageType: input.messageType,
          messageContent: input.messageContent,
          provider: result.provider,
          deliveryStatus: result.deliveryStatus,
          providerReference: result.providerReference ?? null,
          errorMessage: result.errorMessage ?? null,
          deduplicationKey: result.success ? (input.deduplicationKey ?? null) : null,
          sentAt: result.success ? new Date() : null,
        },
      });

      return { duplicatePrevented: false, log };
    } catch (err) {
      const failedLog = await prisma.sMSLog.create({
        data: {
          patientId: input.patientId ?? null,
          appointmentId: input.appointmentId ?? null,
          prescriptionId: input.prescriptionId ?? null,
          phoneNumber: phoneCheck.normalized,
          messageType: input.messageType,
          messageContent: input.messageContent,
          provider: provider.name,
          deliveryStatus: 'FAILED',
          errorMessage: err instanceof Error ? err.message : 'Unexpected SMS service failure.',
        },
      });
      return { duplicatePrevented: false, log: failedLog };
    }
  }

  async sendAppointmentBooked(params: {
    patientId: string;
    appointmentId: string;
    appointmentNumber: string;
    phoneNumber: string;
    doctorName: string;
    appointmentDate: string;
    startTime: string;
  }) {
    // Privacy rule: never include diagnosis or clinical details
    const content = `USTED Health Services: Appointment ${params.appointmentNumber} with ${params.doctorName} is confirmed for ${params.appointmentDate} at ${params.startTime}. Please arrive 10 minutes early.`;
    return this.dispatch({
      patientId: params.patientId,
      appointmentId: params.appointmentId,
      phoneNumber: params.phoneNumber,
      messageType: 'APPOINTMENT_BOOKED',
      messageContent: content,
      deduplicationKey: `APT-BOOKED-${params.appointmentId}`,
    });
  }

  async sendPatientCheckedIn(params: {
    patientId: string;
    appointmentId: string;
    appointmentNumber: string;
    phoneNumber: string;
    doctorName: string;
    queuePosition: number;
  }) {
    const content = `USTED Health Services: You are checked in for ${params.appointmentNumber} (Queue #${params.queuePosition}) with ${params.doctorName}. Please wait in the clinic lounge.`;
    return this.dispatch({
      patientId: params.patientId,
      appointmentId: params.appointmentId,
      phoneNumber: params.phoneNumber,
      messageType: 'PATIENT_CHECKED_IN',
      messageContent: content,
      deduplicationKey: `APT-CHECKIN-${params.appointmentId}`,
    });
  }

  async sendPatientSummoned(params: {
    patientId: string;
    appointmentId: string;
    appointmentNumber: string;
    phoneNumber: string;
    doctorName: string;
  }) {
    const content = `USTED Health Services: ${params.doctorName} is now ready to see you for ${params.appointmentNumber}. Please proceed to the consultation room.`;
    return this.dispatch({
      patientId: params.patientId,
      appointmentId: params.appointmentId,
      phoneNumber: params.phoneNumber,
      messageType: 'APPOINTMENT_CONFIRMED',
      messageContent: content,
      deduplicationKey: `APT-SUMMON-${params.appointmentId}`,
    });
  }

  async sendPrescriptionIssued(params: {
    patientId: string;
    prescriptionId: string;
    prescriptionNumber: string;
    phoneNumber: string;
    doctorName: string;
  }) {
    const content = `USTED Health Services: ${params.doctorName} has sent prescription ${params.prescriptionNumber} to the Campus Clinic Pharmacy. You will be notified once dispensed.`;
    return this.dispatch({
      patientId: params.patientId,
      prescriptionId: params.prescriptionId,
      phoneNumber: params.phoneNumber,
      messageType: 'MANUAL_NOTICE',
      messageContent: content,
      deduplicationKey: `RX-ISSUED-${params.prescriptionId}`,
    });
  }

  async sendPrescriptionReady(params: {
    patientId: string;
    prescriptionId: string;
    prescriptionNumber: string;
    phoneNumber: string;
  }) {
    // Privacy rule: omit medicine names/diagnoses, only send collection notice
    const content = `USTED Pharmacy: Your prescription ${params.prescriptionNumber} is ready for collection at the Campus Clinic Dispensary. Please present your USTED Campus ID.`;
    return this.dispatch({
      patientId: params.patientId,
      prescriptionId: params.prescriptionId,
      phoneNumber: params.phoneNumber,
      messageType: 'PRESCRIPTION_READY',
      messageContent: content,
      deduplicationKey: `RX-READY-${params.prescriptionId}`,
    });
  }
}

export const smsService = new SmsService();
