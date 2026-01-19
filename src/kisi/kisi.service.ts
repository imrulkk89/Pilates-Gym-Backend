import { HttpService } from '@nestjs/axios';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as Sentry from '@sentry/nestjs';
import { AxiosError } from 'axios';
import { catchError, firstValueFrom } from 'rxjs';
import delay from 'src/helpers/delay';
import { AnalyticsService } from 'src/segment/analytics.service';
import { kisiCommonMetrics } from 'src/segment/common/metrics';
import { KISI_NON_STUDIO_GROUPS } from './constants';

@Injectable()
export class KisiService {
  private kisiEndpoint: string;
  private apiKey: string;
  private kisiAllAccessGroupId: { AU: number; NZ: number };
  private disableKisi: boolean;

  constructor(
    configService: ConfigService,
    private readonly httpService: HttpService,
    private readonly analyticsService: AnalyticsService,
  ) {
    this.kisiEndpoint = configService.get<string>('KISI_API_ENDPOINT');
    this.apiKey = configService.get<string>('KISI_API_KEY');
    this.kisiAllAccessGroupId = {
      AU: parseInt(configService.get<string>('KISI_ALL_ACCESS_GROUP_ID')),
      NZ: parseInt(configService.get<string>('NZ_KISI_ALL_ACCESS_GROUP_ID')),
    };
    this.disableKisi = configService.get<string>('KISI_DISABLE') === 'true';
  }

