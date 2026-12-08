export interface SmsSendRequest {
  to: string;
  body: string;
}

export interface SmsSendResult {
  success: boolean;
  provider: 'MOCK' | 'TWILIO';
  deliveryStatus: 'SENT' | 'SIMULATED' | 'FAILED';
  providerReference?: string;
  errorMessage?: string;
}

export interface SmsProvider {
  readonly name: 'MOCK' | 'TWILIO';
  send(request: SmsSendRequest): Promise<SmsSendResult>;
}
