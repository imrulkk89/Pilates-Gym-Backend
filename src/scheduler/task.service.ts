import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { addMonths, subMinutes, isSameDay } from 'date-fns';

@Injectable()
export class TaskService {
    constructor(private readonly prisma: PrismaService) {}
    
    async renewYearlySubsCredit(data: any): Promise<Date> {

        let nextScheduleDate: Date = subMinutes(new Date(), 10); //default value to stop the scheduler
                        
        const subscription: any = await this.prisma.subscription.findUnique({
            where: {
                id: data.subscription_id
            }
        });

        //If no subscription found, stop the scheduler by setting it back in time.
        if(!subscription)
            return nextScheduleDate;

        if(subscription.billing_period === 'year'){

            const nextRenewStartDate: Date = subscription.end_date;
            const nextRenewEndDate: Date = addMonths(nextRenewStartDate, 1);
           
            /* Chargebee hook will renew the subscription
            so we need to set scheduler after a month of subscription renewal date */
            if(isSameDay(nextRenewEndDate, subscription.next_billing_date)){
                nextScheduleDate = addMonths(nextRenewEndDate, 1);
            }else{
                nextScheduleDate = nextRenewEndDate;
            }
                
            await this.prisma.subscription.update({
                where: { id: subscription.id },
                data: {
                    start_date: nextRenewStartDate,
                    end_date: nextRenewEndDate
                }
            });
            
            return nextScheduleDate;
        }

        return nextScheduleDate;
    }
}