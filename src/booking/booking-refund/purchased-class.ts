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

  protected lateCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    throw new Error('Method not implemented.');
  }
  protected earlyCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
    throw new Error('Method not implemented.');
  }
  protected async chargeLateFee(bookingInfo: BookingInfo): Promise<RefundInfo> {
    throw new Error('Method not implemented.');
  }
}
