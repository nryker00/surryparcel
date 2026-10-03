CREATE TABLE public.uc_scan (
  parcel_id text PRIMARY KEY,
  is_uc boolean NOT NULL DEFAULT false,
  uc_detail text,
  card_count int,
  checked_at timestamptz,
  last_error text,
  lat double precision,
  lng double precision,
  seen_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.uc_scan TO authenticated;
GRANT ALL ON public.uc_scan TO service_role;
ALTER TABLE public.uc_scan ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read UC status" ON public.uc_scan FOR SELECT TO authenticated USING (true);
CREATE INDEX uc_scan_checked_idx ON public.uc_scan (checked_at NULLS FIRST);
CREATE INDEX uc_scan_is_uc_idx ON public.uc_scan (is_uc) WHERE is_uc;

CREATE TABLE public.uc_scan_meta (
  id int PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  last_seeded_at timestamptz,
  seed_offset int NOT NULL DEFAULT 0
);
GRANT ALL ON public.uc_scan_meta TO service_role;
ALTER TABLE public.uc_scan_meta ENABLE ROW LEVEL SECURITY;
INSERT INTO public.uc_scan_meta (id) VALUES (1);