import { Injectable } from '@nestjs/common';
import { PrismaService } from 'src/prisma/prisma.service';
import { addMonths, subMinutes } from 'date-fns';

@Injectable()
export class TaskService {
    constructor(private readonly prisma: PrismaService) {}
    
    async renewYearlySubsCredit(data: any): Promise<Date> {
                        
        const subscription: any = await this.prisma.subscription.findUnique({
            where: {
                id: data.subscription_id
            }
        });

        //If no subscription found, stop the scheduler by setting it back in time.
        if(!subscription)
            return subMinutes(new Date(), 10);

        if(subscription.billing_period === 'year'){

            const nextRenewStartDate = subscription.end_date;
            const nextRenewEndDate = addMonths(nextRenewStartDate, 1);
    
            await this.prisma.subscription.update({
                where: { id: subscription.id },
                data: {
                    start_date: nextRenewStartDate,
                    end_date: nextRenewEndDate
                }
            });
            
            return nextRenewEndDate;
        }

        return subscription.end_date;
    }
}