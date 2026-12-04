import { describe, expect, it, vi, beforeEach } from 'vitest';

const state = vi.hoisted(() => ({ exported: false, signedSeconds: 0, copied: '', sends: 0, deleted: [] as string[] }));
vi.mock('@tanstack/react-router', () => ({ createFileRoute: () => (config: unknown) => config }));
vi.mock('@/integrations/supabase/cron-auth', () => ({ authenticateCronRequest: async () => null }));
vi.mock('@/lib/email-templates/send-email', () => ({ sendTemplateEmail: async () => { state.sends++; return { sent: true }; } }));
vi.mock('@/integrations/supabase/client.server', () => ({
  supabaseAdmin: {
    auth: { admin: { listUsers: async ({ page }: { page: number }) => ({ data: { users: page === 1 ? [{ id: 'owner', user_metadata: { automatic_exports_enabled: true, notification_email: 'field@example.com' } }] : [] } }) } },
    storage: { from: () => ({
      copy: async (_source: string, dest: string) => { state.copied = dest; return { error: null }; },
      createSignedUrl: async (_path: string, seconds: number) => { state.signedSeconds = seconds; return { data: { signedUrl: 'https://example.com/private-file' }, error: null }; },
    }) },
    from: (table: string) => {
      let filteringExported = false;
      let update = false;
      const chain = {
        select: () => chain, eq: () => chain, lte: () => chain,
        is: (column: string, value: unknown) => { filteringExported = column === 'exported_at' && value === null; return chain; },
        order: async () => ({ error: null, data: table === 'parcel_notes' || (filteringExported && state.exported) ? [] : [{ id: 'photo', parcel_id: 'parcel', storage_path: 'owner/parcel/sketch.png', caption: 'Sketch', created_at: '2026-12-02T12:00:00Z' }] }),
        update: () => { update = true; return chain; },
        delete: () => { state.deleted.push(table); return chain; },
        in: async () => { if (update) state.exported = true; return { error: null }; },
      };
      return chain;
    },
  },
}));

import { Route } from '@/routes/api/public/jobs/email-digest';
const handler = (Route as unknown as { server: { handlers: { POST: (args: { request: Request }) => Promise<Response> } } }).server.handlers.POST;

describe('daily file export', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-04T12:00:00Z'));
    Object.assign(state, { exported: false, signedSeconds: 0, copied: '', sends: 0, deleted: [] });
  });
  it('keeps exported sketches in the parcel and does not send them again', async () => {
    try {
      const request = new Request('http://localhost/api/public/jobs/email-digest', { method: 'POST' });
      expect(await (await handler({ request })).json()).toMatchObject({ sent: 1, failed: 0 });
      expect(state.signedSeconds).toBe(259200);
      expect(state.copied).toBe(`owner/parcel/email-export-${Date.parse('2026-12-07T12:00:00Z')}-photo.png`);
      expect(state.deleted).not.toContain('parcel_photos');
      expect(await (await handler({ request })).json()).toMatchObject({ sent: 0, skipped: 1 });
      expect(state.sends).toBe(1);
    } finally { vi.useRealTimers(); }
  });
});