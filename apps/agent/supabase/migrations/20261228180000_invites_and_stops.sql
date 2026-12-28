create table public.invites (
  id text primary key check (id ~ '^inv_[A-Za-z0-9_-]{16}$'),
  label text not null check (length(label) between 1 and 120),
  kind text not null check (kind in ('person', 'reviewers')),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  per_day integer not null default 5 check (per_day between 1 and 10),
  created_at timestamptz not null default now(),
  switched_off_at timestamptz,
  last_used_at timestamptz
);
create table public.call_stops (
  number_hash text primary key check (number_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now(),
  how text not null check (how in ('on_call', 'owner'))
);
alter table public.call_requests
  add column invite_id text references public.invites,
  add column waiting_reason text,
  add column referring_shop text;

-- A late approval can outlive its request. Keep only a hash for the full week from dial time.
-- Direct test calls also need a run-to-hash mapping for stop_calls.
create table public.phone_dials (
  run_id text primary key,
  number_hash text not null check (number_hash ~ '^[0-9a-f]{64}$'),
  at timestamptz not null default now(),
  shop boolean not null,
  invite_id text references public.invites
);
insert into public.phone_dials(run_id, number_hash, at, shop)
select run_id, encode(sha256(convert_to(shop_phone, 'UTF8')), 'hex'), coalesce(updated_at, created_at), true
from public.call_requests where status in ('calling','done','failed') and run_id is not null
and shop_phone is not null;

-- Serialise the last invite slot and simultaneous requests for the same shop across API instances.
create function public.claim_dial(p_run text, p_hash text, p_shop boolean, p_invite text, p_day timestamptz)
returns text language plpgsql set search_path = '' as $$
declare
  allowance integer;
begin
  perform pg_advisory_xact_lock(hashtext('reachable.phone_dials'));
  if exists (select from public.call_stops where number_hash = p_hash) then return 'stopped'; end if;
  if exists (select from public.phone_dials where shop and number_hash = p_hash
             and at > now() - interval '7 days') then return 'recent'; end if;
  if p_invite is not null then
    select per_day into allowance from public.invites
      where id = p_invite and switched_off_at is null for update;
    if not found then return 'invite_off'; end if;
    if (select count(*) from public.phone_dials where invite_id = p_invite and at >= p_day)
       >= allowance then return 'invite_cap'; end if;
  end if;
  insert into public.phone_dials(run_id, number_hash, shop, invite_id)
    values (p_run, p_hash, p_shop, p_invite);
  return 'ok';
end;
$$;

create or replace function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.phone_dials where at <= now() - interval '7 days';
  delete from public.runs
    where id in (select r.run_id from public.call_requests r where r.expires_at <= now() and r.run_id is not null);
  delete from public.call_requests where expires_at <= now();
  delete from public.runs where expires_at <= now();
  delete from public.uses where at < now() - interval '2 days';
  delete from public.areas where expires_at <= now();
$$;

alter table public.invites enable row level security;
alter table public.call_stops enable row level security;
alter table public.phone_dials enable row level security;
revoke all on public.invites, public.call_stops, public.phone_dials from anon, authenticated;
grant select, insert, update on public.invites to service_role;
grant select, insert on public.call_stops to service_role;
grant select, insert, delete on public.phone_dials to service_role;
revoke execute on function public.claim_dial(text,text,boolean,text,timestamptz) from public, anon, authenticated;
grant execute on function public.claim_dial(text,text,boolean,text,timestamptz) to service_role;

alter table public.uses drop constraint uses_kind_check;
alter table public.uses add constraint uses_kind_check
  check (kind in ('plan','demo','try','dictate','photo','place','area','new-area','phone','request','invite','invited'));

-- One owner-list lookup regardless of how many requests are waiting.
create function public.blocked_shops(p_hashes text[]) returns jsonb
language sql stable set search_path = '' as $$
  select coalesce(jsonb_object_agg(h, reason), '{}'::jsonb)
  from (
    select h, case
      when exists (select from public.call_stops where number_hash = h) then 'stopped'
      when exists (select from public.phone_dials where shop and number_hash = h
                   and at > now() - interval '7 days') then 'recent'
    end as reason
    from unnest(p_hashes) as hashes(h)
  ) reasons where reason is not null;
$$;
revoke execute on function public.blocked_shops(text[]) from public, anon, authenticated;
grant execute on function public.blocked_shops(text[]) to service_role;
