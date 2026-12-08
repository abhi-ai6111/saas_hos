import crypto from 'node:crypto';
import argon2 from 'argon2';

// Server-side cryptographic secrets sourced from process.env.
// In zero-config local dev, cryptographically strong in-memory random keys are generated per process.
const FALLBACK_PEPPER = crypto.randomBytes(32).toString('hex');
const FALLBACK_ENCRYPTION_KEY = crypto.randomBytes(32);

function getPepperSecret(): string {
  const envPepper = process.env.PEPPER_SECRET?.trim();
  return envPepper && envPepper.length >= 16 ? envPepper : FALLBACK_PEPPER;
}

function getEncryptionKey(): Buffer {
  const envKey = process.env.FIELD_ENCRYPTION_KEY?.trim();
  if (envKey && envKey.length >= 32) {
    return crypto.createHash('sha256').update(envKey).digest();
  }
  return FALLBACK_ENCRYPTION_KEY;
}

/**
 * Hashes sensitive secrets (ABHA/Aadhaar IDs, 6-digit patient OTPs, staff PINs)
 * using Argon2id combined with a server-side pepper.
 */
export async function hashWithPepper(plain: string): Promise<string> {
  const peppered = `${plain}:${getPepperSecret()}`;
  return argon2.hash(peppered, {
    type: argon2.argon2id,
    memoryCost: 65536, // 64 MiB
    timeCost: 3,
    parallelism: 1,
  });
}

/**
 * Verifies an Argon2id peppered hash in constant time.
 */
export async function verifyWithPepper(hash: string, plain: string): Promise<boolean> {
  try {
    const peppered = `${plain}:${getPepperSecret()}`;
    return await argon2.verify(hash, peppered);
  } catch {
    return false;
  }
}

/**
 * Normalizes a phone number or UHID so searches match regardless of formatting
 * (e.g., "+91 98765 43210", "+919876543210", and "9876543210" produce the same index).
 */
export function normalizeLookupKey(raw: string): string {
  const trimmed = raw.trim();
  const digitsOnly = trimmed.replace(/\D/g, '');
  // If input looks like a mobile number (10+ digits, no letters), index by last 10 digits
  if (digitsOnly.length >= 10 && !/[a-zA-Z]/.test(trimmed)) {
    return `phone:${digitsOnly.slice(-10)}`;
  }
  return `id:${trimmed.replace(/\s+/g, '').toLowerCase()}`;
}

/**
 * Generates an HMAC-SHA256 blind index for encrypted PII fields (phone numbers, UHIDs)
 * enabling exact-match Firestore lookups without storing raw searchable PII.
 */
export function createBlindIndex(phoneOrId: string): string {
  const normalized = normalizeLookupKey(phoneOrId);
  return crypto
    .createHmac('sha256', getPepperSecret())
    .update(normalized)
    .digest('hex');
}

/**
 * Encrypts medical notes, diagnoses, and PII fields using AES-256-GCM
 * with a cryptographically random 12-byte IV and 16-byte authentication tag.
 */
export function encryptField(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', getEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/**
 * Decrypts AES-256-GCM ciphertexts produced by encryptField().
 */
export function decryptField(cipherText: string): string {
  if (!cipherText || !cipherText.startsWith('v1:')) {
    return cipherText;
  }
  const parts = cipherText.split(':');
  if (parts.length !== 4) {
    throw new Error('Malformed encrypted field payload');
  }
  const [, ivHex, tagHex, dataHex] = parts;
  const iv = Buffer.from(ivHex, 'hex');
  const authTag = Buffer.from(tagHex, 'hex');
  const encrypted = Buffer.from(dataHex, 'hex');
  const decipher = crypto.createDecipheriv('aes-256-gcm', getEncryptionKey(), iv);
  decipher.setAuthTag(authTag);
  const decrypted = Buffer.concat([decipher.update(encrypted), decipher.final()]);
  return decrypted.toString('utf8');
}

/**
 * Computes a deterministic SHA-256 digest for tamper-evident audit log chaining.
 */
export function sha256Digest(payload: string): string {
  return crypto.createHash('sha256').update(payload).digest('hex');
}
