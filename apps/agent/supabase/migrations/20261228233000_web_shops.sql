-- Private lookup cache, shared across buyers. No queries, buyer IDs or page bodies.
create table public.web_shops (
  cache_key text primary key,
  shops jsonb not null,
  expires_at timestamptz not null
);
create index web_shops_expiry on public.web_shops(expires_at);
create table public.web_credits (
  day date primary key,
  spent integer not null check (spent >= 0)
);
alter table public.web_shops enable row level security;
alter table public.web_credits enable row level security;
revoke all on public.web_shops, public.web_credits from anon, authenticated;
grant select, insert, update, delete on public.web_shops, public.web_credits to service_role;

-- Reserve before the outbound request. Reconcile reported usage against that same IST day.
create function public.web_spend(p_day date, p_delta integer, p_limit integer)
returns integer language plpgsql set search_path = '' as $$
declare
  total integer;
begin
  insert into public.web_credits(day,spent) values(p_day,0) on conflict do nothing;
  update public.web_credits set spent=spent+p_delta
    where day=p_day and (p_limit is null or spent+p_delta <= p_limit)
    returning spent into total;
  return coalesce(total,-1);
end;
$$;
revoke execute on function public.web_spend(date,integer,integer) from public, anon, authenticated;
grant execute on function public.web_spend(date,integer,integer) to service_role;

alter table public.call_requests
  drop constraint call_requests_source_check,
  drop constraint call_requests_shop_osm_id_check,
  add column unlocated boolean not null default false,
  add constraint call_requests_source_check check (source in ('buyer','referral','web')),
  add constraint call_requests_shop_osm_id_check check (
    (source='web' and shop_osm_id ~ '^web_[a-f0-9]{32}$') or
    (source<>'web' and shop_osm_id ~ '^osm-[nwr][0-9]{1,12}$')
  );

create or replace function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.web_shops where expires_at <= now();
  delete from public.web_credits where day < current_date - 2;
  delete from public.phone_dials where at <= now() - interval '7 days';
  delete from public.runs
    where id in (select r.run_id from public.call_requests r where r.expires_at <= now() and r.run_id is not null);
  delete from public.call_requests where expires_at <= now();
  delete from public.real_searches where expires_at <= now();
  delete from public.runs where expires_at <= now();
  delete from public.uses where at < now() - interval '2 days';
  delete from public.areas where expires_at <= now();
$$;
