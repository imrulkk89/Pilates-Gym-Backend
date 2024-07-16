import { Injectable } from '@nestjs/common';
import { CreditHistoryRepository } from 'src/credit-history/credit-history.repository';
import { isWithinInterval, isAfter, addMinutes, differenceInMinutes } from 'date-fns';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreateBookingDto } from './dto/create-booking.dto';
import { getTimeDifference } from 'src/helpers/get-time-difference';
import { BookingInfo } from './types';

@Injectable()
export class BookingHelperService {
  constructor(
    private readonly creditHistoryRepository: CreditHistoryRepository,
    private readonly prismaService: PrismaService,
  ) {}

  async checkRegularCredits(userId: string, date: Date): Promise<boolean> {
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
  }

  async checkNonExpiringCredits(userId: string): Promise<boolean> {
    const nonExpCreditStatus =
      await this.creditHistoryRepository.nonExpiringCreditStatus(userId);
    return nonExpCreditStatus.remaining_credits > 0;
  }

  async isCreditAvailable(
    userId: string,
    creditType: string = 'REGULAR',
    date: Date | null,
  ): Promise<boolean> {
    if (!date) {
      return false;
    }

    if (creditType === 'REGULAR') {
      return await this.checkRegularCredits(userId, date);
    } else if (creditType === 'NONEXPIRING') {
      return await this.checkNonExpiringCredits(userId);
    }

    return false;
  }

  async createClassInstance(createBookingDto: CreateBookingDto) {
    const classTemplate = await this.prismaService.classTemplate.findUnique({
      where: { id: createBookingDto.class_id },
    });

    const bookingSettings = await this.prismaService.bookingSettings.findUnique(
      {
        where: { studio_id: createBookingDto.studio_id },
      },
    );

    // startDate === createBookingDto.date, as booking date is already in UTC
    const startDate = createBookingDto.date;
    // endDate === startDate + duration of class
    const endDate = addMinutes(
      startDate,
      getTimeDifference(classTemplate.start_time, classTemplate.end_time),
    );

    return await this.prismaService.classInstance.create({
      data: {
        class_template_id: classTemplate.id,
        class_type_id: classTemplate.class_type_id,
        start_time: classTemplate.start_time,
        end_time: classTemplate.end_time,
        start_date: startDate,
        end_date: endDate,
        class_size: bookingSettings.class_size,
        auto_created: true,
      },
    });
  }

  isLateCancel(bookingInfo: BookingInfo): Boolean  {
    const cancelTime = differenceInMinutes(bookingInfo.date, new Date());
    const cancelLimitInMinutes = bookingInfo.studio.booking_settings.cancel_limit * 60;        
    return cancelTime < cancelLimitInMinutes ? true : false;
  }
}
