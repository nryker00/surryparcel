CREATE TABLE public.parcel_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parcel_id text NOT NULL,
  parcel_owner text,
  parcel_address text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, parcel_id)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.parcel_reviews TO authenticated;
GRANT ALL ON public.parcel_reviews TO service_role;
ALTER TABLE public.parcel_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own reviews" ON public.parcel_reviews FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);