  async request(
    endpoint: string = '',
    {
      method = 'GET',
      body = null,
      query = null,
      retryCount = 0,
    }: { method?: string; body?: any; query?: any; retryCount?: number } = {},
  ): Promise<any> {
    if (this.disableKisi) return { id: 123 };

    let url = `${this.kisiEndpoint}/${endpoint}`;

    if (query) {
      Object.keys(query).map((key, index) => {
        if (index === 0) return (url += `?${key}=${query[key]}`);

        return (url += `&${key}=${query[key]}`);
      });
    }

    const options: any = {
      method,
      url,
      headers: {
        Authorization: `KISI-LOGIN ${this.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    };

    if (body) options.data = body;

    try {
      const result = await firstValueFrom(
        this.httpService.request(options).pipe(
          catchError(async (error: AxiosError) => {
            // Check for rate limit errors
            // Retry all 429 errors as many times as needed
            if (error.response.status === 429) {
              // Add random factor to retry timings
              const randomizer = Math.ceil(Math.random() * 10);

              // Create longer delays on each retry
              const newRetryCount = retryCount + 1;
              const retryAfter = 1000 * newRetryCount * randomizer;

              console.log(`Retrying Kisi request after ${retryAfter}ms`);

              await delay(retryAfter);

              return this.request(endpoint, {
                method,
                body,
                query,
                retryCount: newRetryCount,
              });
            }

            // If not a rate limit error, throw error
            const fullError: any = new Error('Request to Kisi Failed.');

            fullError.original = error;
            fullError.data = error.response.data;
            throw fullError;
          }),
        ),
      );

      // Add logging of the result to be captured in any Sentry errors
      // in cases where result is undefined
      if (!result?.data && result?.status !== 204) {
        console.log('Kisi result object: ', result);
      }

      // Kisi DELETE requests return no data
      return result?.data;
    } catch (error) {
      console.error(error);
      Sentry.getCurrentScope()
        .setTransactionName('Kisi Request error')
        .captureException(error);
    }
  }

  async findOrCreateMember(email: string, name: string): Promise<any> {
    if (this.disableKisi)
      return {
        // Create unique id from email for DB unique constraint
        id: email.split('').reduce((t, l) => (t += l.charCodeAt(0)), 0),
      }; // Fake Kisi Member ID (for testing only, when Kisi disabled)

    // Init Segment metrics
    let eventName = 'CREATE_KISI_USER';

    // Init Kisi API call data
    let kisiMember = null;
    const options = {
      email,
      name,
      send_emails: true,
      confirm: true,
    };

    // Search for member on Kisi, if they already exist. Returns an array
    const existingMembers = await this.request('users', {
      query: { email },
    });

    if (existingMembers.length > 0) {
      eventName = 'CHANGE_KISI_EMAIL';

      kisiMember = existingMembers[0];
    } else {
      // Kisi '/members' endpoints are deprecated
      kisiMember = await this.request('users', {
        method: 'POST',
        body: {
          user: options,
        },
      });
    }

    // Segment call
    try {
      const { user, metrics } = await kisiCommonMetrics(email);

      await this.analyticsService.track(
        eventName,
        { userId: user.id },
        {
          ...metrics,
          send_emails: options.send_emails,
          confirm: options.confirm,
          access_enabled: true,
          password_flow_enabled: true,
        },
      );
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Segment error')
        .captureException(error);
    }

    return kisiMember;
  }

  async getKisiMember(kisi_member_id: number): Promise<any> {
    return await this.request(`users/${kisi_member_id}`);
  }

  async updateUserAccess(kisi_user_id: number, accessEnabled: boolean) {
    await this.request(`users/${kisi_user_id}`, {
      method: 'PATCH',
      body: {
        user: {
          access_enabled: accessEnabled,
        },
      },
    });
  }

  private async assignRoles(
    kisi_user_id: number,
    country_code: string,
    {
      allAccess = false,
      group_id = null,
    }: { allAccess?: boolean; group_id?: number } = {},
  ): Promise<any> {
    const options: any = {
      user_id: kisi_user_id,
      role_id: 'group_basic',
      group_id,
      notify: false,
    };

    if (allAccess) {
      const groupId = this.kisiAllAccessGroupId[country_code];
      if (!groupId) {
        const err = new Error(
          `No Kisi all-access group configured for country: ${country_code}`,
        );

        Sentry.withScope((scope) => {
          scope.setTransactionName('Kisi all-access group error');
          scope.captureException(err);
        });

        throw err;
      }
      options.group_id = groupId;
    }

    const kisiRolesAssigned = await this.request('role_assignments', {
      method: 'POST',
      body: {
        role_assignment: options,
      },
    });

    // Segment call
    try {
      const { user, metrics } = await kisiCommonMetrics(
        kisiRolesAssigned?.user?.email,
      );

      await this.analyticsService.track(
        'USER_ADDED_TO_GROUP',
        { userId: user.id },
        {
          ...metrics,
          group_id: options.group_id,
          group_name: kisiRolesAssigned.group.name,
          timestamp: new Date(),
          access_enabled: true,
        },
      );
    } catch (error) {
      Sentry.getCurrentScope()
        .setTransactionName('Segment error')
        .captureException(error);
    }

    return kisiRolesAssigned;
  }

  async updateRoles(
    kisi_user_id: number,
    country_code: string,
    {
      allAccess = false,
      group_id = null,
    }: { allAccess?: boolean; group_id?: number } = {},
  ): Promise<any> {
    // Get existing role_assignments
    const currentAssignments: any[] = await this.request(
      `role_assignments?user_id=${kisi_user_id}&scope=group&role_id=group_basic`,
    );

    if (currentAssignments.length > 0) {
      // Delete existing roles, if any
      await Promise.all(
        currentAssignments.map(async (role) => {
          await this.request(`role_assignments/${role.id}`, {
            method: 'DELETE',
          });

          // Segment call
          try {
            const { user, metrics } = await kisiCommonMetrics(role.user.email);

            return await this.analyticsService.track(
              'USER_REMOVED_FROM_GROUP',
              { userId: user.id },
              {
                ...metrics,
                group_id: role.group_id,
                group_name: role.group.name,
                timestamp: new Date(),
                access_enabled: true,
              },
            );
          } catch (error) {
            Sentry.getCurrentScope()
              .setTransactionName('Segment error')
              .captureException(error);
          }
        }),
      );
    }

    // Update with new role assignment
    const kisiRolesAssigned = await this.assignRoles(kisi_user_id, country_code, {
      allAccess,
      group_id,
    });

    return kisiRolesAssigned;
  }

  async getPlaceGroup(placeId: number): Promise<any> {
    // Kisi '/members' endpoints are deprecated
    const kisiGroups = await this.request(`groups?place_id=${placeId}`);

    // Return first group
    return kisiGroups[0];
  }

  async getDoorGroup(doorId: number): Promise<any> {
    // Kisi '/members' endpoints are deprecated
    const kisiGroups: any[] = await this.request(`groups?lock_id=${doorId}`);

    // Filter out hard-coded groups
    const groupsToRemove = [
      KISI_NON_STUDIO_GROUPS.allAccess,
      KISI_NON_STUDIO_GROUPS.kisiInstaller,
      KISI_NON_STUDIO_GROUPS.prontoTeam,
    ];

    const filteredGroups = kisiGroups.filter(
      (group) => !groupsToRemove.includes(group.id),
    );

    // Return first remaining group
    return filteredGroups[0];
  }

  async duplicateAccessRoles(
    originalKisiId: number,
    newKisiId: number,
    countryCode: string,
  ): Promise<any> {
    if (this.disableKisi) return; // Do nothing when kisi disabled

    // Get original account roles
    const currentAssignments: any[] = await this.request(
      `role_assignments?user_id=${originalKisiId}&scope=group&role_id=group_basic`,
    );

    // Copy to new user account
    if (currentAssignments.length > 0) {
      await Promise.all(
        currentAssignments.map(async (role) => {
          await this.assignRoles(newKisiId, countryCode, {
            group_id: role.group.id,
          });
        }),
      );
    }
  }
}

