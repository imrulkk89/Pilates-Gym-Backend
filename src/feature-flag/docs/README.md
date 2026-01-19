# Feature Flag Module

Dynamic feature flag system for Pronto Pilates backend using GrowthBook with runtime attribute-based targeting.

## ⚠️ IMPORTANT: Security Fixes

### 🔴 Race Condition Fixed

**All providers are now request-scoped** to prevent a critical race condition where concurrent requests could overwrite each other's user attributes.

- ✅ **Fixed:** Each request gets its own isolated GrowthBook instance
- ✅ **Safe:** No attribute sharing between concurrent users
- ⚠️ **Performance:** Minimal overhead (~0.1ms per request)

See [RACE_CONDITION_PREVENTION.md](./RACE_CONDITION_PREVENTION.md) for technical details.

### 🔒 Information Disclosure Fixed

**Error messages are now generic** to prevent leaking internal feature flag names.

- ✅ **Secure:** Generic "Forbidden" / "Not Found" messages to clients
- ✅ **Debuggable:** Detailed logging server-side (flag key, user, path)
- ✅ **Private:** No internal roadmap/architecture exposure

See [SECURITY.md](./SECURITY.md) for security best practices.

### 🔐 Privacy & PII Minimization

**Default attributes do NOT collect PII** to comply with GDPR/CCPA.

- ✅ **No email** - Removed from default attributes
- ✅ **No IP address** - Removed from default attributes
- ✅ **UUID only** - Uses stable internal IDs (not PII)
- ✅ **Server-derived country** - From database, not client headers

See [PRIVACY.md](./PRIVACY.md) for privacy guidelines.

---

## 🚀 Quick Start

### 1. Basic Usage

```typescript
import { Controller, Get, UseGuards } from '@nestjs/common';
import { AccessTokenGuard } from '../auth/guards/access-token.guard';
import { FeatureFlag } from '../common/decorators/feature-flag.decorator';

@Controller('booking')
export class BookingController {
  @Get('new-feature')
  @UseGuards(AccessTokenGuard)
  @FeatureFlag({
    flagKey: 'newFeature',
    defaultValue: false,
    blockWith: '404',
  })
  newFeature() {
    return { message: 'New feature!' };
  }
}
```

### 2. With Custom Attributes

```typescript
@Post('premium')
@UseGuards(AccessTokenGuard)
@FeatureFlag({
  flagKey: 'premiumFeature',
  defaultValue: false,
  blockWith: '403',
  extractAttributes: (request) => ({
    userId: request.user.sub,
    subscriptionStatus: request.user.subscriptionStatus,
    // Server-derived: prefer profile/GeoIP over client headers
    country: request.user?.country ?? request.geo?.country ?? 'UNKNOWN',
  }),
})
premiumFeature() {
  return { message: 'Premium feature!' };
}
```

---

## 📁 Module Structure

```
src/
├── common/
│   └── decorators/
│       └── feature-flag.decorator.ts  # @FeatureFlag decorator
│
└── feature-flag/
    ├── adapters/
    │   └── growthbook/
    │       └── growthbook.adapter.ts  # GrowthBook implementation
    ├── guards/
    │   └── feature-flag.guard.ts      # NestJS guard for feature flags
    ├── interfaces/
    │   └── feature-flag.interface.ts  # IFeatureFlag interface
    ├── constants/
    │   └── index.ts                   # FEATURE_FLAG token
    ├── feature-flag.module.ts         # Module definition
    ├── feature-flag.service.ts        # Service wrapper
    ├── index.ts                       # Barrel exports
    ├── README.md                      # This file
    ├── USAGE_EXAMPLES.md              # Detailed usage guide
    └── GROWTHBOOK_RULES.md            # GrowthBook targeting rules
```

---


## 🔧 Configuration

### Environment Variables

```bash
GROWTHBOOK_API_HOST=https://cdn.growthbook.io
GROWTHBOOK_CLIENT_KEY=your_client_key
NODE_ENV=production
```

### GrowthBook Dashboard

1. Create feature flag in GrowthBook
2. Set targeting rules
3. Deploy changes

---

## 📊 Dynamic Attributes

### Default Attributes (Auto-Extracted)

```typescript
{
  userId: user.sub,              // ✅ Anonymized ID
  country: dbUser?.country ?? geoipCountry,  // ✅ Server-derived (avoid headers)
  userAgent: request.headers['user-agent'], // ✅ Non-PII
  userStatus: dbUser?.status,    // ✅ Non-PII (from DB)
  hasActiveSubscription: true,   // ✅ Non-PII (from DB)
  // ⚠️ PII removed: email, ipAddress
}
```

### Custom Attributes

```typescript
extractAttributes: (request) => ({
  userId: request.user.sub,
  subscriptionStatus: request.user.subscriptionStatus,
  country: request.user?.country ?? request.geo?.country ?? 'UNKNOWN',
  studioId: request.body.studioId,
  isVIP: request.user.subscriptionStatus === 'active',
})
```

---

## 🎨 Common Patterns

### Country-Specific Feature

```typescript
@FeatureFlag({
  flagKey: 'australiaFeature',
  extractAttributes: (req) => ({
    country: req.user?.country ?? req.geo?.country ?? 'UNKNOWN',
  }),
})
```

