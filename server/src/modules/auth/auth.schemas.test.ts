import { describe, expect, it } from 'vitest';
import { passwordChangeSchema, profileUpdateSchema, registerSchema } from './auth.schemas.js';

describe('account request schemas', () => {
  it('accepts a profile update with editable fields only', () => {
    expect(profileUpdateSchema.safeParse({ fullName: 'Care Patient', phone: '+201000000000', preferredLanguage: 'ar' }).success).toBe(true);
  });

  it('rejects attempts to change privileged account fields', () => {
    expect(profileUpdateSchema.safeParse({ role: 'admin', isActive: true }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ email: 'new@example.com' }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({}).success).toBe(false);
  });

  it('requires a current password and a sufficiently long different new password', () => {
    expect(passwordChangeSchema.safeParse({ currentPassword: 'old-password', newPassword: 'new-password-123' }).success).toBe(true);
    expect(passwordChangeSchema.safeParse({ currentPassword: 'same-password', newPassword: 'same-password' }).success).toBe(false);
    expect(passwordChangeSchema.safeParse({ currentPassword: 'old', newPassword: 'short' }).success).toBe(false);
  });

  it('requires a 12-character minimum for new account passwords', () => {
    expect(registerSchema.safeParse({ fullName: 'Care Patient', email: 'patient@example.com', password: 'long-enough-password' }).success).toBe(true);
    expect(registerSchema.safeParse({ fullName: 'Care Patient', email: 'patient@example.com', password: 'short-pass' }).success).toBe(false);
  });


  it('validates and trims phone input without assuming one country format', () => {
    expect(registerSchema.safeParse({ fullName: 'Care Patient', email: 'patient@example.com', password: 'long-enough-password', phone: ' +20 100 123 4567 ' }).success).toBe(true);
    expect(registerSchema.safeParse({ fullName: 'Care Patient', email: 'patient@example.com', password: 'long-enough-password', phone: 'call me maybe' }).success).toBe(false);
    expect(profileUpdateSchema.safeParse({ phone: '' }).success).toBe(true);
  });

  it('rejects privileged fields during public registration', () => {
    expect(registerSchema.safeParse({ fullName: 'Care Patient', email: 'p@example.com', password: 'a-long-password', role: 'admin' }).success).toBe(false);
  });
});
