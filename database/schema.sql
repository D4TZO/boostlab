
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
alter table public.orders enable row level security;
revoke all on table public.orders from anon, authenticated;
grant select,insert,update on table public.orders to service_role;
create index if not exists orders_user_created on public.orders(user_id,created_at desc);
