import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { notificationEmailSchema, readNotificationEmail, readAutomaticExports } from '@/lib/notification-email';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Checkbox } from '@/components/ui/checkbox';

export function NotificationEmail() {
  const recipient = useQuery({
    queryKey: ['notification-email'],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data.user) throw new Error('Please sign in again.');
      return { userId: data.user.id, email: readNotificationEmail(data.user.user_metadata), enabled: readAutomaticExports(data.user.user_metadata) };
    },
  });

  return (
    <section aria-labelledby="notification-email-heading" className="mt-6 border-y py-4">
      <h2 id="notification-email-heading" className="mb-3 flex items-center gap-2 text-sm font-semibold">
        <Mail className="h-4 w-4 text-primary" /> Notification email
      </h2>
      {recipient.isPending && <p role="status" className="text-sm text-muted-foreground">Loading email…</p>}
      {recipient.isError && (
        <div className="flex flex-wrap items-center gap-3">
          <p role="alert" className="text-sm text-destructive">Couldn’t load your notification email.</p>
          <Button variant="outline" size="sm" onClick={() => recipient.refetch()}>Try again</Button>
        </div>
      )}
      {recipient.data && <RecipientForm key={`${recipient.data.userId}:${recipient.data.email}:${recipient.data.enabled}`} {...recipient.data} />}
    </section>
  );
}

function RecipientForm({ userId, email: savedEmail, enabled }: { userId: string; email: string; enabled: boolean }) {
  const [email, setEmail] = useState(savedEmail);
  const [validationError, setValidationError] = useState('');
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: async (recipient: string) => {
      const { data: current, error: sessionError } = await supabase.auth.getUser();
      if (sessionError) throw sessionError;
      if (current.user?.id !== userId) throw new Error('Your account changed. Reload before saving.');
      const { error } = await supabase.auth.updateUser({ data: { notification_email: recipient } });
      if (error) throw error;
      return recipient;
    },
    onSuccess: (recipient) => {
      qc.setQueryData(['notification-email'], { userId, email: recipient, enabled });
      toast.success('Notification email saved');
    },
  });

  const activate = useMutation({
    mutationFn: async (nextEnabled: boolean) => {
      const { data: current, error: sessionError } = await supabase.auth.getUser();
      if (sessionError) throw sessionError;
      if (current.user?.id !== userId) throw new Error('Your account changed. Reload before saving.');
      if (nextEnabled && !readNotificationEmail(current.user.user_metadata)) throw new Error('Save a valid email address first.');
      const { error } = await supabase.auth.updateUser({ data: { automatic_exports_enabled: nextEnabled } });
      if (error) throw error;
      return nextEnabled;
    },
    onSuccess: (nextEnabled) => {
      qc.setQueryData(['notification-email'], { userId, email: savedEmail, enabled: nextEnabled });
      toast.success(nextEnabled ? 'Automatic export preference enabled' : 'Automatic export preference disabled');
    },
  });

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const parsed = notificationEmailSchema.safeParse(email);
    if (!parsed.success) {
      setValidationError('Enter a valid email address.');
      return;
    }
    setValidationError('');
    save.mutate(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate>
      <label htmlFor="notification-email" className="mb-1.5 block text-xs text-muted-foreground">Recipient email address</label>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input id="notification-email" type="email" autoComplete="email" inputMode="email" maxLength={254}
          value={email} onChange={(event) => { setEmail(event.target.value); setValidationError(''); save.reset(); }}
          placeholder="you@example.com" disabled={save.isPending || activate.isPending}
          aria-invalid={Boolean(validationError || save.isError)} aria-describedby="notification-email-status" className="min-w-0 flex-1" />
        <Button type="submit" disabled={save.isPending || activate.isPending || !email.trim() || email.trim() === savedEmail}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {save.isPending ? 'Saving…' : 'Save email'}
        </Button>
      </div>
      <div className="mt-4 flex items-center gap-2">
        <Checkbox id="automatic-exports" checked={enabled} disabled={!savedEmail || save.isPending || activate.isPending}
          onCheckedChange={(checked) => activate.mutate(checked === true)} aria-describedby="notification-email-status" />
        <label htmlFor="automatic-exports" className="text-sm font-medium">Activate automatic email exports</label>
        {activate.isPending && <Loader2 aria-label="Saving export preference" className="h-4 w-4 animate-spin text-muted-foreground" />}
      </div>
      <div id="notification-email-status" className="mt-2 text-xs">
        {activate.isError && <p role="alert" className="text-destructive">{activate.error instanceof Error ? activate.error.message : 'Couldn’t save export preference. Try again.'}</p>}
        {validationError || save.isError ? (
          <p role="alert" className="text-destructive">{validationError || (save.error instanceof Error ? save.error.message : 'Couldn’t save your email. Try again.')}</p>
        ) : <p className="text-muted-foreground">{!savedEmail ? 'Save an email address to enable exports. ' : ''}{enabled ? 'Active: one daily digest around 7:00 AM Eastern for notes and files older than 24 hours. Sent notes are cleared; photos, sketches, and PDFs stay for 3 days from saving. Email downloads last 3 days from sending. No email is sent when there is nothing new.' : 'Automatic exports are off.'}</p>}
      </div>
    </form>
  );
}