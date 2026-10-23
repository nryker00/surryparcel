import { describe, expect, it } from 'vitest';
import { notificationEmailSchema, readNotificationEmail } from './notification-email';

describe('notification recipient preference', () => {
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