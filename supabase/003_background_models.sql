-- VANTIX AI (this app): notifications when work finishes, and models from any provider.
-- Adds three tables, changes nothing that exists. Safe to run again.
create table if not exists public.nx_push (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (char_length(endpoint) <= 1000),
  keys jsonb not null,
  lang text not null default 'ar' check (lang in ('ar','en')),
  created_at timestamptz not null default now()
);
create index if not exists nx_push_user on public.nx_push(user_id);
-- the server's own signing pair for notifications: made once by the app, private half encrypted
create table if not exists public.nx_push_key (id int primary key default 1 check (id = 1), pub text not null, secret text not null);
create table if not exists public.nx_providers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  url text not null check (char_length(url) <= 300),
  secret text not null,                          -- the member's key, encrypted
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
-- no policy at all: only the server's service key reads these
do $$ declare t text; begin
  foreach t in array array['nx_push','nx_push_key','nx_providers'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
-- the daily allowance protects the owner's Claude credit; a member's own keys (ids starting with x:) don't count against it
create or replace function public.nx_used_today(p_user uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce(sum(input::bigint + output + cache_write), 0)::bigint from public.nx_usage where user_id = p_user and at >= date_trunc('day', now()) and model not like 'x:%' $$;
revoke all on function public.nx_used_today(uuid) from public, anon, authenticated;
grant execute on function public.nx_used_today(uuid) to service_role;
notify pgrst, 'reload schema';
