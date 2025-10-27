# Privacy & PII Handling - Feature Flags

## Overview

This document outlines how the feature flag system handles Personally Identifiable Information (PII) and complies with privacy regulations (GDPR, CCPA, etc.).

---

## PII Minimization

### What We DON'T Collect (By Default)

The default attribute extractor **does NOT** collect:

- ❌ **Email addresses** - Direct PII
- ❌ **IP addresses** - Can be used for tracking/fingerprinting
- ❌ **Phone numbers** - Direct PII
- ❌ **Names** - Direct PII
- ❌ **Addresses** - Direct PII

### What We DO Collect (By Default)

The default attribute extractor **only** collects:

- ✅ **User ID** (`userId`) - Stable internal UUID (not PII)
- ✅ **Country** (`country`) - Server-derived from database (not client header)
- ✅ **User Agent** (`userAgent`) - Browser/device info (useful for targeting)
- ✅ **Subscription Status** (`hasActiveSubscription`) - Business logic
- ✅ **User Status** (`userStatus`) - Account state
- ✅ **Credits** (`regularCredits`) - Business logic

---

## Why This Matters

### GDPR Compliance

**Article 5(1)(c) - Data Minimization:**
> Personal data shall be adequate, relevant and limited to what is necessary.

**Our approach:**
- Only collect attributes **necessary** for feature targeting
- Use stable internal IDs instead of email/phone
- Avoid collecting IP addresses unless strictly required

### CCPA Compliance

**§1798.100(a) - Right to Know:**
> Consumers have the right to know what personal information is collected.

**Our approach:**
- Document all collected attributes
- Provide clear comments in code
- Allow custom extractors for specific needs

---

## Implementation Details

### Default Attributes (Privacy-Safe)

```typescript
return {
  userId: user.sub || user.id,        // UUID (not PII)
  country: userCountry || country,    // Server-derived
  userAgent,                          // Browser info
  userStatus,                         // Account state
  hasActiveSubscription,              // Business logic
  regularCredits,                     // Business logic
};
```

**Why these are safe:**
- **userId**: Internal UUID, not linked to PII in GrowthBook
- **country**: Aggregate data, not precise location
- **userAgent**: Technical metadata, not personal
- **Business attributes**: Derived from internal state

### Country Handling (Secure)

```typescript
// ✅ CORRECT: Prefer server-derived country from database
const dbUser = await this.prisma.user.findUnique({
  where: { id: userId },
  include: { country: true }
});
userCountry = dbUser.country?.name || country;

// ❌ WRONG: Don't trust client headers alone
country: request.headers['x-country'] // Can be spoofed
```

**Our implementation:**
1. **First**: Query database for user's country
2. **Fallback**: Use `x-country` header (if DB fails)
3. **Never**: Use IP geolocation (privacy concern)

---

## Custom Extractors (Use with Caution)

### Safe Custom Extractor

```typescript
@FeatureFlag({
  flagKey: 'premium-feature',
  extractAttributes: async (request, prisma) => {
    const userId = request.user.sub;
    
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: {
        status: true,
        subscription: { select: { status: true } }
      }
    });
    
    return {
      userId,  // ✅ UUID (not PII)
      hasActiveSubscription: ['active', 'in_trial', 'future', 'non_renewing'].includes(user?.subscription?.status),
      userStatus: user?.status,
    };
  }
})
```

### Unsafe Custom Extractor (DON'T DO THIS)

```typescript
@FeatureFlag({
  flagKey: 'risky-feature',
  extractAttributes: async (request, prisma) => {
    return {
      email: request.user.email,           // ❌ PII
      ipAddress: request.ip,               // ❌ PII
      fullName: request.user.name,         // ❌ PII
      phoneNumber: request.user.phone,     // ❌ PII
    };
  }
})
```

**Why this is bad:**
- Sends PII to third-party (GrowthBook)
- GDPR violation (data minimization)
- Security risk (data breach exposure)
- Compliance issues (CCPA, PIPEDA, etc.)

---

## GrowthBook Data Storage

### What Gets Sent to GrowthBook

Only the attributes you explicitly set:

```typescript
// This data is sent to GrowthBook's servers
{
  "userId": "550e8400-e29b-41d4-a716-446655440000",
  "country": "Australia",
  "userAgent": "Mozilla/5.0...",
  "hasActiveSubscription": true
}
```

### GrowthBook's Privacy Policy

- **Data location**: Check GrowthBook's data residency options
- **Data retention**: Configure in GrowthBook dashboard
- **Data processing**: Review GrowthBook's DPA (Data Processing Agreement)

