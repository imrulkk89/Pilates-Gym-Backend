// purchased-class.ts
import { Injectable } from '@nestjs/common';
import { differenceInMinutes } from 'date-fns';
import { BookingInfo, RefundInfo } from '../types';
import { RefundStrategy } from './refund-strategy.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { BookingHelperService } from '../booking-helper.service';

@Injectable()
export class PurchasedClass implements RefundStrategy {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly bookingHelperService: BookingHelperService,
    ) {}

    async refund(bookingInfo: BookingInfo): Promise<RefundInfo> {
        console.log('Purchased class cancelled');
        return {
            bookingInfo
        }
    }    
}