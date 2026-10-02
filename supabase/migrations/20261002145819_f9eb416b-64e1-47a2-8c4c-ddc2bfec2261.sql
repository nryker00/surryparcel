CREATE EXTENSION IF NOT EXISTS pg_cron;
SELECT cron.schedule('purge-parcel-data-72h', '0 * * * *', $$
  DELETE FROM public.parcel_notes WHERE created_at < now() - interval '72 hours';
  DELETE FROM public.parcel_reviews WHERE created_at < now() - interval '72 hours';
  DELETE FROM public.parcel_photos WHERE created_at < now() - interval '72 hours';
$$);