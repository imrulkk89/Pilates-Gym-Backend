// purchased-class.ts
import { Injectable } from '@nestjs/common';
import { differenceInMinutes } from 'date-fns';
import { BookingInfo, RefundInfo } from '../types';
import { RefundStrategy } from './refund-strategy.interface';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class PurchasedClass implements RefundStrategy {
    constructor(
        private readonly prismaService: PrismaService
    ) {}

    async refund(bookingInfo: BookingInfo): Promise<RefundInfo> {
        console.log('Purchased class cancelled');
        return {
            bookingInfo
        }
    }

    private isLateCancel(bookingInfo: BookingInfo): Boolean  {
        const cancelTime = differenceInMinutes(bookingInfo.date, new Date());
        const cancelLimitInMinutes = bookingInfo.studio.booking_settings.cancel_limit * 60;        
        return cancelTime < cancelLimitInMinutes ? true : false;
    }
}