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
2. Copy `.env.example` to `.env` and set `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` from your Supabase project's API settings. For a deployed app, set `VITE_APP_URL` to its public URL; local development can leave it unset to use the current origin. The secret key is used only by the server; never use it in a `VITE_` variable.
3. In the Supabase SQL Editor, run [the initial schema migration](./supabase/migrations/20261203000000_initial_schema.sql), [the account-workspace onboarding migration](./supabase/migrations/20261204000000_user_workspaces_onboarding.sql), and [the workspace server-permissions migration](./supabase/migrations/20261205000000_grant_workspace_service_role.sql), in order. The initial migration's legacy demo snapshot remains isolated; it is not copied into new accounts.
4. In Supabase Authentication settings, enable the Email provider and choose whether new accounts require email confirmation. In **URL Configuration**, set the **Site URL** to the deployed app URL and add that URL to **Redirect URLs** (including any local development URL you use). Keep the confirmation email template's link pointed at `{{ .ConfirmationURL }}` so Supabase honors the requested redirect.
5. Run the app:
   `npm run dev`

To intentionally reset the entire Supabase app project, first back up the project, then run [the one-time reset script](./supabase/manual/reset_all_app_data.sql) in the SQL Editor. It deletes all app records, business logo uploads, and Supabase Auth accounts; everyone will need to register again. It is not part of normal setup.

Email/password sign-in, account creation, email confirmation, and password reset are supported. After sign-in, the API creates one workspace for the authenticated account and initializes it with empty business data. Users must complete the required profile form before the dashboard is available. Authenticated API requests are scoped to that user's workspace; client-supplied workspace IDs are not used for authorization. Meta webhook callbacks remain public but require a configured verification token, a valid app-secret signature, and a phone-number ID mapped to a completed business profile.

The logo upload bucket is created by the onboarding migration. It accepts PNG, JPEG, or WebP images up to 3 MB, with storage policies limiting uploads to the authenticated user's folder. Apply the migration before deploying the onboarding UI.

For Meta integration, set `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, and `WHATSAPP_ACCESS_TOKEN` as server-only environment variables. WhatsApp Business Account ID and phone-number ID are optional during onboarding and can be added later; no credential is generated or exposed by the API. Webhook routing and outbound delivery require a configured workspace phone-number ID, and outbound delivery also requires the server access token.

## Deploy to Vercel

Vercel serves the Vite build from `dist` and deploys `api/[...path].ts` as the backend function for `/api/*`. Configure `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`, and `SUPABASE_SECRET_KEY` in the Vercel project's environment variables. Set `VITE_APP_URL` to the production URL as well, then redeploy after changing environment variables.

## Workspace dashboard and operator tools

The workspace includes a dashboard with date-range activity metrics, a customer directory derived from conversation history, and inbox tools for customer search, unread counts, priority, operator assignment, private notes, and Gemini-generated conversation summaries. Customer notes/tags and thread metadata are stored in the existing `workspace_state` JSON snapshot, so no additional database migration is required for these fields. Older snapshots are normalized when loaded.

The dashboard, customer directory, and inbox refresh from the authenticated state API every 15 seconds while open. This is polling, not a persistent WebSocket subscription. Gemini summaries require `GEMINI_API_KEY`; unsupported or unmatched assistant questions are routed to human follow-up rather than generated from unmatched content.

Additional authenticated endpoints:

- `PATCH /api/customers/:phone` saves customer notes and tags.
- `PATCH /api/threads/:id/metadata` saves priority and operator assignment.
- `POST /api/threads/:id/notes` saves an internal note.
- `POST /api/threads/:id/read` clears unread state.
- `POST /api/threads/:id/summary` generates and stores a Gemini summary.
