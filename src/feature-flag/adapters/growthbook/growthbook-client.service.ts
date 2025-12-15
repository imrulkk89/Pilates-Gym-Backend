import { GrowthBook } from '@growthbook/growthbook';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Singleton GrowthBook client that initializes once at app startup
 * and receives real-time feature updates via Server-Sent Events (SSE).
 *
 * This eliminates per-request network calls while keeping features up-to-date.
 */
@Injectable()
export class GrowthBookClientService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GrowthBookClientService.name);
  private gb: GrowthBook;
  private readonly apiHost: string;
  private readonly clientKey: string;

  constructor(private readonly configService: ConfigService) {
    this.apiHost = this.configService.get<string>('GROWTHBOOK_API_HOST', {
      infer: true,
    })!;

    this.clientKey = this.configService.get<string>('GROWTHBOOK_CLIENT_KEY', {
      infer: true,
    })!;

    if (!this.apiHost || !this.clientKey) {
      throw new Error(
        'GROWTHBOOK_API_HOST and GROWTHBOOK_CLIENT_KEY must be configured',
      );
    }

    // Create singleton GrowthBook instance
    this.gb = this.createGrowthBookInstance();
  }

  /**
   * Creates a new GrowthBook instance with the current configuration.
   * @param attributes - Optional user/request-specific attributes
   * @returns A new GrowthBook instance
   */
  private createGrowthBookInstance(
    attributes?: Record<string, any>,
  ): GrowthBook<Record<string, any>> {
    const enableDevMode =
      this.configService.get('NODE_ENV', { infer: true }) !== 'production';

    return new GrowthBook({
      apiHost: this.apiHost,
      clientKey: this.clientKey,
      enableDevMode,
      ...(attributes && { attributes }),
    });
  }

  /**
   * Initialize GrowthBook once at app startup.
   * Uses built-in streaming (SSE) for real-time feature updates instead of polling.
   * Falls back to stale features if streaming is unavailable.
   */
  async onModuleInit() {
    try {
      await this.gb.init({
        timeout: 5000,
        streaming: true, // real-time updates via SSE
      });
    } catch (err) {
      this.logger.warn(
        'GrowthBook init failed; continuing with stale/empty features',
        err instanceof Error ? err.stack : String(err),
      );
      // Optional: attempt a quick non-streaming fetch as a best-effort fallback
      // void this.gb.init({ timeout: 1500, streaming: false }).catch(() => undefined);
    }
  }

  /**
   * Clean up GrowthBook instance on app shutdown.
   * The destroy() method automatically closes SSE connections.
   */
  onModuleDestroy() {
    this.gb.destroy();
  }

  /**
   * Create a scoped GrowthBook instance for a specific request.
   * This instance shares the pre-loaded features but has isolated attributes.
   *
   * @param attributes - User/request-specific attributes for feature evaluation
   * @returns A new GrowthBook instance with pre-loaded features and scoped attributes
   */
  createScopedInstance(
    attributes: Record<string, any> = {},
  ): GrowthBook<Record<string, any>> {
    // Create a new instance with the same configuration
    const scopedInstance = this.createGrowthBookInstance(attributes);

    // Copy payload (features + experiments) from the singleton to avoid network call
    // This uses the recommended setPayload() method instead of deprecated setFeatures()
    const payload = this.gb.getPayload();
    if (payload) {
      void scopedInstance.setPayload(payload);
    }

    return scopedInstance;
  }

  /**
   * Get the singleton GrowthBook instance (use with caution).
   * Prefer createScopedInstance() for request-specific feature evaluation.
   */
  getClient(): GrowthBook {
    return this.gb;
  }
}
