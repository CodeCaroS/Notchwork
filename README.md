# notchwork

A digital bullet journal: a "Heute" page with rapid logging, habits with levels and a year-in-dots grid, monthly and future log, migration of open tasks, collections, and export as Markdown or JSON. Accounts are hosted in the EU; no AI features, no third-party font CDNs.

## Sign-in

notchwork signs people in with Google or Apple only. Authentication runs on our own server ([Better Auth](https://www.better-auth.com)): sessions and linked accounts are stored in the app's Postgres database, the browser only gets an httpOnly session cookie, and all OAuth secrets stay in server environment variables. Sign-in buttons appear only for providers whose credentials are configured.

## Run locally

Prerequisites: Node.js 22+ and a Postgres database.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the database settings and at least one sign-in provider
3. Create the tables: `npx drizzle-kit push --config src/db/drizzle.config.ts`
4. Start the app: `npm run dev` (serves on http://localhost:3000)

For Google sign-in on localhost, add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI of the OAuth client. Apple does not accept localhost; test Apple on a deployed https URL.

Planned work is tracked in the GitHub issues.
