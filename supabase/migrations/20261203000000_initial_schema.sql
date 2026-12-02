create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  display_name text,
  created_at timestamptz not null default now()
);

create table if not exists public.workspace_state (
  id text primary key check (id = 'default'),
  state jsonb not null,
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, display_name)
  values (new.id, new.email, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

create table if not exists public.business_profiles (
  id text primary key,
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null,
  tagline text not null default '',
  address text not null default '',
  opening_hours text not null default '',
  delivery_radius text not null default '',
  operator_name text not null default '',
  operator_role text not null default '',
  operator_avatar_url text,
  phone_display text not null default '',
  waba_id text not null default '',
  phone_number_id text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  name text not null,
  category text not null check (category in ('bakery', 'roastery', 'catering', 'experience')),
  price numeric(10, 2) not null check (price >= 0),
  unit text not null,
  description text not null default '',
  lead_time text not null default '',
  allergens text not null default '',
  available boolean not null default true,
  image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.faqs (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  category text not null check (category in ('hours', 'products', 'delivery', 'bookings', 'allergens', 'policies')),
  question text not null,
  keywords text[] not null default '{}',
  approved_answer text not null,
  approved boolean not null default false,
  updated_at timestamptz not null default now()
);

create table if not exists public.contacts (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  phone text not null,
  customer_name text not null default '',
  opted_out boolean not null default false,
  created_at timestamptz not null default now(),
  unique (business_id, phone)
);

create table if not exists public.conversations (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  contact_id text not null references public.contacts (id) on delete cascade,
  status text not null check (status in ('bot_active', 'handoff_requested', 'human_active', 'opted_out', 'closed')),
  handoff_reason text,
  last_customer_message_at timestamptz not null,
  window_expires_at timestamptz not null,
  draft_flow jsonb,
  created_at timestamptz not null default now()
);

create table if not exists public.messages (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  conversation_id text not null references public.conversations (id) on delete cascade,
  sender text not null check (sender in ('customer', 'assistant', 'human_agent', 'system')),
  text text not null,
  sent_at timestamptz not null default now(),
  intent text,
  quick_replies text[] not null default '{}',
  product_card_id text references public.products (id) on delete set null,
  delivery_status text check (delivery_status in ('sent', 'delivered', 'read', 'blocked'))
);

create table if not exists public.customer_requests (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  conversation_id text not null references public.conversations (id) on delete cascade,
  request_type text not null check (request_type in ('order', 'booking', 'enquiry')),
  customer_phone text not null,
  customer_name text not null,
  summary text not null,
  quantity_or_guests text not null,
  fulfillment text not null check (fulfillment in ('pickup', 'delivery', 'dine-in')),
  requested_date text not null,
  requested_time text not null,
  notes text not null default '',
  estimated_total numeric(10, 2) check (estimated_total is null or estimated_total >= 0),
  status text not null check (status in ('pending_confirmation', 'confirmed', 'declined')),
  created_at timestamptz not null default now(),
  confirmed_by text,
  confirmation_note text
);

create table if not exists public.opt_outs (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  contact_id text references public.contacts (id) on delete set null,
  phone text not null,
  customer_name text not null default '',
  keyword text not null default 'STOP',
  opted_out_at timestamptz not null default now(),
  active boolean not null default true
);

create table if not exists public.webhook_logs (
  id text primary key,
  business_id text not null references public.business_profiles (id) on delete cascade,
  owner_id uuid references auth.users (id) on delete cascade,
  logged_at timestamptz not null default now(),
  direction text not null check (direction in ('inbound', 'outbound', 'security', 'error')),
  endpoint text not null,
  status_code integer not null check (status_code between 100 and 599),
  signature_valid boolean,
  summary text not null,
  payload_preview text not null default ''
);

create index if not exists products_business_id_idx on public.products (business_id);
create index if not exists faqs_business_id_idx on public.faqs (business_id);
create index if not exists conversations_contact_id_idx on public.conversations (contact_id);
create index if not exists messages_conversation_sent_at_idx on public.messages (conversation_id, sent_at);
create index if not exists customer_requests_status_idx on public.customer_requests (status);
create index if not exists webhook_logs_logged_at_idx on public.webhook_logs (logged_at desc);

alter table public.profiles enable row level security;
alter table public.workspace_state enable row level security;
drop policy if exists "Users can view their own profile" on public.profiles;
create policy "Users can view their own profile"
  on public.profiles for select to authenticated
  using (id = (select auth.uid()));
drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'business_profiles',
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
    execute format('alter table public.%I enable row level security', table_name);
    execute format('drop policy if exists "Authenticated users can read workspace data" on public.%I', table_name);
    execute format(
      'create policy "Authenticated users can read workspace data" on public.%I for select to authenticated using ((select auth.uid()) is not null and (owner_id = (select auth.uid()) or owner_id is null))',
      table_name
    );
    execute format('drop policy if exists "Users can manage their own workspace data" on public.%I', table_name);
    execute format(
      'create policy "Users can manage their own workspace data" on public.%I for all to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()))',
      table_name
    );
  end loop;
end;
$$;

insert into public.business_profiles (
  id, name, tagline, address, opening_hours, delivery_radius, operator_name,
  operator_role, phone_display, waba_id, phone_number_id
) values (
  'business-kestrel-demo',
  'Kestrel Bakehouse & Roastery',
  'Artisan sourdough, single-origin roasts, and weekend tasting tables',
  '418 Alder Street, Portland, OR 97205',
  'Tue-Fri 7:00 AM-4:00 PM; Sat-Sun 8:00 AM-3:00 PM (Closed Mondays)',
  'Within 6 miles of downtown Portland ($6 flat courier fee)',
  'Maya Patel',
  'Bakery Operations Lead',
  '+1 (503) 555-0194',
  'WABA_DEMO_94820144',
  '109482756392011'
) on conflict (id) do nothing;

insert into public.products (
  id, business_id, name, category, price, unit, description, lead_time, allergens, available, image_url
) values
  ('prod-sourdough-box', 'business-kestrel-demo', 'Country Sourdough & Croissant Box', 'bakery', 28.00,
   'box (1 boule + 4 croissants)', '36-hour naturally leavened heritage wheat boule paired with four cultured-butter croissants.',
   'Same-day pickup before 1:00 PM or next-morning delivery', 'Wheat, gluten, cultured dairy', true,
   '/src/assets/images/product_sourdough_box_1796119143165.jpg'),
  ('prod-coffee-roast', 'business-kestrel-demo', 'Guatemala Huehuetenango Roast', 'roastery', 19.50,
   '250g whole bean bag', 'Light-medium washed roast with floral aroma, caramel sweetness, and stone-fruit finish.',
   'Roasted twice weekly; ready for immediate pickup or courier', 'None', true,
   '/src/assets/images/product_coffee_roast_1796119143348.jpg'),
  ('prod-pastry-platter', 'business-kestrel-demo', 'Seasonal Catering Pastry Platter', 'catering', 64.00,
   'platter (12 pieces)', 'Curated board of pistachio rose tarts, cardamom knots, and toasted almond financiers.',
   'Requires 24-hour advance human confirmation', 'Wheat, dairy, eggs, pistachios, almonds', true,
   '/src/assets/images/product_pastry_platter_1796119142998.jpg'),
  ('prod-tasting-table', 'business-kestrel-demo', 'Weekend Pour-Over & Fermentation Table', 'experience', 35.00,
   'per guest (60 min)', 'Guided weekend tasting flight of two single-origin pour-overs alongside warm hearth loaves.',
   'Sat & Sun seatings at 9:30 AM and 11:30 AM (max 6 guests)',
   'Wheat (gluten-free oat scones available on request)', true, null)
on conflict (id) do nothing;

insert into public.faqs (id, business_id, category, question, keywords, approved_answer, approved)
values
  ('faq-hours', 'business-kestrel-demo', 'hours', 'What are your opening hours and location?',
   array['hours', 'open', 'close', 'opening', 'time', 'monday', 'weekend', 'address', 'location', 'where'],
   'We are open Tue-Fri 7:00 AM-4:00 PM and Sat-Sun 8:00 AM-3:00 PM (closed Mondays) at 418 Alder Street, Portland.',
   true),
  ('faq-delivery', 'business-kestrel-demo', 'delivery', 'Do you offer local delivery and what is the cutoff time?',
   array['delivery', 'deliver', 'courier', 'shipping', 'cutoff', 'fee', 'zone', 'radius'],
   'Yes! Local bike/van courier delivery runs within 6 miles of downtown Portland for a $6 flat fee. Orders confirmed before 3:00 PM qualify for next-morning delivery.',
   true),
  ('faq-products', 'business-kestrel-demo', 'products', 'Which loaves, coffee beans, and catering boxes are available?',
   array['menu', 'products', 'bread', 'sourdough', 'croissant', 'coffee', 'beans', 'roast', 'platter', 'catering', 'price'],
   'Our core items are the Country Sourdough & Croissant Box ($28), Guatemala Huehuetenango 250g Roast ($19.50), Seasonal Catering Pastry Platter ($64), and Weekend Pour-Over Tasting Table ($35/guest).',
   true),
  ('faq-bookings', 'business-kestrel-demo', 'bookings', 'How do weekend tasting table bookings work?',
   array['book', 'booking', 'table', 'tasting', 'reserve', 'reservation', 'workshop', 'seating', 'sat', 'sun'],
   'Weekend Pour-Over & Fermentation Table seatings run Saturday and Sunday at 9:30 AM and 11:30 AM ($35/guest, up to 6 guests). Our team confirms availability.',
   true),
  ('faq-allergens', 'business-kestrel-demo', 'allergens', 'Do you accommodate nut-free or gluten-free requests?',
   array['allergy', 'allergen', 'gluten', 'nut', 'nuts', 'vegan', 'dairy', 'celiac'],
   'Standard loaves contain wheat and pastries contain dairy/tree nuts. Severe allergy orders are handed directly to our bakery lead for kitchen verification.',
   true),
  ('faq-payment', 'business-kestrel-demo', 'policies', 'When do I pay for an order or booking?',
   array['pay', 'payment', 'invoice', 'card', 'refund', 'cancel', 'confirm'],
   'No payment is taken by the automated assistant. Once our team confirms stock or table capacity, we send a secure checkout link or let you pay at pickup.',
   true),
  ('faq-wholesale-draft', 'business-kestrel-demo', 'policies', 'What are wholesale cafe minimums?',
   array['wholesale', 'cafe', 'restaurant', 'bulk', 'b2b'],
   'Draft: Wholesale accounts start at 15 loaves per delivery, 3x/week. Pending manager sign-off.',
   false)
on conflict (id) do nothing;

insert into public.contacts (id, business_id, phone, customer_name, opted_out)
values
  ('contact-elena', 'business-kestrel-demo', '+1 (503) 555-0148', 'Elena Vance', false),
  ('contact-marcus', 'business-kestrel-demo', '+1 (503) 555-0172', 'Marcus Chen', false),
  ('contact-priya', 'business-kestrel-demo', '+1 (503) 555-0131', 'Priya Nair', false),
  ('contact-jordan', 'business-kestrel-demo', '+1 (503) 555-0189', 'Jordan Lee', true)
on conflict (id) do nothing;

insert into public.conversations (
  id, business_id, contact_id, status, handoff_reason, last_customer_message_at, window_expires_at
)
values
  ('thread-sim-live', 'business-kestrel-demo', 'contact-elena', 'bot_active', null, now() - interval '12 minutes', now() + interval '23 hours'),
  ('thread-handoff-sample', 'business-kestrel-demo', 'contact-marcus', 'handoff_requested',
   'Custom nut-free office catering order requires kitchen check', now() - interval '6 minutes', now() + interval '23 hours'),
  ('thread-booking-pending', 'business-kestrel-demo', 'contact-priya', 'bot_active', null, now() - interval '24 minutes', now() + interval '23 hours')
on conflict (id) do nothing;

insert into public.messages (id, business_id, conversation_id, sender, text, sent_at, intent, delivery_status)
values
  ('msg-demo-welcome', 'business-kestrel-demo', 'thread-sim-live', 'assistant',
   'Welcome to Kestrel Bakehouse & Roastery on WhatsApp. Reply STOP anytime to opt out.',
   now() - interval '15 minutes', 'welcome', 'read'),
  ('msg-mc-1', 'business-kestrel-demo', 'thread-handoff-sample', 'customer',
   'Hi! Do you deliver pastry platters to downtown Portland offices?', now() - interval '11 minutes', null, 'read'),
  ('msg-mc-2', 'business-kestrel-demo', 'thread-handoff-sample', 'assistant',
   'Yes! Local delivery runs within 6 miles of downtown Portland for a $6 flat fee.', now() - interval '10 minutes', 'faq_delivery', 'read'),
  ('msg-mc-3', 'business-kestrel-demo', 'thread-handoff-sample', 'customer',
   'We need two pastry platters for Friday; two guests have severe tree nut allergies. Can you make a nut-free version?',
   now() - interval '6 minutes', null, 'read'),
  ('msg-pn-1', 'business-kestrel-demo', 'thread-booking-pending', 'customer',
   'Can I book the tasting table for four guests this Saturday at 11:30 AM?', now() - interval '27 minutes', null, 'read'),
  ('msg-pn-2', 'business-kestrel-demo', 'thread-booking-pending', 'assistant',
   'Your booking request REQ-1041 is pending team confirmation.', now() - interval '24 minutes', 'booking_submitted', 'read')
on conflict (id) do nothing;

insert into public.customer_requests (
  id, business_id, conversation_id, request_type, customer_phone, customer_name, summary,
  quantity_or_guests, fulfillment, requested_date, requested_time, notes, estimated_total, status
)
values
  ('REQ-1041', 'business-kestrel-demo', 'thread-booking-pending', 'booking', '+1 (503) 555-0131',
   'Priya Nair', 'Weekend Pour-Over & Fermentation Table', '4 guests', 'dine-in', 'This Saturday',
   '11:30 AM', 'One guest prefers oat milk / gluten-free scone option', 140.00, 'pending_confirmation'),
  ('REQ-1039', 'business-kestrel-demo', 'thread-handoff-sample', 'enquiry', '+1 (503) 555-0172',
   'Marcus Chen', 'Two pastry platters with nut-free modification', '24 pieces (2 platters)', 'delivery',
   'Friday', '9:00 AM', 'Severe tree nut allergy for two guests; awaiting kitchen confirmation', 134.00, 'pending_confirmation')
on conflict (id) do nothing;

insert into public.opt_outs (id, business_id, contact_id, phone, customer_name, keyword, opted_out_at, active)
values
  ('optout-jordan', 'business-kestrel-demo', 'contact-jordan', '+1 (503) 555-0189', 'Jordan Lee', 'STOP',
   now() - interval '7 hours', true)
on conflict (id) do nothing;

insert into public.webhook_logs (id, business_id, logged_at, direction, endpoint, status_code, signature_valid, summary, payload_preview)
values
  ('log-demo-booking', 'business-kestrel-demo', now() - interval '24 minutes', 'inbound',
   'POST /api/whatsapp/webhook', 200, true, 'Captured booking request REQ-1041 pending human confirmation.',
   '{"object":"whatsapp_business_account","entry":[{"changes":[{"field":"messages"}]}]}'),
  ('log-demo-handoff', 'business-kestrel-demo', now() - interval '6 minutes', 'outbound',
   'Human Handoff Trigger', 200, null, 'Escalated a severe tree-nut allergy request to the bakery operations lead.',
   '{"threadId":"thread-handoff-sample","handoffReason":"tree nut allergy"}')
on conflict (id) do nothing;
