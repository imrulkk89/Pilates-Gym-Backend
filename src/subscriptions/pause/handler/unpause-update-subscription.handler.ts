import { Injectable } from '@nestjs/common';
import { UpdateSubscriptionHandler } from './update-subscription.handler';
import { PauseSubscriptionDto } from 'src/subscriptions/dto/pause-subscription.dto';
import { differenceInDays, startOfDay, subDays } from 'date-fns';
import { PauseType } from '@prisma/client';
import { toZonedTime } from 'date-fns-tz';
import { PauseRepository } from '../repository/pause.repository';
import { HelperService } from 'src/helpers/helper.service';
import { SubscriptionDetails } from 'src/subscriptions/types/subscription';

@Injectable()
export class UnpauseUpdateSubscriptionHandler extends UpdateSubscriptionHandler {
  constructor(
    readonly pauseRepository: PauseRepository,
    readonly helperService: HelperService,
  ) {
    super(pauseRepository);
  }

  protected async calculateNewCreditEndDate(
    pauseInfo: PauseSubscriptionDto,
    oldCreditEndDate: Date,
    studioTimezone: string,
  ): Promise<Date> {
    const today = await this.helperService.getCurrentDate();

    const remainingPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, studioTimezone)),
      startOfDay(toZonedTime(today, studioTimezone)),
    );
    return subDays(oldCreditEndDate, remainingPauseDays);
  }

  protected getPauseType(): PauseType | null {
    return null;
  }

  protected async calculateNewCouponEndDate(
    subscriptionDetails: SubscriptionDetails,
    pauseInfo: PauseSubscriptionDto,
  ): Promise<Date | undefined> {
    const couponExpireDate: Date | null = subscriptionDetails.coupon_expire_at;

    if (!couponExpireDate) return undefined;

    const timezone = subscriptionDetails.studio.timezone;
    const today = await this.helperService.getCurrentDate();

    const totalPauseDays: number = differenceInDays(
      startOfDay(toZonedTime(pauseInfo.resume_date, timezone)),
      startOfDay(toZonedTime(today, timezone)),
    );

    return subDays(couponExpireDate, totalPauseDays);
  }
}
