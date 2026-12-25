-- NEXUS AI schema. Every object starts with nx_, so it can share a Supabase project without touching other tables.
-- Safe to run more than once.
begin;

create table if not exists public.nx_profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  name text not null default '',
  role text not null default 'member' check (role in ('owner','admin','member')),
  status text not null default 'pending' check (status in ('active','pending','blocked')),
  daily_tokens bigint check (daily_tokens is null or daily_tokens >= 0), -- null = the default from nx_settings
  can_run boolean not null default false,                               -- terminal and sandbox (costs compute)
  prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  last_seen timestamptz
);
create table if not exists public.nx_settings (id int primary key default 1 check (id = 1), data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now());
insert into public.nx_settings (id) values (1) on conflict do nothing;

create table if not exists public.nx_projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 600),
  repo text check (repo ~ '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$'),
  repo_id bigint,
  default_branch text not null default 'main',
  branch text not null default 'main',
  base_sha text,
  vercel jsonb,              -- { projectId, teamId, name }
  settings jsonb not null default '{}'::jsonb,
  sandbox jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nx_projects_user on public.nx_projects(user_id, updated_at desc);

create table if not exists public.nx_conversations (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  project_id uuid references public.nx_projects(id) on delete cascade,
  kind text not null default 'chat' check (kind in ('chat','agent')),
  title text not null default '' check (char_length(title) <= 160),
  model text not null default '',
  params jsonb not null default '{}'::jsonb,
  pinned boolean not null default false,
  archived boolean not null default false,
  busy_until timestamptz,   -- one reply at a time
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists nx_conv_user on public.nx_conversations(user_id, updated_at desc);
create index if not exists nx_conv_project on public.nx_conversations(project_id);

create table if not exists public.nx_messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  conversation_id uuid not null references public.nx_conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('user','assistant')),
  content jsonb not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);
create index if not exists nx_msg_conv on public.nx_messages(conversation_id, seq);

-- uncommitted work: the project's files are the repository at base_sha plus these rows
create table if not exists public.nx_changes (
  project_id uuid not null references public.nx_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  path text not null check (char_length(path) between 1 and 400),
  op text not null check (op in ('write','delete')),
  content text check (octet_length(content) <= 1500000),
  by text not null default 'user' check (by in ('user','agent','run')),
  updated_at timestamptz not null default now(),
  primary key (project_id, path)
);

