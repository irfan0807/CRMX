/**
 * Keeps connector passwords and client secrets encrypted at rest (AES-256-GCM with the
 * ENCRYPTION_KEY), so a database copy or backup doesn't hand out a customer's SAP or
 * Salesforce login.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';
import { config } from '../config';

const key = () => createHash('sha256').update(String(config.security.encryptionKey)).digest();

export function encryptSecrets(values: Record<string, unknown> | undefined | null): Record<string, unknown> {
  if (!values || typeof values !== 'object') return {};
  if (typeof (values as any).__enc === 'string') return values as Record<string, unknown>;
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(JSON.stringify(values), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { __enc: ['v1', iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':') };
}

export function decryptSecrets(stored: Record<string, any> | undefined | null): Record<string, any> {
  if (!stored) return {};
  if (typeof stored.__enc !== 'string') return stored; // written before encryption existed
  const [v, iv, tag, data] = stored.__enc.split(':');
  if (v !== 'v1') throw new Error('Unknown credentials format');
  const decipher = createDecipheriv('aes-256-gcm', key(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return JSON.parse(Buffer.concat([decipher.update(Buffer.from(data, 'base64')), decipher.final()]).toString('utf8'));
}

/** What the screen may show: which fields are set, never their values. */
export function maskSecrets(stored: Record<string, any> | undefined | null): Record<string, string> {
  const plain = decryptSecrets(stored);
  const SECRET = /pass|secret|token|key/i;
  return Object.fromEntries(Object.entries(plain).map(([k, v]) => [k, SECRET.test(k) ? '********' : String(v ?? '')]));
}
