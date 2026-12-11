-- Account page: your AIs and set follow you between devices; what you installed through PlugBarn;
-- the AIs you connect through the PlugBarn connector (filled once the connector exists).
-- Server code only (service role); no policies, so the public key reads nothing.

create table public.user_prefs (
  user_id uuid primary key references auth.users on delete cascade,
  ais text[] not null default '{}',
  active_ai text,
  set_slugs text[] not null default '{}',
  updated_at timestamptz not null default now()
);

create table public.user_installs (
  user_id uuid not null references auth.users on delete cascade,
  plugin_id uuid not null references public.plugins on delete cascade,
  ai text not null,
  source text not null default 'site' check (source in ('site', 'connector')),
  at timestamptz not null default now(),
  primary key (user_id, plugin_id, ai)
);

create table public.user_connections (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  ai text not null,
  client_name text,
  connected_at timestamptz not null default now(),
  last_seen timestamptz
);
create index user_connections_user on public.user_connections (user_id);

alter table public.user_prefs enable row level security;
alter table public.user_installs enable row level security;
alter table public.user_connections enable row level security;
revoke all on public.user_prefs, public.user_installs, public.user_connections from anon, authenticated;

grant select, insert, update, delete on public.user_prefs, public.user_installs, public.user_connections to service_role;
