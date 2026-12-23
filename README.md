# BOOSTLAB

Fortnite & CS2 gaming services marketplace. Static storefront + Vercel Node API.

## Current release
- Responsive catalog, 10-language selector, introductory prices calculated as 80% of base price, persistent local cart.
- Account, order history and admin interface are wired to Supabase; the site remains a preview until configured.
- Stripe Checkout is **test-only**. Live Stripe keys and live webhook events are rejected by design. No payment is attempted until the environment is configured and enabled.

## Setup
1. Create a Supabase project. Run `database/schema.sql` in its SQL editor. Keep email verification enabled, and set Auth site URL/allowed redirect to https://boostlab.vercel.app.
2. Add `SUPABASE_URL`, `SUPABASE_PUBLIC_KEY` (publishable or anon key) and `SUPABASE_SERVICE_ROLE_KEY` (legacy service role key) to Vercel environment variables. Never commit secrets, or paste them in chat.
3. Create and confirm the owner's Supabase user. Copy their authenticated user UUID to `ADMIN_USER_ID`; the server checks the UUID, never a client-supplied role.
4. Configure Stripe in **test mode**. Add the test secret key as `STRIPE_SECRET_KEY`, and the signing secret as `STRIPE_WEBHOOK_SECRET`. Set `SITE_URL` to the canonical deployment URL. Register `https://boostlab.vercel.app/api/shop?action=webhook` with checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired events. When ready, set `ENABLE_TEST_CHECKOUT=true` and redeploy.
5. Test signup/verification, login, cart quantities, checkout success/cancel, webhook retries, unauthorized access, customer order isolation and admin status transitions. Confirm the price, service package scope, privacy, terms, refunds, tax and game publisher requirements before enabling live sales.

Never publish service-role or Stripe secrets. The frontend calls the server API for checkout and order access. The server verifies user identity, computes prices from the catalog, and only marks payments paid after a verified Stripe webhook.
