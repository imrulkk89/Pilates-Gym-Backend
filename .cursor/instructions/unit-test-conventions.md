# Unit Test Conventions

This guide defines the patterns and conventions for writing unit tests in this repo. The booking module (`src/booking/`) is the reference implementation — consult its spec files for concrete examples.

## File placement

- Unit tests (`*.spec.ts`) are co-located with the source file they test (e.g. `src/booking/booking.service.spec.ts`).
- Shared test utilities live under `test/`:
  - `test/factories/` — entity factory functions
  - `test/utils/` — mock providers, type helpers

## Test data: factory functions

Every entity type has a factory in `test/factories/`. Factories return fully populated objects matching the Prisma type, with sensible defaults. Tests override only the fields relevant to the assertion:

```typescript
import { buildBooking } from 'test/factories';

const waitlistBooking = buildBooking({ is_waitlist: true, waitlist_position: 3 });
```

Always import factories from the `test/factories` barrel (`test/factories/index.ts`) rather than importing individual factory files directly.

### Writing a new factory

1. Create `test/factories/<entity>.factory.ts`.
2. Export a `build<Entity>` function that accepts `DeepPartial<PrismaType>` overrides and returns the full Prisma type.
3. Every column in the Prisma model must have a default value — nullable columns default to `null`.
4. Use deterministic IDs (e.g. `'booking-1'`, `'user-1'`) so tests read clearly.
5. Date defaults must be deterministic: do **not** use `new Date()` as a default in factories. Use fixed timestamps (or a named frozen test clock helper) for all date fields.
6. Use `freezeTime()` from `test/utils/freeze-time.ts` at the top-level `describe` so unit tests run against a deterministic clock. By default it freezes `Date.now()` to `2030-01-01T00:00:00.000Z`, so fixed 2030+ timestamps stay consistently "upcoming" across runs. Pass a custom ISO date to `freezeTime('<iso>')` when a suite needs a different anchor. Because it replaces global timer functions, tests that exercise real timer behavior (`setTimeout`, `setInterval`) must either advance fake timers with `jest.advanceTimersByTime(ms)` or call `jest.useRealTimers()` at the start of that specific test.
7. For compound types with nested relations (e.g. `BookingWithClassAndStudio`), create a separate `buildFull<Entity>` function that composes the base factory with relation factories, and deep-merges overrides for nested objects.
8. `buildFull<Entity>` composition must propagate date/id overrides from the base factory into nested relation defaults so the whole payload remains deterministic and coherent.

The `DeepPartial<T>` type from `test/utils/deep-partial.ts` handles Prisma-specific leaf types (`Date`, `Prisma.Decimal`, `Prisma.JsonValue`) and should be used instead of TypeScript's built-in `Partial`.

## Mocking dependencies

### Reusable mock providers (`test/utils/mock-providers.ts`)

Common service and repository mocks are centralised as functions that return a NestJS `Provider`. Each accepts an optional overrides object:

```typescript
import { mockPrismaService, mockSocketlabsService } from 'test/utils/mock-providers';

providers: [
  MyService,
  mockPrismaService(),
  mockSocketlabsService({ sendBookingSuccessEmail: jest.fn().mockResolvedValue('ok') }),
],
```

When adding a dependency that isn't yet in `mock-providers.ts`, add a new exported function following the existing `providerWithValue` pattern. List only the methods the module actually calls — don't mock the entire class surface.

### PrismaService

Always use `mockDeep<PrismaClient>()` from `jest-mock-extended` (via the `mockPrismaService()` helper). This gives every Prisma model method a typed `jest.Mock` automatically.

### When to use the NestJS testing module vs direct instantiation

| Approach | When to use |
|---|---|
| `Test.createTestingModule({ providers: [...] }).compile()` | The class relies on NestJS DI features (injected tokens, repository interfaces, decorators). This is the **default** for services. |
| `new MyClass(mockDep as any)` | The class has a simple constructor with no DI decorators or token-based injection (e.g. thin controllers, simple guards/pipes). Faster and reduces boilerplate. |

Reference examples:
- Testing module: `booking-helper.service.spec.ts`, `booking.service.spec.ts`, `book.guard.spec.ts`
- Direct instantiation: `booking.controller.spec.ts`, `waitlist.service.spec.ts`, `past-class.guard.spec.ts`

## Test structure

### `describe` / `it` organisation

- Top-level `describe` is the class name.
- Nested `describe` blocks group by public method.
- `it` descriptions are behaviour-oriented and start with a verb: `'returns true when...'`, `'throws when...'`, `'delegates to service with...'`. Do not use `'should ...'` phrasing.

### Arrangement pattern

Tests follow Arrange-Act-Assert. For async tests, prefer `await expect(...).resolves` / `.rejects` over `try/catch`:

```typescript
it('returns true for active subscriptions', async () => {
  // Arrange
  subscriptionRepository.getSubscriptionByUserId.mockResolvedValue(
    buildSubscription({ status: SubscriptionStatus.ACTIVE }),
  );

  // Act + Assert
  await expect(
    service.isClassAfterSubscriptionEndDate('user-1', new Date('2030-01-15T10:00:00.000Z')),
  ).resolves.toBe(false);
});
```

### What to test per layer

| Layer | Test focus | Style |
|---|---|---|
| **Service** | Business logic, branching, error conditions, side-effect calls (emails, analytics, scheduler). | Full mock setup via testing module. Cover happy path + each thrown error / guard clause. |
| **Controller** | Delegation only — verify the controller extracts the right params and calls the correct service method. | Direct instantiation, no testing module needed. |
| **Guard** | `canActivate` returns `true` or throws the correct exception for boundary conditions. | Build a mock `ExecutionContext` with a helper function. |
| **Pipe** | `transform` returns the correct output or throws `BadRequestException` for invalid input. | Direct instantiation, no testing module needed. |

### Retrieving mocked dependencies

After compiling the testing module, retrieve dependencies with `module.get()` using the DI token, not the implementation class:

```typescript
// Repository interfaces — use the injection token
creditRepository = module.get(CREDIT_HISTORY_REPOSITORY);
subscriptionRepository = module.get(SUBSCRIPTION_REPOSITORY_INTERFACE);

// Concrete services — use the class reference
socketlabsService = module.get(SocketlabsService);
prismaService = module.get(PrismaService);
```

## `as any` casts

Avoid `as any` where possible. Acceptable uses:

- Passing a factory-built object to a mock that expects a complex Prisma include type (e.g. `prismaService.user.findUnique.mockResolvedValue(user as any)`).
- Building a minimal `req` object for controller tests: `{ user: { sub: 'user-1' } } as any`.

Never use `as any` on the thing being tested — only on mock inputs/outputs.

## Run commands

- `npm test` — run all unit tests
- `npm test -- --testPathPattern=booking` — run tests for a specific module
- `npm test -- --watch` — watch mode
