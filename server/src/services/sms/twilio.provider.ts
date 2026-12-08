import axios from 'axios';
import { env } from '../../config/env';
import { SmsProvider, SmsSendRequest, SmsSendResult } from './sms.provider';

/**
 * Twilio REST API SMS provider supporting Twilio test credentials and sandbox environments.
 * Official reference: https://www.twilio.com/docs/messaging/api/message-resource
 */
export class TwilioSmsProvider implements SmsProvider {
  public readonly name = 'TWILIO' as const;

  async send(request: SmsSendRequest): Promise<SmsSendResult> {
    const accountSid = process.env.TWILIO_ACCOUNT_SID?.trim() || env.TWILIO_ACCOUNT_SID;
    const authToken = process.env.TWILIO_AUTH_TOKEN?.trim() || env.TWILIO_AUTH_TOKEN;
    const fromNumber = process.env.TWILIO_PHONE_NUMBER?.trim() || env.TWILIO_PHONE_NUMBER;

    if (!accountSid || !authToken || !fromNumber) {
      return {
        success: false,
        provider: this.name,
        deliveryStatus: 'FAILED',
        errorMessage:
          'Twilio credentials (TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER) are not configured on the server.',
      };
    }

    try {
      const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(accountSid)}/Messages.json`;
      const payload = new URLSearchParams({
        To: request.to,
        From: fromNumber,
        Body: request.body,
      });

      const response = await axios.post(endpoint, payload.toString(), {
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          Authorization: `Basic ${Buffer.from(`${accountSid}:${authToken}`).toString('base64')}`,
        },
        timeout: 8000,
      });

      return {
        success: true,
        provider: this.name,
        deliveryStatus: 'SENT',
        providerReference: response.data?.sid || `TWILIO-${Date.now()}`,
      };
    } catch (err: unknown) {
      if (axios.isAxiosError(err)) {
        const twilioMessage =
          (err.response?.data as { message?: string } | undefined)?.message || err.message;
        return {
          success: false,
          provider: this.name,
          deliveryStatus: 'FAILED',
          errorMessage: `Twilio gateway error (${err.response?.status || 'NETWORK'}): ${twilioMessage}`,
        };
      }
      return {
        success: false,
        provider: this.name,
        deliveryStatus: 'FAILED',
        errorMessage: err instanceof Error ? err.message : 'Unknown Twilio gateway error.',
      };
    }
  }
}
