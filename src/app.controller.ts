import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { AppVersionResponse, ApplicationHealthResponse } from './common/types';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('app-versions')
  async getAppVersions(): Promise<AppVersionResponse> {
    return this.appService.getAppVersions();
  }

  @Get()
  getHealthCheck(): ApplicationHealthResponse {
    return this.appService.getApplicationHealth();
  }
}
