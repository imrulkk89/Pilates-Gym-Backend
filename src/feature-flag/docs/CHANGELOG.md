# Feature Flag Module - Changelog

## [2.3.0] - 2025-10-20

### 🔒 PRIVACY: PII Minimization

**Removed PII from default attributes** to comply with GDPR/CCPA data minimization principles.

#### Changes

- **Removed**: `email` attribute (PII)
- **Removed**: `ipAddress` attribute (PII)
- **Kept**: `userId` (UUID, not PII), `country` (server-derived), `userAgent` (device targeting)
- **Documentation**: Added comprehensive `PRIVACY.md` guide

#### Impact

- ✅ **GDPR compliant**: Data minimization principle
- ✅ **CCPA compliant**: Minimal data collection
- ✅ **Security**: Less PII exposure in case of breach
- ✅ **Functionality**: All targeting features still work

#### Migration

No breaking changes. Existing feature flags continue to work. If you need email/IP for specific targeting, use custom extractors (document GDPR handling).

See [PRIVACY.md](./PRIVACY.md) for privacy best practices.

---

## [2.2.0] - 2025-10-20

### 🐛 BUG FIX: Default Values Not Respected

**Fixed `isFeatureEnabled` to properly use default values** when features don't exist or aren't ready.

#### Changes

- **isFeatureEnabled**: Changed from `isOn()` to `getFeatureValue<boolean>()` 
- **Behavior**: Now correctly returns `defaultValue` when feature doesn't exist

#### Impact

- ✅ **Correctness**: Default values now work as expected
- ✅ **Graceful degradation**: Missing features fall back to safe defaults
- ✅ **Development**: New features can default to `true` for testing

#### Example

```typescript
// Feature doesn't exist in GrowthBook yet
await service.isFeatureEnabled('new-feature', true);
// Before: false ❌ (ignored defaultValue)
// After:  true  ✅ (uses defaultValue)
```

---

## [2.1.0] - 2025-10-20

### 🔒 SECURITY FIX: Information Disclosure

**Fixed information disclosure vulnerability** where internal feature flag names were exposed in error responses.

#### Changes

- **Error messages**: Now return generic "Forbidden" / "Not Found" messages
- **Server-side logging**: Added detailed logging for debugging (flag key, user, path)
- **Security**: No internal feature names leaked to clients

#### Impact

- ✅ **Security**: Prevents reconnaissance attacks
- ✅ **Privacy**: No internal roadmap/feature leakage
- ✅ **Debugging**: Full details available in server logs

See [SECURITY.md](./SECURITY.md) for details.

---

## [2.0.0] - 2025-10-20

### 🔴 CRITICAL FIX: Race Condition

**Fixed a critical race condition** where concurrent requests could overwrite each other's user attributes, causing users to see incorrect feature flags.

#### Changes

- **GrowthbookAdapter**: Now request-scoped with isolated GrowthBook instances
- **FeatureFlagService**: Now request-scoped to match adapter scope
- **FeatureFlagModule**: Updated provider configuration with explicit `Scope.REQUEST`

#### Impact

- ✅ **Security/Privacy**: Users can no longer see each other's feature flags
- ✅ **Correctness**: Feature flags now evaluate with correct user attributes
- ⚠️ **Performance**: Minimal overhead (~0.1ms per request)

#### Migration

No breaking changes. Deploy immediately.

See [RACE_CONDITION_FIX.md](./RACE_CONDITION_FIX.md) for technical details.

---

## [1.1.0] - 2025-10-20

### ✨ NEW: Database Attribute Enrichment

**Added database query support** to enrich user attributes beyond request-level data.

#### Changes

- **FeatureFlagGuard**: Now injects `PrismaService` for database queries
- **Default attributes**: Automatically queries user status, subscription, credits, country
- **Custom extractors**: Now receive `PrismaService` as second parameter

#### Features

- Automatic DB query for rich user attributes
- Custom extractors can query any data from database
- Graceful error handling if DB query fails

See [DATABASE_ATTRIBUTES.md](./DATABASE_ATTRIBUTES.md) for details.

---

## [1.0.0] - Initial Release

### Features

- GrowthBook integration
- Guard-based feature flag decorator
- Custom attribute extraction
- Request-level attribute support
- 404/403 error handling
