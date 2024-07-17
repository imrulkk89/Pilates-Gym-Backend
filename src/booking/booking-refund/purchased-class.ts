// purchased-class.ts
import { Injectable } from '@nestjs/common';
import { BookingInfo, RefundInfo } from '../types';
import { RefundStrategy } from './refund-strategy.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { BookingHelperService } from '../booking-helper.service';
import { CancelClass } from './cancel-class';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { WaitlistService } from '../waitlist.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';
import { Result as ChargebeeResult } from 'chargebee-typescript/lib/result';
import { RefundReasonCode } from 'src/chargebee/types/index';
import { Invoice } from '@prisma/client';

@Injectable()
export class PurchasedClass extends CancelClass implements RefundStrategy {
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
    console.log('Purchased class cancelled');
    return {
      bookingInfo,
    };
  }

  protected async lateCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    await super.creditHistoryService.update(bookingInfo.credit_history_id, {
      reason: 'late_cancellation',
    });

    await this.prismaService.user.update({
      where: { id: bookingInfo.user_id },
      data: {
        has_late_cancellation: true
      }
    });

    return {
      isLateCancellation: true,
      isWaitlistPromoted: false,
      bookingInfo: bookingInfo
    }
  }

  protected async earlyCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    
   /*  const invoices: Invoice[] = await super.prismaService.invoice.findMany({
      where: { user_id: bookingInfo.user_id }
    }); */

    //const refund: ChargebeeResult = await super.chargebeeService.refund(bookingInfo.);

    await super.creditHistoryService.update(bookingInfo.credit_history_id, {
      reason: 'booking_cancelled',
    });

    await super.creditHistoryService.create({
      user_id: bookingInfo.user_id,
      reason: 'return',
      credit_type: 'PURCHASED',
    });

    const promotedInfo = await super.promoteSomeoneFromWaitlist(bookingInfo);

    return {
      isLateCancellation: false,
      isWaitlistPromoted: promotedInfo.isWaitlistPromoted,
      bookingInfo: promotedInfo.bookingInfo,
    };
  }  
}
