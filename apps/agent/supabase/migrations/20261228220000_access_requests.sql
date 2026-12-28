-- Approval needs only the hash of the invite the token holder will be able to recover.
create table public.access_requests (
  id text primary key check (id ~ '^acc_[A-Za-z0-9_-]{16}$'),
  created_at timestamptz not null default now(),
  name text not null check (length(name) between 1 and 80),
  email text not null check (email = lower(email) and length(email) between 3 and 254),
  note text check (length(note) <= 300),
  status text not null default 'waiting' check (status in ('waiting','approved','declined')),
  token_hash text not null check (token_hash ~ '^[0-9a-f]{64}$'),
  invite_hash text not null check (invite_hash ~ '^[0-9a-f]{64}$'),
  invite_id text references public.invites,
  decided_at timestamptz,
  check ((status = 'approved') = (invite_id is not null)),
  check ((status = 'waiting') = (decided_at is null))
);
create unique index access_email_day on public.access_requests
  (email, ((created_at at time zone 'Asia/Kolkata')::date));

-- A concurrent decline or second approval must never leave a usable orphan invite.
create function public.decide_access(p_id text,p_invite text,p_kind text,p_limit integer)
returns text language plpgsql set search_path = '' as $$
declare
  target public.access_requests%rowtype;
  decision text := 'declined';
begin
  select * into target from public.access_requests where id=p_id for update;
  if not found then return 'not_found'; end if;
  if target.status <> 'waiting' then return 'not_waiting'; end if;
  if p_invite is not null then
    insert into public.invites(id,label,kind,per_day,token_hash)
      values(p_invite,target.name,p_kind,p_limit,target.invite_hash);
    decision := 'approved';
  end if;
  update public.access_requests set status=decision,invite_id=p_invite,decided_at=now() where id=p_id;
  return decision;
end;
$$;
alter table public.access_requests enable row level security;
revoke all on public.access_requests from anon, authenticated;
grant select, insert, update on public.access_requests to service_role;
revoke execute on function public.decide_access(text,text,text,integer) from public, anon, authenticated;
grant execute on function public.decide_access(text,text,text,integer) to service_role;
