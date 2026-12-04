import { createFileRoute } from '@tanstack/react-router'
import { authenticateCronRequest } from '@/integrations/supabase/cron-auth'
import { buildDigest, exportCutoff, isDigestTime, FILE_LIFETIME_SECONDS, exportFilePath } from '@/lib/export-digest'
import { readAutomaticExports, readNotificationEmail } from '@/lib/notification-email'

export const Route = createFileRoute('/api/public/jobs/email-digest')({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authFailure = await authenticateCronRequest(request)
        if (authFailure) return authFailure
        // UTC schedules cannot express DST. Reject the other daily candidate.
        if (!isDigestTime()) return Response.json({ sent: 0, skipped: 0, failed: 0, outsideSendTime: true })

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
                supabaseAdmin.from('parcel_photos').select('id, parcel_id, storage_path, caption, created_at').eq('user_id', user.id).is('exported_at', null).lte('created_at', cutoff).order('created_at'),
              ])
              if (notesRes.error) throw notesRes.error
              if (photosRes.error) throw photosRes.error
              const notes = notesRes.data ?? []
              const photos = photosRes.data ?? []

              const files: Array<{ parcel_id: string; name: string; url: string }> = []
              const expiresMs = Date.now() + FILE_LIFETIME_SECONDS * 1000
              for (const [i, p] of photos.entries()) {
                // Originals stay visible for 72h; private copies protect email links for 72h after export.
                const bucket = supabaseAdmin.storage.from('parcel-photos')
                const copyPath = exportFilePath(p.storage_path, p.id, expiresMs)
                const { error: copyError } = await bucket.copy(p.storage_path, copyPath)
                if (copyError) throw copyError
                const { data: signed, error: signError } = await bucket.createSignedUrl(copyPath, Math.max(1, Math.floor((expiresMs - Date.now()) / 1000)))
                if (signError) throw signError
                if (!signed?.signedUrl) throw new Error('Could not create file download link')
                const ext = p.storage_path.split('.').pop()
                files.push({ parcel_id: p.parcel_id, name: p.caption || `File ${i + 1}${ext ? ` (.${ext})` : ''}`, url: signed.signedUrl })
              }

              const parcels = buildDigest(notes, files)
              if (!parcels) { skipped++; continue }

              const expiresAt = new Date(expiresMs).toLocaleString('en-US', { timeZone: 'America/New_York', dateStyle: 'medium', timeStyle: 'short' }) + ' ET'
              const ids = [...notes.map((n) => n.id), ...photos.map((p) => p.id)].sort().join(',')
              const digestHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ids))
              const hash = Array.from(new Uint8Array(digestHash), (b) => b.toString(16).padStart(2, '0')).join('')
              const idKey = `digest-${user.id}-${hash}`
              const result = await sendTemplateEmail('parcel-export', to, { templateData: { parcels, expiresAt }, idempotencyKey: idKey })
              if (!result.sent) { skipped++; continue }

              // Mark files before clearing notes; never clear unsent data.
              if (photos.length) {
                const { error } = await supabaseAdmin.from('parcel_photos').update({ exported_at: new Date().toISOString() }).eq('user_id', user.id).in('id', photos.map((p) => p.id))
                if (error) throw error
              }
              if (notes.length) {
                const { error } = await supabaseAdmin.from('parcel_notes').delete().eq('user_id', user.id).in('id', notes.map((n) => n.id))
                if (error) throw error
              }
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
