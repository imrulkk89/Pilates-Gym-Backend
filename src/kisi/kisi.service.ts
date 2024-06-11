import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { HttpService } from '@nestjs/axios';
import { catchError, firstValueFrom } from 'rxjs';
import { AxiosError } from 'axios';
import { AnalyticsService } from 'src/segment/analytics.service';
import { kisiCommonMetrics } from 'src/segment/common/metrics';

@Injectable()
export class KisiService {
  private kisiEndpoint: string;
  private apiKey: string;
  private kisiAllAccessGroupId: number;
  private disableKisi: boolean;

  constructor(
    configService: ConfigService,
    private readonly httpService: HttpService,
    private readonly analyticsService: AnalyticsService,
  ) {
    this.kisiEndpoint = configService.get<string>('KISI_API_ENDPOINT');
    this.apiKey = configService.get<string>('KISI_API_KEY');
    this.kisiAllAccessGroupId = parseInt(
      configService.get<string>('KISI_ALL_ACCESS_GROUP_ID'),
    );
    this.disableKisi = configService.get<string>('KISI_DISABLE') === 'true';
  }

  async request(
    endpoint: string = '',
    { method = 'GET', body = null }: { method?: string; body?: any } = {},
  ): Promise<any> {
    const options: any = {
      method,
      url: `${this.kisiEndpoint}/${endpoint}`,
      headers: {
        Authorization: `KISI-LOGIN ${this.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
    };

    if (body) options.data = body;

    const { data } = await firstValueFrom(
      this.httpService.request(options).pipe(
        catchError((error: AxiosError) => {
          const fullError: any = new Error('Request to Kisi Failed.');

          fullError.original = error;
          fullError.data = error.response.data;
          throw fullError;
        }),
      ),
    );
    return data;
  }

  async createMember(email: string, name: string): Promise<any> {
    if (this.disableKisi)
      return {
        // Create unique id from email for DB unique constraint
        id: email.split('').reduce((t, l) => (t += l.charCodeAt(0)), 0),
      }; // Fake Kisi Member ID (for testing only, when Kisi disabled)

    const options = {
      email,
      name,
      send_emails: true,
      confirm: true,
    };

    // Kisi '/members' endpoints are deprecated
    const kisiMember = await this.request('users', {
      method: 'POST',
      body: {
        user: options,
      },
    });

    // Segment call
    const { user, metrics } = await kisiCommonMetrics(email);

    await this.analyticsService.track(
      'CREATE_KISI_USER',
      { userId: user.id },
      {
        ...metrics,
        send_emails: options.send_emails,
        confirm: options.confirm,
        access_enabled: true,
        password_flow_enabled: true,
      },
    );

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

  async assignRoles(
    kisi_user_id: number,
    {
      allAccess = false,
      group_id = null,
    }: { allAccess?: boolean; group_id?: number } = {},
  ): Promise<any> {
    if (this.disableKisi) return { id: 0 }; // Fake Kisi role assignment ID (for testing only, when Kisi disabled)

    const options: any = {
      user_id: kisi_user_id,
      role_id: 'group_basic',
      group_id,
      notify: false,
    };

    if (allAccess) options.group_id = this.kisiAllAccessGroupId;

    const kisiRolesAssigned = await this.request('role_assignments', {
      method: 'POST',
      body: {
        role_assignment: options,
      },
    });

    // Segment call
    const { user, metrics } = await kisiCommonMetrics(
      kisiRolesAssigned.user.email,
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

    return kisiRolesAssigned;
  }

  async updateRoles(
    kisi_user_id: number,
    {
      allAccess = false,
      group_id = null,
    }: { allAccess?: boolean; group_id?: number } = {},
  ): Promise<any> {
    if (this.disableKisi) return { id: 0 }; // Fake Kisi role assignment ID (for testing only, when Kisi disabled)

    // Get existing role_assignments
    const currentAssignments: any[] = await this.request(
      `role_assignments?user_id=${kisi_user_id}`,
    );
    // Delete them
    await Promise.all(
      currentAssignments.map(
        async (role) =>
          await this.request(`role_assignments/${role.id}`, {
            method: 'DELETE',
          }),
      ),
    );

    // Segment call
    const { user, metrics } = await kisiCommonMetrics(
      currentAssignments[0].user.email,
    );

    await this.analyticsService.track(
      'USER_REMOVED_FROM_GROUP',
      { userId: user.id },
      {
        ...metrics,
        group_id: currentAssignments[0].group_id,
        group_name: currentAssignments[0].group.name,
        timestamp: new Date(),
        access_enabled: true,
      },
    );

    // Update with new role assignment
    const kisiRolesAssigned = await this.assignRoles(kisi_user_id, {
      allAccess,
      group_id,
    });

    return kisiRolesAssigned;
  }

  async getPlaceGroup(placeId: number): Promise<any> {
    if (this.disableKisi)
      return {
        id: 123,
      }; // Fake Kisi Group ID (for testing only, when Kisi disabled)

    // Kisi '/members' endpoints are deprecated
    const kisiGroups = await this.request(`groups?place_id=${placeId}`);

    // Return first group
    return kisiGroups[0];
  }
}
