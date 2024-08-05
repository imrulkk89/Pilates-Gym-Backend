import { Controller, Get } from '@nestjs/common';
import { SyncService } from './sync.service';

@Controller('sync')
export class SyncController {
  constructor(private readonly syncService: SyncService) {}

  @Get('subscription')
  syncSubscription(){    
    this.syncService.syncSubscriptions();    
    return {
      message: 'Successfully Sync Subscription!'
    }
  }
}
