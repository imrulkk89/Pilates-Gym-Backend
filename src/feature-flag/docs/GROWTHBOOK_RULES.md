# GrowthBook Targeting Rules Reference

Quick reference for creating targeting rules in GrowthBook dashboard.

## Basic Operators

### Equality
```javascript
{ "country": "US" }  // country equals "US"
```

### In Array
```javascript
{ "country": { "$in": ["US", "UK", "AU"] } }  // country is one of these
```

### Not In Array
```javascript
{ "country": { "$nin": ["US", "UK"] } }  // country is not one of these
```

### Greater Than / Less Than
```javascript
{ "age": { "$gt": 18 } }   // age > 18
{ "age": { "$gte": 18 } }  // age >= 18
{ "age": { "$lt": 65 } }   // age < 65
{ "age": { "$lte": 65 } }  // age <= 65
```

### Regex Match
```javascript
{ "email": { "$regex": "@pronto-pilates\\.com$" } }  // email ends with @pronto-pilates.com
```

### Exists
```javascript
{ "subscriptionStatus": { "$exists": true } }  // has subscriptionStatus attribute
```

---

## Common Patterns

### 1. Country-Based Targeting

**Single Country:**
```javascript
{
  "condition": { "country": "AU" },
  "force": true
}
```

**Multiple Countries:**
```javascript
{
  "condition": { "country": { "$in": ["US", "UK", "AU", "NZ"] } },
  "force": true
}
```

**Exclude Countries:**
```javascript
{
  "condition": { "country": { "$nin": ["CN", "RU"] } },
  "force": true
}
```

---

### 2. Subscription Status-Based

**Active Users Only:**
```javascript
{
  "condition": { "subscriptionStatus": "active" },
  "force": true
}
```

**Active or In Trial:**
```javascript
{
  "condition": { "subscriptionStatus": { "$in": ["active", "in_trial"] } },
  "force": true
}
```

**Exclude Canceled:**
```javascript
{
  "condition": { "subscriptionStatus": { "$ne": "canceled" } },
  "force": true
}
```

---

### 3. Specific Users (Beta Testing)

**By User ID:**
```javascript
{
  "condition": { "userId": { "$in": ["user123", "user456", "user789"] } },
  "force": true
}
```

**By Email:**
```javascript
{
  "condition": { "email": { "$in": ["test@example.com", "beta@example.com"] } },
  "force": true
}
```

**Internal Team (Email Domain):**
```javascript
{
  "condition": { "email": { "$regex": "@pronto-pilates\\.com$" } },
  "force": true
}
```

---

### 4. Gradual Rollout

**10% of Users:**
```javascript
{
  "condition": {},  // All users
  "coverage": 0.1,  // 10%
  "force": true
}
```

**50% of Active Users:**
```javascript
{
  "condition": { "subscriptionStatus": "active" },
  "coverage": 0.5,  // 50%
  "force": true
}
```

---

### 5. Combined Conditions (AND)

**Active Users in US:**
```javascript
{
  "condition": {
    "$and": [
      { "subscriptionStatus": "active" },
      { "country": "US" }
    ]
  },
  "force": true
}
```

**VIP Users in Specific Countries:**
```javascript
{
  "condition": {
    "$and": [
      { "subscriptionStatus": "active" },
      { "country": { "$in": ["US", "UK", "AU"] } }
    ]
  },
  "force": true
}
```

---

### 6. Combined Conditions (OR)

**Active Users OR Specific Country:**
```javascript
{
  "condition": {
    "$or": [
      { "subscriptionStatus": "active" },
      { "country": "AU" }
    ]
  },
  "force": true
}
```

**Beta Testers OR Internal Team:**
```javascript
{
  "condition": {
    "$or": [
      { "isBetaTester": true },
      { "email": { "$regex": "@pronto-pilates\\.com$" } }
    ]
  },
  "force": true
}
```

---

### 7. New Users

**Users Created in Last 30 Days:**
```javascript
{
  "condition": { "isNewUser": true },
  "force": true
}
```

Note: `isNewUser` must be computed in `extractAttributes`:
```typescript
extractAttributes: (request) => ({
  isNewUser: Date.now() - new Date(request.user.createdAt).getTime() < 30 * 24 * 60 * 60 * 1000
})
```

---

### 8. Complex Nested Conditions

**Active Users in US/UK OR Trial Users Anywhere:**
```javascript
{
  "condition": {
    "$or": [
      {
        "$and": [
          { "subscriptionStatus": "active" },
          { "country": { "$in": ["US", "UK"] } }
        ]
      },
      { "subscriptionStatus": "in_trial" }
    ]
  },
  "force": true
}
```

