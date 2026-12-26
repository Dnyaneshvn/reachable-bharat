-- Speaking the request (/api/dictate) and photographing a label (/api/photo) count towards limits of their own.
alter table public.uses drop constraint uses_kind_check;
alter table public.uses add constraint uses_kind_check
  check (kind in ('plan', 'demo', 'try', 'dictate', 'photo'));
