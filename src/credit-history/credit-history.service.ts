import { Injectable } from '@nestjs/common';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { format, addDays, addMonths } from 'date-fns';
import { Prisma } from '@prisma/client';
import { CreditHistory } from './types';
import { bookingReasonPoint } from 'src/helpers/index';

@Injectable()
export class CreditHistoryService {
  constructor(private readonly prismaService: PrismaService) {}
  async create(createCreditHistoryDto: CreateCreditHistoryDto) {
    const creditTransaction = await this.prismaService.creditHistory.create({
      data: {
        user_id: createCreditHistoryDto.user_id,
        reason: createCreditHistoryDto.reason,
      },
    });

    return creditTransaction;
  }

  async findAll(userId: string): Promise<any> {
        
    const currentCreditDetails = await this.creditStatus(userId, 'current');

    const currentCreditHistory: CreditHistory[] = await this.creditHistory( 
                                                            userId, 
                                                            'current', 
                                                            currentCreditDetails.end_date, 
                                                            currentCreditDetails.start_date
                                                          );
    
    const currentMonthHistory = currentCreditHistory.map((item, index) => ({
          ...item,
          amount: bookingReasonPoint(item.reason),
          balance: currentCreditDetails.regular_credits - index - 1
    }));

    let nextMonthData = {
        detail: {},
        history: []
    }

    const nextMonthCreditDetails = await this.creditStatus(userId, 'next');

    if(nextMonthCreditDetails && nextMonthCreditDetails?.end_date){
        const nextMonthCreditHistory: CreditHistory[] = await this.creditHistory(userId, 'next', nextMonthCreditDetails.end_date);
    
        const nextMonthHistory = nextMonthCreditHistory.map((item, index) => ({
          ...item,
          amount: bookingReasonPoint(item.reason),
          balance: nextMonthCreditDetails.regular_credits - index - 1
        }));

        nextMonthData = {
            detail: {
                ...nextMonthCreditDetails,
                start_date: addDays(addMonths(nextMonthCreditDetails.start_date, 1), 1),
                end_date: addDays(addMonths(nextMonthCreditDetails.end_date, 1), 1),  
                inactive_until: currentCreditDetails.end_date
              },
            history: nextMonthHistory
          }
    }

                                                                                                                  
    const allCreditHistory = {
      current_month: {
        detail: currentCreditDetails,
        history: currentMonthHistory
      },
      next_month: nextMonthData
    }

    return allCreditHistory;
  }

  async findOne(id: string) {
    return await this.prismaService.creditHistory.findUnique({ where: { id } });
  }

  async update(id: string, updateCreditHistoryDto: UpdateCreditHistoryDto) {
    const updatedTransaction = await this.prismaService.creditHistory.update({
      where: { id },
      data: updateCreditHistoryDto,
    });

    return updatedTransaction;
  }

  async remove(id: string) {
    const removedCreditTransaction =
      await this.prismaService.creditHistory.delete({
        where: { id },
      });

    return removedCreditTransaction;
  }


