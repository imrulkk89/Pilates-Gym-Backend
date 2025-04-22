import { Injectable } from '@nestjs/common';
import { AppVersionResponse } from './common/types';

@Injectable()
export class AppService {
  getAppVersions(): AppVersionResponse {
    return {
      iOS: 1502,
      android: 46,
      forceUpgrade: true,
    };
  }
}
