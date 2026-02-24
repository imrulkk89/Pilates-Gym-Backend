import { HttpException, HttpStatus, Inject, Injectable } from '@nestjs/common';
import { endOfDay, isAfter, isWithinInterval, startOfDay } from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { CREDIT_HISTORY_REPOSITORY } from 'src/credit-history/constants';
import { CreditRepository } from 'src/credit-history/interfaces/credit-history.interface';
import { InvoiceService } from 'src/invoice/invoice.service';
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
    private readonly invoiceService: InvoiceService,
  ) { }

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

      if (isWithinCurrentMonth && remaining_credits > 0) {
        return true;
      }

      const isAfterCurrentPeriod = isAfter(currentDate, new Date(end_date));

      if (isAfterCurrentPeriod) {
        const nextMonthCreditStatus =
          await this.creditHistoryRepository.creditStatus(userId, 'next');

        const { start_date, end_date, remaining_credits } =
          nextMonthCreditStatus;

        const isWithinNextPeriod = isWithinInterval(currentDate, {
          start: new Date(start_date),
          end: new Date(end_date),
        });

        return isWithinNextPeriod && remaining_credits > 0;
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

  async canBookPastClass(
    { userId, subscription, isAdminAction }: { userId: string, subscription: any, isAdminAction: boolean }
  ) {
    if (isAdminAction) {
      if (
        ![
          SubscriptionStatus.ACTIVE,
          SubscriptionStatus.SCHEDULED_CANCEL,
        ].includes(subscription.status)
      ) {
        throw new HttpException(
          'User subscription is not active!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      if (subscription.scheduled_changes?.length > 0) {
        throw new HttpException(
          'User has pending scheduled changes!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      const pendingInvoices =
        await this.invoiceService.findAllPendingTransactions(userId);

      if (pendingInvoices.length > 0) {
        throw new HttpException(
          'User has outstanding payments!',
          HttpStatus.UNPROCESSABLE_ENTITY,
        );
      }

      return true;
    }

  }
}
