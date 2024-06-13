import { Injectable } from '@nestjs/common';
import { CreditHistoryRepository } from 'src/credit-history/credit-history.repository';
import { isWithinInterval, isAfter } from 'date-fns';

@Injectable()
export class BookingHelperService {
  constructor(
    private readonly creditHistoryRepository: CreditHistoryRepository
  ) {}

  async isCreditAvailable(userId: string, creditType: string = 'REGULAR', date: Date | null): Promise<boolean> {
    if (!date) {
      return false;
    }

    const checkRegularCredits = async (): Promise<boolean> => {
      const currentDate = new Date(date);
      const currentMonthCreditStatus = await this.creditHistoryRepository.creditStatus(userId, 'current');

      const { start_date, end_date, remaining_credits } = currentMonthCreditStatus;

      const isWithinCurrentMonth = isWithinInterval(currentDate, {
        start: new Date(start_date),
        end: new Date(end_date),
      });

      if (isWithinCurrentMonth && remaining_credits) {
        return true;
      }

      const isAfterCurrentMonth = isAfter(currentDate, new Date(end_date));

      if (isAfterCurrentMonth) {
        const nextMonthCreditStatus = await this.creditHistoryRepository.creditStatus(userId, 'next');
        return nextMonthCreditStatus.remaining_credits > 0;
      }

      return false;
    };

    const checkNonExpiringCredits = async (): Promise<boolean> => {
      const nonExpCreditStatus = await this.creditHistoryRepository.nonExipiringCreditStatus(userId);
      return nonExpCreditStatus.remaining_credits > 0;
    };

    if (creditType === 'REGULAR') {
      return await checkRegularCredits();
    } else if (creditType === 'NONEXPIRING') {
      return await checkNonExpiringCredits();
    }

    return false;
  }
}
