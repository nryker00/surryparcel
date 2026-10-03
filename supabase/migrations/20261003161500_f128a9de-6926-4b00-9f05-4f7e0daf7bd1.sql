CREATE TABLE public.parcel_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parcel_id text NOT NULL,
  parcel_owner text,
  parcel_address text,
  kind text NOT NULL CHECK (kind IN ('search','select')),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, DELETE ON public.parcel_history TO authenticated;
GRANT ALL ON public.parcel_history TO service_role;
ALTER TABLE public.parcel_history ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own history" ON public.parcel_history FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX parcel_history_user_idx ON public.parcel_history (user_id, created_at DESC);
SELECT cron.schedule('purge-parcel-history-72h', '0 * * * *', $$
  DELETE FROM public.parcel_history WHERE created_at < now() - interval '72 hours';
$$);