alter table public.invites drop constraint invites_per_day_check;
alter table public.invites add constraint invites_per_day_check check (per_day between 1 and 30);

-- Only the service knows the remaining OSM numbers. Version is checked on every transition.
create table public.real_searches (
  id text primary key check (id ~ '^rs_[A-Za-z0-9_-]{16}$'),
  version integer not null default 0,
  data jsonb not null,
  expires_at timestamptz not null default now() + interval '7 days'
);
create index real_searches_expiry on public.real_searches(expires_at);
alter table public.call_requests add column search_id text references public.real_searches on delete cascade;
alter table public.real_searches enable row level security;
revoke all on public.real_searches from anon, authenticated;
grant select, insert, update, delete on public.real_searches to service_role;

create or replace function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.phone_dials where at <= now() - interval '7 days';
  delete from public.runs
    where id in (select r.run_id from public.call_requests r where r.expires_at <= now() and r.run_id is not null);
  delete from public.call_requests where expires_at <= now();
  delete from public.real_searches where expires_at <= now();
  delete from public.runs where expires_at <= now();
  delete from public.uses where at < now() - interval '2 days';
  delete from public.areas where expires_at <= now();
$$;
