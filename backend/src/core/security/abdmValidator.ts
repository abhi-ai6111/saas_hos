import { z } from 'zod';

/**
 * ABDM (Ayushman Bharat Digital Mission) Identifier Validators & Normalizers:
 * - HFR Facility ID: 12-character alphanumeric (e.g., IN2910004821)
 * - HPR Doctor ID: 14-digit numeric (with optional hyphens) OR username@hpr.abdm
 * - ABHA Number: 14-digit numeric formatted as XX-XXXX-XXXX-XXXX
 * - ABHA Address: username@abdm or username@sbx
 */

const HFR_REGEX = /^IN[A-Z0-9]{10}$/i;
const HPR_HANDLE_REGEX = /^[a-zA-Z0-9._-]{3,50}@hpr\.abdm$/i;
const ABHA_ADDRESS_REGEX = /^[a-zA-Z0-9._-]{3,50}@(abdm|sbx)$/i;

export function normalizeHfrFacilityId(raw: string): string {
  return raw.replace(/[\s-]+/g, '').toUpperCase();
}

export function normalizeAbhaDigits(raw: string): string {
  return raw.replace(/\D/g, '');
}

export function formatAbhaNumber(raw: string): string {
  const digits = normalizeAbhaDigits(raw);
  if (digits.length !== 14) return raw.trim();
  return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 14)}`;
}

export function normalizeHprDoctorId(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.includes('@')) {
    return trimmed.toLowerCase();
  }
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length === 14) {
    return `${digits.slice(0, 2)}-${digits.slice(2, 6)}-${digits.slice(6, 10)}-${digits.slice(10, 14)}`;
  }
  return trimmed;
}

export function normalizeAbhaAddress(raw: string): string {
  return raw.trim().toLowerCase();
}

export const hfrFacilityIdSchema = z
  .string()
  .trim()
  .transform((val) => normalizeHfrFacilityId(val))
  .refine((val) => HFR_REGEX.test(val), {
    message: 'Invalid ABDM HFR Facility ID. Expected 12-char alphanumeric starting with IN (e.g., IN2910004821).',
  });

export const hprDoctorIdSchema = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (HPR_HANDLE_REGEX.test(val)) return true;
      const digits = val.replace(/\D/g, '');
      return digits.length === 14;
    },
    {
      message: 'Invalid ABDM HPR Doctor ID. Expected 14-digit HPR ID or username@hpr.abdm.',
    }
  )
  .transform((val) => normalizeHprDoctorId(val));

export const abhaNumberSchema = z
  .string()
  .trim()
  .refine((val) => normalizeAbhaDigits(val).length === 14, {
    message: 'Invalid 14-digit ABHA Number. Expected format XX-XXXX-XXXX-XXXX.',
  })
  .transform((val) => formatAbhaNumber(val));

export const abhaAddressSchema = z
  .string()
  .trim()
  .refine((val) => ABHA_ADDRESS_REGEX.test(val), {
    message: 'Invalid ABHA Address. Expected format name@abdm or name@sbx.',
  })
  .transform((val) => normalizeAbhaAddress(val));

export const optionalHfrFacilityIdSchema = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined))
  .pipe(hfrFacilityIdSchema.optional());

export const optionalHprDoctorIdSchema = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined))
  .pipe(hprDoctorIdSchema.optional());

export const optionalAbhaNumberSchema = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined))
  .pipe(abhaNumberSchema.optional());

export const optionalAbhaAddressSchema = z
  .string()
  .optional()
  .transform((v) => (v && v.trim() ? v.trim() : undefined))
  .pipe(abhaAddressSchema.optional());