-- encrypted tokens: no policy at all, so only the server's service key reads them
create table if not exists public.nx_connections (
  user_id uuid not null references auth.users(id) on delete cascade,
  provider text not null check (provider in ('github','vercel')),
  secret text not null,
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, provider)
);
create table if not exists public.nx_usage (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid references public.nx_conversations(id) on delete set null,
  project_id uuid references public.nx_projects(id) on delete set null,
  model text not null, input int not null default 0, output int not null default 0, cache_read int not null default 0, cache_write int not null default 0,
  at timestamptz not null default now()
);
create index if not exists nx_usage_user on public.nx_usage(user_id, at desc);
create table if not exists public.nx_runs (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references public.nx_projects(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  cmd text not null, by text not null default 'user', status text not null default 'running' check (status in ('running','done','failed','timeout','stopped')),
  exit_code int, output text not null default '', ms int, created_at timestamptz not null default now()
);
create index if not exists nx_runs_project on public.nx_runs(project_id, created_at desc);
create table if not exists public.nx_audit (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users(id) on delete set null,
  project_id uuid references public.nx_projects(id) on delete set null,
  action text not null, detail jsonb not null default '{}'::jsonb, at timestamptz not null default now()
);
create index if not exists nx_audit_at on public.nx_audit(at desc);
create index if not exists nx_audit_project on public.nx_audit(project_id, at desc);
create table if not exists public.nx_rate (user_id uuid not null, key text not null, slot bigint not null, n int not null default 0, primary key (user_id, key, slot));

-- ── who may do what ──
create or replace function public.nx_active() returns boolean language sql stable security definer set search_path = '' as
$$ select exists (select 1 from public.nx_profiles where id = (select auth.uid()) and status = 'active') $$;
revoke all on function public.nx_active() from public, anon;
grant execute on function public.nx_active() to authenticated, service_role;

do $$ declare t text; begin
  foreach t in array array['nx_profiles','nx_settings','nx_projects','nx_conversations','nx_messages','nx_changes','nx_connections','nx_usage','nx_runs','nx_audit','nx_rate'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
  -- own rows, active members only
  foreach t in array array['nx_projects','nx_conversations','nx_messages','nx_changes'] loop
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
  end loop;
  -- read only: written by the server
  foreach t in array array['nx_usage','nx_runs','nx_audit'] loop
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists "own read" on public.%I', t);
    execute format('create policy "own read" on public.%I for select to authenticated using (user_id = (select auth.uid()) and (select public.nx_active()))', t);
  end loop;
end $$;
grant usage on all sequences in schema public to service_role;

create policy "own rows" on public.nx_projects for all to authenticated using (user_id = (select auth.uid()) and (select public.nx_active())) with check (user_id = (select auth.uid()) and (select public.nx_active()));
create policy "own rows" on public.nx_conversations for all to authenticated using (user_id = (select auth.uid()) and (select public.nx_active()))
  with check (user_id = (select auth.uid()) and (select public.nx_active()) and (project_id is null or exists (select 1 from public.nx_projects p where p.id = project_id and p.user_id = (select auth.uid()))));
create policy "own rows" on public.nx_messages for all to authenticated using (user_id = (select auth.uid()) and (select public.nx_active()))
  with check (user_id = (select auth.uid()) and (select public.nx_active()) and exists (select 1 from public.nx_conversations c where c.id = conversation_id and c.user_id = (select auth.uid())));
create policy "own rows" on public.nx_changes for all to authenticated using (user_id = (select auth.uid()) and (select public.nx_active()))
  with check (user_id = (select auth.uid()) and (select public.nx_active()) and exists (select 1 from public.nx_projects p where p.id = project_id and p.user_id = (select auth.uid())));

-- a member reads their own profile; role, status and limits change only through the server
grant select on public.nx_profiles to authenticated;
drop policy if exists "own profile" on public.nx_profiles;
create policy "own profile" on public.nx_profiles for select to authenticated using (id = (select auth.uid()));

-- fixed-window limiter; returns false when over the limit
create or replace function public.nx_hit(p_user uuid, p_key text, p_limit int, p_window int) returns boolean language plpgsql security definer set search_path = '' as $$
declare s bigint := floor(extract(epoch from now()) / p_window); c int;
begin
  insert into public.nx_rate as r (user_id, key, slot, n) values (p_user, p_key, s, 1) on conflict (user_id, key, slot) do update set n = r.n + 1 returning n into c;
  if random() < 0.02 then delete from public.nx_rate where user_id = p_user and key = p_key and slot < s - 2; end if;
  return c <= p_limit;
end $$;
-- one reply at a time per conversation; the lock frees itself if a server dies
create or replace function public.nx_lock(p_user uuid, p_conv uuid, p_seconds int) returns boolean language plpgsql security definer set search_path = '' as $$
begin update public.nx_conversations set busy_until = now() + make_interval(secs => p_seconds) where id = p_conv and user_id = p_user and (busy_until is null or busy_until < now()); return found; end $$;
create or replace function public.nx_used_today(p_user uuid) returns bigint language sql stable security definer set search_path = '' as
$$ select coalesce(sum(input::bigint + output + cache_write), 0)::bigint from public.nx_usage where user_id = p_user and at >= date_trunc('day', now()) $$;
create or replace function public.nx_usage_days(p_user uuid, p_days int) returns table(day date, model text, input bigint, output bigint, cached bigint, calls bigint) language sql stable security definer set search_path = '' as
$$ select at::date, model, sum(input::bigint + cache_write), sum(output::bigint), sum(cache_read::bigint), count(*) from public.nx_usage where (p_user is null or user_id = p_user) and at > now() - make_interval(days => p_days) group by 1, 2 order by 1 $$;
revoke all on function public.nx_lock(uuid,uuid,int), public.nx_hit(uuid,text,int,int), public.nx_used_today(uuid), public.nx_usage_days(uuid,int) from public, anon, authenticated;
grant execute on function public.nx_lock(uuid,uuid,int), public.nx_hit(uuid,text,int,int), public.nx_used_today(uuid), public.nx_usage_days(uuid,int) to service_role;

-- search titles and message text; runs as the caller, so RLS limits it to their own rows
create or replace function public.nx_search(q text) returns table(id uuid) language sql stable security invoker set search_path = '' as
$$ select c.id from public.nx_conversations c where c.title ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%'
   or exists (select 1 from public.nx_messages m, jsonb_array_elements(m.content) b where m.conversation_id = c.id and b->>'type' = 'text' and b->>'text' ilike '%' || replace(replace(q, '%', '\%'), '_', '\_') || '%')
   order by c.updated_at desc limit 50 $$;
revoke all on function public.nx_search(text) from public, anon;
grant execute on function public.nx_search(text) to authenticated;

-- attachments: private bucket, each member in their own folder
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('nx-files', 'nx-files', false, 20971520, array['image/png','image/jpeg','image/webp','image/gif','application/pdf','text/plain'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
drop policy if exists "nx own files" on storage.objects;
create policy "nx own files" on storage.objects for all to authenticated
  using (bucket_id = 'nx-files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.nx_active()))
  with check (bucket_id = 'nx-files' and (storage.foldername(name))[1] = (select auth.uid())::text and (select public.nx_active()));

commit;
notify pgrst, 'reload schema';
