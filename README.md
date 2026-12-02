# Zhelf

Zhelf is a community marketplace for buying, selling, and swapping books and clothing. It uses Next.js for the web app and API, Supabase Auth and Storage, and PostgreSQL for marketplace data.

## Prerequisites

- Node.js `22.22.2` or newer
- npm
- Docker Desktop and Docker Compose for local PostgreSQL

## Local Development

1. Copy `.env.example` to `.env` and configure the Supabase URL and anon key. Set `DATABASE_URL` to the local PostgreSQL connection used by `docker-compose.yml`.
2. Start the database and apply migrations:

   ```sh
   npm run emulators:start
   npm run db:migrate
   ```

3. Start the web app:

   ```sh
   npm run dev
   ```

   The app runs at `http://localhost:3000`.

Useful commands:

- `npm run build` builds the shared package and web app.
- `npm run test` runs the web test suite. The database integration test clears its configured database tables; use a disposable test database.
- `npm run emulators:stop` stops the local PostgreSQL container without deleting its data.
- `npm run emulators:clean -- --yes` deletes emulator volumes and all local database data. Only run it when that deletion is intended.

Ensure both the migration command and app runtime use the intended `DATABASE_URL`. The root `.env` is read by the migration script; Next.js also loads environment files from `apps/web`.

## Supabase Setup

The app uses Supabase Auth for credentials and sessions. `users` stores marketplace profile data keyed by the Auth user ID. PostgreSQL stores listings, saved listings, conversations, messages, offers, swaps, transactions, reviews, and listing reports.

Apply the migrations in `supabase/migrations` to the target database. The Supabase domain-alignment migration also creates the `listing-images` Storage bucket and authenticated owner-folder policies when Supabase Storage is available. Local PostgreSQL does not provide Supabase Auth or Storage; those services remain hosted.

Add the callback URLs to Supabase Auth URL Configuration:

- Local: `http://localhost:3000/auth/callback`
- Production: `https://zhelf.vercel.app/auth/callback`

Set the Supabase Site URL to the app origin for each environment. Listing images accept JPEG, PNG, WebP, or GIF files up to 5 MB each.

Never commit service-role keys. The app's normal web flows use the public anon key and authenticated user session; keep any required administrative key only in a secure server-side environment variable.

## Database Relationships

`users` contains marketplace profiles, identified by Supabase Auth user IDs. A user can own listings, save listings through `saved_listings`, hold one role in `user_roles`, have notification preferences and notifications, and block other users through `user_blocks`. Listings have a seller and may have delivery options and listing reports. `listing_views` records an authenticated user's listing history; `swap_preferences` links a user to preferred categories.

An offer belongs to a listing and a buyer. An accepted offer can have one transaction, which identifies the buyer, seller, and listing. A transaction can have one payment, one swap, and multiple reviews and disputes. Reviews are unique per transaction and reviewer. Conversations currently contain two user references; messages reference a conversation, sender, and recipient. Payment provider events and administrative actions are kept in `payment_events` and `audit_logs`.

Foreign keys, check constraints, indexes, and row-level policies are defined in the migrations. Offer acceptance, message creation, transaction completion, and payment-event handling use database transactions in the server. API-facing PostgreSQL roles are subject to RLS; the server's database connection may use a privileged role and must enforce authorization itself. Payment event payloads and the migration ledger are not exposed to API roles. Never use a privileged database connection directly from the browser.

The existing application schema is not yet fully normalized: listing images and delivery methods remain embedded on listings, listing categories are stored as text, and conversation participants are columns rather than rows. Swap offers are represented in `offers`, and `swaps` records accepted swaps; `listing_reports` stores reports. Existing identifiers and foreign keys use text, while new view and preference records use UUIDs. Converting these existing structures requires a coordinated data and application migration; do not assume the names `profiles`, `listing_images`, `listing_favourites`, `swap_proposals`, `conversation_participants`, or `reports` are physical tables.

The migration runner reads the first configured `DATABASE_URL`, starting with the root `.env`. To target a different database, set `DATABASE_URL` in the process environment before running `npm run db:migrate`; verify the destination first. The runner records applied files in `schema_migrations` and applies each file in its own transaction. Do not run the database integration test against a shared or production database because it clears data.

## Vercel Deployment

The Vercel project is `zhelf` in team Verta and is connected to `https://github.com/Verta-Compliance/Zhelf`. Its project root is `apps/web`, framework is Next.js, and Node.js is set to 22.x. The configured install and build commands run from the monorepo root:

- Install: `npm --prefix ../.. install`
- Build: `npm --prefix ../.. run build`

Configure these variables in Vercel Project Settings for Production:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `DATABASE_URL` using the Supabase PostgreSQL connection string (including the SSL settings supplied by Supabase)
- `SUPABASE_SERVICE_ROLE_KEY` as a server-only secret for account deletion
- `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` for Stripe checkout and signed webhook events

Configure the production branch under **Project Settings → Git → Production Branch**. Pushes to other branches create Preview deployments; the production branch updates `https://zhelf.vercel.app`. Use a separate database for Preview deployments if they should not modify production data.

## Moderation

The administration dashboard is at `/admin`, and the listing report queue is at `/moderation/reports`. Access requires an active `moderator` or `admin` entry in the server-controlled `user_roles` table. An authorized database administrator must grant roles; client metadata does not grant access. Apply the user-report and restricted-account migrations to the intended database before using those features. Account deletion requires the server-only Supabase service role key; never expose it with a `NEXT_PUBLIC_` prefix.
