import { EventEmitter } from 'events';

export type ClinicSyncTopic =
  | 'APPOINTMENT_BOOKED'
  | 'APPOINTMENT_CHECKED_IN'
  | 'PATIENT_SUMMONED'
  | 'APPOINTMENT_COMPLETED'
  | 'APPOINTMENT_CANCELLED'
  | 'QUEUE_UPDATED'
  | 'CONSULTATION_SAVED'
  | 'CONSULTATION_AMENDED'
  | 'PRESCRIPTION_ISSUED'
  | 'PRESCRIPTION_DISPENSED'
  | 'INVENTORY_UPDATED'
  | 'PATIENT_UPDATED'
  | 'MESSAGE_SENT';

export interface ClinicSyncEvent {
  id: string;
  topic: ClinicSyncTopic;
  summary: string;
  actorRole: string;
  actorName: string;
  patientId?: string;
  doctorId?: string;
  appointmentId?: string;
  prescriptionId?: string;
  timestamp: string;
}

class ClinicSyncBus extends EventEmitter {
  publish(event: Omit<ClinicSyncEvent, 'id' | 'timestamp'>): ClinicSyncEvent {
    const payload: ClinicSyncEvent = {
      ...event,
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      timestamp: new Date().toISOString(),
    };
    this.emit('clinic-sync', payload);
    return payload;
  }
}

export const clinicSyncBus = new ClinicSyncBus();
clinicSyncBus.setMaxListeners(100);
