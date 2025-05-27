import { Injectable } from '@nestjs/common';
import { AppVersionResponse, ApplicationHealthResponse } from './common/types';
import { PrismaService } from './prisma/prisma.service';

@Injectable()
export class AppService {
  constructor(private readonly prismaService: PrismaService) {}
  async getAppVersions(): Promise<AppVersionResponse> {
    const currentAppConfig = await this.prismaService.appConfig.findFirst({});

    // Parse minVersions if it's a string, or cast if it's already an object
    const minVersions =
      typeof currentAppConfig?.minVersions === 'string'
        ? JSON.parse(currentAppConfig.minVersions)
        : currentAppConfig?.minVersions;

    const currentMinVersions = {
      iOS: minVersions?.iOS,
      android: minVersions?.android,
      forceUpgrade: minVersions?.forceUpgrade,
    };

    return currentMinVersions;
  }

  getApplicationHealth(): ApplicationHealthResponse {
    return {
      status: 'ok',
      version: '1.9.2',
      timestamp: new Date().toISOString(),
    };
  }
}
