ALTER TABLE public.uc_scan_meta ADD COLUMN cron_token text NOT NULL DEFAULT encode(extensions.gen_random_bytes(32), 'hex');
CREATE EXTENSION IF NOT EXISTS pg_net;
CREATE EXTENSION IF NOT EXISTS pg_cron;