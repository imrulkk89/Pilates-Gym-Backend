import { Inject, Injectable } from '@nestjs/common';
import { endOfDay, isAfter, isWithinInterval, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { CreditRepository } from 'src/credit-history/interfaces/credit-history.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import {
  SUBSCRIPTION_REPOSITORY_INTERFACE,
  SubscriptionRepositoryInterface,
} from 'src/subscriptions/repository/subscription.repository.interface';
import { SubscriptionStatus } from 'src/subscriptions/types/subscriptionStatus';

@Injectable()
export class BookingHelperService {
  constructor(
    @Inject(CREDIT_HISTORY_REPOSITORY)
    private readonly creditHistoryRepository: CreditRepository,
    @Inject(SUBSCRIPTION_REPOSITORY_INTERFACE)
    private readonly subscriptionRepository: SubscriptionRepositoryInterface,
    private readonly prismaService: PrismaService,
  ) {}

  async isCreditAvailable(
    userId: string,
    creditType: string = 'REGULAR',
    date: Date | null,
  ): Promise<boolean> {
    if (!date) {
      return false;
    }

    const checkRegularCredits = async (): Promise<boolean> => {
      const currentDate = new Date(date);
      const currentMonthCreditStatus =
        await this.creditHistoryRepository.creditStatus(userId, 'current');

      const { start_date, end_date, remaining_credits } =
        currentMonthCreditStatus;

      const isWithinCurrentMonth = isWithinInterval(currentDate, {
        start: new Date(start_date),
        end: new Date(end_date),
      });

      if (isWithinCurrentMonth && remaining_credits) {
        return true;
      }

      const isAfterCurrentMonth = isAfter(currentDate, new Date(end_date));

      if (isAfterCurrentMonth) {
        const nextMonthCreditStatus =
          await this.creditHistoryRepository.creditStatus(userId, 'next');
        return nextMonthCreditStatus.remaining_credits > 0;
      }

      return false;
    };

    const checkNonExpiringCredits = async (): Promise<boolean> => {
      const nonExpCreditStatus =
        await this.creditHistoryRepository.nonExpiringCreditStatus(userId);
      return nonExpCreditStatus.remaining_credits > 0;
    };

    if (creditType === 'REGULAR') {
      return await checkRegularCredits();
    } else if (creditType === 'NONEXPIRING') {
      return await checkNonExpiringCredits();
    }

    return false;
  }

  async isClassAfterSubscriptionEndDate(userId: string, classDate: Date) {
    const subscription =
      await this.subscriptionRepository.getSubscriptionByUserId(userId);

    if (subscription.status === SubscriptionStatus.CANCELED) return true;

    if (
      [
        SubscriptionStatus.NON_RENEWING,
        SubscriptionStatus.SCHEDULED_CANCEL,
      ].includes(subscription.status)
    ) {
      return isAfter(new Date(classDate), new Date(subscription.end_date));
    }

    return false;
  }

  getAdjustedDateRange(
    startDate: Date | string,
    endDate?: Date | string,
    {
      timezone,
      includeFullEndDay = true,
    }: { timezone?: string; includeFullEndDay?: boolean } = {},
  ) {
    const beginDate = timezone ? toZonedTime(startDate, timezone) : startDate;
    let dayStart = startOfDay(beginDate);

    let dayEnd = undefined;

    if (endDate) {
      const closeDate = timezone ? toZonedTime(endDate, timezone) : endDate;

      dayEnd = includeFullEndDay ? endOfDay(closeDate) : startOfDay(closeDate);
    }

    if (timezone) {
      dayStart = fromZonedTime(dayStart, timezone);
      if (dayEnd) {
        dayEnd = fromZonedTime(dayEnd, timezone);
      }
    }

    return { dayStart, dayEnd };
  }

  /*
  async getSingeChargePriceId(
    userId: string,
    itemStr: string,
  ): Promise<string | null> {
    const result = await this.prismaService.user.findFirst({
      where: { id: userId },
      include: {
        subscription: {
          include: {
            studio: {
              include: {
                plan_set: {
                  include: {
                    plan_set_prices: {
                      where: {
                        price: { item: itemStr },
                      },
                      include: { price: true },
                    },
                  },
                },
              },
            },
          },
        },
      },
    });

    return (
      result?.subscription?.studio?.plan_set?.plan_set_prices?.[0]?.price
        ?.price_id || null
    );
  } */
}
