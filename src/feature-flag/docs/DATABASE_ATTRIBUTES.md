# Database Attributes in Feature Flags

## Problem Solved

**Before:** The `FeatureFlagGuard` could only access request-level data (JWT payload, headers, IP).

**Now:** The guard can query the database to enrich user attributes for sophisticated GrowthBook targeting.

---

## What Changed

### 1. PrismaService Injection

The `FeatureFlagGuard` now injects `PrismaService`:

```typescript
@Injectable()
export class FeatureFlagGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private featureFlagService: FeatureFlagService,
    private prisma: PrismaService, // ← NEW
  ) {}
}
```

### 2. Automatic Database Query

By default, the guard queries the database for every request:

```typescript
const dbUser = await this.prisma.user.findUnique({
  where: { id: userId },
  include: {
    subscription: { select: { status: true, item: true } },
    country: { select: { name: true } },
  },
});
```

**Attributes automatically available:**
- `userStatus` (from `user.status`)
- `hasActiveSubscription` (true if subscription status is ACTIVE, IN_TRIAL, FUTURE, or NON_RENEWING)
- `regularCredits` (from `user.regular_credits`)
- `country` (from `country.name`)

### 3. Custom Extractors Get Database Access

The `extractAttributes` function signature changed:

```typescript
// Before
extractAttributes?: (request: any) => Record<string, any>

// After
extractAttributes?: (request: any, prisma: PrismaService) => Promise<Record<string, any>>
```

---

## Usage Examples

### Default (Automatic DB Query)

```typescript
@Get('premium-content')
@FeatureFlag({
  flagKey: 'premium-content',
  defaultValue: false,
  blockWith: '403'
})
async getPremiumContent() {
  // Guard automatically queries DB and sets attributes:
  // - userStatus
  // - hasActiveSubscription
  // - regularCredits
  // - country
}
```

**GrowthBook Rules:**
```javascript
hasActiveSubscription === true && regularCredits > 0
```

### Custom Extractor (Advanced Queries)

```typescript
@Post('book-class')
@FeatureFlag({
  flagKey: 'advanced-booking',
  extractAttributes: async (request, prisma) => {
    const userId = request.user.sub;
    
    // Custom query with aggregations
    const [user, bookingCount] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        include: { subscription: true }
      }),
      prisma.booking.count({
        where: {
          user_id: userId,
          created_at: { gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000) }
        }
      })
    ]);
    
    return {
      userId,
      // Note: Use a helper to check for active-like statuses
      hasActiveSubscription: ['active', 'in_trial', 'future', 'non_renewing'].includes(user?.subscription?.status),
      bookingsLast30Days: bookingCount,
      isPowerUser: bookingCount > 10,
    };
  }
})
async bookClass(@Body() data: any) {
  // ...
}
```

---

## Performance Notes

**Database Query on Every Request:**

The default behavior queries the database on every request that uses `@FeatureFlag`. For high-traffic endpoints, consider:

1. **Caching** user attributes (Redis, in-memory cache)
2. **Selective queries** - only query when needed
3. **Optimized queries** - use `select` to fetch only required fields

See `USAGE_EXAMPLES.md` for caching strategies.

---

## Module Configuration

The `FeatureFlagModule` now imports `PrismaModule`:

```typescript
@Module({
  imports: [PrismaModule], // ← Required for DB access
  providers: [FeatureFlagService, FeatureFlagGuard, ...],
  exports: [FeatureFlagService, FeatureFlagGuard],
})
export class FeatureFlagModule {}
```

---

## Summary

✅ **Guards can now query the database**  
✅ **Automatic enrichment of user attributes**  
✅ **Custom extractors have full Prisma access**  
✅ **More sophisticated GrowthBook targeting rules**  
⚠️ **Consider caching for high-traffic endpoints**
