-- Run once in Supabase SQL Editor. Re-running creates missing objects only.
begin;
create schema if not exists ess_private;
revoke all on schema ess_private from public, anon, authenticated;
create table if not exists ess_private.app_state (
    id integer primary key check (id = 1),
    payload jsonb not null check (jsonb_typeof(payload) = 'object'),
    updated_at timestamptz not null default now()
);
create table if not exists ess_private.sessions (
    id text primary key,
    data text not null,
    expires_at timestamptz not null
);
create index if not exists ess_sessions_expiry on ess_private.sessions(expires_at);
create table if not exists ess_private.login_limits (
    key text primary key,
    attempts integer not null,
    window_until timestamptz not null
);
alter table ess_private.app_state enable row level security;
alter table ess_private.sessions enable row level security;
alter table ess_private.login_limits enable row level security;
revoke all on all tables in schema ess_private from public, anon, authenticated;
-- The bucket is private and no browser-facing storage policies are introduced.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('ess-private', 'ess-private', false, 5000000, array['image/jpeg','image/png','image/webp'])
on conflict (id) do nothing;
do $$ begin
  if exists (select 1 from storage.buckets where id='ess-private' and public is distinct from false) then
    raise exception 'Bucket ess-private must be private';
  end if;
end $$;
commit;
