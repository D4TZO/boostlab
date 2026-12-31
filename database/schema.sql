
-- Run in your own Supabase SQL editor. No public client can access orders.
create table if not exists public.orders (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id),
 email text not null,
 items jsonb not null check(jsonb_typeof(items)='array'),
 amount_cents integer not null check(amount_cents>0),
 currency text not null default 'eur' check(currency='eur'),
 stripe_session_id text unique,
 payment_status text not null default 'pending' check(payment_status in ('pending','paid','expired','failed')),
 fulfillment_status text not null default 'pending' check(fulfillment_status in ('pending','processing','completed')),
 created_at timestamptz not null default now(),
 paid_at timestamptz
);
alter table public.orders add column if not exists details jsonb not null default '{}'::jsonb check (jsonb_typeof(details) = 'object');
alter table public.orders
 add column if not exists refund_status text not null default 'none' check(refund_status in ('none','requested','pending','succeeded','failed','canceled','requires_action')),
 add column if not exists stripe_refund_id text unique,
 add column if not exists stripe_refund_payment_intent_id text,
 add column if not exists refund_updated_at timestamptz;
alter table public.orders enable row level security;
revoke all on table public.orders from anon, authenticated;
grant select,insert,update on table public.orders to service_role;
create index if not exists orders_user_created on public.orders(user_id,created_at desc);

-- Server-only support tickets; customer/admin authorization is enforced by the verified API.
create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id),
  email text not null,
  order_id uuid references public.orders(id),
  subject text not null check (char_length(btrim(subject)) between 3 and 100),
  messages jsonb not null check (jsonb_typeof(messages)='array' and jsonb_array_length(messages) between 1 and 100),
  status text not null default 'open' check(status in ('open','processing','closed')),
  version integer not null default 1 check(version>0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.support_tickets enable row level security;
revoke all on table public.support_tickets from public, anon, authenticated, service_role;
grant select,insert,update on table public.support_tickets to service_role;
create index support_tickets_user_updated on public.support_tickets(user_id,updated_at desc);
create index support_tickets_user_created on public.support_tickets(user_id,created_at desc);
create index support_tickets_status_updated on public.support_tickets(status,updated_at desc);
create index support_tickets_order_id on public.support_tickets(order_id);


-- Store pricing: server-only write access; public API returns validated pricing.
create table if not exists public.store_pricing (
 id integer primary key check(id=1),
 settings jsonb not null check(jsonb_typeof(settings)='object'),
 version integer not null default 1 check(version>0),
 updated_at timestamptz not null default now()
);
alter table public.store_pricing enable row level security;
revoke all on public.store_pricing from public, anon, authenticated, service_role;
grant select,insert,update on public.store_pricing to service_role;
insert into public.store_pricing(id,settings) values (1,'{"rankTotalCents":8000,"partyPercent":30,"reloadDiscount":20,"services":{"fn-quests":599,"fn-coaching":1499,"cs-premier":1299,"cs-coaching":1499,"cs-missions":699}}'::jsonb) on conflict(id) do nothing;
alter table public.orders add column if not exists discord_notice_status text not null default 'none' check(discord_notice_status in ('none','sending','sent','failed','not_configured'));

-- Payment environments must remain distinct. All older orders were sandbox orders.
alter table public.orders add column if not exists stripe_livemode boolean not null default false;
