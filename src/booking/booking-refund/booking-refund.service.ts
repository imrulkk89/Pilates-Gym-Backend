import { Injectable } from '@nestjs/common';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { RefundStrategyFactory } from './refund-strategy.factory';

@Injectable()
export class BookingRefundService {
    constructor(
        private readonly creditHistoryService: CreditHistoryService,
        private readonly refundStrategyFactory: RefundStrategyFactory,
    ) {}

    async refundBooking(bookingInfo: any) {        
        const creditTransaction = await this.creditHistoryService.findOne(bookingInfo.credit_history_id);         
        const strategy = this.refundStrategyFactory.createStrategy(creditTransaction.credit_type);
        return strategy.refund(bookingInfo);
    }
}