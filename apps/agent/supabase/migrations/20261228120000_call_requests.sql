-- Requests for a real shop to be rung (backend-14). A buyer asks; the owner approves; only then the call goes
-- out. A shop a shopkeeper sent us to, once the buyer has confirmed where, is a request too (`source`). A row
-- holds the buyer's email (for the limit of one a day, never shown) and the shop's number from
-- OpenStreetMap (only to ring it). Kept 7 days. The call's result is copied in, because its run lasts one.

create table public.call_requests (
  id text primary key check (id ~ '^req_[A-Za-z0-9_-]{16}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz,
  expires_at timestamptz not null default now() + interval '7 days',
  status text not null default 'waiting'
    check (status in ('waiting', 'approved', 'declined', 'calling', 'done', 'failed')),
  name text not null check (length(name) between 1 and 80),
  email text check (length(email) between 3 and 254),  -- lower case; none for a referral from the owner's call
  source text not null default 'buyer' check (source in ('buyer', 'referral')),
  referred_from text,  -- a referral: the request, or the owner's run, whose call named this shop
  item text not null check (length(item) between 1 and 100),
  budget_inr integer check (budget_inr > 0),
  place_label text not null,
  place_lat double precision not null check (place_lat between -90 and 90),
  place_lng double precision not null check (place_lng between -180 and 180),
  shop_osm_id text not null check (shop_osm_id ~ '^osm-[nwr][0-9]{1,12}$'),
  shop_name text not null,
  shop_address text,
  shop_lat double precision not null,
  shop_lng double precision not null,
  shop_phone text check (shop_phone ~ '^[2-9][0-9]{9}$'),  -- ten digits; never leaves the API unmasked
  language text not null,
  run_id text,  -- the call's run, once approved
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),  -- sha256 of the buyer's status token
  result jsonb  -- the verdict line, price and transcript, once the call is over
);
create index call_requests_expires_at on public.call_requests (expires_at);
create index call_requests_email_created on public.call_requests (email, created_at);
create index call_requests_run on public.call_requests (run_id) where run_id is not null;

-- The cleanup job that runs every 10 minutes (20261226120100_retention.sql) takes expired requests, and the
-- runs of their calls, too. Everything it did before stays.
create or replace function public.forget_old_runs() returns void
language sql set search_path = '' as $$
  delete from public.runs
    where id in (select r.run_id from public.call_requests r where r.expires_at <= now() and r.run_id is not null);
  delete from public.call_requests where expires_at <= now();
  delete from public.runs where expires_at <= now();  -- takes its events along
  delete from public.uses where at < now() - interval '2 days';
  delete from public.areas where expires_at <= now();
$$;

-- Asking counts towards a limit of its own: two a day from one address.
alter table public.uses drop constraint uses_kind_check;
alter table public.uses add constraint uses_kind_check
  check (kind in ('plan', 'demo', 'try', 'dictate', 'photo', 'place', 'area', 'new-area', 'phone', 'request'));

-- Row level security with no policies: only the secret key gets past it. The grants say the same again.
alter table public.call_requests enable row level security;
revoke all on public.call_requests from anon, authenticated;
grant select, insert, update, delete on public.call_requests to service_role;
-- `create or replace` keeps the grants `forget_old_runs` had: service_role only.
