import { Controller, Get } from '@nestjs/common';
import { HelperService } from 'src/helpers/helper.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly helperService: HelperService) {}

  @Get('time-machine')
  async checkTimeMachine() {
    await this.helperService.checkTimeMachine();
    return {
      message: 'Time machine settings updated!',
    };
  }
}