**New Active Users in Australia:**
```javascript
{
  "condition": {
    "$and": [
      { "subscriptionStatus": "active" },
      { "country": "AU" },
      { "isNewUser": true }
    ]
  },
  "force": true
}
```

---

### 9. Studio-Specific Features

**Specific Studio:**
```javascript
{
  "condition": { "studioId": "studio_123" },
  "force": true
}
```

**Multiple Studios:**
```javascript
{
  "condition": { "studioId": { "$in": ["studio_1", "studio_2", "studio_3"] } },
  "force": true
}
```

---

### 10. Time-Based (Using Custom Attributes)

**Weekend Users:**
```javascript
{
  "condition": { "isWeekend": true },
  "force": true
}
```

Note: Compute in `extractAttributes`:
```typescript
extractAttributes: (request) => ({
  isWeekend: [0, 6].includes(new Date().getDay())
})
```

---

## Multiple Rules (Priority Order)

GrowthBook evaluates rules **top to bottom**. First matching rule wins.

### Example: Tiered Rollout

```javascript
// Rule 1: VIP users - 100%
{
  "condition": { "subscriptionStatus": "active" },
  "force": true
}

// Rule 2: Trial users - 50%
{
  "condition": { "subscriptionStatus": "in_trial" },
  "coverage": 0.5,
  "force": true
}

// Rule 3: All other users - 10%
{
  "condition": {},
  "coverage": 0.1,
  "force": true
}
```

---

## A/B Testing

### Simple A/B Test (50/50 Split)

```javascript
{
  "condition": {},
  "variations": [
    { "value": "control", "weight": 0.5 },
    { "value": "variant", "weight": 0.5 }
  ]
}
```

### A/B/C Test

```javascript
{
  "condition": {},
  "variations": [
    { "value": "control", "weight": 0.33 },
    { "value": "variantA", "weight": 0.33 },
    { "value": "variantB", "weight": 0.34 }
  ]
}
```

---

## Testing Tips

### 1. Test with Specific User

Add a rule at the top:
```javascript
{
  "condition": { "email": "your-test-email@example.com" },
  "force": true
}
```

### 2. Test with Header

Send custom header:
```bash
curl -H "x-country: AU" \
     -H "Authorization: Bearer <token>" \
     http://localhost:3000/api/endpoint
```

### 3. Override for Development

```javascript
{
  "condition": { "email": { "$regex": "@pronto-pilates\\.com$" } },
  "force": true
}
```

---

## Common Mistakes

### ❌ Wrong: Using $eq explicitly
```javascript
{ "country": { "$eq": "US" } }  // Unnecessary
```

### ✅ Correct: Direct equality
```javascript
{ "country": "US" }  // Simpler
```

---

### ❌ Wrong: Forgetting regex escaping
```javascript
{ "email": { "$regex": "@example.com$" } }  // Matches any char before @
```

### ✅ Correct: Escape special characters
```javascript
{ "email": { "$regex": "@example\\.com$" } }  // Matches literal dot
```

---

### ❌ Wrong: Using AND when OR is needed
```javascript
{
  "$and": [
    { "country": "US" },
    { "country": "UK" }  // Can't be both!
  ]
}
```

### ✅ Correct: Use OR or $in
```javascript
{ "country": { "$in": ["US", "UK"] } }
```

---

## Quick Reference Table

| Operator | Example | Description |
|----------|---------|-------------|
| `$in` | `{ "country": { "$in": ["US", "UK"] } }` | Value in array |
| `$nin` | `{ "country": { "$nin": ["CN"] } }` | Value not in array |
| `$gt` | `{ "age": { "$gt": 18 } }` | Greater than |
| `$gte` | `{ "age": { "$gte": 18 } }` | Greater than or equal |
| `$lt` | `{ "age": { "$lt": 65 } }` | Less than |
| `$lte` | `{ "age": { "$lte": 65 } }` | Less than or equal |
| `$ne` | `{ "tier": { "$ne": "free" } }` | Not equal |
| `$regex` | `{ "email": { "$regex": "pattern" } }` | Regex match |
| `$exists` | `{ "field": { "$exists": true } }` | Field exists |
| `$and` | `{ "$and": [cond1, cond2] }` | All conditions true |
| `$or` | `{ "$or": [cond1, cond2] }` | Any condition true |
| `$not` | `{ "$not": { "country": "US" } }` | Negate condition |

---

For more details, see [GrowthBook Targeting Documentation](https://docs.growthbook.io/features/targeting)
