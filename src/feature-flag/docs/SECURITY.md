# Security Best Practices - Feature Flags

## Information Disclosure Prevention

### Issue: Leaking Feature Flag Names

**Problem:** Exposing internal feature flag keys in error responses can leak sensitive information about your system architecture, roadmap, and A/B testing strategies.

**Example (INSECURE):**
```typescript
// ❌ BAD: Exposes internal feature name
throw new ForbiddenException(`Feature "premium-booking-v2" is disabled`);

// Client sees:
// {
//   "statusCode": 403,
//   "message": "Feature \"premium-booking-v2\" is disabled"
// }
```

**What attackers can learn:**
- Internal feature naming conventions
- Upcoming features (by probing different endpoints)
- Which features are gated vs. fully released
- A/B test strategies
- System architecture details

---

## Solution: Generic Messages + Server-Side Logging

### Implementation

The `FeatureFlagGuard` now returns **generic error messages** to clients while logging detailed information server-side:

```typescript
if (!isEnabled) {
  // Log detailed info server-side (for debugging)
  this.logger.warn('Feature flag denied access', {
    flagKey: metadata.flagKey,
    userId: request.user?.sub,
    path: request.path,
    method: request.method,
    blockWith: metadata.blockWith,
  });

  // Return generic message to client (no information leakage)
  if (metadata.blockWith === '403') {
    throw new ForbiddenException(); // "Forbidden"
  }
  throw new NotFoundException(); // "Not Found"
}
```

### Client Response (Secure)

```json
{
  "statusCode": 403,
  "message": "Forbidden"
}
```

**No internal information leaked** ✅

### Server Logs (Detailed)

```
[FeatureFlagGuard] WARN Feature flag denied access
{
  "flagKey": "premium-booking-v2",
  "userId": "user-123",
  "path": "/api/bookings/premium",
  "method": "GET",
  "blockWith": "403"
}
```

**Full debugging information available** ✅

---

## Benefits

| Aspect | Before | After |
|--------|--------|-------|
| **Client sees** | Internal flag names | Generic "Forbidden" |
| **Information leakage** | ❌ High | ✅ None |
| **Debugging** | ✅ Easy (client error) | ✅ Easy (server logs) |
| **Security** | ❌ Poor | ✅ Good |

---

## Monitoring & Debugging

### View Denied Access Logs

```bash
# Filter feature flag denials
grep "Feature flag denied access" logs/app.log

# Find specific user's denials
grep "userId.*user-123" logs/app.log | grep "Feature flag denied"

# Count denials by flag
grep "Feature flag denied" logs/app.log | jq '.flagKey' | sort | uniq -c
```

### Metrics to Track

1. **Denial rate per flag** - High denials might indicate misconfigured targeting
2. **Denied users** - Identify users hitting disabled features
3. **Denied paths** - Find endpoints that need better documentation

---

## Additional Security Considerations

### 1. Rate Limiting

Feature flag checks can be used for reconnaissance. Consider rate limiting:

```typescript
@UseGuards(ThrottlerGuard) // Rate limit
@FeatureFlag({ flagKey: 'premium-feature' })
async premiumEndpoint() { ... }
```

### 2. Audit Logging

For sensitive features, log all access attempts:

```typescript
@FeatureFlag({
  flagKey: 'admin-panel',
  extractAttributes: async (request, prisma) => {
    // Log all attempts to access admin panel
    await prisma.auditLog.create({
      data: {
        userId: request.user.sub,
        action: 'ADMIN_PANEL_ACCESS_ATTEMPT',
        timestamp: new Date(),
      },
    });
    
    return { userId: request.user.sub, role: request.user.role };
  },
})
```

### 3. Avoid Predictable Flag Names

```typescript
// ❌ BAD: Predictable
flagKey: 'admin-feature'
flagKey: 'premium-booking'

// ✅ GOOD: Less predictable (if needed)
flagKey: 'feature-a7f3'
flagKey: 'exp-booking-2024-q4'
```

### 4. Monitor for Probing Attacks

Watch for patterns like:
- Same user hitting multiple disabled features
- Sequential endpoint probing
- Automated scanning tools

---

## Testing Security

### Test: Verify Generic Messages

```typescript
describe('FeatureFlagGuard - Security', () => {
  it('should not expose flag keys in error messages', async () => {
    // Disable feature
    mockGrowthBook.isOn.mockReturnValue(false);

    const response = await request(app)
      .get('/premium-endpoint')
      .set('Authorization', `Bearer ${token}`)
      .expect(403);

    // Verify generic message (no flag key)
    expect(response.body.message).toBe('Forbidden');
    expect(response.body.message).not.toContain('premium');
    expect(response.body.message).not.toContain('flag');
  });

  it('should log flag key server-side', async () => {
    mockGrowthBook.isOn.mockReturnValue(false);

    await request(app)
      .get('/premium-endpoint')
      .set('Authorization', `Bearer ${token}`);

    // Verify server-side logging
    expect(mockLogger.warn).toHaveBeenCalledWith(
      'Feature flag denied access',
      expect.objectContaining({
        flagKey: 'premium-feature',
        userId: expect.any(String),
      })
    );
  });
});
```

---

## Compliance

This implementation helps with:

- **OWASP Top 10**: Prevents information disclosure (A01:2021)
- **GDPR**: Doesn't leak user-specific feature access
- **SOC 2**: Proper logging and audit trails
- **PCI DSS**: Doesn't expose system architecture

---

## Summary

✅ **Generic error messages** prevent information disclosure  
✅ **Server-side logging** maintains debuggability  
✅ **Security-first approach** without sacrificing developer experience  
✅ **Compliance-ready** for security audits

**No internal feature flag names are ever exposed to clients.**
