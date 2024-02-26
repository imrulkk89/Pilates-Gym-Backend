import {
  Controller,
  Get,
  Req,
  UseGuards,
  Post,
  Body,
  Patch,
} from '@nestjs/common';
import { Request } from 'express';
import { SubscriptionsService } from './subscriptions.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { PauseSubscriptionDto } from './dto/pause-subscription.dto';
import { ReactivateSubsDto } from './dto/reactivate-cancel-subs.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';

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

  @UseGuards(AccessTokenGuard)
  @Post('pause')
  async pauseSubscription(
    @Req() req: Request,
    @Body() body: PauseSubscriptionDto,
  ) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.pauseSubscription(
      userEmail,
      body.resume_date,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Post('reactivate-cancel')
  async reactivateCancelSubs(
    @Req() req: Request,
    @Body() body: ReactivateSubsDto,
  ) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.reactivateCanceledSubs(
      userEmail,
      body.chargebee_id,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Post('reactivate-pause')
  async reactivatePauseSubs(
    @Req() req: Request,
    @Body() body: ReactivateSubsDto,
  ) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.reactivatePausedSubs(
      userEmail,
      body.chargebee_id,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Patch()
  async udpate(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.update(userEmail, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('update-items')
  async updateItems(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.updateItems(userEmail, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('downgrade-plan')
  async downgradePlan(
    @Req() req: Request,
    @Body() body: UpdateSubscriptionDto,
  ) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.downgradePlan(userEmail, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('upgrade-plan')
  async updatePlan(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userEmail = req.user['sub'];
    return await this.subscriptionsService.upgradePlan(userEmail, body);
  }
}
