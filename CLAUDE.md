# Account Vault

Team password vault: browser extension + own backend. See README.md for features and demo steps.

## Stack
- `backend/`: Node 24 runs TypeScript directly (type stripping, no build step), Fastify 5, Drizzle ORM, PostgreSQL 17, pnpm.
- `extension/`: WXT (Manifest V3), React 19, Ant Design 6, pnpm.
- Owner is learning DevOps from `docs/devops/`: **do not write their Dockerfile/compose/CI/deploy for them** unless asked. Guide, review and hint; code (app logic) is Claude's job.

## Commands
```bash
# backend (needs Postgres: docker start am-pg -> localhost:5434)
pnpm dev | pnpm typecheck | pnpm test | pnpm db:generate | pnpm db:migrate
node --env-file=.env --env-file=.env.test --test src/api.test.ts   # one test file
# extension
pnpm dev (opens Chrome with extension) | pnpm build | pnpm typecheck | pnpm zip
```
Verify narrow first: `pnpm typecheck` + `pnpm test` in backend, `pnpm typecheck && pnpm build` in extension.

## Backend conventions
- Relative imports use the `.ts` extension (Node type stripping). Only erasable TS syntax: no `enum`, no constructor parameter properties.
- Schema in `src/db/schema.ts` with `casing: 'snake_case'` (camelCase in TS, snake_case in DB). After changing it: `pnpm db:generate`, commit the new file in `drizzle/`. Never edit applied migrations.
- Every route is authenticated by the `onRequest` hook in `src/app.ts` unless it sets `config: { public: true }`.
- Account access is computed live by `accessible()` in `src/access.ts`: owner = 3; system admin = 3 on every account; direct share = its level; group share = MIN(share, member level); several paths = MAX. Always check with `requirePerm()` before touching an account. 404 = no access, 403 = level too low.
- Raw `db.execute(sql...)` returns snake_case columns: alias them to camelCase in SQL (`as "ownerId"`).
- Validation via Fastify JSON schema on each route; errors via `httpError(status, message)`. `setErrorHandler` in `src/app.ts` masks 5xx messages and turns pg FK violations into 400, so routes need not pre-check that referenced ids exist.
- `/auth/login` has an in-memory per-IP failure limit (`src/routes/users.ts`). `TRUST_PROXY=1` only behind a reverse proxy.
- Passwords: `encrypt`/`decrypt` in `src/crypto.ts` (AES-256-GCM, `v1:` prefix). Never return `passwordEnc`; list endpoints never return passwords.
- `pnpm test` uses DB `vault_test` (`.env.test` overrides `.env`), so demo data in `vault` is untouched.

## Extension conventions
- Only `lib/api.ts` touches extension storage (server URL in `local:`, token in `session:`). Keep `chrome.*`/`browser.*` out of `entrypoints/options/*` pages so they can become a standalone web app later; extension-only actions (quick login) go through `lib/messages.ts` helpers so a web build can stub that one file.
- Tables: no pixel `width` on columns. Let antd lay them out: `ellipsis`, `responsive`, `align`; wrap long text in `Typography` with `ellipsis`.
- Content script cannot call the API directly (page CORS): it messages `entrypoints/background.ts` (types in `lib/messages.ts`).
- Content script UI lives in a closed shadow root with plain DOM, not antd (page CSS conflicts, bundle size).
- Theme preference (`light|dark|system`) is `local:theme` via `lib/api.ts`; pages get the effective scheme from `ThemeContext` in `components/Root.tsx`, the content script sets `data-theme` on its shadow host. Brand tokens live in `lib/theme.ts` (antd theme in `components/Root.tsx`, content script CSS interpolates the same values; never import antd there). Logo mark and initial avatars in `components/Brand.tsx`. Design rationale: `design-system/account-vault/MASTER.md`. No favicons from third parties (origin leak); use `Initial`.
- Content script calls the API lazily (only when a login field exists or is focused); keep it that way so server logs are not a browsing history.
- `components/Root.tsx` turns unhandled promise rejections into an antd toast; async handlers need try/catch only when they must react to the failure.
- Autofill matches **exact origin** only and runs in the top frame only. Do not loosen either without discussing phishing risk.

## Safety
- Ask before: changing the encryption format or `VAULT_KEY` handling, dropping/renaming columns, deleting data, touching any non-`am-pg` Docker container (port 5432 belongs to another project).
- Never commit `.env`. `VAULT_KEY` loss = all stored passwords unrecoverable.
