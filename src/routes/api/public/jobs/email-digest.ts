import { createFileRoute } from '@tanstack/react-router'
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth'
import { buildDigest, exportCutoff } from '@/lib/export-digest'
import { readAutomaticExports, readNotificationEmail } from '@/lib/notification-email'

const LINK_SECONDS = 24 * 60 * 60

export const Route = createFileRoute('/api/public/jobs/email-digest')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request)
        if (authFailure) return authFailure

        const { supabaseAdmin } = await import('@/integrations/supabase/client.server')
        const { sendTemplateEmail } = await import('@/lib/email-templates/send-email')
        const cutoff = exportCutoff()
        let sent = 0, skipped = 0, failed = 0

        for (let page = 1; ; page++) {
          const { data, error } = await supabaseAdmin.auth.admin.listUsers({ page, perPage: 200 })
          if (error) throw error
          for (const user of data.users) {
            const meta = (user.user_metadata ?? {}) as Record<string, unknown>
            if (!readAutomaticExports(meta)) continue
            const to = readNotificationEmail(meta)
            try {
              const [notesRes, photosRes] = await Promise.all([
                supabaseAdmin.from('parcel_notes').select('id, parcel_id, parcel_address, body, tags, created_at').eq('user_id', user.id).lte('created_at', cutoff).order('created_at'),
                supabaseAdmin.from('parcel_photos').select('id, parcel_id, storage_path, caption, created_at').eq('user_id', user.id).lte('created_at', cutoff).order('created_at'),
              ])
              if (notesRes.error) throw notesRes.error
              if (photosRes.error) throw photosRes.error
              const notes = notesRes.data ?? []
              const photos = photosRes.data ?? []

              const files: Array<{ parcel_id: string; name: string; url: string }> = []
              for (const [i, p] of photos.entries()) {
                const { data: signed } = await supabaseAdmin.storage.from('parcel-photos').createSignedUrl(p.storage_path, LINK_SECONDS)
                if (!signed?.signedUrl) continue
                const ext = p.storage_path.split('.').pop()
                files.push({ parcel_id: p.parcel_id, name: p.caption || `File ${i + 1}${ext ? ` (.${ext})` : ''}`, url: signed.signedUrl })
              }

              const parcels = buildDigest(notes, files)
              if (!parcels) { skipped++; continue }

              const expiresAt = new Date(Date.now() + LINK_SECONDS * 1000).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET'
              const idKey = `digest-${user.id}-${[...notes.map((n) => n.id), ...photos.map((p) => p.id)].sort().join(',').slice(0, 200)}`
              const result = await sendTemplateEmail('parcel-export', to, { templateData: { parcels, expiresAt }, idempotencyKey: idKey })
              if (!result.sent) { skipped++; continue }

              // Clear exported items. Storage files stay until the normal retention cleanup so links keep working.
              if (notes.length) await supabaseAdmin.from('parcel_notes').delete().in('id', notes.map((n) => n.id))
              if (photos.length) await supabaseAdmin.from('parcel_photos').delete().in('id', photos.map((p) => p.id))
              sent++
            } catch (e) {
              failed++
              console.error('digest failed for user', user.id, e)
            }
          }
          if (data.users.length < 200) break
        }
        return Response.json({ sent, skipped, failed })
      },
    },
  },
})
