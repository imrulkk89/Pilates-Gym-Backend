# Door Access Provider Module

A future-proof, extensible architecture for managing multiple door access providers using the composition pattern.

## Architecture Overview

```
┌─────────────────────────────────────────────────────────┐
│           DoorAccessService (Business Logic)            │
│  - provisionUser()                                      │
│  - revokeUser()                                         │
└────────────────────┬────────────────────────────────────┘
                     │
                     ▼
┌─────────────────────────────────────────────────────────┐
│      DoorAccessProviderFactory (Provider Resolver)      │
│  - getProviderByCountry()                              │
│  - getProviderByType()                                 │
│  - Loads mappings from database                        │
└────────────────────┬────────────────────────────────────┘
                     │
        ┌────────────┼────────────┐
        ▼            ▼            ▼
┌─────────────┐ ┌─────────────┐ ┌─────────────┐
│ Verkada     │ │ Kisi        │ │ HID         │
│ Provider    │ │ Provider    │ │ Provider    │
│ (Current)   │ │ (Future)    │ │ (Future)    │
└─────────────┘ └─────────────┘ └─────────────┘
```

## Components

### 1. DoorAccessProvider Interface

Defines the minimal contract that all providers must implement:

- `provisionUser(user): Promise<boolean>` - Grants user door access
- `revokeUser(user): Promise<boolean>` - Revokes user door access

### 2. Provider Implementations

Each provider (Verkada, Kisi, HID, etc.) implements the `DoorAccessProvider` interface.

**Current Implementation:**
- `VerkadaProvider` - Handles Verkada door access operations

**Future Implementations:**
- `KisiProvider` - Can be added by implementing the interface
- `HidProvider` - Can be added by implementing the interface
- `DormakabaProvider` - Can be added by implementing the interface

### 3. DoorAccessProviderFactory

Maps countries/provider types to provider instances:

- Loads mappings from the `DoorAccessProvider` database table on module initialization
- Provides `getProviderByCountry(countryCode)` - Resolves provider by country code
- Provides `getProviderByType(providerType)` - Resolves provider by provider type
- Supports dynamic reloading via `reloadMappings()`

### 4. DoorAccessService

Provides a clean, provider-agnostic interface for business logic:

- `provisionUser(user)` - Automatically resolves the correct provider and provisions access
- `revokeUser(user)` - Automatically resolves the correct provider and revokes access

## Usage

### In Business Logic (Recommended)

```typescript
import { DoorAccessService } from 'src/door-access';

@Injectable()
export class MyService {
  constructor(
    private readonly doorAccessService: DoorAccessService,
  ) {}

  async handleUserSignup(user: UserWithDoorAccessProvider) {
    // Automatically uses the correct provider based on user's country
    await this.doorAccessService.provisionUser(user);
  }

  async handleUserCancellation(user: UserWithDoorAccessProvider) {
    // Automatically uses the correct provider based on user's country
    await this.doorAccessService.revokeUser(user);
  }
}
```

### Direct Provider Access (Advanced)

```typescript
import { DoorAccessProviderFactory } from 'src/door-access';

@Injectable()
export class MyService {
  constructor(
    private readonly providerFactory: DoorAccessProviderFactory,
  ) {}

  async handleCustomOperation() {
    // Get provider by country
    const provider = this.providerFactory.getProviderByCountry('SG');
    
    // Or get provider by type
    const verkadaProvider = this.providerFactory.getProviderByType(
      DoorAccessProviderType.VERKADA
    );
  }
}
```

## Adding a New Provider

1. **Create the provider class** implementing `DoorAccessProvider`:

```typescript
// src/door-access/providers/kisi.provider.ts
import { Injectable } from '@nestjs/common';
import { DoorAccessProvider } from '../interfaces/door-access-provider.interface';

@Injectable()
export class KisiProvider implements DoorAccessProvider {
  async provisionUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    // Implementation
  }

  async revokeUser(user: UserWithDoorAccessProvider): Promise<boolean> {
    // Implementation
  }
}
```

2. **Register in DoorAccessModule**:

```typescript
// src/door-access/door-access.module.ts
import { KisiProvider } from './providers/kisi.provider';

@Module({
  providers: [
    VerkadaProvider,
    KisiProvider, // Add here
    DoorAccessProviderFactory,
    DoorAccessService,
  ],
  // ...
})
```

3. **Register in Factory**:

```typescript
// src/door-access/factory/door-access-provider.factory.ts
constructor(
  private readonly verkadaProvider: VerkadaProvider,
  private readonly kisiProvider: KisiProvider, // Add here
) {}

// In loadProviderMappings():
this.providerInstances.set(DoorAccessProviderType.KISI, this.kisiProvider);
```

4. **Add to Prisma Schema** (if needed):

```prisma
enum DoorAccessProviderType {
  KISI
  VERKADA
  HID
  // Add new types here
}
```

5. **Configure in Database**:

Insert a record in the `DoorAccessProvider` table for countries that should use the new provider.

## Database Configuration

Provider mappings are stored in the `DoorAccessProvider` table:

```sql
INSERT INTO "DoorAccessProvider" (country_id, name, config)
VALUES (
  (SELECT id FROM "Country" WHERE country_code = 'SG'),
  'VERKADA',
  '{"group_id": "abc123", "api_region": "api.sg"}'::jsonb
);
```

The factory automatically loads these mappings on module initialization.

## Benefits

1. **Extensibility**: Add new providers without modifying existing code
2. **Testability**: Easy to mock providers for testing
3. **Maintainability**: Clear separation of concerns
4. **Flexibility**: Dynamic provider resolution based on database configuration
5. **Type Safety**: TypeScript interfaces ensure contract compliance

## Migration Notes

The old `VerkadaService` has been refactored to `VerkadaProvider` implementing the `DoorAccessProvider` interface. The `VerkadaModule` is kept for backward compatibility but is no longer used in the main application flow.

All business logic should now use `DoorAccessService` instead of directly accessing provider implementations.

