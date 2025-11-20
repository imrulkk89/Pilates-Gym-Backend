/**
 * Door Access Module
 * 
 * This module provides a future-proof architecture for managing multiple door access providers.
 * 
 * Architecture:
 * - DoorAccessProvider interface: Common contract for all providers
 * - Provider implementations: VerkadaProvider, KisiProvider (future), etc.
 * - DoorAccessProviderFactory: Maps countries/provider types to provider instances
 * - DoorAccessService: Provider-agnostic service for business logic
 * 
 * Usage:
 * ```typescript
 * // In your service
 * constructor(private readonly doorAccessService: DoorAccessService) {}
 * 
 * // Provision user access
 * await this.doorAccessService.provisionUser(user);
 * 
 * // Revoke user access
 * await this.doorAccessService.revokeUser(user);
 * ```
 */

export { DoorAccessModule } from './door-access.module';
export { DoorAccessService } from './door-access.service';
export { DoorAccessProviderFactory } from './factory/door-access-provider.factory';
export { DoorAccessProvider } from './interfaces/door-access-provider.interface';
export { VerkadaProvider } from './providers/verkada.provider';

