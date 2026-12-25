-- NEXUS AI: connectors (any MCP service). Adds one table, changes nothing that exists. Safe to run again.
create table if not exists public.nx_connectors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  url text not null check (char_length(url) <= 500),
  state text not null default 'auth' check (state in ('auth','ready')),
  secret text,                                   -- encrypted: tokens and OAuth registration
  tools jsonb not null default '[]'::jsonb,      -- what the service offers, as it last told us
  allowed jsonb not null default '[]'::jsonb,    -- tools the member said may run without asking
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);
-- no policy at all: only the server's service key reads it
alter table public.nx_connectors enable row level security;
revoke all on public.nx_connectors from anon, authenticated;
grant all on public.nx_connectors to service_role;
notify pgrst, 'reload schema';
