import { z } from 'zod';

// A recipient preference, not the account's sign-in email or an authorization claim.
export const notificationEmailSchema = z.string().trim().max(254).email('Enter a valid email address.');

export function readNotificationEmail(metadata: Record<string, unknown>): string {
  const result = notificationEmailSchema.safeParse(metadata['notification_email']);
  return result.success ? result.data : '';
}

export function readAutomaticExports(metadata: Record<string, unknown>): boolean {
  return metadata['automatic_exports_enabled'] === true && Boolean(readNotificationEmail(metadata));
}