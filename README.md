# PennyWise

PennyWise is a responsive personal finance app built with HTML, CSS, and vanilla JavaScript. Supabase provides email/password authentication, a PostgreSQL database, row-level security, and live cross-device updates. GitHub Pages serves the static frontend.

## Features

- Register, sign in, and sign out with email and password.
- Reset or set a password for an existing account through a secure email link.
- Create, edit, delete, filter, search, and export income and expense transactions.
- View totals, category insights, and monthly budgets.
- Sync transactions and budgets across signed-in devices in real time.
- Export and restore account backups.
- Install the PWA and receive budget alerts at 80% and 100% of a monthly limit.
- Use light or dark mode and undo accidental deletions.

Account data requires an internet connection. The service worker caches the app shell, but does not cache financial data or queue offline edits.

## Configure Supabase

1. Create a Supabase project.
2. In the Supabase SQL Editor, run the complete [`supabase/schema.sql`](./supabase/schema.sql) file. This is the canonical database rebuild script: it creates or updates the tables, indexes, Realtime publication entries, row-level security policies, and account-data import/restore functions. Running the schema does not clear existing account rows; the restore function does replace the signed-in user's transactions and budgets when explicitly called by the app.
3. In **Authentication → Providers → Email**, enable email/password signups. To allow registration without an email-confirmation step, turn off **Confirm email**. This means PennyWise cannot verify that a new account owns the supplied email address. Password reset still requires access to the account's inbox.
4. In **Authentication → URL Configuration**, set the Site URL and allowed redirect URLs for your local address and eventual GitHub Pages URL (including the repository path, such as `https://USERNAME.github.io/REPOSITORY/`).
5. In **Project Settings → API**, copy the project URL and publishable/anon key. You can paste them into PennyWise's backend setup screen, or edit [`supabase-config.js`](./supabase-config.js) for local development. The setup screen saves these public values in this browser only. Never put a service-role key or VAPID private key in the browser config.

For production, configure a trusted SMTP sender for password-reset emails and review Supabase Auth's rate limits and abuse protections before inviting users.

PennyWise validates email and password input. Supabase Auth handles passwords and sessions; PennyWise never stores passwords in localStorage. Database row-level security scopes transactions, budgets, and push subscriptions to the signed-in user.

Existing localStorage transactions and budgets are offered for import after sign-in. The import merges transactions without overwriting existing account transactions; existing cloud budgets take priority. The browser copy is removed only after the server confirms the import.

## Configure push notifications

Push needs an HTTPS site, a supported browser, user permission, and a deployed Edge Function.

1. Generate a VAPID key pair using a trusted local environment, for example `npx web-push generate-vapid-keys`. Keep the private key secret.
2. Install and authenticate the Supabase CLI, then link this folder to your project:

   ```text
   supabase login
   supabase link --project-ref YOUR_PROJECT_REF
   ```

3. Set the Edge Function secrets and deploy it. `PENNYWISE_ALLOWED_ORIGINS` is a comma-separated list of exact origins (scheme and host, no path):

   ```text
   supabase secrets set VAPID_PUBLIC_KEY=YOUR_PUBLIC_KEY VAPID_PRIVATE_KEY=YOUR_PRIVATE_KEY VAPID_SUBJECT=mailto:YOU@example.com PENNYWISE_ALLOWED_ORIGINS=http://localhost:8765,http://127.0.0.1:8765,https://USERNAME.github.io
   supabase functions deploy send-push
   ```

   Supabase supplies the function's project URL and service-role environment variables. Do not copy the service-role key into the website.
4. Put the **public** VAPID key in `supabase-config.js` (and in the GitHub Actions variable below). The private key belongs only in Supabase Function secrets.

Enabling notifications sends a test push. After that, PennyWise checks the signed-in user's budget when expenses or budgets change and sends at most one 80% warning and one 100% warning per budget month. Browsers without Web Push support can still use the tracker.

## Publish on GitHub Pages

The included [Pages workflow](./.github/workflows/pages.yml) creates the public browser config from GitHub Actions variables and deploys only the frontend files. It requires the Supabase URL and public anon/publishable key. The public VAPID key is optional for hosting; without it, push notifications remain unavailable.

1. Create a GitHub repository and push this project to its `main` branch.
2. In **Repository Settings → Secrets and variables → Actions → Variables**, add:
   - `PENNYWISE_SUPABASE_URL`
   - `PENNYWISE_SUPABASE_ANON_KEY`
   - `PENNYWISE_VAPID_PUBLIC_KEY` (only needed for push notifications)
3. In **Repository Settings → Pages**, select **GitHub Actions** as the build and deployment source.
4. Push to `main` or run the **Deploy PennyWise to GitHub Pages** workflow.
5. Add the published URL to Supabase's allowed redirect URLs. Add its origin (for example `https://USERNAME.github.io`) to `PENNYWISE_ALLOWED_ORIGINS`, then update the Supabase secret and redeploy the Edge Function if needed.

The Supabase URL, anon/publishable key, and VAPID public key are designed to be public. Never add a Supabase service-role key, VAPID private key, or other server secret to GitHub Actions variables, the browser config, or frontend files.

The public Supabase URL and publishable key are configured in `supabase-config.js`. This workspace is not connected to a GitHub repository, so the Pages workflow cannot be run from here. Confirm that `supabase/schema.sql` has been run in the project and disable **Confirm email** in Supabase if you want signups without email confirmation.

## Run locally

Set the project URL and anon/publishable key in `supabase-config.js`, then serve the folder over localhost with a static-server tool such as the VS Code Live Server extension. The VAPID public key is needed only for push notifications.

Open `http://localhost:8765`. Do not use `file://`; service workers, authentication callbacks, and push require localhost or HTTPS.

## Code structure

- [`index.html`](./index.html): app, account, email/password login, and password-reset interfaces.
- [`styles.css`](./styles.css): responsive layout, account screens, and themes.
- [`app.js`](./app.js): Supabase Auth, transaction and budget operations, realtime sync, backup tools, and push subscription setup.
- [`supabase/schema.sql`](./supabase/schema.sql): database schema, RLS policies, and atomic backup/import functions.
- [`supabase/config.toml`](./supabase/config.toml): Supabase CLI project and Edge Function settings.
- [`supabase/functions/send-push/index.ts`](./supabase/functions/send-push/index.ts): authenticated Web Push delivery and budget threshold alerts.
- [`sw.js`](./sw.js): offline app shell and push notification display/click handling.
- [`supabase-config.js`](./supabase-config.js): public Supabase project configuration and optional push key.
- [`.github/workflows/pages.yml`](./.github/workflows/pages.yml): static GitHub Pages deployment.
