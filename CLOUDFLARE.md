# BOOSTLAB on Cloudflare Workers

Connect this repository to a Worker named `boostlab`. Use `node cloudflare-build.mjs` as build command and `npx wrangler@4.177.0 deploy` as deploy command. The source and database schema are shared with Vercel; no database reset is needed. The build publishes only `public/` static assets and routes `/api/shop` through the Worker.

## Configure after the first deployment

In the Worker's Settings > Variables and Secrets add the existing server configuration (`SUPABASE_URL`, `SUPABASE_PUBLIC_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `ADMIN_USER_ID`, optional `DISCORD_ORDER_WEBHOOK_URL`, `SUPPORT_DISCORD_URL`, `SUPPORT_TELEGRAM_URL`). Keep service-role and Discord webhook values secret. Set `SITE_URL` to the new HTTPS Worker origin (no path). Add that origin to Supabase Auth permitted redirect URLs; do not remove the old one until migration is verified. Existing customers and orders use the same database. Never commit or share keys in chat.

Set `ENABLE_TEST_CHECKOUT=false` and `ENABLE_LIVE_CHECKOUT=false` initially. Use the existing test Stripe account's restricted API key for `STRIPE_SECRET_KEY` and create a **new** Stripe test event destination for `NEW_ORIGIN/api/shop?action=webhook`; store its separate signing secret as `STRIPE_WEBHOOK_SECRET`. Subscribe to checkout.session.completed, checkout.session.async_payment_succeeded, checkout.session.async_payment_failed, checkout.session.expired, refund.created, refund.updated, refund.failed. Verify test checkout and signed delivery, refund and access control before launch. To switch old pending sessions, keep the old destination until they settle; never reuse signing secrets across destinations.

The live integration is intentionally disabled. Only after business eligibility, tax, platform conditions and test-mode operations are verified, configure the separate restricted `STRIPE_LIVE_SECRET_KEY` and new live destination `NEW_ORIGIN/api/shop?action=webhook-live` with its own `STRIPE_LIVE_WEBHOOK_SECRET`. Do not enable live checkout on both hosts. Do not copy real keys until needed. Disable the old storefront's checkout before switching customers; retain old webhook routes as needed for outstanding transactions. Monitor Workers free-tier CPU and request limits.

After connecting the repository, use the `cloudflare-migration` production branch on Cloudflare. Keep preview builds disabled while migration checks are underway. The first production build can be triggered by a commit to this branch.
