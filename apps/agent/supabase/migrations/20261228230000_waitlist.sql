alter table public.access_requests add column place text check (length(place) <= 80);
create index access_waiting on public.access_requests(created_at) where status='waiting';

-- Serialize joins across API instances so concurrent signups cannot claim the same place.
create function public.join_waitlist(p_id text, p_name text, p_email text, p_note text, p_place text,
                                     p_token_hash text, p_invite_hash text)
returns integer language plpgsql set search_path = '' as $$
declare
  position_at_join integer;
begin
  perform pg_advisory_xact_lock(hashtext('reachable.waitlist'));
  select count(*) + 1 into position_at_join from public.access_requests where status='waiting';
  insert into public.access_requests(id,created_at,name,email,note,place,token_hash,invite_hash)
    values(p_id,clock_timestamp(),p_name,p_email,p_note,p_place,p_token_hash,p_invite_hash)
    on conflict do nothing;
  if not found then return 0; end if;
  return position_at_join;
end;
$$;

-- Migration 9's function remains usable by an older deployment during rollout.
create function public.decide_waitlist(p_id text,p_invite text,p_kind text,p_limit integer,p_hash text)
returns jsonb language plpgsql set search_path = '' as $$
declare
  target public.access_requests%rowtype;
begin
  select * into target from public.access_requests where id=p_id for update;
  if not found then return jsonb_build_object('status','not_found'); end if;
  if target.status <> 'waiting' then
    return jsonb_build_object('status','not_waiting','decision',target.status);
  end if;
  if p_invite is null then
    update public.access_requests set status='declined',decided_at=now() where id=p_id;
    return jsonb_build_object('status','declined');
  end if;
  insert into public.invites(id,label,kind,per_day,token_hash)
    values(p_invite,target.name,p_kind,p_limit,p_hash);
  update public.access_requests set status='approved',invite_id=p_invite,invite_hash=p_hash,
    decided_at=now() where id=p_id;
  return jsonb_build_object('status','approved','name',target.name,'email',target.email);
end;
$$;
revoke execute on function public.join_waitlist(text,text,text,text,text,text,text),
  public.decide_waitlist(text,text,text,integer,text) from public, anon, authenticated;
grant execute on function public.join_waitlist(text,text,text,text,text,text,text),
  public.decide_waitlist(text,text,text,integer,text) to service_role;
