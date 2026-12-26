-- Runs, their events and the daily limits. The API (Vercel) and the agent (Fly) share them.
-- Both use the secret key. Browsers never talk to Supabase, so nobody else gets access to anything here.

create table public.runs (
  id text primary key check (id ~ '^run_[A-Za-z0-9_-]{1,60}$'),
  kind text not null check (kind in ('demo', 'try')),  -- a search in the demo town, or one call to the visitor
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '24 hours',
  cost jsonb  -- what it spent at Sarvam, at list price
);
create index runs_expires_at on public.runs (expires_at);

create table public.run_events (
  run text not null references public.runs (id) on delete cascade,
  seq integer not null check (seq > 0),
  type text not null,
  at timestamptz not null,
  payload jsonb not null,  -- the whole event, as in docs/CONTRACT.md
  primary key (run, seq)
);

-- One row for everything that counts towards a limit.
create table public.uses (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('plan', 'demo', 'try')),
  visitor text not null,  -- a keyed hash of the network address that changes every day
  run text,
  at timestamptz not null default now()
);
create unique index uses_once_per_run on public.uses (kind, run);  -- any number of rows without a run
create index uses_kind_at on public.uses (kind, at);

-- One call, so that it isn't cut off at the Data API's 1,000 rows. Null: no such run, or older than a day.
create function public.read_run(p_run text, p_after integer default 0) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    (select jsonb_agg(e.payload order by e.seq) from public.run_events e where e.run = r.id and e.seq > p_after),
    '[]'::jsonb)
  from public.runs r
  where r.id = p_run and r.expires_at > now();
$$;

-- Checks both limits and counts, one caller at a time, so that two tabs can't both take the last one.
-- A null limit is no limit. Counting the same run twice is counting it once.
create function public.reserve(
  p_kind text, p_visitor text, p_run text,
  p_visitor_max integer, p_visitor_since timestamptz,
  p_all_max integer, p_all_since timestamptz,
  p_count boolean
) returns jsonb
language plpgsql set search_path = '' as $$
declare
  mine integer;
  everyones integer;
begin
  perform pg_advisory_xact_lock(hashtext('reachable.uses'));
  select count(*) into mine from public.uses
    where kind = p_kind and visitor = p_visitor and at >= p_visitor_since;
  if p_run is not null and exists (select 1 from public.uses where kind = p_kind and run = p_run) then
    return jsonb_build_object('refused', null, 'left', greatest(p_visitor_max - mine, 0));
  end if;
  if mine >= p_visitor_max then
    return jsonb_build_object('refused', 'visitor', 'left', 0);
  end if;
  select count(*) into everyones from public.uses where kind = p_kind and at >= p_all_since;
  if everyones >= p_all_max then
    return jsonb_build_object('refused', 'everyone', 'left', 0);
  end if;
  if p_count then
    insert into public.uses (kind, visitor, run) values (p_kind, p_visitor, p_run);
    mine := mine + 1;
  end if;
  return jsonb_build_object('refused', null, 'left', p_visitor_max - mine);
end;
$$;

create function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.runs where expires_at <= now();  -- takes its events along
  delete from public.uses where at < now() - interval '2 days';
$$;

-- Row level security with no policies: only the secret key gets past it. The grants say the same again.
alter table public.runs enable row level security;
alter table public.run_events enable row level security;
alter table public.uses enable row level security;
revoke all on public.runs, public.run_events, public.uses from anon, authenticated;
grant select, insert, update, delete on public.runs, public.run_events, public.uses to service_role;

revoke execute on function public.read_run(text, integer) from public, anon, authenticated;
revoke execute on function public.reserve(text, text, text, integer, timestamptz, integer, timestamptz, boolean)
  from public, anon, authenticated;
revoke execute on function public.forget_old_runs() from public, anon, authenticated;
grant execute on function public.read_run(text, integer) to service_role;
grant execute on function public.reserve(text, text, text, integer, timestamptz, integer, timestamptz, boolean)
  to service_role;
grant execute on function public.forget_old_runs() to service_role;
