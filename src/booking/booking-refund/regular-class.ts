import { Injectable } from '@nestjs/common';
import { differenceInMinutes, format } from 'date-fns';
import { BookingInfo, PromotedBookingInfo, RefundInfo } from '../types';
import { RefundStrategy } from './refund-strategy.interface';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreditHistoryService } from 'src/credit-history/credit-history.service';
import { WaitlistService } from '../waitlist.service';
import { Booking, BookingSettings, CreditHistory, CreditType } from '@prisma/client';
import { BookingHelperService } from '../booking-helper.service';
import { ChargebeeService } from 'src/chargebee/chargebee.service';
import { InvoiceService } from 'src/invoice/invoice.service';

@Injectable()
export class RegularClass implements RefundStrategy {
    constructor(
        private readonly prismaService: PrismaService,
        private readonly creditHistoryService: CreditHistoryService,
        private readonly waitlistService: WaitlistService,
        private readonly bookingHelperService: BookingHelperService,
        private readonly chargebeeService: ChargebeeService,
        private readonly invoiceService: InvoiceService
    ) {}

    async refund(bookingInfo: BookingInfo): Promise<RefundInfo> {
        if(this.isLateCancel(bookingInfo)){
            return this.lateCancel(bookingInfo);
        }          
        return this.earlyCancel(bookingInfo);                    
    }

    private isLateCancel(bookingInfo: BookingInfo): Boolean  {
        const cancelTime = differenceInMinutes(bookingInfo.date, new Date());
        const cancelLimitInMinutes = bookingInfo.studio.booking_settings.cancel_limit * 60;        
        return cancelTime < cancelLimitInMinutes ? true : false;
    }

    private async lateCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {
        await this.creditHistoryService.update(bookingInfo.credit_history_id, {reason: 'late_cancellation'});
        const chargeLateFeeInfo = await this.chargeLateFee(bookingInfo);

        return {
            isLateCancellation: true,
            isWaitlistPromoted: chargeLateFeeInfo.isWaitlistPromoted,
            bookingInfo: chargeLateFeeInfo.bookingInfo
        }
    }

    private async earlyCancel(bookingInfo: BookingInfo): Promise<RefundInfo> {        
        await this.creditHistoryService.update(bookingInfo.credit_history_id, {reason: 'booking_cancelled'});
        await this.creditHistoryService.create({user_id: bookingInfo.user_id, reason: 'return', credit_type: 'REGULAR'});        
        const promotedInfo = await this.promoteFromWaitlist(bookingInfo); 

        return {
            isLateCancellation: false,
            isWaitlistPromoted: promotedInfo.isWaitlistPromoted,
            bookingInfo: promotedInfo.bookingInfo
        }      
    }
    
    private async promoteFromWaitlist(bookingInfo: BookingInfo): Promise<RefundInfo> {

        const formattedDate: string = format(bookingInfo.date, 'yyyy-MM-dd');
        const deqeueWaitList: Booking[] = await this.waitlistService.deqeueWaitList(bookingInfo, formattedDate);

        // remove from waitlist and assign int that class
        if(!deqeueWaitList.length)
            return {
                isWaitlistPromoted: false,
                bookingInfo: bookingInfo
            }

        // Check waitlisted members for credit availability            
        let index = 0;
        while(index < deqeueWaitList.length){
            const isCreditAvailable: boolean = 
                await this.bookingHelperService.isCreditAvailable(
                    deqeueWaitList[index].user_id, 
                    'REGULAR', 
                    bookingInfo.date
                );
            if(isCreditAvailable) break;
        index++;
        }

        if(index > deqeueWaitList.length)
            return {
                isWaitlistPromoted: false,
                bookingInfo: bookingInfo
            }

        const creditTypeEnum: CreditType = CreditType['REGULAR' as keyof typeof CreditType];

        // Charge credit when promotion from waitlist
        const creditTransaction: CreditHistory = await this.creditHistoryService.create({
            user_id: deqeueWaitList[index].user_id,
            reason: 'booking',
            credit_type: creditTypeEnum
        })
        
        // Promote booking
        const promotedBooking: PromotedBookingInfo = await this.prismaService.booking.update({
            where: { id: deqeueWaitList[index].id },
            data: {
                is_waitlist: false,
                waitlist_position: null,
                credit_history_id: creditTransaction.id
            },
            include: {
                studio: true,
                user: {
                    include: { subscription: { include: { chargebee: true }}}
                },
                class: {
                    include: { class_type: true }
                },
            },
        });

        // Update waitlist for other members
        await this.waitlistService.removeFromWaitlist(promotedBooking);

        return {
            isWaitlistPromoted: true,
            bookingInfo: promotedBooking
        }                           
    }

    private async chargeLateFee(bookingInfo: BookingInfo): Promise<RefundInfo> {

        const studioBookingSettings: BookingSettings = await this.prismaService.bookingSettings.findUnique({
            where: { studio_id: bookingInfo.studio_id },
        });

        if(bookingInfo.user.has_late_cancellation){
            if(studioBookingSettings.is_late_cancellation_charged){
                const { invoice } = await this.chargebeeService.createLateFeeCharge(bookingInfo.user.chargebee_id);

                await this.invoiceService.createOrUpdate(invoice);
                for(const transaction of invoice.linked_payments){
                    await this.invoiceService.createOrUpdateTransaction(
                        invoice,
                        transaction,
                        {
                            transactionType: 'charge'
                        }
                    );
                }
            }
        } else {
            await this.prismaService.user.update({
                where: { id: bookingInfo.user_id },
                data: {
                    has_late_cancellation: true
                },
            });
        }

        return {
            isWaitlistPromoted: false,
            bookingInfo: bookingInfo
        }
    }
}