  async creditStatus(userId: string, period: 'current' | 'next') {
      try {
          let dateCondition: Prisma.Sql;
          let planName: Prisma.Sql;
          let joinCondition: Prisma.Sql;
          let planCredits: Prisma.Sql;
          let groupCondition: Prisma.Sql;

          if (period === 'current') {

              dateCondition = Prisma.sql`                                   
                    AND BK.date >= SUB.start_date 
                    AND BK.date <= SUB.end_date
              `;
              joinCondition = Prisma.sql`
                JOIN
                    public."ChargebeeInfo" AS CB ON CB.item_id = SUB.item`;
              planName = Prisma.sql`
                CB.name AS plan_name`;
                
              planCredits = Prisma.sql`
                U.regular_credits
              `;

              groupCondition = Prisma.empty;

          } else if (period === 'next') {

              dateCondition = Prisma.sql`            
                    AND BK.date > SUB.end_date                
              `;

              joinCondition = Prisma.sql`
                JOIN
                    public."ChargebeeInfo" AS CB ON CB.item_id = SUB.item
                LEFT JOIN 
                    public."ScheduledSubscriptionChange" AS SSC ON SSC.subscription_id = SUB.id
              `;
              planName = Prisma.sql`
                ( CASE
                    WHEN SSC.new_item IS NOT NULL THEN (SELECT name FROM public."ChargebeeInfo" WHERE item_id = SSC.new_item) 
                    ELSE CB.name
                END ) AS plan_name
              `;

              planCredits = Prisma.sql`
                ( CASE
                    WHEN SSC.new_item IS NOT NULL THEN (SELECT total_class FROM public."ChargebeeInfo" WHERE item_id = SSC.new_item)
                    ELSE U.regular_credits
                END )       
              `;

              groupCondition = Prisma.sql`
                SSC.new_item,
              `;
          }
  
          const queryString: Prisma.Sql = Prisma.sql`
                SELECT
                    U.first_name,
                    U.last_name,
                    U.email,
	                ${planName},                    
                    SUB.billing_period,
                    ${planCredits} AS regular_credits,
                    U.special_credits,
                    CAST(
                        COALESCE(
                            ABS(SUM(
                                CASE
                                    WHEN CH.reason = 'booking' THEN -1
                                    WHEN CH.reason = 'late_cancellation' THEN -1
                                    WHEN CH.reason = 'return'  THEN  1
                                    ELSE 0
                                END
                            )), 0 
                        ) AS INTEGER
                    ) AS used_credits,
                    ${planCredits} - CAST(
                        COALESCE(
                            ABS(SUM(
                                CASE
                                    WHEN CH.reason = 'booking' THEN -1
                                    WHEN CH.reason = 'late_cancellation' THEN -1
                                    WHEN CH.reason = 'return'  THEN  1
                                    ELSE 0
                                END
                            )), 0 
                        ) AS INTEGER
                    ) AS remaining_credits,
                    SUB.start_date,
                    SUB.end_date
                FROM
                    public."Subscription" AS SUB 	
                LEFT JOIN
                    public."CreditHistory" AS CH ON CH.user_id = SUB.user_id
                ${joinCondition}  
                LEFT JOIN
                    public."Booking" AS BK ON BK.credit_history_id = CH.id
                JOIN 
                    public."User" AS U ON U.id = SUB.user_id
                WHERE
                    CASE
                        WHEN BK.date IS NOT NULL
                        THEN (
                          SUB.user_id = ${userId}                     
                          ${dateCondition} 
                        )
                        ELSE
                        SUB.user_id = ${userId}
                    END                                        
                GROUP BY
                    U.first_name,
                    U.last_name,
                    U.email,
                    plan_name,
                    ${groupCondition}
                    U.regular_credits,
                    U.special_credits,                    
                    SUB.billing_period,
                    SUB.start_date,
                    SUB.end_date;
                `;
  
          const result = await this.prismaService.$queryRaw(queryString);
  
          return result[0];
  
      } catch (error) {
          console.error(error);
      }
  }
  

async creditHistory(userId: string, period: 'current' | 'next', endDate: string, startDate?: string): Promise<CreditHistory[]> {
    try {
        let dateCondition: Prisma.Sql;
        let queryParams: (string | undefined)[] = [userId, endDate];
        
        if (period === 'current') {
            if (!startDate) {
                throw new Error("startDate is required for the current period");
            }
            dateCondition = Prisma.sql`
                AND BK.date >= ${Prisma.sql`${format(startDate, 'yyyy-MM-dd')}`}::DATE
                AND BK.date <= ${Prisma.sql`${format(endDate, 'yyyy-MM-dd')}`}::DATE
            `;
            queryParams.push(startDate);
        } else if (period === 'next') {
            dateCondition = Prisma.sql`
                AND BK.date > ${Prisma.sql`${format(endDate, 'yyyy-MM-dd')}`}::DATE
            `;
        }

        const queryString: Prisma.Sql = Prisma.sql`
            SELECT 
                CH.id,
                CH.reason,
                CT.name,
                HS.timezone,
                BK.date,
                CI.start_time,
                CI.end_time,
                CI.updated_at
            FROM
                public."CreditHistory" AS CH
            JOIN 
                public."User" AS U ON U.id = CH.user_id
            JOIN
                public."Booking" AS BK ON BK.credit_history_id = CH.id
            JOIN
                public."ClassInstance" AS CI ON CI.id = BK.class_id
            JOIN
		        public."HomeStudio" AS HS ON HS.id = BK.studio_id
            JOIN
                public."ClassType" AS CT ON CT.id = CI.class_type_id
            WHERE
                CH.user_id = ${Prisma.sql`${userId}`}
                ${dateCondition}
            ORDER BY 
                CH.updated_at ASC;
        `;

        const result: CreditHistory[] = await this.prismaService.$queryRaw(queryString, ...queryParams);

        return result;

    } catch (error) {
        console.error(error);
    }
}

}
