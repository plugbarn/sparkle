-- Your own AIs are named instances ("Work Claude", "Claude 2"), several per kind; nickname and avatar you can change.
alter table public.user_prefs add column instances jsonb not null default '[]';
-- active_ai now holds the active instance id

create table public.profiles (
  user_id uuid primary key references auth.users on delete cascade,
  display_name text,
  avatar_url text,
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;
revoke all on public.profiles from anon, authenticated;
grant select, insert, update, delete on public.profiles to service_role;

-- which of your AIs the plugin went to (null for older rows)
alter table public.user_installs add column instance_id text;

-- public avatars; only the server (service role) writes them
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do nothing;
