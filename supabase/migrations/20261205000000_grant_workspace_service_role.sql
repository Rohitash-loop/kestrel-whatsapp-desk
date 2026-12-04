grant usage on schema public to service_role;

grant select, insert, update, delete
  on table public.profiles, public.workspaces, public.business_profiles, public.workspace_state
  to service_role;
