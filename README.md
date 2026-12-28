# notchwork

A digital bullet journal: a "Heute" page with rapid logging, habits with levels and a year-in-dots grid, monthly and future log, migration of open tasks, collections, and export as Markdown or JSON. It runs on your own computer; no AI features, no third-party font CDNs.

## Sign-in

notchwork signs people in with Google only (Sign in with Apple was dropped: it needs a paid Apple Developer account). Authentication runs on our own server ([Better Auth](https://www.better-auth.com)): sessions and linked accounts are stored in the app's Postgres database, the browser only gets an httpOnly session cookie, and all OAuth secrets stay in server environment variables.

## Run with Docker

1. Copy `.env.example` to `.env`. Set at least `SQL_PASSWORD`, `BETTER_AUTH_SECRET` and one sign-in provider
2. Start: `docker compose up -d --build`
3. Open http://localhost:3000
4. Install it as an app: Account, then "Install app", or the install icon in the address bar of Chrome or Edge. It then has its own window. Docker has to run for new entries to be saved; without it the app shows what it loaded last and sends new lines later

The stack has two containers: the app and Postgres 17 (data in the `db-data` volume). Database migrations run automatically when the app starts. Change the host port with `APP_PORT` in `.env`.

## Run without Docker

Prerequisites: Node.js 22+ and a Postgres database.

1. Install dependencies: `npm install`
2. Copy `.env.example` to `.env` and fill in the database settings and at least one sign-in provider
3. Tables are created automatically on start (migrations in `drizzle/`)
4. Start the app: `npm run dev` (serves on http://localhost:3000)

For Google sign-in on localhost, add `http://localhost:3000/api/auth/callback/google` as an authorized redirect URI of the OAuth client.

Planned work is tracked in the GitHub issues.

## Tests

`npm test` runs the unit tests. The API tests start the real server against a Postgres database that gets wiped, so they only run when `TEST_SQL_DB_NAME` (must contain "test") and the other `TEST_SQL_*` variables are set. CI runs both on every pull request.

## Database changes

After editing `src/db/schema.ts`, create a migration with `npx drizzle-kit generate --config src/db/drizzle.config.ts` and commit the new files in `drizzle/`.

## Design system

The UI uses [joinery](https://github.com/CodeCaroS/joinery) with its `pencil` theme. App colors and fonts in `src/index.css` map to joinery tokens, so light and dark mode follow joinery. Login, status messages and the hold-to-delete account button are joinery components.

joinery is not on npm yet, so its packed packages live in `vendor/joinery/`. To update: build and pack joinery as its START.md describes, replace the `.tgz` files, and run `npm install ./vendor/joinery/*.tgz`.
