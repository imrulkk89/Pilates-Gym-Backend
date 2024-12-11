import { Controller, Get, Post } from '@nestjs/common';
import { SyncService } from './sync.service';
import { HelperService } from 'src/helpers/helper.service';

@Controller('sync')
export class SyncController {
  constructor(
    private readonly syncService: SyncService,
    private readonly helperService: HelperService,
  ) {}

  @Get('subscription')
  async syncSubscription() {
    return {
      message: 'This sync has been deprecated.',
    };
  }

  @Post('time-machine')
  async checkTimeMachine() {
    await this.helperService.checkTimeMachine();
    return {
      message: 'Time machine settings updated!',
    };
  }
}
