# Feature Flag Usage Examples

## Overview

The feature flag system now supports **database queries** to enrich user attributes for more sophisticated targeting rules in GrowthBook.

## ⚠️ Privacy & PII Warning

**IMPORTANT:** Be cautious when including Personally Identifiable Information (PII) in feature flag attributes:

- **Avoid sending PII** to GrowthBook unless absolutely necessary
- **Do NOT include:** email addresses, phone numbers, full names, addresses
- **Safe to include:** user IDs (hashed/anonymized), subscription status, usage counts, feature flags
- **Compliance:** Ensure your usage aligns with GDPR, CCPA, and your privacy policy
- **GrowthBook data retention:** Review GrowthBook's data handling policies

**Best Practice:** Use anonymized identifiers and aggregate data instead of raw PII.

## How It Works

### Default Behavior (Automatic DB Query)

The `FeatureFlagGuard` **automatically queries the database** for every request to enrich user attributes:

```typescript
// Automatically fetched from database:
{
  userId: "user-123",              // ✅ Anonymized ID
  country: "Australia",            // ✅ Non-PII
  userAgent: "Mozilla/5.0...",     // ✅ Non-PII
  userStatus: "active",            // ← From DB (✅ Non-PII)
  hasActiveSubscription: true,     // ← From DB (✅ Non-PII)
  regularCredits: 10,              // ← From DB (✅ Non-PII)
  // ⚠️ Note: email and ipAddress removed to avoid PII exposure
}
```

### Example 1: Basic Usage (No Custom Extractor)

```typescript
import { Controller, Get } from '@nestjs/common';
import { FeatureFlag } from '@common/decorators/feature-flag.decorator';

@Controller('bookings')
export class BookingController {
  
  // Uses default attribute extraction (includes DB query)
  @Get('new-ui')
  @FeatureFlag({
    flagKey: 'new-booking-ui',
    defaultValue: false,
    blockWith: '404'
  })
  async getNewBookingUI() {
    return { message: 'New UI enabled!' };
  }
}
```

**GrowthBook Targeting Rules You Can Use:**
- `userStatus === "active"`
- `hasActiveSubscription === true`
- `regularCredits > 5`
- `country === "Australia"`

---

### Example 2: Custom Attribute Extractor (Advanced)

If you need **additional** attributes beyond the defaults, use a custom extractor:

```typescript
import { Controller, Post, Body } from '@nestjs/common';
import { FeatureFlag } from '@common/decorators/feature-flag.decorator';
import { PrismaService } from '@prisma/prisma.service';

@Controller('classes')
export class ClassController {
  
  @Post('book')
  @FeatureFlag({
    flagKey: 'premium-booking-flow',
    defaultValue: false,
    blockWith: '403',
    extractAttributes: async (request, prisma: PrismaService) => {
      const userId = request.user?.sub || request.user?.id;
      
      // Query for custom attributes
      const user = await prisma.user.findUnique({
        where: { id: userId },
        include: {
          subscription: true,
          Booking: {
            where: {
              created_at: {
                gte: new Date(Date.now() - 30 * 24 * 60 * 60 * 1000), // Last 30 days
              },
            },
          },
        },
      });
      
      return {
        userId,
        // ⚠️ AVOID PII: Do not include email, phone, or other sensitive data
        // email: user?.email, // ❌ PII - avoid sending to GrowthBook
        hasActiveSubscription: ['active', 'in_trial', 'future', 'non_renewing'].includes(user?.subscription?.status),
        subscriptionItem: user?.subscription?.item,
        bookingsLast30Days: user?.Booking?.length || 0,
        totalCredits: user?.regular_credits || 0,
        userStatus: user?.status,
        // Add any custom logic
        isPowerUser: (user?.Booking?.length || 0) > 10,
      };
    },
  })
  async bookClass(@Body() bookingData: any) {
    return { message: 'Premium booking flow!' };
  }
}
```

**GrowthBook Targeting Rules:**
- `bookingsLast30Days > 10`
- `isPowerUser === true`
- `subscriptionItem === "premium-plan"`

---

### Example 3: Service-Level Feature Flags (Granular Control)

