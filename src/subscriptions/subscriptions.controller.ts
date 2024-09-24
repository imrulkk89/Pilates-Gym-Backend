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
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
<<<<<<< HEAD
import { PauseService } from './pause/pause.service';
import { DateValidationPipe } from './pause/pipe/date-validation.pipe';
import { PauseStatusGuard } from './pause/guards/pause-status.guard';
=======
import { PauseService } from './pause';
>>>>>>> e48e0ce (PPD-913 - basic workflow implemented to manage pause)

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly pauseService: PauseService,
  ) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async getUserSubscriptionInfo(@Req() req: Request) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.findByUserId(userId);
  }

  @UseGuards(AccessTokenGuard)
  @Post('cancel')
  async cancelSubscription(
    @Req() req: Request,
    @Body() body: CancelSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.cancelSubscription(userId, body);
  }

  @UseGuards(AccessTokenGuard, PauseStatusGuard)
  @Post('pause')
  async pauseSubscription(
    @Req() req: Request,
    @Body(new DateValidationPipe()) body: PauseSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    /* return await this.subscriptionsService.pauseSubscription(
      userId,
      body.resume_date,
    ); */
<<<<<<< HEAD
    return await this.pauseService.activatePause(userId, body);
=======
    return await this.pauseService.pauseSubscription(userId, body);
>>>>>>> e48e0ce (PPD-913 - basic workflow implemented to manage pause)
  }

  @UseGuards(AccessTokenGuard)
  @Post('reactivate-cancel')
  async reactivateCancelSubs(
    @Req() req: Request,
    @Body() body: ReactivateSubsDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.reactivateCanceledSubs(
      userId,
      body.chargebee_id,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Post('reactivate-pause')
  async reactivatePauseSubs(
    @Req() req: Request,
    @Body() body: ReactivateSubsDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.reactivatePausedSubs(
      userId,
      body.chargebee_id,
    );
  }

  @UseGuards(AccessTokenGuard)
  @Patch()
  async udpate(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.update(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('update-items')
  async updateItems(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.updateItems(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('roaming/add')
  async addRoaming(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.addRoaming(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('roaming/remove')
  async removeRoaming(
    @Req() req: Request,
    @Body() body: UpdateSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.removeRoaming(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('activate-plan')
  async activatePlan(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.activatePlan(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('downgrade-plan')
  async downgradePlan(
    @Req() req: Request,
    @Body() body: UpdateSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.downgradePlan(userId, body);
  }

  @UseGuards(AccessTokenGuard)
  @Patch('upgrade-plan')
  async updatePlan(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.upgradePlan(userId, body);
  }
}
