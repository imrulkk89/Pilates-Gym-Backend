import {
  Controller,
  Get,
  Req,
  UseGuards,
  Post,
  Body,
  Patch,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Request } from 'express';
import { SubscriptionsService } from './subscriptions.service';
import { AccessTokenGuard } from 'src/common/guard/accessToken.guard';
import { PauseSubscriptionDto } from './dto/pause-subscription.dto';
import { ReactivateSubsDto } from './dto/reactivate-cancel-subs.dto';
import { UpgradeSubscriptionDto } from './dto/upgrade-subscription.dto';
import { CancelSubscriptionDto } from './dto/cancel-subscription.dto';
import { ReactivateWithCouponDto } from './dto/reactivate-with-coupon.dto';
import { PauseService } from './pause/pause.service';
import { DateValidationPipe } from './pause/pipe/date-validation.pipe';
import { PauseAllowedGuard } from './pause/guards/pause-allowed.guard';
import { JwtOrTokenAuthGuard } from 'src/common/guard/jwtOrTokenAuthGuard';
import { UnpauseDto } from './dto/unpause.dto';
import { PendingInvoiceGuard } from 'src/invoice/guards/pending-invoice.guard';
import { UpgradeService } from './upgrade/upgrade.service';
import { UnPauseAllowedGuard } from './pause/guards/unpause-allowed.guard';
import { PlanCadenceType } from './types/subscription';
import { CancelScheduledChangeDto } from './dto/cancel-scheduled-change.dto';
import { UpdateSubscriptionDto } from './dto/update-subscription.dto';
import { FutureStatusGuard } from './guards/future-status.guard';
import { StudioLaunchedGuard } from 'src/studio/guards/studio-launched.guard';
import { ScheduleChangeGuard } from './guards/schedule-change.guard';
import { PauseStatusGuard } from './guards/pause-status.guard';
import * as Sentry from '@sentry/nestjs';

@Controller('subscriptions')
export class SubscriptionsController {
  constructor(
    private readonly subscriptionsService: SubscriptionsService,
    private readonly pauseService: PauseService,
    private readonly upgradeService: UpgradeService,
  ) {}

  @UseGuards(AccessTokenGuard)
  @Get()
  async getUserSubscriptionInfo(@Req() req: Request) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.findByUserId(userId);
  }

  @UseGuards(JwtOrTokenAuthGuard)
  @Post('get-coupon-end-date')
  async getCouponEndDate(@Req() req: Request) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.getCouponEndDate(userId);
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

  @UseGuards(
    JwtOrTokenAuthGuard,
    FutureStatusGuard,
    PauseAllowedGuard,
    PendingInvoiceGuard,
    ScheduleChangeGuard,
  )
  @Post('pause')
  async pauseSubscription(
    @Req() req: Request,
    @Body(DateValidationPipe) body: PauseSubscriptionDto,
  ) {
    try {
      const userId = req.user['sub'];
      return await this.pauseService.activatePause(userId, body);
    } catch (error) {
      Sentry.withScope((scope) => {
        scope.setTransactionName('Pause Subscription');
        Sentry.captureException(error);
      });
      
      // If error is already an HttpException, rethrow it to preserve status code
      if (error instanceof HttpException) {
        throw error;
      }
      
      // Extract error message safely
      const errorMessage = 
        error && typeof error === 'object' && 'message' in error && typeof error.message === 'string'
          ? error.message
          : 'An error occurred while pausing the subscription';
      
      // Return error response with appropriate status code
      throw new HttpException(
        {
          statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
          message: errorMessage,
          error: 'Internal Server Error',
        },
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @UseGuards(JwtOrTokenAuthGuard, UnPauseAllowedGuard)
  @Post('unpause')
  async unpauseSubscription(@Req() req: Request, @Body() body: UnpauseDto) {
    const userId: string = req.user['sub'];

    if (body.end_pause_for_cancel) {
      return await this.pauseService.endPauseForDeleteOrCancel(userId);
    }

    return await this.pauseService.endPause(userId);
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

  @UseGuards(AccessTokenGuard, FutureStatusGuard, PauseStatusGuard)
  @Patch()
  async udpate(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.update(userId, body);
  }

  @UseGuards(AccessTokenGuard, PauseStatusGuard)
  @Patch('roaming/add')
  async addRoaming(@Req() req: Request, @Body() body: UpdateSubscriptionDto) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.addRoaming(userId, body);
  }

  @UseGuards(AccessTokenGuard, PauseStatusGuard)
  @Patch('roaming/remove')
  async removeRoaming(
    @Req() req: Request,
    @Body() body: UpdateSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.removeRoaming(userId, body);
  }

  @UseGuards(AccessTokenGuard, StudioLaunchedGuard)
  @Patch('activate-plan')
  async activatePlan(
    @Req() req: Request,
    @Body() body: ReactivateWithCouponDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.activatePlan(userId, body);
  }

  @UseGuards(JwtOrTokenAuthGuard, PauseStatusGuard)
  @Patch('downgrade-plan')
  async downgradePlan(
    @Req() req: Request,
    @Body() body: UpdateSubscriptionDto,
  ) {
    const userId = req.user['sub'];
    return await this.subscriptionsService.downgradePlan(userId, body);
  }

  @UseGuards(JwtOrTokenAuthGuard, PauseStatusGuard)
  @Patch('upgrade-plan')
  async upgradePlan(@Req() req: Request, @Body() body: UpgradeSubscriptionDto) {
    const userId = req.user['sub'];

    if (body.cadence_type === PlanCadenceType.ANNUAL) {
      return await this.upgradeService.upgradeAnnualSubscription(userId, body);
    }
    return await this.upgradeService.upgradeMonthlySubscription(userId, body);
  }

  @UseGuards(JwtOrTokenAuthGuard, PauseStatusGuard)
  @Post('scheduled-change/cancel')
  async removeScheduledChanges(
    @Req() req: Request,
    @Body() body: CancelScheduledChangeDto,
  ) {
    const userId = req.user['sub'];
    return await this.upgradeService.cancelScheduledChanges(userId, body);
  }
}
