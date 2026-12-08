import { useEffect, useRef } from 'react';
import { getAuthToken } from '../services/api';

export interface LiveClinicSyncEvent {
  id: string;
  topic: string;
  summary: string;
  actorRole: string;
  actorName: string;
  patientId?: string;
  doctorId?: string;
  appointmentId?: string;
  prescriptionId?: string;
  timestamp: string;
}

interface UseClinicSyncOptions {
  /** Silent data reload callback triggered on server events, focus, or fallback poll */
  onRefresh: () => void | Promise<void>;
  /** Optional handler invoked when a live event arrives from another role/account */
  onEvent?: (event: LiveClinicSyncEvent) => void;
  /** Current signed-in user role to avoid noisy toasts for self-triggered actions */
  currentRole?: string;
  /** Fallback polling interval in ms when SSE is unavailable (default 10000) */
  pollIntervalMs?: number;
}

/**
 * Keeps every USTED clinic workspace synchronized in real time across roles and tabs
 * via Server-Sent Events (/api/sync/events), coalesced focus refresh, and adaptive fallback polling
 * that pauses completely in hidden background tabs.
 */
export function useClinicSync({
  onRefresh,
  onEvent,
  currentRole,
  pollIntervalMs = 10000,
}: UseClinicSyncOptions) {
  const refreshRef = useRef(onRefresh);
  const eventRef = useRef(onEvent);
  const roleRef = useRef(currentRole);
  const seenIdsRef = useRef<Set<string>>(new Set());

  refreshRef.current = onRefresh;
  eventRef.current = onEvent;
  roleRef.current = currentRole;

  useEffect(() => {
    const token = getAuthToken();
    let eventSource: EventSource | null = null;
    let sseConnected = false;
    let refreshTimer: number | null = null;
    let lastPollAt = Date.now();

    const scheduleCoalescedRefresh = () => {
      if (refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        lastPollAt = Date.now();
        void refreshRef.current();
      }, 120);
    };

    if (token && typeof EventSource !== 'undefined') {
      eventSource = new EventSource(`/api/sync/events?token=${encodeURIComponent(token)}`);
      eventSource.addEventListener('open', () => {
        sseConnected = true;
      });
      eventSource.addEventListener('error', () => {
        sseConnected = false;
      });
      eventSource.addEventListener('sync', (msg) => {
        sseConnected = true;
        try {
          const parsed = JSON.parse((msg as MessageEvent).data) as LiveClinicSyncEvent;
          if (seenIdsRef.current.has(parsed.id)) return;
          seenIdsRef.current.add(parsed.id);
          if (seenIdsRef.current.size > 100) {
            const first = seenIdsRef.current.values().next().value;
            if (first) seenIdsRef.current.delete(first);
          }

          scheduleCoalescedRefresh();

          if (eventRef.current && parsed.actorRole !== roleRef.current) {
            eventRef.current(parsed);
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      });
    }

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        scheduleCoalescedRefresh();
      }
    };

    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const timer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const effectiveInterval = sseConnected ? Math.max(pollIntervalMs * 3, 30000) : pollIntervalMs;
      if (Date.now() - lastPollAt >= effectiveInterval) {
        scheduleCoalescedRefresh();
      }
    }, Math.min(pollIntervalMs, 5000));

    return () => {
      if (eventSource) {
        eventSource.close();
      }
      if (refreshTimer !== null) {
        window.clearTimeout(refreshTimer);
      }
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.clearInterval(timer);
    };
  }, [pollIntervalMs]);
}
