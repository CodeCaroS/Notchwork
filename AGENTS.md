# Instructions for coding agents

Notchwork is a bullet journal on the web: Express and Postgres (`server.ts`), React and Vite (`src/`), Google sign-in, German and English. Code and comments are in English.

- The interface is built with [joinery](https://codecaros.github.io/joinery/), theme `pencil`. Use its components and `var(--jn-…)` tokens. Its default words are English, so pass the translated ones from `src/i18n/translations.ts` (`closeLabel`, `undoHint`, `confirmLabel`).
- joinery is not on npm yet. To update it, run `npm run build` and `npm pack -w packages/core -w packages/react` in the joinery repository, replace the two files in `vendor/joinery/` and install them. Read its CHANGELOG for "Breaking".
- Every journal route has `requireAuth`, and every query filters by the signed-in user.
- After editing `src/db/schema.ts`, create a migration and commit it (see README).
- A day is the person's local day. Use the helpers for dates, not `toISOString()` of now.
- Before a pull request: `npm run lint`, `npm test` and `npm run build` (without `TEST_SQL_DB_NAME` and a Postgres, `npm test` skips every API test, see README), then let the `critic` subagent (`.claude/agents/critic.md`) review the diff. Every change starts as an issue; the PR says `Closes #n`.
