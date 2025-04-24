import { Injectable } from '@nestjs/common';
import { AppVersionResponse, ApplicationHealthResponse } from './common/types';

@Injectable()
export class AppService {
  getAppVersions(): AppVersionResponse {
    return {
      iOS: 1502,
      android: 46,
      forceUpgrade: true,
    };
  }

  getApplicationHealth(): ApplicationHealthResponse {
    return {
      status: 'ok',
      version: '1.9.2',
      timestamp: new Date().toISOString(),
    };
  }
}
