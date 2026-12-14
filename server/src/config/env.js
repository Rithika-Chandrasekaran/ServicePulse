import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

// Walk up to find repo root (server/.env lives at server/.env; also support root .env)
dotenv.config({ path: resolve(__dirname, '../../../.env') });
dotenv.config({ path: resolve(__dirname, '../../.env') });
dotenv.config({ path: resolve(__dirname, '../../../server/.env') });

const getEnv = (key, defaultValue) => process.env[key] || defaultValue;

export const config = {
  env: getEnv('NODE_ENV', 'development'),
  port: parseInt(getEnv('PORT', '5000'), 10),
  mongoURI: getEnv('MONGODB_URI', 'mongodb://localhost:27017/servicepulse'),
  // NO fallback secret: a known default would let anyone forge tokens.
  // validateEnv() refuses to boot in production without a real one.
  jwtSecret: getEnv('JWT_SECRET', ''),
  jwtExpiresIn: getEnv('JWT_EXPIRES_IN', '7d'),
  corsOrigin: getEnv('CORS_ORIGIN', 'http://localhost:5173'),
  clientURL: getEnv('CLIENT_URL', 'http://localhost:5173'),
  monitoring: {
    defaultIntervalMs: getEnv('MONITOR_INTERVAL_MS', '60000'),
  },
};

export const isProduction = config.env === 'production';

/**
 * Validate required secrets in production.
 */
export const validateEnv = () => {
  const missing = [];
  if (!process.env.MONGODB_URI) {
    missing.push('MONGODB_URI');
  }

  const secret = process.env.JWT_SECRET || '';
  const isTest = config.env === 'test';
  if (!isTest) {
    if (!secret) {
      missing.push('JWT_SECRET (required; generate a long random value)');
    } else if (
      config.env === 'production' &&
      (secret.length < 32 || /change|example|password|secret/i.test(secret))
    ) {
      missing.push('JWT_SECRET (must be 32+ random characters in production)');
    }
  }

  if (missing.length > 0) {
    const message = `Missing or unsafe environment configuration: ${missing.join(', ')}`;
    if (isProduction) {
      throw new Error(message);
    }
    console.warn(message);
  }
};
