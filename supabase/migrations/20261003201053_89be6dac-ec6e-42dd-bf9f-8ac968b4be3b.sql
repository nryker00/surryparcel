DO $$ BEGIN PERFORM cron.unschedule('uc-scan-every-minute'); EXCEPTION WHEN OTHERS THEN NULL; END $$;
DROP TABLE IF EXISTS public.uc_scan_meta;
DELETE FROM public.uc_scan WHERE parcel_id IS NOT NULL;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.uc_scan TO authenticated;
CREATE POLICY "Signed-in users add UC parcels" ON public.uc_scan FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY "Signed-in users update UC parcels" ON public.uc_scan FOR UPDATE TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY "Signed-in users remove UC parcels" ON public.uc_scan FOR DELETE TO authenticated USING (true);