import { Controller, Get, Req, UseGuards } from '@nestjs/common';
import { Request } from 'express';
import { SubscriptionsService } from './subscriptions.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly subscriptionsService: SubscriptionsService) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async getUserSubscriptionInfo(@Req() req: Request) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.findByUserEmail(userEmail);
  }
}
