import { Injectable } from '@nestjs/common';
import { BookingInfo, RefundInfo } from '../types';
import { RefundStrategy } from './refund-strategy.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { WaitlistService } from '../waitlist.service';
import { BookingHelperService } from '../booking-helper.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { CancelClass } from './cancel-class';

@Injectable()
export class RegularClass extends CancelClass implements RefundStrategy {
  constructor(
    prismaService: PrismaService,
    creditHistoryService: CreditHistoryService,
    waitlistService: WaitlistService,
    bookingHelperService: BookingHelperService,
    chargebeeService: ChargebeeService,
    invoiceService: InvoiceService,
  ) {
    super(
      prismaService,
      waitlistService,
      bookingHelperService,
      creditHistoryService,
      chargebeeService,
      invoiceService,
    );
  }

  async refund(bookingInfo: BookingInfo): Promise<RefundInfo> {
    if (super.isLateCancel(bookingInfo)) {
      return this.lateCancel(bookingInfo);
    }
    return this.earlyCancel(bookingInfo);
  }

  protected async lateCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    await super.creditHistoryService.update(bookingInfo.credit_history_id, {
      reason: 'late_cancellation',
    });
    const chargeLateFeeInfo = await super.chargeLateFee(bookingInfo);

    return {
      isLateCancellation: true,
      isWaitlistPromoted: chargeLateFeeInfo.isWaitlistPromoted,
      bookingInfo: chargeLateFeeInfo.bookingInfo,
    };
  }

  protected async earlyCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    await super.creditHistoryService.update(bookingInfo.credit_history_id, {
      reason: 'booking_cancelled',
    });
    await super.creditHistoryService.create({
      user_id: bookingInfo.user_id,
      reason: 'return',
      credit_type: 'REGULAR',
    });
    const promotedInfo = await super.promoteSomeoneFromWaitlist(bookingInfo);

    return {
      isLateCancellation: false,
      isWaitlistPromoted: promotedInfo.isWaitlistPromoted,
      bookingInfo: promotedInfo.bookingInfo,
    };
  }
}
