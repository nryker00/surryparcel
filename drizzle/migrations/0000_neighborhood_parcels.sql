CREATE TABLE public.neighborhood_parcels (
  parcel_id text PRIMARY KEY,
  neighborhood text NOT NULL,
  uploaded_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX neighborhood_parcels_nbhd_idx ON public.neighborhood_parcels (neighborhood);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.neighborhood_parcels TO authenticated;
GRANT ALL ON public.neighborhood_parcels TO service_role;
ALTER TABLE public.neighborhood_parcels ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users read neighborhoods" ON public.neighborhood_parcels FOR SELECT TO authenticated USING (true);
CREATE POLICY "Signed-in users add neighborhoods" ON public.neighborhood_parcels FOR INSERT TO authenticated WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Signed-in users update neighborhoods" ON public.neighborhood_parcels FOR UPDATE TO authenticated USING (auth.uid() IS NOT NULL) WITH CHECK (auth.uid() IS NOT NULL);
CREATE POLICY "Signed-in users remove neighborhoods" ON public.neighborhood_parcels FOR DELETE TO authenticated USING (auth.uid() IS NOT NULL);
CREATE OR REPLACE FUNCTION public.neighborhood_counts()
RETURNS TABLE (neighborhood text, parcels bigint)
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public
AS $$ SELECT neighborhood, count(*) FROM public.neighborhood_parcels GROUP BY neighborhood ORDER BY neighborhood $$;
GRANT EXECUTE ON FUNCTION public.neighborhood_counts() TO authenticated;