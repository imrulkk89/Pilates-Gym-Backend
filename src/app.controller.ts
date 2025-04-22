import { Controller, Get } from '@nestjs/common';
import { AppService } from './app.service';
import { AppVersionResponse } from './common/types';

@Controller()
export class AppController {
  constructor(private readonly appService: AppService) {}

  @Get('app-versions')
  getAppVersions(): AppVersionResponse {
    return this.appService.getAppVersions();
  }
}
