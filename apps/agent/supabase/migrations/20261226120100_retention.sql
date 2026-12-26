-- Deletes expired runs every 10 minutes. `read_run` already refuses them from the minute they expire.

create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule('forget-old-runs', '*/10 * * * *', 'select public.forget_old_runs()');
