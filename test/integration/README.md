# Integration Tests (Scaffold)

This directory is reserved for integration tests that exercise multiple modules together with real infrastructure boundaries (for example, Prisma + database behavior).

## Naming convention

- Pattern: `*.integration-spec.ts`
- Suggested structure: `test/integration/<domain>/<feature>.integration-spec.ts`

## Suggested tooling (ranked)

1. Jest + Supertest + Dockerized Postgres
2. Jest + Testcontainers

## Run command (placeholder)

- `npm run test:integration`

## Status

This directory is scaffolded for future use and is not active in the current test pipeline.
