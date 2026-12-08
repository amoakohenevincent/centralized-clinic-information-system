import crypto from 'crypto';
import path from 'path';
import fs from 'fs';

const defaultDbDir = path.resolve(process.cwd(), 'prisma/data');
if (!fs.existsSync(defaultDbDir)) {
  fs.mkdirSync(defaultDbDir, { recursive: true });
}

const fallbackJwtSecret = crypto.randomBytes(32).toString('hex');

export const env = {
  PORT: Number(process.env.PORT || 3000),
  NODE_ENV: process.env.NODE_ENV || 'development',
  DATABASE_URL: process.env.DATABASE_URL || `file:${path.join(defaultDbDir, 'ccis.db')}`,
  JWT_SECRET: process.env.JWT_SECRET?.trim() || fallbackJwtSecret,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '8h',
  BCRYPT_ROUNDS: 10,
  SMS_PROVIDER: (process.env.SMS_PROVIDER || 'mock').toLowerCase() === 'twilio' ? 'twilio' : 'mock',
  TWILIO_ACCOUNT_SID: process.env.TWILIO_ACCOUNT_SID?.trim() || '',
  TWILIO_AUTH_TOKEN: process.env.TWILIO_AUTH_TOKEN?.trim() || '',
  TWILIO_PHONE_NUMBER: process.env.TWILIO_PHONE_NUMBER?.trim() || '',
  CLIENT_URL: process.env.CLIENT_URL || 'http://localhost:3000',
  APP_URL: process.env.APP_URL || '',
};

if (!process.env.DATABASE_URL) {
  process.env.DATABASE_URL = env.DATABASE_URL;
}
