alter table public.profiles
  add column if not exists full_name text not null default '',
  add column if not exists phone text not null default '';

update public.profiles
set full_name = coalesce(nullif(full_name, ''), display_name, '');

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name, full_name, phone)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'display_name', ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'display_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        display_name = excluded.display_name,
        full_name = excluded.full_name,
        phone = excluded.phone;
  return new;
end;
$$;

create table if not exists public.workspaces (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.business_profiles
  add column if not exists workspace_id uuid unique references public.workspaces (id) on delete cascade,
  add column if not exists category text not null default '',
  add column if not exists description text not null default '',
  add column if not exists logo_url text,
  add column if not exists city text not null default '',
  add column if not exists country text not null default '',
  add column if not exists business_phone text not null default '',
  add column if not exists business_email text not null default '',
  add column if not exists website_url text not null default '',
  add column if not exists offers_delivery boolean not null default false,
  add column if not exists delivery_info text not null default '',
  add column if not exists whatsapp_number text not null default '',
  add column if not exists onboarding_complete boolean not null default false;

create unique index if not exists business_profiles_phone_number_id_uidx
  on public.business_profiles (phone_number_id)
  where onboarding_complete and phone_number_id <> '';

alter table public.workspace_state
  drop constraint if exists workspace_state_id_check,
  add column if not exists workspace_id uuid unique references public.workspaces (id) on delete cascade;

alter table public.workspaces enable row level security;
drop policy if exists "Workspace owners can access their workspace" on public.workspaces;
create policy "Workspace owners can access their workspace"
  on public.workspaces for all to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists "Authenticated users can read workspace data" on public.business_profiles;
create policy "Workspace owners can read their business profile"
  on public.business_profiles for select to authenticated
  using (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ));
drop policy if exists "Users can manage their own workspace data" on public.business_profiles;
create policy "Workspace owners can manage their business profile"
  on public.business_profiles for all to authenticated
  using (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ))
  with check (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ));

drop policy if exists "Authenticated users can read workspace data" on public.workspace_state;
drop policy if exists "Users can manage their own workspace data" on public.workspace_state;
create policy "Workspace owners can read their state"
  on public.workspace_state for select to authenticated
  using (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ));
create policy "Workspace owners can manage their state"
  on public.workspace_state for all to authenticated
  using (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ))
  with check (workspace_id in (
    select id from public.workspaces where owner_id = (select auth.uid())
  ));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'products',
    'faqs',
    'contacts',
    'conversations',
    'messages',
    'customer_requests',
    'opt_outs',
    'webhook_logs'
  ]
  loop
    execute format('drop policy if exists "Authenticated users can read workspace data" on public.%I', table_name);
    execute format(
      'create policy "Users can read only their own workspace data" on public.%I for select to authenticated using (owner_id = (select auth.uid()))',
      table_name
    );
  end loop;
end;
$$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'business-logos',
  'business-logos',
  true,
  3145728,
  array['image/png', 'image/jpeg', 'image/webp']
)
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload their own business logo" on storage.objects;
create policy "Users can upload their own business logo"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can update their own business logo" on storage.objects;
create policy "Users can update their own business logo"
  on storage.objects for update to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

drop policy if exists "Users can delete their own business logo" on storage.objects;
create policy "Users can delete their own business logo"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'business-logos'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );
