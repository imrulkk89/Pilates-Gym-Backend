import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import {
  catchError,
  firstValueFrom,
  from,
  of,
  switchMap,
  throwError,
} from 'rxjs';
import { AxiosError } from 'axios';
import Bottleneck from 'bottleneck';
import { VERKADA_ENDPOINTS } from './constants/endpoints';
import { VERKADA_RATE_LIMITS } from './constants/rate-limits';
import { UserWithDoorAccessProvider } from 'src/users/types';
import { DoorAccessProviderType } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { LoggerService } from 'src/common/lib/logger.service';
import { RateLimiterService } from 'src/common/lib/rate-limiter.service';
import { parseConfigInt } from 'src/helpers/config-parser';
import { UnlockDoorRequestParams } from 'src/door-access/types/unlock-door-params.interface';

export interface CreateVerkadaMemberPayload {
  external_id: string;
  first_name: string;
  last_name: string;
  email: string;
  phone?: string;
}

@Injectable()
export class VerkadaService {
  private readonly logger = new Logger(VerkadaService.name);
  private apiKey: string;
  private endpoint: string;
  private token: string | null = null;
  private tokenExpiresAt: number | null = null;
  private readonly TOKEN_VALIDITY_MS = 30 * 60 * 1000; // 30 minutes in milliseconds
  private tokenRefreshPromise: Promise<string> | null = null;
  private readonly rateLimiter: Bottleneck;

  constructor(
    configService: ConfigService,
    private readonly prismaService: PrismaService,
    private readonly httpService: HttpService,
    private readonly loggerService: LoggerService,
    private readonly rateLimiterService: RateLimiterService,
  ) {
    // Rate limiter: 300 requests per minute (Verkada's limit)
    // Can be overridden via environment variables for testing or if limits change
    const maxRequests = parseConfigInt(
      configService.get<string>('VERKADA_RATE_LIMIT_MAX_REQUESTS'),
      VERKADA_RATE_LIMITS.MAX_REQUESTS,
    );
    const windowMs = parseConfigInt(
      configService.get<string>('VERKADA_RATE_LIMIT_WINDOW_MS'),
      VERKADA_RATE_LIMITS.WINDOW_MS,
    );
    const maxConcurrent = parseConfigInt(
      configService.get<string>('VERKADA_RATE_LIMIT_MAX_CONCURRENT'),
      VERKADA_RATE_LIMITS.MAX_CONCURRENT,
    );

    this.rateLimiter = this.rateLimiterService.getLimiter('verkada', {
      maxRequests,
      windowMs,
      maxConcurrent,
    });
    this.apiKey = configService.get<string>('VERKADA_API_KEY');
    if (!this.apiKey) {
      throw new Error('VERKADA_API_KEY is not configured');
    }
    const verkadaApiRegion = configService.get<string>('VERKADA_API_REGION');
    this.endpoint = `https://${verkadaApiRegion}.verkada.com`;
  }

  // ==================== PUBLIC METHODS ====================

  /**
   * Set up user in verkada system creating a Verkada member (if needed) and adding them to the access group.
   * Updates verkada_id in user record after successful member creation.
   * This handles all Verkada-specific logic internally: finding/creating member, adding to group.
   *
   * @param user - User object with country and door_access_provider relation
   * @returns Promise that resolves to:
   *   - `string` (verkada_id) when access was successfully granted
   *   - `null` when the provider is not VERKADA (no action taken)
   * @throws Error when:
   *   - No door access provider is configured for the user's country
   *   - group_id is missing from the Verkada provider config (misconfiguration)
   *   - Verkada API operations fail (member creation, adding to access group, etc.)
   * All thrown errors are captured by Sentry with appropriate transaction names.
   */
  async setupVerkadaUserAccess(
    user: UserWithDoorAccessProvider,
  ): Promise<string | null> {
    const doorAccessProvider = user.country?.door_access_provider;
    if (!doorAccessProvider) {
      throw new Error(
        `No door access provider found for country - ${user.country?.name || '-'} for user  id - ${user.id}`,
      );
    }

    // Only proceed if Verkada is the door access provider
    if (doorAccessProvider?.name !== DoorAccessProviderType.VERKADA) {
      return null;
    }

    try {
      const config = doorAccessProvider.config as Record<string, any> | null;
      const groupId = config?.['group_id'];

      if (!groupId) {
        const error = new Error(
          `No group ID found for Verkada access provider for user id - ${user.id} in country - ${user.country?.name || '-'}`,
        );
        this.loggerService.exception(this.logger, error, {
          transactionName: 'Verkada - addUserToAccessGroup error',
        });
        throw error;
      }

      // if user.verkada_id exists, user already exists in Verkada - directly add to access group
      if (user.verkada_id) {
        // addUserToAccessGroup throws on failure, so if we reach here, the operation succeeded
        await this.addUserToAccessGroup(groupId, user.id);
        return user.verkada_id;
      }

      // If user.verkada_id doesn't exist, create user first and add to access group
      const verkadaMemberData: CreateVerkadaMemberPayload = {
        external_id: user.id,
        first_name: this.sanitizeName(user.first_name),
        last_name: this.sanitizeName(user.last_name || ''),
        email: user.email,
        phone: user.phone,
      };

      const verkadaMember = await this.createVerkadaMemberAndAddToAccessGroup(
        verkadaMemberData,
        groupId,
      );

      if (!verkadaMember) {
        throw new Error(
          `Verkada member creation unsuccessful for user  id - ${user.id}`,
        );
      }

      const updatedUser = await this.prismaService.user.update({
        where: { id: user.id },
        data: {
          verkada_id: verkadaMember.user_id,
        },
      });

      if (!updatedUser) {
        throw new Error(
          `Verkada member creation unsuccessful for user  id - ${user.id}`,
        );
      }
      return verkadaMember.user_id;
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada - addUserToAccessGroup error',
      });
      throw error;
    }
  }

  async createVerkadaMemberAndAddToAccessGroup(
    payload: CreateVerkadaMemberPayload,
    groupId?: string,
  ): Promise<any> {
    const { external_id } = payload;

    // Fetch member from Verkada by external_id, if they already exist
    let verkadaMember = null;
    const existingMember = await this.getVerkadaMember(external_id);

    if (existingMember) {
      verkadaMember = existingMember;
    } else {
      // Create new Verkada user
      // external_id is required, other fields are optional
      verkadaMember = await this.createVerkadaMember(payload);
    }

    // Add user to access group if groupId is provided
    if (groupId && verkadaMember) {
      // addUserToAccessGroup throws on failure, so if we reach here, the operation succeeded
      await this.addUserToAccessGroup(groupId, verkadaMember.external_id);
    }

    return verkadaMember;
  }

  async getVerkadaMember(external_id: string): Promise<any> {
    return await this.request(VERKADA_ENDPOINTS.CORE_USER, {
      method: 'GET',
      query: { external_id },
    });
  }

  async createVerkadaMember(payload: CreateVerkadaMemberPayload): Promise<any> {
    return await this.request(VERKADA_ENDPOINTS.CORE_USER, {
      method: 'POST',
      body: payload,
    });
  }

  async updateVerkadaMember(
    externalId: string,
    data: { first_name?: string; last_name?: string; email?: string },
  ): Promise<any> {
    return await this.request(VERKADA_ENDPOINTS.CORE_USER, {
      method: 'PUT',
      query: { external_id: externalId },
      body: data,
    });
  }

  /**
   * Adds a user to a Verkada access group
   * This is typically used when user first signup, reactivating memberships or unpausing subscriptions
   * @param groupId - The Verkada access group ID
   * @param externalId - The user's external ID (Pronto user ID as string)
   * @returns The result from Verkada API, or throws if the operation failed
   * @throws Error if the operation fails (e.g., 400/404 status, null response, or invalid configuration)
   */
  async addUserToAccessGroup(
    groupId: string,
    externalId: string,
  ): Promise<any> {
    if (!groupId || !externalId) {
      throw new Error(
        'groupId, external_id are required to add user to Verkada access group',
      );
    }

    try {
      const result = await this.request(
        VERKADA_ENDPOINTS.ACCESS_GROUPS_ADD_USER,
        {
          method: 'PUT',
          query: {
            group_id: groupId,
          },
          body: {
            external_id: externalId,
          },
        },
      );

      // Note: PUT requests should throw on 400/404 errors, so if we reach here,
      // the operation succeeded. Null/undefined is acceptable for 204 No Content responses.
      // However, if result is null and we expected data, it might indicate an issue.
      // We'll allow null as valid for 204 responses but validate otherwise.
      if (result === undefined) {
        throw new Error(
          `Failed to add user to Verkada access group: unexpected undefined response. groupId: ${groupId}, external_id: ${externalId}, endpoint: ${this.endpoint}`,
        );
      }

      return result;
    } catch (error: any) {
      // Handle idempotent case: user already in group (400 error with "User already a member" message)
      const isAlreadyMember =
        error?.status === 400 &&
        error?.data?.message === 'User already a member';

      if (isAlreadyMember) {
        // User is already in group - this is a success case (idempotent operation)
        // Silently ignore and continue
        return { success: true, alreadyExists: true };
      }

      // Enhance error with context if not already present
      if (error) {
        const upstreamMessage = error?.message || 'Unknown error';
        const enhancedError = new Error(
          `Failed to add user to Verkada access group (${upstreamMessage}). groupId: ${groupId}, external_id: ${externalId}, endpoint: ${this.endpoint}`,
        );
        (enhancedError as any).cause = error;
        (enhancedError as any).status = error.status;
        throw enhancedError;
      }
      throw error;
    }
  }

  /**
   * Removes a user from a Verkada access group
   * @param groupId - The Verkada access group ID
   * @param externalId - The user's external ID (Pronto user ID as string)
   * @returns The result from Verkada API, or throws if the operation failed
   * @throws Error if the operation fails
   */
  async removeUserFromAccessGroup(
    groupId: string,
    externalId: string,
  ): Promise<any> {
    if (!groupId || !externalId) {
      throw new Error(
        'groupId, external_id are required to remove user from Verkada access group',
      );
    }

    try {
      // Verkada DELETE endpoint for removing user from access group
      const result = await this.request(
        VERKADA_ENDPOINTS.ACCESS_GROUPS_ADD_USER,
        {
          method: 'DELETE',
          query: {
            group_id: groupId,
            external_id: externalId,
          },
        },
      );

      return result;
    } catch (error: any) {
      if (error) {
        const upstreamMessage = error?.message || 'Unknown error';
        const enhancedError = new Error(
          `Failed to remove user from Verkada access group (${upstreamMessage}). groupId: ${groupId}, external_id: ${externalId}, endpoint: ${this.endpoint}`,
        );
        (enhancedError as any).cause = error;
        (enhancedError as any).status = error.status;
        throw enhancedError;
      }
      throw error;
    }
  }

  /**
   * Unlocks a door via Verkada API
   * @param doorId - The Verkada door ID
   * @param externalId - The user's external ID (Pronto user ID as string)
   * @returns The result from Verkada API, or throws if the operation failed
   * @throws Error if the operation fails
   */
  async unlockDoor(params: UnlockDoorRequestParams): Promise<any> {
    try {
      const { doorId, user } = params;

      if (!user.verkada_id) {
        this.loggerService.warn(
          this.logger,
          `Verkada user ID not found for user ${user.id} during unlock door operation, provisioning user...`,
          {
            transactionName: 'Verkada - unlockDoor error',
            context: {
              unlock: {
                ...params,
              },
            },
          },
        );
        const verkadaId = await this.setupVerkadaUserAccess(user);
        if (!verkadaId) {
          this.loggerService.error(
            this.logger,
            `Failed to provision user during unlock door operation for user ${user.id} in Verkada`,
            {
              transactionName: 'Verkada - unlockDoor error',
              context: {
                unlock: {
                  ...params,
                },
              },
            },
          );
        } else {
          // Update the local user object with the new verkada_id
          user.verkada_id = verkadaId;
        }
      }

      return await this.request(VERKADA_ENDPOINTS.UNLOCK_DOOR, {
        method: 'POST',
        body: {
          door_id: doorId,
          ...(user.verkada_id
            ? { user_id: user.verkada_id }
            : { external_id: user.id }),
        },
      });
    } catch (error: any) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada - unlockDoor error',
      });
      throw error;
    }
  }

  // ==================== PRIVATE METHODS ====================

  /**
   * Strips characters that Verkada rejects from names.
   * Keeps letters (any script), digits, and spaces.
   */
  private sanitizeName(name: string): string {
    return name
      .replace(/[^\p{L}\p{N}\s]/gu, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private async request(
    endpoint: string,
    {
      method = 'GET',
      body = null,
      query = null,
    }: { method?: string; body?: any; query?: any } = {},
  ): Promise<any> {
    this.logger.debug(`[Verkada] Starting request to ${endpoint}`);
    const startTime = Date.now();

    // Always get a valid token before making the request
    this.logger.debug(`[Verkada] Getting token...`);
    const tokenStartTime = Date.now();
    const token = await this.getValidToken();
    this.logger.debug(
      `[Verkada] Token obtained in ${Date.now() - tokenStartTime}ms`,
    );

    let url = `${this.endpoint}/${endpoint}`;

    if (query) {
      const params = new URLSearchParams();
      Object.keys(query).forEach((key) => {
        if (query[key] != null) {
          params.append(key, String(query[key]));
        }
      });
      const queryString = params.toString();
      if (queryString) {
        url += `?${queryString}`;
      }
    }

    const options: any = {
      method,
      url,
      headers: {
        'x-verkada-auth': token,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    };

    if (body) options.data = body;

    try {
      this.logger.debug(`[Verkada] Making ${method} request to ${url}`);
      const requestStartTime = Date.now();

      // Wrap the request with rate limiter
      const makeRequest = async () => {
        return await firstValueFrom(
          this.httpService.request(options).pipe(
            catchError((error: AxiosError) => {
              const status = error.response?.status;

              // Handle 429 Rate Limit errors with logging
              if (status === 429) {
                const retryAfterHeader =
                  error.response?.headers?.['retry-after'];
                const retryAfterSeconds = retryAfterHeader
                  ? parseInt(retryAfterHeader, 10)
                  : null;

                // Use shared rate limit error handler - convert async call to Observable
                return from(
                  this.rateLimiterService.handleRateLimitError(
                    'verkada',
                    error,
                    {
                      endpoint,
                      method,
                      url,
                      isInternal: false,
                      retryAfterSeconds,
                      responseData: error.response?.data,
                      logger: this.logger,
                    },
                  ),
                ).pipe(
                  switchMap(() => throwError(() => error)), // This won't execute since handleRateLimitError throws
                );
              }

              // Only allow silent handling of 404/400 for GET requests (user not found is expected)
              // For mutating operations (PUT/POST/DELETE/PATCH), these indicate real errors
              const isGetRequest = method.toUpperCase() === 'GET';

              if ((status === 404 || status === 400) && isGetRequest) {
                // Return null for 404/400 errors on GET requests to allow callers to handle gracefully
                return of({ data: null, status });
              }

              // For mutating operations or other errors, throw and report to Sentry
              const verkadaMessage =
                (error.response?.data as any)?.message ||
                error.message ||
                'Unknown error';
              const fullError = new Error(
                `Verkada ${method} ${endpoint} failed (${status}): ${verkadaMessage}`,
              );
              (fullError as any).cause = error;
              (fullError as any).status = status;
              return throwError(() => fullError);
            }),
          ),
        );
      };

      // Apply rate limiting to the request with immediate rejection if limit exceeded
      let result: any;
      try {
        result = await this.rateLimiterService.scheduleWithImmediateReject(
          'verkada',
          this.rateLimiter,
          () => makeRequest(),
        );
      } catch (rateLimitError: any) {
        // Handle rate limiter 429 errors (internal rate limiting)
        if (rateLimitError?.statusCode === 429) {
          // Use shared rate limit error handler
          await this.rateLimiterService.handleRateLimitError(
            'verkada',
            rateLimitError,
            {
              endpoint,
              method,
              url,
              isInternal: true,
              logger: this.logger,
            },
          );
        }
        // Re-throw other errors
        throw rateLimitError;
      }

      this.logger.debug(
        `[Verkada] Request completed in ${Date.now() - requestStartTime}ms`,
      );

      // Allow 204 (No Content), 404 (Not Found), and 400 (Bad Request) to have no data
      // Note: 404/400 should only reach here for GET requests (handled above)
      if (!result?.data && ![204, 404, 400].includes(result?.status)) {
        throw new Error('Verkada result is undefined');
      }

      // NOTE: Verkada DELETE requests return no data
      // Return null for 404/400 errors on GET requests to allow graceful handling by callers
      this.logger.debug(
        `[Verkada] Total request time: ${Date.now() - startTime}ms`,
      );
      return result?.data;
    } catch (error) {
      this.logger.error(
        `[Verkada] Request failed after ${Date.now() - startTime}ms`,
      );
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada Request error',
      });
      throw error;
    }
  }

  /**
   * Ensures always a valid token is available, refreshing if necessary
   * @returns A valid authentication token
   */
  async getValidToken(): Promise<string> {
    this.logger.debug(`[Verkada] getValidToken called`);
    const now = Date.now();
    const isTokenExpired =
      !this.token || !this.tokenExpiresAt || now >= this.tokenExpiresAt;

    if (isTokenExpired) {
      this.logger.debug(`[Verkada] Token expired, refreshing...`);
      if (this.tokenRefreshPromise) {
        this.logger.debug(`[Verkada] Waiting for existing token refresh`);
        return await this.tokenRefreshPromise;
      }
      this.tokenRefreshPromise = this.getToken().finally(() => {
        this.tokenRefreshPromise = null;
      });
      return await this.tokenRefreshPromise;
    }

    this.logger.debug(`[Verkada] Using existing token`);
    return this.token;
  }

  /**
   * Fetches a new authentication token from Verkada API
   * Documentation: https://apidocs.verkada.com/reference/postloginapikeyviewv2
   * Endpoint: POST https://{region}.verkada.com/token
   * @returns The authentication token
   */
  private async getToken(): Promise<string> {
    const verkadaApiDomain = this.endpoint;
    const url = `${verkadaApiDomain}/${VERKADA_ENDPOINTS.TOKEN}`;

    const options: any = {
      method: 'POST',
      url,
      headers: {
        'x-api-key': this.apiKey,
        Accept: 'application/json',
      },
    };

    try {
      this.logger.debug(`[Verkada] Fetching token from ${url}`);
      const tokenStartTime = Date.now();

      const result = await firstValueFrom(
        this.httpService.request(options).pipe(
          catchError(async (error: AxiosError) => {
            const status = error.response?.status;
            const verkadaMessage =
              (error.response?.data as any)?.message ||
              error.message ||
              'Unknown error';
            const fullError = new Error(
              `Failed to get Verkada token (${status}): ${verkadaMessage}`,
            );
            (fullError as any).cause = error;

            this.loggerService.exception(this.logger, fullError, {
              transactionName: 'Verkada Token Request error',
              context: {
                url: options.url,
                method: options.method,
                status,
                statusText: error.response?.statusText,
                responseData: error.response?.data,
                hasApiKey: !!this.apiKey,
              },
            });

            throw fullError;
          }),
        ),
      );

      const token = result?.data?.token;
      if (!token) {
        throw new Error('Token not found in Verkada response');
      }

      // Store token and expiration time
      this.token = token;
      this.tokenExpiresAt = Date.now() + this.TOKEN_VALIDITY_MS;

      this.logger.debug(
        `[Verkada] Token fetched successfully in ${Date.now() - tokenStartTime}ms`,
      );
      return token;
    } catch (error) {
      this.loggerService.exception(this.logger, error, {
        transactionName: 'Verkada Token Request error',
      });
      throw error;
    }
  }
}
