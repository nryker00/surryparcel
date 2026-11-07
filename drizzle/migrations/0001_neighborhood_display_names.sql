ALTER TABLE public.neighborhood_parcels ADD COLUMN neighborhood_name text;
CREATE OR REPLACE FUNCTION public.neighborhood_labels() RETURNS TABLE(neighborhood text, neighborhood_name text, parcels bigint) LANGUAGE sql STABLE SECURITY INVOKER SET search_path = public AS $$ SELECT neighborhood, max(nullif(trim(neighborhood_name), '')), count(*) FROM public.neighborhood_parcels GROUP BY neighborhood ORDER BY neighborhood $$;
REVOKE ALL ON FUNCTION public.neighborhood_labels() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.neighborhood_labels() TO authenticated, service_role;