-- Who answered each call of a demo search, and its sound if no visitor was on the line. Goes when the run goes.

create table public.run_calls (
  run text not null references public.runs (id) on delete cascade,
  call_id text not null,
  answered_by text not null check (answered_by in ('simulated', 'visitor')),
  sound bytea,  -- Ogg Opus, the shop left and the agent right; about 4 KB a second
  primary key (run, call_id),
  check (answered_by = 'simulated' or sound is null)  -- a visitor is never recorded
);

-- Null: no such run, or older than a day. Like `read_run`.
create function public.read_calls(p_run text) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(
    (select jsonb_object_agg(c.call_id, jsonb_build_object(
      'answered_by', c.answered_by, 'sound', encode(c.sound, 'base64')))
     from public.run_calls c where c.run = r.id),
    '{}'::jsonb)
  from public.runs r
  where r.id = p_run and r.expires_at > now();
$$;

alter table public.run_calls enable row level security;
revoke all on public.run_calls from anon, authenticated;
grant select, insert, update, delete on public.run_calls to service_role;
revoke execute on function public.read_calls(text) from public, anon, authenticated;
grant execute on function public.read_calls(text) to service_role;
