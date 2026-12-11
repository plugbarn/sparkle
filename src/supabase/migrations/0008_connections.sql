-- One row per AI app you allowed through the PlugBarn connector; tied to one of your AIs.
alter table public.user_connections add column client_id text;
alter table public.user_connections add column instance_id text;
create unique index user_connections_client on public.user_connections (user_id, client_id);
grant select, insert, update, delete on public.user_connections to service_role;
