import { describe, expect, it } from 'vitest';
import { notificationEmailSchema, readNotificationEmail, readAutomaticExports } from './notification-email';

describe('notification recipient preference', () => {
  it('enables exports only with an explicit checkbox preference and a valid recipient', () => {
    expect(readAutomaticExports({ notification_email: 'field@example.org', automatic_exports_enabled: true })).toBe(true);
    expect(readAutomaticExports({ notification_email: 'field@example.org', automatic_exports_enabled: false })).toBe(false);
    expect(readAutomaticExports({ notification_email: 'field@example.org' })).toBe(false);
    expect(readAutomaticExports({ automatic_exports_enabled: true })).toBe(false);
  });
  it('stores a valid chosen recipient without surrounding spaces', () => {
    expect(notificationEmailSchema.parse('  field@example.org  ')).toBe('field@example.org');
  });
  it('rejects invalid recipients', () => {
    expect(notificationEmailSchema.safeParse('not-an-email').success).toBe(false);
  });
  it('does not use the sign-in address as the notification recipient', () => {
    expect(readNotificationEmail({ email: 'login@example.org' })).toBe('');
    expect(readNotificationEmail({ notification_email: 'field@example.org' })).toBe('field@example.org');
  });
});