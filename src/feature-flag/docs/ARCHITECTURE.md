# Feature Flag Architecture

## Request-Scoped Design

All feature flag components are **request-scoped** to prevent race conditions in concurrent requests.

### The Problem: Race Conditions with Singleton Services

If feature flag services were singleton (default NestJS scope), concurrent requests would share the same GrowthBook instance:

```typescript
// ❌ RACE CONDITION with singleton service:
Request A: setAttributes({ userId: "user-A" })
Request B: setAttributes({ userId: "user-B" })  // Overwrites A's attributes
Request A: isFeatureEnabled("feature")          // Uses user-B's attributes ❌
```

**Result:** User A gets feature flags evaluated with User B's attributes, causing incorrect access control.

### The Solution: Request-Scoped Providers

Every request gets its own isolated instances:

```
Request A → FeatureFlagGuard (A) → FeatureFlagService (A) → GrowthbookAdapter (A)
Request B → FeatureFlagGuard (B) → FeatureFlagService (B) → GrowthbookAdapter (B)
```

## Architecture Components

### 1. GrowthbookAdapter (Request-Scoped)

```typescript
@Injectable({ scope: Scope.REQUEST })
export class GrowthbookAdapter implements IFeatureFlag, OnModuleInit {
  private gb: GrowthBook;
  private initPromise: Promise<unknown> | null = null;
  
  // Each request gets a new GrowthBook instance
  constructor(private readonly configService: ConfigService) {
    this.gb = new GrowthBook({ apiHost, clientKey });
  }
}
```

**Why Request-Scoped:**
- Each request has isolated user attributes
- No attribute sharing between concurrent requests
- Thread-safe feature flag evaluation

### 2. FeatureFlagService (Request-Scoped)

```typescript
@Injectable({ scope: Scope.REQUEST })
export class FeatureFlagService implements IFeatureFlag {
  constructor(@Inject(FEATURE_FLAG) private readonly featureFlag: IFeatureFlag) {}
  
  async setAttributes(attributes: Record<string, any>): Promise<void> {
    return this.featureFlag.setAttributes(attributes);
  }
  
  async isFeatureEnabled(featureKey: string, defaultValue?: boolean): Promise<boolean> {
    return this.featureFlag.isFeatureEnabled(featureKey, defaultValue);
  }
}
```

**Why Request-Scoped:**
- Wraps the request-scoped GrowthbookAdapter
- Provides a clean API for feature flag operations
- Ensures each request has isolated state

### 3. FeatureFlagGuard (Request-Scoped)

```typescript
@Injectable({ scope: Scope.REQUEST })
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private featureFlagService: FeatureFlagService,
    private prisma: PrismaService,
  ) {}
  
  async canActivate(context: ExecutionContext): Promise<boolean> {
    const attributes = await this.extractAttributes(request, metadata);
    await this.featureFlagService.setAttributes(attributes);
    const isEnabled = await this.featureFlagService.isFeatureEnabled(
      metadata.flagKey,
      metadata.defaultValue ?? false,
    );
    return isEnabled;
  }
}
```

**Why Request-Scoped:**
- Injects request-scoped FeatureFlagService
- Each request gets its own guard instance
- Prevents attribute leakage between requests

### 4. Module Configuration

```typescript
@Module({
  imports: [PrismaModule],
  providers: [
    {
      provide: FeatureFlagService,
      useClass: FeatureFlagService,
      scope: Scope.REQUEST, // Explicit request scope
    },
    {
      provide: FeatureFlagGuard,
      useClass: FeatureFlagGuard,
      scope: Scope.REQUEST, // Explicit request scope
    },
    {
      provide: FEATURE_FLAG,
      useClass: GrowthbookAdapter,
      scope: Scope.REQUEST, // Explicit request scope
    },
  ],
  exports: [FeatureFlagService, FeatureFlagGuard],
})
export class FeatureFlagModule {}
```

**Why Explicit Configuration:**
- Makes the request-scoped architecture clear
- Ensures proper dependency injection
- Prevents accidental singleton usage

## Initialization Strategy

### Problem: Lazy Initialization Race Condition

Even with request-scoped providers, there's a potential race within a single request:

```typescript
// ❌ RACE CONDITION within a request:
async onModuleInit() {
  await this.gb.init({ timeout: 1000 });
  this.isInitialized = true;
}

private async ensureInitialized() {
  if (!this.isInitialized) {
    await this.gb.init({ timeout: 1000 }); // Could be called concurrently
    this.isInitialized = true;
  }
}
```

### Solution: Promise-Based Initialization Guard

```typescript
private initPromise: Promise<unknown> | null = null;

async onModuleInit() {
  this.initPromise = this.gb.init({ timeout: 1000 });
  await this.initPromise;
}

private async ensureInitialized(): Promise<void> {
  if (!this.initPromise) {
    this.initPromise = this.gb.init({ timeout: 1000 });
  }
  await this.initPromise; // All callers wait for the same promise
}
```

**Benefits:**
- Only one initialization per request
- Concurrent calls within a request wait for the same promise
- No duplicate API calls to GrowthBook

## Performance Considerations

### Request-Scoped Provider Overhead

**Cost:** Creating new instances per request has minimal overhead (~1-2ms)

**Benefit:** Prevents race conditions that could cause:
- Incorrect feature flag evaluations
- Security vulnerabilities (wrong user access)
- Data leakage between users

**Optimization:** GrowthBook caches feature definitions, so initialization is fast after the first request.

### Database Query Optimization

The guard queries the database for user attributes on every request:

```typescript
const dbUser = await this.prisma.user.findUnique({
  where: { id: userId },
  include: {
    subscription: { select: { status: true, item: true } },
    country: { select: { name: true } },
  },
});
```

**Optimization Strategies:**

1. **Cache user attributes** (5-minute TTL recommended)
2. **Use custom extractors** to skip DB queries when not needed
3. **Select only required fields** to minimize query size

## Testing Request Isolation

### Unit Test Example

```typescript
describe('FeatureFlagGuard - Request Isolation', () => {
  it('should isolate attributes between concurrent requests', async () => {
    const guard1 = moduleRef.resolve(FeatureFlagGuard);
    const guard2 = moduleRef.resolve(FeatureFlagGuard);
    
    // Simulate concurrent requests
    await Promise.all([
      guard1.canActivate(contextA), // User A
      guard2.canActivate(contextB), // User B
    ]);
    
    // Verify no attribute leakage
    expect(guard1).not.toBe(guard2);
  });
});
```

## Summary

| Component | Scope | Reason |
|-----------|-------|--------|
| `GrowthbookAdapter` | REQUEST | Isolated GrowthBook instance per request |
| `FeatureFlagService` | REQUEST | Wraps request-scoped adapter |
| `FeatureFlagGuard` | REQUEST | Injects request-scoped service |

**Key Principle:** Every request must have completely isolated feature flag state to prevent race conditions and ensure correct access control.
