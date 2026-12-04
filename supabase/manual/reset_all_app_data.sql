-- Destructive: removes all application data, logo uploads, and Supabase Auth accounts.
begin;

delete from storage.objects
where bucket_id = 'business-logos';

truncate table
  public.webhook_logs,
  public.opt_outs,
  public.customer_requests,
  public.messages,
  public.conversations,
  public.contacts,
  public.faqs,
  public.products,
  public.business_profiles,
  public.workspace_state,
  public.workspaces,
  public.profiles
cascade;

delete from auth.users;

commit;
