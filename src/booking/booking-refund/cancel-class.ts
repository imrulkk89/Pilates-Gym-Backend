import { format, differenceInMinutes } from 'date-fns';
import {
  Booking,
  BookingSettings,
  CreditHistory,
  CreditType,
} from '@prisma/client';
import { BookingInfo, RefundInfo } from '../types';
import { WaitlistService } from '../waitlist.service';
import { BookingHelperService } from '../booking-helper.service';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { PrismaService } from 'src/prisma/prisma.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';

export abstract class CancelClass {
  constructor(
    protected readonly prismaService: PrismaService,
    protected readonly waitlistService: WaitlistService,
    protected readonly bookingHelperService: BookingHelperService,
    protected readonly creditHistoryService: CreditHistoryService,
    protected readonly chargebeeService: ChargebeeService,
    protected readonly invoiceService: InvoiceService,
  ) {}

  protected abstract lateCancel(bookingInfo: BookingInfo): Promise<RefundInfo>;

  protected abstract earlyCancel(bookingInfo: BookingInfo): Promise<RefundInfo>;

  protected isLateCancel(bookingInfo: BookingInfo): Boolean {
    const cancelTime = differenceInMinutes(bookingInfo.date, new Date());
    const cancelLimitInMinutes =
      bookingInfo.studio.booking_settings.cancel_limit * 60;
    return cancelTime < cancelLimitInMinutes;
  }

  protected async promoteSomeoneFromWaitlist(
    bookingInfo: BookingInfo,
  ): Promise<RefundInfo> {
    const formattedDate: string = format(bookingInfo.date, 'yyyy-MM-dd');
    const deqeueWaitList: Booking[] = await this.waitlistService.deqeueWaitList(
      bookingInfo,
      formattedDate,
    );

    // remove from waitlist and assign int that class
    if (!deqeueWaitList.length)
      return {
        isWaitlistPromoted: false,
        bookingInfo: bookingInfo,
      };

    // Check waitlisted members for credit availability
    let index = 0;
    while (index < deqeueWaitList.length) {
      const isCreditAvailable: boolean =
        await this.bookingHelperService.isCreditAvailable(
          deqeueWaitList[index].user_id,
          'REGULAR',
          bookingInfo.date,
        );
      if (isCreditAvailable) break;
      index++;
    }

    if (index > deqeueWaitList.length)
      return {
        isWaitlistPromoted: false,
        bookingInfo: bookingInfo,
      };

    const creditTypeEnum: CreditType =
      CreditType['REGULAR' as keyof typeof CreditType];

    // Charge credit when promotion from waitlist
    const creditTransaction: CreditHistory =
      await this.creditHistoryService.create({
        user_id: deqeueWaitList[index].user_id,
        reason: 'booking',
        credit_type: creditTypeEnum,
      });

    // Promote booking
    const promotedBooking: BookingInfo =
      await this.prismaService.booking.update({
        where: { id: deqeueWaitList[index].id },
        data: {
          is_waitlist: false,
          waitlist_position: null,
          credit_history_id: creditTransaction.id,
        },
        include: {
          studio: { include: { booking_settings: true } },
          user: {
            include: { subscription: { include: { chargebee: true } } },
          },
          class: {
            include: { class_type: true },
          },
          activity: true,
        },
      });

    // Update waitlist for other members
    await this.waitlistService.removeFromWaitlist(promotedBooking);

    return {
      isWaitlistPromoted: true,
      bookingInfo: promotedBooking,
    };
  }

  protected async chargeLateFee(bookingInfo: BookingInfo): Promise<RefundInfo> {
    const studioBookingSettings: BookingSettings =
      await this.prismaService.bookingSettings.findUnique({
        where: { studio_id: bookingInfo.studio_id },
      });

    if (bookingInfo.user.has_late_cancellation) {
      if (studioBookingSettings.is_late_cancellation_charged) {
        const { invoice } = await this.chargebeeService.createLateFeeCharge(
          bookingInfo.user.chargebee_id,
        );

        await this.invoiceService.createOrUpdate(invoice);
        for (const transaction of invoice.linked_payments) {
          await this.invoiceService.createOrUpdateTransaction(
            invoice,
            transaction,
            {
              transactionType: 'charge',
            },
          );
        }
      }
    } else {
      await this.prismaService.user.update({
        where: { id: bookingInfo.user_id },
        data: {
          has_late_cancellation: true,
        },
      });
    }

    return {
      isWaitlistPromoted: false,
      bookingInfo: bookingInfo,
    };
  }
}
