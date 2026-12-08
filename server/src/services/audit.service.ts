import { prisma } from '../config/prisma';

export interface AuditEntryInput {
  userId?: string | null;
  userRole: string;
  action: string;
  entityType: string;
  entityId: string;
  reason?: string;
  previousValues?: unknown;
  updatedValues?: unknown;
  ipAddress?: string;
}

export async function recordAuditLog(input: AuditEntryInput): Promise<void> {
  try {
    await prisma.auditLog.create({
      data: {
        userId: input.userId ?? null,
        userRole: input.userRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        reason: input.reason ?? null,
        previousValues:
          input.previousValues !== undefined ? JSON.stringify(input.previousValues) : null,
        updatedValues:
          input.updatedValues !== undefined ? JSON.stringify(input.updatedValues) : null,
        ipAddress: input.ipAddress ?? null,
      },
    });
  } catch (err) {
    console.error('Failed to persist audit log:', err);
  }
}
