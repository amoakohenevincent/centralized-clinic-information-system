import crypto from 'crypto';
import { SmsProvider, SmsSendRequest, SmsSendResult } from './sms.provider';

/**
 * Deterministic mock SMS adapter for local development and automated testing.
 * Explicitly records deliveryStatus as SIMULATED and never claims live network delivery.
 */
export class MockSmsProvider implements SmsProvider {
  public readonly name = 'MOCK' as const;

  async send(request: SmsSendRequest): Promise<SmsSendResult> {
    if (!request.to.startsWith('+233')) {
      return {
        success: false,
        provider: this.name,
        deliveryStatus: 'FAILED',
        errorMessage: 'Mock SMS provider requires a valid E.164 Ghanaian recipient number.',
      };
    }

    // Allow deliberate failure testing using reserved test number +233240000000
    if (request.to === '+233240000000') {
      return {
        success: false,
        provider: this.name,
        deliveryStatus: 'FAILED',
        errorMessage: 'Simulated carrier rejection for test failure number (+233240000000).',
      };
    }

    const ref = `MOCK-SMS-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    return {
      success: true,
      provider: this.name,
      deliveryStatus: 'SIMULATED',
      providerReference: ref,
    };
  }
}
