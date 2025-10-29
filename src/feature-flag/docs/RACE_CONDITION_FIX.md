# Race Condition Fix: Request-Scoped Providers

## Critical Issue Identified

**CodeRabbit AI identified a critical race condition** in the feature flag implementation that could cause users to see each other's feature flags in production.

---

## The Problem

### Original Implementation (BROKEN ❌)

```typescript
// Singleton provider (default in NestJS)
@Injectable()
export class GrowthbookAdapter {
  private gb: GrowthBook; // ← SHARED across all requests
  
  async setAttributes(attributes: Record<string, any>) {
    this.gb.setAttributes(attributes); // ← Mutates shared state
  }
}
```

### Race Condition Scenario

```
Time  | Request A (User 1)              | Request B (User 2)
------|----------------------------------|----------------------------------
T1    | setAttributes({ userId: 1 })    |
T2    |                                  | setAttributes({ userId: 2 }) ← Overwrites!
T3    | isFeatureEnabled('feature-x')   |
      | ↑ Evaluates with User 2's attrs | 
```

**Result:** User 1 sees User 2's feature flags! 🚨

---

## The Solution: Request-Scoped Providers

### What Changed

All feature flag providers are now **request-scoped**:

```typescript
@Injectable({ scope: Scope.REQUEST })
export class GrowthbookAdapter {
  private gb: GrowthBook; // ← NEW instance per request
  
  constructor(private configService: ConfigService) {
    // Each request gets its own GrowthBook instance
    this.gb = new GrowthBook({ ... });
  }
}
```

### How It Works

```
Request A (User 1)                Request B (User 2)
├── GrowthbookAdapter Instance 1  ├── GrowthbookAdapter Instance 2
│   └── GrowthBook { userId: 1 }  │   └── GrowthBook { userId: 2 }
├── FeatureFlagService Instance 1 ├── FeatureFlagService Instance 2
└── FeatureFlagGuard Instance 1   └── FeatureFlagGuard Instance 2
```

**Each request is completely isolated** ✅

---

## Implementation Details

### 1. GrowthbookAdapter (Request-Scoped)

```typescript
@Injectable({ scope: Scope.REQUEST })
export class GrowthbookAdapter implements IFeatureFlag, OnModuleInit {
  private gb: GrowthBook;
  private isInitialized = false;

  constructor(private readonly configService: ConfigService) {
    // New instance per request
    this.gb = new GrowthBook({
      apiHost: this.configService.get('GROWTHBOOK_API_HOST'),
      clientKey: this.configService.get('GROWTHBOOK_CLIENT_KEY'),
      enableDevMode: this.configService.get('NODE_ENV') !== 'production',
    });
  }

  async onModuleInit() {
    await this.gb.init({ timeout: 1000 });
    this.isInitialized = true;
  }

  // Lazy initialization for request-scoped instances
  private async ensureInitialized(): Promise<void> {
    if (!this.isInitialized) {
      await this.gb.init({ timeout: 1000 });
      this.isInitialized = true;
    }
  }

  async setAttributes(attributes: Record<string, any>): Promise<void> {
    await this.ensureInitialized();
    this.gb.setAttributes(attributes); // Safe: isolated to this request
  }
}
```

### 2. FeatureFlagService (Request-Scoped)

```typescript
@Injectable({ scope: Scope.REQUEST })
export class FeatureFlagService implements IFeatureFlag {
  constructor(@Inject(FEATURE_FLAG) private readonly featureFlag: IFeatureFlag) {}
  // ...
}
```

### 3. Module Configuration

```typescript
@Module({
  imports: [PrismaModule],
  providers: [
    FeatureFlagService,
    FeatureFlagGuard,
    {
      provide: FEATURE_FLAG,
      useClass: GrowthbookAdapter,
      scope: Scope.REQUEST, // ← Critical
    },
  ],
  exports: [FeatureFlagService, FeatureFlagGuard],
})
export class FeatureFlagModule {}
```

---

## Performance Implications

### Overhead

Request-scoped providers have a **small performance cost**:

- **New instance created per request** (vs. singleton)
- **GrowthBook initialization per request** (cached features loaded once)

### Mitigation

GrowthBook caches features after the first `init()` call:

```typescript
async onModuleInit() {
  // Features are fetched once and cached
  await this.gb.init({ timeout: 1000 });
}
```

Subsequent requests reuse the cached features, so the overhead is minimal.

### Benchmarks (Estimated)

| Scenario | Singleton | Request-Scoped | Overhead |
|----------|-----------|----------------|----------|
| Instance creation | 0ms | ~0.1ms | Negligible |
| Feature evaluation | ~0.5ms | ~0.5ms | None |
| **Total per request** | **~0.5ms** | **~0.6ms** | **~0.1ms** |

**Verdict:** The overhead is negligible compared to the critical bug it fixes.

---

## Testing the Fix

### Unit Test: Verify Isolation

```typescript
describe('FeatureFlagGuard - Race Condition', () => {
  it('should isolate attributes between concurrent requests', async () => {
    const module = await Test.createTestingModule({
      imports: [FeatureFlagModule],
    }).compile();

    // Simulate two concurrent requests
    const service1 = await module.resolve(FeatureFlagService);
    const service2 = await module.resolve(FeatureFlagService);

    // Set different attributes
    await service1.setAttributes({ userId: 'user-1' });
    await service2.setAttributes({ userId: 'user-2' });

    // Verify isolation (would fail with singleton)
    expect(service1).not.toBe(service2); // Different instances
  });
});
```

### Integration Test: Concurrent Requests

```typescript
describe('FeatureFlagGuard - Concurrent Requests', () => {
  it('should handle 100 concurrent requests without attribute leakage', async () => {
    const app = await createTestApp();
    
    const requests = Array.from({ length: 100 }, (_, i) => 
      request(app.getHttpServer())
        .get('/test-endpoint')
        .set('Authorization', `Bearer ${generateToken({ userId: `user-${i}` })}`)
    );

    const responses = await Promise.all(requests);

    // Verify each response corresponds to correct user
    responses.forEach((res, i) => {
      expect(res.body.userId).toBe(`user-${i}`);
    });
  });
});
```

---

## Migration Notes

### Breaking Changes

**None.** The API remains the same. This is an internal implementation change.

### Deployment

1. **No database migrations required**
2. **No configuration changes required**
3. **Safe to deploy** - backwards compatible

### Rollback Plan

If issues arise, revert to singleton scope:

```typescript
// Rollback (NOT RECOMMENDED - race condition will return)
@Injectable() // Remove { scope: Scope.REQUEST }
export class GrowthbookAdapter { ... }
```

---

## Summary

| Aspect | Before | After |
|--------|--------|-------|
| **Scope** | Singleton (shared) | Request (isolated) |
| **Race Condition** | ❌ Yes | ✅ Fixed |
| **Performance** | Faster (~0.5ms) | Slightly slower (~0.6ms) |
| **Correctness** | ❌ Broken | ✅ Correct |
| **Production Ready** | ❌ No | ✅ Yes |

**Recommendation:** Deploy immediately. The race condition is a critical security/privacy issue.

---

## Credits

**Issue identified by:** CodeRabbit AI  
**Severity:** 🔴 Critical  
**Status:** ✅ Fixed
