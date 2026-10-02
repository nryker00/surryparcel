CREATE TABLE public.parcel_notes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parcel_id text NOT NULL,
  parcel_owner text,
  parcel_address text,
  lat double precision,
  lng double precision,
  body text NOT NULL DEFAULT '',
  tags text[] NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.parcel_notes TO authenticated;
GRANT ALL ON public.parcel_notes TO service_role;
ALTER TABLE public.parcel_notes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own notes" ON public.parcel_notes FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX parcel_notes_user_parcel ON public.parcel_notes(user_id, parcel_id);

CREATE TABLE public.parcel_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  parcel_id text NOT NULL,
  storage_path text NOT NULL,
  caption text,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.parcel_photos TO authenticated;
GRANT ALL ON public.parcel_photos TO service_role;
ALTER TABLE public.parcel_photos ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Own photos" ON public.parcel_photos FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE INDEX parcel_photos_user_parcel ON public.parcel_photos(user_id, parcel_id);

CREATE OR REPLACE FUNCTION public.touch_updated_at() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$ BEGIN NEW.updated_at = now(); RETURN NEW; END; $$;
CREATE TRIGGER parcel_notes_touch BEFORE UPDATE ON public.parcel_notes FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE POLICY "Own photo files read" ON storage.objects FOR SELECT TO authenticated USING (bucket_id = 'parcel-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Own photo files insert" ON storage.objects FOR INSERT TO authenticated WITH CHECK (bucket_id = 'parcel-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
CREATE POLICY "Own photo files delete" ON storage.objects FOR DELETE TO authenticated USING (bucket_id = 'parcel-photos' AND (storage.foldername(name))[1] = auth.uid()::text);