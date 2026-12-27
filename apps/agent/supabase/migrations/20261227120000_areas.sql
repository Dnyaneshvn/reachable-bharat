-- Places built for a search anywhere in India (/api/area), kept for a day so every API instance gets the same
-- invented shops. On Vercel each instance had its own /tmp, so a search could plan with other shops than its
-- area showed. Keyed by the rounded point, with nothing about who asked.

create table public.areas (
  key text primary key check (key ~ '^-?[0-9]{1,3}\.[0-9]{3},-?[0-9]{1,3}\.[0-9]{3}$'),  -- "11.018,76.968"
  built jsonb not null,  -- {"response": what /api/area returns, "town": the invented shops}
  created_at timestamptz not null default now(),
  -- 24 hours, or 10 minutes when OpenStreetMap was down; the API sets it.
  expires_at timestamptz not null default now() + interval '24 hours'
);
create index areas_expires_at on public.areas (expires_at);

-- Null: none, or older than its time. Like `read_run`.
create function public.read_area(p_key text) returns jsonb
language sql stable set search_path = '' as $$
  select a.built from public.areas a where a.key = p_key and a.expires_at > now();
$$;

-- The cleanup job that already runs every 10 minutes (20261226120100_retention.sql) takes old areas too.
create or replace function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.runs where expires_at <= now();  -- takes its events along
  delete from public.uses where at < now() - interval '2 days';
  delete from public.areas where expires_at <= now();
$$;

-- Looking up a place and building an area count towards limits of their own (backend-12), and so does a call
-- to a real phone through Voice Agents, which is a run of its own kind.
alter table public.uses drop constraint uses_kind_check;
alter table public.uses add constraint uses_kind_check
  check (kind in ('plan', 'demo', 'try', 'dictate', 'photo', 'place', 'area', 'new-area', 'phone'));
alter table public.runs drop constraint runs_kind_check;
alter table public.runs add constraint runs_kind_check check (kind in ('demo', 'try', 'phone'));

-- Row level security with no policies: only the secret key gets past it. The grants say the same again.
alter table public.areas enable row level security;
revoke all on public.areas from anon, authenticated;
grant select, insert, update, delete on public.areas to service_role;
revoke execute on function public.read_area(text) from public, anon, authenticated;
grant execute on function public.read_area(text) to service_role;
-- `create or replace` keeps the grants `forget_old_runs` had: service_role only.
