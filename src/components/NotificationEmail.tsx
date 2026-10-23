import { useState, type FormEvent } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Mail, Save, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { notificationEmailSchema, readNotificationEmail } from '@/lib/notification-email';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function NotificationEmail() {
  const recipient = useQuery({
    queryKey: ['notification-email'],
    queryFn: async () => {
      const { data, error } = await supabase.auth.getUser();
      if (error) throw error;
      if (!data.user) throw new Error('Please sign in again.');
      return { userId: data.user.id, email: readNotificationEmail(data.user.user_metadata) };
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
      {recipient.data && <RecipientForm key={`${recipient.data.userId}:${recipient.data.email}`} {...recipient.data} />}
    </section>
  );
}

function RecipientForm({ userId, email: savedEmail }: { userId: string; email: string }) {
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
      qc.setQueryData(['notification-email'], { userId, email: recipient });
      toast.success('Notification email saved');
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
          placeholder="you@example.com" disabled={save.isPending}
          aria-invalid={Boolean(validationError || save.isError)} aria-describedby="notification-email-status" className="min-w-0 flex-1" />
        <Button type="submit" disabled={save.isPending || !email.trim() || email.trim() === savedEmail}>
          {save.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
          {save.isPending ? 'Saving…' : 'Save email'}
        </Button>
      </div>
      <div id="notification-email-status" className="mt-2 text-xs">
        {validationError || save.isError ? (
          <p role="alert" className="text-destructive">{validationError || (save.error instanceof Error ? save.error.message : 'Couldn’t save your email. Try again.')}</p>
        ) : <p className="text-muted-foreground">Automatic exports: not active yet.</p>}
      </div>
    </form>
  );
}