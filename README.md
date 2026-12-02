<div align="center">
<img width="1200" height="475" alt="GHBanner" src="https://ai.google.dev/static/site-assets/images/share-ais-513315318.png" />
</div>

# Run and deploy your AI Studio app

This contains everything you need to run your app locally.

View your app in AI Studio: https://ai.studio/apps/e62e5d0f-60cf-41af-8433-c9a8f0df1d19

## Run Locally

**Prerequisites:**  Node.js


1. Install dependencies:
   `npm install`
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` from your Supabase project's API settings. The secret key is used only by the server; never use it in a `VITE_` variable.
3. In the Supabase SQL Editor, run [the initial schema migration](./supabase/migrations/20261203000000_initial_schema.sql). It creates the profile, workspace snapshot, business, product, FAQ, contact, conversation, message, request, opt-out, and webhook-log tables with row-level security and sample workspace data.
4. In Supabase Authentication settings, enable the Email provider and choose whether new accounts require email confirmation.
5. Run the app:
   `npm run dev`

Email/password sign-in, account creation, and password reset are supported. The server validates Supabase access tokens for its `/api` routes; Meta webhook endpoints and the health check remain public for callbacks. Configure the WhatsApp verification token and app secret before production. The first server start seeds the Supabase `workspace_state` snapshot from the existing local `data/store.json`; subsequent API changes are persisted to Supabase, with the local file retained as a cache.