For feature flagging **within** service methods (not entire endpoints):

```typescript
import { Injectable } from '@nestjs/common';
import { FeatureFlagService } from '@feature-flag/feature-flag.service';

@Injectable()
export class BookingService {
  constructor(
    private featureFlagService: FeatureFlagService,
    private prisma: PrismaService,
  ) {}
  
  async createBooking(userId: string, classId: string) {
    // Set user attributes for targeting
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { subscription: true },
    });
    
    await this.featureFlagService.setAttributes({
      userId,
      hasActiveSubscription: ['active', 'in_trial', 'future', 'non_renewing'].includes(user?.subscription?.status),
      regularCredits: user?.regular_credits || 0,
    });
    
    // Feature flag a small change within the method
    if (await this.featureFlagService.isFeatureEnabled('new-validation-logic')) {
      // New validation logic
      await this.validateWithNewRules(classId);
    } else {
      // Old validation logic
      await this.validateWithOldRules(classId);
    }
    
    // Continue with booking creation
    return this.prisma.booking.create({
      data: { user_id: userId, class_id: classId },
    });
  }
  
  async sendNotification(userId: string) {
    // Get feature value (not just boolean)
    const notificationChannel = await this.featureFlagService.getValue(
      'notification-channel',
      'email' // default
    );
    
    if (notificationChannel === 'sms') {
      await this.sendSMS(userId);
    } else if (notificationChannel === 'push') {
      await this.sendPushNotification(userId);
    } else {
      await this.sendEmail(userId);
    }
  }
}
```

---

## Performance Considerations

### Database Query on Every Request

The default `extractAttributes` method queries the database **on every request** that uses the `@FeatureFlag` decorator.

**Optimization Strategies:**

1. **Cache user attributes** (recommended for high-traffic endpoints):

```typescript
import { Injectable } from '@nestjs/common';
import { CACHE_MANAGER } from '@nestjs/cache-manager';
import { Cache } from 'cache-manager';

@Injectable()
export class OptimizedFeatureFlagGuard extends FeatureFlagGuard {
  constructor(
    reflector: Reflector,
    featureFlagService: FeatureFlagService,
    prisma: PrismaService,
    @Inject(CACHE_MANAGER) private cacheManager: Cache,
  ) {
    super(reflector, featureFlagService, prisma);
  }
  
  private async extractAttributes(request: any, metadata: FeatureFlagMetadata) {
    const userId = request.user?.sub || request.user?.id;
    
    // Check cache first
    const cacheKey = `user-attributes:${userId}`;
    let attributes = await this.cacheManager.get(cacheKey);
    
    if (!attributes) {
      // Query DB if not cached
      const dbUser = await this.prisma.user.findUnique({
        where: { id: userId },
        include: { subscription: true, country: true },
      });
      
      attributes = {
        userId,
        userStatus: dbUser?.status,
        hasActiveSubscription: ['active', 'in_trial', 'future', 'non_renewing'].includes(dbUser?.subscription?.status),
        regularCredits: dbUser?.regular_credits || 0,
      };
      
      // Cache for 5 minutes
      await this.cacheManager.set(cacheKey, attributes, 300);
    }
    
    return attributes;
  }
}
```

2. **Use custom extractors only when needed** - If you don't need DB attributes, use a minimal extractor:

```typescript
@FeatureFlag({
  flagKey: 'simple-feature',
  extractAttributes: async (request) => ({
    userId: request.user?.sub,
    country: request.user?.country ?? request.geo?.country ?? 'UNKNOWN',
  }),
})
```

---

## Summary

| Use Case | Approach | DB Query? |
|----------|----------|-----------|
| Route-level protection | `@FeatureFlag` decorator | ✅ Yes (automatic) |
| Custom attributes | `extractAttributes` function | ✅ Yes (custom) |
| Service-level flags | `FeatureFlagService` directly | ⚠️ Manual (you control) |
| Small code changes | `isFeatureEnabled()` in service | ⚠️ Manual (you control) |

**Key Takeaway:** The Guard now has full database access, allowing rich user targeting without sending extra data in requests.