**Action items:**
1. Review GrowthBook's privacy policy
2. Sign DPA if required for GDPR
3. Configure data retention policies
4. Enable encryption in transit/at rest

---

## Logging & Monitoring

### Server Logs (Contains PII)

```typescript
this.logger.warn('Feature flag denied access', {
  flagKey: metadata.flagKey,
  userId: request.user?.sub,  // ✅ UUID (safe)
  path: request.path,
  method: request.method,
});
```

**Log retention:**
- Ensure logs are rotated/deleted per retention policy
- Redact PII if accidentally logged
- Restrict log access to authorized personnel

### GrowthBook Dashboard (No PII)

The GrowthBook dashboard only shows:
- Aggregate metrics (% of users)
- Feature flag states
- Targeting rules

**No individual user data** is visible in the dashboard.

---

## Compliance Checklist

### GDPR (EU)

- ✅ **Data minimization** - Only collect necessary attributes
- ✅ **Purpose limitation** - Only for feature targeting
- ✅ **Transparency** - Document what's collected
- ⚠️ **Consent** - May need consent for analytics (check with legal)
- ⚠️ **DPA** - Sign Data Processing Agreement with GrowthBook
- ✅ **Right to erasure** - User deletion removes all attributes

### CCPA (California)

- ✅ **Notice** - Document data collection
- ✅ **Opt-out** - Users can request data deletion
- ✅ **No sale** - Not selling user data
- ✅ **Security** - Encrypted transmission

### PIPEDA (Canada)

- ✅ **Consent** - Implicit consent for feature targeting
- ✅ **Minimal collection** - Only necessary data
- ✅ **Safeguards** - Encrypted, access-controlled

---

## Best Practices

### 1. Minimize Attributes

```typescript
// ✅ GOOD: Minimal, relevant attributes
{
  userId: "uuid",
  hasActiveSubscription: true,
  country: "AU"
}

// ❌ BAD: Excessive, unnecessary attributes
{
  userId: "uuid",
  email: "user@example.com",
  firstName: "John",
  lastName: "Doe",
  phoneNumber: "+61...",
  address: "123 Main St",
  creditCard: "****1234"
}
```

### 2. Use Derived Attributes

```typescript
// ✅ GOOD: Derived boolean
isPremiumUser: user.subscription?.status === 'active'

// ❌ BAD: Raw subscription data
subscriptionDetails: user.subscription
```

### 3. Hash Sensitive IDs (If Needed)

```typescript
import { createHash } from 'crypto';

// If you must use email for targeting
const emailHash = createHash('sha256')
  .update(user.email)
  .digest('hex');

return {
  emailHash,  // ✅ Hashed (not reversible)
  // NOT: email: user.email  ❌
};
```

### 4. Document Custom Extractors

```typescript
/**
 * Custom extractor for premium feature.
 * 
 * Attributes collected:
 * - userId: Internal UUID (not PII)
 * - bookingCount: Number of bookings (business logic)
 * 
 * PII: None
 * GDPR: Compliant (data minimization)
 */
extractAttributes: async (request, prisma) => { ... }
```

---

## User Rights

### Right to Access

Users can request what data is sent to GrowthBook:

```typescript
// Endpoint to show user's feature flag attributes
@Get('me/feature-attributes')
async getMyAttributes(@Request() req) {
  const attributes = await this.extractAttributes(req, {});
  return {
    message: 'Attributes used for feature targeting',
    attributes,
  };
}
```

### Right to Erasure

When a user is deleted:

```typescript
// User deletion should cascade
await prisma.user.delete({ where: { id: userId } });

// GrowthBook attributes are request-scoped, so no persistent data
// No additional cleanup needed
```

---

## Incident Response

### If PII is Accidentally Logged

1. **Identify**: Search logs for PII patterns
2. **Redact**: Remove/mask PII from logs
3. **Notify**: Inform DPO/legal team
4. **Document**: Record incident and remediation
5. **Prevent**: Update code to avoid future leaks

### If PII is Sent to GrowthBook

1. **Stop**: Disable feature flag immediately
2. **Contact**: Reach out to GrowthBook support
3. **Delete**: Request data deletion from GrowthBook
4. **Notify**: Inform affected users (if required)
5. **Fix**: Update code to remove PII

---

## Summary

| Aspect | Status |
|--------|--------|
| **Email collection** | ✅ Removed |
| **IP collection** | ✅ Removed |
| **UUID usage** | ✅ Safe (not PII) |
| **Country source** | ✅ Server-derived |
| **GDPR compliance** | ✅ Data minimization |
| **CCPA compliance** | ✅ Transparent |
| **Documentation** | ✅ Complete |

**The feature flag system is privacy-first and compliant with major regulations.** 🔒
