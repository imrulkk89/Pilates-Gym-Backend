import { Inject, Injectable } from '@nestjs/common';
import { CreditType } from '@pronto-pilates/pronto-database';
import { addMonths, addSeconds } from 'date-fns';
import { bookingReasonPoint } from 'src/helpers/index';
import { PrismaService } from 'src/prisma/prisma.service';
import { CREDIT_HISTORY_REPOSITORY } from './constants';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { CreditRepository } from './interfaces/credit-history.interface';
import { CreditHistory, CreditStatus } from './types';

@Injectable()
export class CreditHistoryService {
  constructor(
    private readonly prismaService: PrismaService,
    @Inject(CREDIT_HISTORY_REPOSITORY)
    private readonly creditHistoryRepository: CreditRepository,
  ) {}

  async create(createCreditHistoryDto: CreateCreditHistoryDto) {
    const creditTypeEnum: CreditType =
      CreditType[createCreditHistoryDto.credit_type as keyof typeof CreditType];
    const creditTransaction = await this.prismaService.creditHistory.create({
      data: {
        user_id: createCreditHistoryDto.user_id,
        reason: createCreditHistoryDto.reason,
        credit_type: creditTypeEnum,
      },
    });

    return creditTransaction;
  }

  async findAll(userId: string): Promise<any> {
    const currentCreditDetails =
      await this.creditHistoryRepository.creditStatus(userId, 'current');

    const currentCreditHistory: CreditHistory[] =
      await this.creditHistoryRepository.creditHistory(
        userId,
        'current',
        currentCreditDetails.end_date.toISOString(),
        currentCreditDetails.start_date.toISOString(),
      );

    let currentRunningBalance = currentCreditDetails.allotted_credits;
    const currentMonthHistory = currentCreditHistory.map((item) => {
      currentRunningBalance += bookingReasonPoint(item.reason);

      return {
        ...item,
        amount: bookingReasonPoint(item.reason),
        balance: currentRunningBalance,
      };
    });

    let nextMonthData = {
      detail: {},
      history: [],
    };

    const nextMonthCreditDetails =
      await this.creditHistoryRepository.creditStatus(userId, 'next');

    if (nextMonthCreditDetails && nextMonthCreditDetails?.end_date) {
      const nextMonthCreditHistory: CreditHistory[] =
        await this.creditHistoryRepository.creditHistory(
          userId,
          'next',
          nextMonthCreditDetails.end_date.toISOString(),
        );

      let nextRunningBalance = nextMonthCreditDetails.allotted_credits;
      const nextMonthHistory = nextMonthCreditHistory.map((item) => {
        nextRunningBalance += bookingReasonPoint(item.reason);

        return {
          ...item,
          amount: bookingReasonPoint(item.reason),
          balance: nextRunningBalance,
        };
      });

      nextMonthData = {
        detail: {
          ...nextMonthCreditDetails,
          start_date: addSeconds(nextMonthCreditDetails.end_date, 1),
          end_date: addMonths(nextMonthCreditDetails.end_date, 1),
          inactive_until: addSeconds(nextMonthCreditDetails.end_date, 1),
          description:
            'This credit pack will be used for bookings you make after your upcoming renewal date.',
        },
        history: nextMonthHistory,
      };
    }

    const nonExpiringCreditStatus =
      await this.creditHistoryRepository.nonExpiringCreditStatus(userId);
    const nonExpiringCreditHistory =
      await this.creditHistoryRepository.nonExpiringCreditHistory(userId);

    let nonExpiryRunningBalance = nonExpiringCreditStatus.allotted_credits;
    const nonExpiryHistory = nonExpiringCreditHistory.map((item) => {
      nonExpiryRunningBalance += bookingReasonPoint(item.reason);

      return {
        ...item,
        amount: bookingReasonPoint(item.reason),
        balance: nonExpiryRunningBalance,
      };
    });

    const allCreditHistory = {
      current_month: {
        detail: {
          ...currentCreditDetails,
          description:
            'This credit pack will be used for bookings you make in the current membership month.',
        },
        history: currentMonthHistory,
      },
      next_month: nextMonthData,
      non_expiry: {
        detail: {
          ...nonExpiringCreditStatus,
          plan_name: 'Non Expiry',
          description:
            "This credit pack contains credits that have no expiry date. Use them when you run out of a month's allowance.",
        },
        history: nonExpiryHistory,
      },
    };

    return allCreditHistory;
  }

  async findOne(id: string) {
    return await this.prismaService.creditHistory.findUnique({ where: { id } });
  }

  async update(id: string, updateCreditHistoryDto: UpdateCreditHistoryDto) {
    const creditTypeEnum: CreditType =
      CreditType[updateCreditHistoryDto.credit_type as keyof typeof CreditType];

    const updatedTransaction = await this.prismaService.creditHistory.update({
      where: { id },
      data: {
        ...updateCreditHistoryDto,
        credit_type: creditTypeEnum,
      },
    });

    return updatedTransaction;
  }

  async remove(id: string) {
    const removedCreditTransaction =
      await this.prismaService.creditHistory.delete({
        where: { id },
      });

    return removedCreditTransaction;
  }

  async getAllCreditStatus(userId: string): Promise<any> {
    const currentMonthCreditStatus =
      await this.creditHistoryRepository.creditStatus(userId, 'current');
    const nextMonthCreditStatus =
      await this.creditHistoryRepository.creditStatus(userId, 'next');
    const nonExpiringCreditStatus =
      await this.creditHistoryRepository.nonExpiringCreditStatus(userId);

    return {
      current_month: currentMonthCreditStatus,
      next_month: nextMonthCreditStatus,
      non_expire: nonExpiringCreditStatus,
    };
  }

  async getCurrentMonthCreditStatus(userId: string): Promise<CreditStatus> {
    return await this.creditHistoryRepository.creditStatus(userId, 'current');
  }
}
