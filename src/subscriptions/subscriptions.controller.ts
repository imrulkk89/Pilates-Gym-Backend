import { Controller, Get, Req, UseGuards, Post } from '@nestjs/common';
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

  @UseGuards(AccessTokenGuard)
  @Post('cancel')
  async cancelSubscription(@Req() req: Request) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.cancelSubscription(userEmail);
  }
}
