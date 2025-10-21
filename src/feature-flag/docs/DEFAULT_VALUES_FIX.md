# Default Values Fix - isFeatureEnabled

## Bug Identified by CodeRabbit AI

**Issue:** The `isFeatureEnabled` method wasn't respecting the `defaultValue` parameter when features don't exist.

---

## The Problem

### Original Implementation (BUGGY)

```typescript
async isFeatureEnabled(featureKey: string, defaultValue = false): Promise<boolean> {
  return this.gb.isOn(featureKey) ?? defaultValue;
  //            ^^^^ Always returns boolean, never undefined
}
```

### Why It Doesn't Work

**GrowthBook's `isOn()` method signature:**
```typescript
isOn(key: string): boolean  // Always returns true or false
```

**The issue:**
- `isOn()` **always** returns a boolean (`true` or `false`)
- It **never** returns `undefined` or `null`
- The `?? defaultValue` fallback is **never triggered**

### Behavior Examples

```typescript
// Feature exists and is ON
isOn('existing-feature') // Returns: true
// Result: true ✅

// Feature exists and is OFF
isOn('disabled-feature') // Returns: false
// Result: false (ignores defaultValue) ❌

// Feature doesn't exist
isOn('missing-feature') // Returns: false
// Result: false (ignores defaultValue) ❌
```

---

## Real-World Impact

### Scenario 1: New Feature in Development

```typescript
// You haven't created the feature in GrowthBook yet
// You want it enabled by default for testing

@FeatureFlag({
  flagKey: 'new-experimental-feature',
  defaultValue: true  // ← Ignored!
})
async experimentalEndpoint() { ... }
```

**Expected:** Feature enabled (defaultValue: true)  
**Actual:** Feature disabled (isOn returns false) ❌

### Scenario 2: Graceful Degradation

```typescript
// GrowthBook API is down or slow
// You want features to default to "safe" state

const canBook = await service.isFeatureEnabled(
  'booking-enabled',
  true  // ← Safe default: allow bookings
);
```

**Expected:** `true` (safe default)  
**Actual:** `false` (breaks functionality) ❌

### Scenario 3: Feature Rollback

```typescript
// You delete a feature flag from GrowthBook
// You want it to default to "off" for safety

const showBeta = await service.isFeatureEnabled(
  'beta-ui',
  false  // ← Safe default: hide beta UI
);
```

**Expected:** `false` (safe default)  
**Actual:** `false` (works by accident, but for wrong reason) ⚠️

---

## The Solution

### Use `getFeatureValue` Instead

```typescript
async isFeatureEnabled(featureKey: string, defaultValue = false): Promise<boolean> {
  return this.gb.getFeatureValue<boolean>(featureKey, defaultValue);
  //            ^^^^^^^^^^^^^^^^ Properly respects defaultValue
}
```

### How `getFeatureValue` Works

**GrowthBook's `getFeatureValue()` method signature:**
```typescript
getFeatureValue<T>(key: string, defaultValue: T): T
```

**Behavior:**
- If feature exists → returns feature value
- If feature doesn't exist → returns `defaultValue` ✅
- If GrowthBook isn't initialized → returns `defaultValue` ✅
- If API call fails → returns `defaultValue` ✅

---

## Before vs. After

### Test Case 1: Missing Feature

```typescript
// Feature doesn't exist in GrowthBook
await service.isFeatureEnabled('missing-feature', true);
```

| Implementation | Result | Correct? |
|----------------|--------|----------|
| **Before** (`isOn`) | `false` | ❌ Wrong |
| **After** (`getFeatureValue`) | `true` | ✅ Correct |

### Test Case 2: Disabled Feature

```typescript
// Feature exists but is OFF
await service.isFeatureEnabled('disabled-feature', true);
```

| Implementation | Result | Correct? |
|----------------|--------|----------|
| **Before** (`isOn`) | `false` | ✅ Correct |
| **After** (`getFeatureValue`) | `false` | ✅ Correct |

### Test Case 3: Enabled Feature

```typescript
// Feature exists and is ON
await service.isFeatureEnabled('enabled-feature', false);
```

| Implementation | Result | Correct? |
|----------------|--------|----------|
| **Before** (`isOn`) | `true` | ✅ Correct |
| **After** (`getFeatureValue`) | `true` | ✅ Correct |

---

## Use Cases Now Fixed

### ✅ Development Workflow

```typescript
// Create feature flag in code BEFORE creating in GrowthBook
@FeatureFlag({
  flagKey: 'new-feature',
  defaultValue: true  // ← Now works! Enabled for testing
})
async newFeature() { ... }
```

### ✅ Graceful Degradation

```typescript
// If GrowthBook is down, fall back to safe defaults
const isEnabled = await service.isFeatureEnabled(
  'critical-feature',
  true  // ← Now works! Safe default
);
```

### ✅ Progressive Rollout

```typescript
// Start with feature disabled by default
// Gradually enable via GrowthBook targeting
const showNewUI = await service.isFeatureEnabled(
  'new-ui',
  false  // ← Now works! Conservative default
);
```

---

## Testing

### Unit Test: Verify Default Values

```typescript
describe('FeatureFlagService - Default Values', () => {
  it('should use defaultValue when feature does not exist', async () => {
    // Mock: feature doesn't exist
    mockGrowthBook.getFeatureValue.mockReturnValue(true);

    const result = await service.isFeatureEnabled('missing-feature', true);

    expect(result).toBe(true); // ✅ Uses defaultValue
    expect(mockGrowthBook.getFeatureValue).toHaveBeenCalledWith(
      'missing-feature',
      true
    );
  });

  it('should use feature value when feature exists', async () => {
    // Mock: feature exists and is OFF
    mockGrowthBook.getFeatureValue.mockReturnValue(false);

    const result = await service.isFeatureEnabled('existing-feature', true);

    expect(result).toBe(false); // ✅ Uses feature value (not default)
  });
});
```

### Integration Test: GrowthBook Down

```typescript
it('should fall back to defaultValue when GrowthBook is unavailable', async () => {
  // Simulate GrowthBook API failure
  mockGrowthBook.init.mockRejectedValue(new Error('API timeout'));

  const result = await service.isFeatureEnabled('any-feature', true);

  expect(result).toBe(true); // ✅ Graceful degradation
});
```

---

## Migration Notes

### Breaking Changes

**None.** This is a bug fix that makes the API work as documented.

### Behavior Changes

Only affects cases where:
1. Feature flag doesn't exist in GrowthBook
2. `defaultValue` parameter is used

**Most users won't notice any difference** because:
- Existing features continue to work the same
- Only missing features now behave correctly

---

## Summary

| Aspect | Before | After |
|--------|--------|-------|
| **Method used** | `isOn()` | `getFeatureValue<boolean>()` |
| **Respects defaultValue** | ❌ No | ✅ Yes |
| **Missing features** | ❌ Always false | ✅ Uses default |
| **Existing features** | ✅ Works | ✅ Works |
| **API compatibility** | ✅ Same | ✅ Same |

---

## Credits

**Issue identified by:** CodeRabbit AI  
**Severity:** 🟠 Major  
**Status:** ✅ Fixed  
**Version:** 2.2.0