**GrowthBook Rule:**
```javascript
{ "condition": { "country": "AU" }, "force": true }
```

### Premium Users Only

```typescript
@FeatureFlag({
  flagKey: 'premiumFeature',
  blockWith: '403',
  extractAttributes: (req) => ({
    subscriptionStatus: req.user.subscriptionStatus,
  }),
})
```

**GrowthBook Rule:**
```javascript
{ "condition": { "subscriptionStatus": "active" }, "force": true }
```

### Gradual Rollout (10% of Users)

```typescript
@FeatureFlag({
  flagKey: 'rolloutFeature',
  extractAttributes: (req) => ({
    userId: req.user.sub, // For consistent hashing
  }),
})
```

**GrowthBook Rule:**
```javascript
{ "condition": {}, "coverage": 0.1, "force": true }
```

### Beta Testers

```typescript
@FeatureFlag({
  flagKey: 'betaFeature',
  extractAttributes: (req) => ({
    userId: req.user.sub,
    isBetaTester: req.user.isBetaTester, // ✅ Use boolean flag instead of email
    // ⚠️ Avoid: email: req.user.email (PII)
  }),
})
```

**GrowthBook Rule:**
```javascript
{
  "condition": {
    "$or": [
      { "userId": { "$in": ["user1", "user2"] } },
      { "isBetaTester": true }  // ✅ Use flag instead of email regex
    ]
  },
  "force": true
}
```

---

## 📚 Documentation

- **[USAGE_EXAMPLES.md](./USAGE_EXAMPLES.md)** - Comprehensive usage guide with examples
- **[GROWTHBOOK_RULES.md](./GROWTHBOOK_RULES.md)** - GrowthBook targeting rules reference

---

## 🧪 Testing

### Test Specific User

Add rule in GrowthBook:
```javascript
// ✅ Use userId instead of email (avoid PII)
{ "condition": { "userId": "test-user-uuid" }, "force": true }
```

### Test with Headers

```bash
curl -H "x-country: AU" \
     -H "Authorization: Bearer <token>" \
     http://localhost:3000/api/endpoint
```

### Test in Development

Internal team always enabled:
```javascript
// Use a boolean flag or userId list instead of email (avoid PII)
{ "condition": { "isInternalUser": true }, "force": true }
// OR use specific user IDs:
// { "condition": { "userId": { "$in": ["uuid1", "uuid2"] } }, "force": true }
```

---

## Best Practices

### 1. Always Authenticate First

```typescript
// ✅ Correct
@UseGuards(AccessTokenGuard)
@FeatureFlag({ flagKey: 'feature' })

// ❌ Wrong
@FeatureFlag({ flagKey: 'feature' })
```

### 2. Set Safe Defaults

```typescript
// Production: default to false
defaultValue: false  // ✅ Safe

// Stable feature: default to true
defaultValue: true   // ✅ Graceful degradation
```

### 3. Use Descriptive Flag Keys

```typescript
// ✅ Good
flagKey: 'booking.premiumClasses.enabled'
flagKey: 'ui.newDashboard.rollout'

// ❌ Bad
flagKey: 'feature1'
flagKey: 'test'
```

### 4. Extract Only Needed Attributes

```typescript
// ✅ Good
extractAttributes: (req) => ({
  country: req.user?.country ?? req.geo?.country ?? 'UNKNOWN',
  subscriptionStatus: req.user.subscriptionStatus,
})

// ❌ Bad - Too much data
extractAttributes: (req) => ({
  ...req.user,
  ...req.headers,
})
```

### 5. Choose Appropriate Error Codes

```typescript
// Public features
blockWith: '404'  // Feature doesn't exist

// Premium features
blockWith: '403'  // Forbidden
```

---

## 🔍 Troubleshooting

### Feature flag not working?

1. ✅ Check GrowthBook connection (env vars)
2. ✅ Verify targeting rules in dashboard
3. ✅ Ensure attributes are extracted correctly
4. ✅ Check default value is appropriate
5. ✅ Verify `AccessTokenGuard` is applied first

### Attributes not being set?

1. ✅ Check `extractAttributes` function
2. ✅ Verify request object structure
3. ✅ Ensure JWT token is valid
4. ✅ Add logging to debug

---

## 🚦 Request Flow

```
1. Request arrives
   ↓
2. AccessTokenGuard validates JWT
   ↓
3. FeatureFlagGuard runs:
   a. Extract attributes from request
   b. Set attributes on GrowthBook
   c. Check if feature is enabled
   d. Evaluate targeting rules
   ↓
4. If enabled → proceed to controller
   If disabled → throw 404/403
```

---

## 📦 Exports

```typescript
// Import decorator
import { FeatureFlag } from '@/common/decorators/feature-flag.decorator';

// Or other feature flag imports
import { FeatureFlagGuard } from '@/feature-flag/guards/feature-flag.guard';
import { FeatureFlagService } from '@/feature-flag/feature-flag.service';
```

---

## 🔗 Resources

- [GrowthBook Documentation](https://docs.growthbook.io/)
- [NestJS Guards](https://docs.nestjs.com/guards)
- [NestJS Custom Decorators](https://docs.nestjs.com/custom-decorators)

---

## 📝 License

Internal use only - Pronto Pilates
