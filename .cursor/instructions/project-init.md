# Project Initialisation — Cursor Cloud

## Overview

Pronto Pilates member-facing backend — a NestJS API that studio members use to book classes, manage subscriptions, unlock doors, and receive notifications. Studio administration is handled by separate Admin repos. Uses PostgreSQL (Prisma ORM), Redis (BullMQ queues), and integrates with Chargebee, Kisi, Verkada, SocketLabs, Segment, GrowthBook, and Sentry.

## Required infrastructure

| Service    | How to start                                            |
|------------|---------------------------------------------------------|
| PostgreSQL | `sudo pg_ctlcluster 16 main start`                     |
| Docker     | `sudo dockerd &>/tmp/dockerd.log &` (wait ~3s for it to be ready; the Cursor Cloud VM has no systemd so `systemctl` will not work) |
| Redis      | `sudo docker compose up -d` (from repo root; requires Docker daemon above) |

- **PostgreSQL** — create a local database and user, then set `DATABASE_URL`:
  ```
  sudo -u postgres psql -c "CREATE USER pronto_user WITH LOGIN PASSWORD '<your-password>';"
  sudo -u postgres psql -c "CREATE DATABASE pronto_dev OWNER pronto_user;"
  sudo -u postgres psql -c "GRANT CONNECT, CREATE ON DATABASE pronto_dev TO pronto_user;"
  export DATABASE_URL="postgresql://pronto_user:<your-password>@localhost:5432/pronto_dev"
  ```
  Database ownership (`OWNER pronto_user`) gives `pronto_user` full DDL rights within `pronto_dev`, which is sufficient for Prisma migrations.
- Redis runs on `localhost:6379` (via Docker Compose).
- All other credentials (`GROWTHBOOK_API_HOST`, `GROWTHBOOK_CLIENT_KEY`, Chargebee keys, JWT secrets, etc.) are injected as environment variables by Cursor. The app will throw on startup if GrowthBook vars are missing — verify they are present with `echo $GROWTHBOOK_API_HOST`.

## Common commands

See `package.json` scripts. Key ones:

- **Dev server:** `npm run start:dev` (watch mode)
- **Build:** `npm run build`
- **Lint:** `npx eslint "{src,apps,libs,test}/**/*.ts"` (note: `npm run lint` uses `--fix`)
- **Unit tests:** `npm test`
- **E2E tests:** `npm run test:e2e`
- **Prisma generate:** `npx prisma generate` (run after schema changes)
- **Migrations:** `npm run migrate:dev` (dev) / `npm run migrate:deploy` (apply only)
- **Seed:** `npm run seed:dev` (requires Chargebee network access)

## Starting the dev server

1. Start PostgreSQL, Docker, and Redis (see infrastructure table above).
2. Ensure `DATABASE_URL` is set (add to `~/.bashrc` for persistence).
3. Run `npm run migrate:deploy` if there are pending migrations.
4. Run `npm run start:dev`.

## Gotchas

- The seed script (`npm run seed:dev`) calls Chargebee APIs. If Chargebee is unreachable (e.g. network restrictions), you can still seed non-Chargebee data (states, towns, studios, surveys, admin, class types, schedules) by running the individual seed functions from `prisma/seeds/`. The app starts and serves API requests without full seed data.
- The `POST /auth/login` endpoint always fetches the user's subscription (which has a foreign key to `ChargebeeInfo`). Without Chargebee data synced, login returns 500 after successful authentication. Auth verification still works — use `POST /auth/check-email` or generate a JWT and test with `GET /auth/logout` to validate auth independently.
- Most unit tests (34/36 suites) fail due to pre-existing incomplete mock configurations in test modules — this is the repo's current state, not an environment issue.
- The `test/app.e2e-spec.ts` file is excluded from `tsconfig.json`'s `include`, so ESLint reports a parsing error for it. This is pre-existing.
- `DATABASE_URL` is not among the Cursor-injected secrets — it must be set to the local PostgreSQL instance (see "Required infrastructure" above).
- External SaaS integrations can be toggled: `SEND_EMAILS=false`, `USE_SEGMENT=false/true`, `KISI_DISABLE=true`.
- After any Prisma schema change, run `npx prisma generate` before starting the server — the Prisma client in `node_modules` must be regenerated.
- If `docker compose up` fails with a connection error, the Docker daemon is not running — see the Docker row in the infrastructure table above.
