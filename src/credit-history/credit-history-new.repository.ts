import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from 'src/prisma/prisma.service';
import { CreditHistory, CreditStatus, NonExpiryCreditStatus } from './types';
import { format } from 'date-fns';
import * as Sentry from '@sentry/nestjs';
import { CreditRepository } from './interfaces/credit-history.interface';

@Injectable()
export class NewCreditHistoryRepository implements CreditRepository {
  constructor(private readonly prismaService: PrismaService) {}
  async creditStatus(
    userId: string,
    period: 'current' | 'next',
  ): Promise<CreditStatus> {
    try {
      let dateCondition: Prisma.Sql;
      let planName: Prisma.Sql;
      let joinCondition: Prisma.Sql;
      let planCredits: Prisma.Sql;
      let groupCondition: Prisma.Sql;

      if (period === 'current') {
        dateCondition = Prisma.sql`
          AND BK.date >= SUB.credit_start_date 
          AND BK.date <= SUB.credit_end_date
        `;
        joinCondition = Prisma.sql`
          JOIN public."ChargebeeInfo" AS CB ON CB.item_id = SUB.item
        `;
        planName = Prisma.sql`CB.name AS plan_name`;
        planCredits = Prisma.sql`U.regular_credits`;
        groupCondition = Prisma.empty;
      } else if (period === 'next') {
        dateCondition = Prisma.sql`AND BK.date > SUB.credit_end_date`;
        joinCondition = Prisma.sql`
          JOIN public."ChargebeeInfo" AS CB ON CB.item_id = SUB.item
          LEFT JOIN public."ScheduledSubscriptionChange" AS SSC ON SSC.subscription_id = SUB.id
        `;
        planName = Prisma.sql`
          (CASE
              WHEN SSC.new_item IS NOT NULL THEN (SELECT name FROM public."ChargebeeInfo" WHERE item_id = SSC.new_item) 
              ELSE CB.name
            END
          ) AS plan_name
        `;
        planCredits = Prisma.sql`
          ( CASE
              WHEN SSC.new_item IS NOT NULL THEN (SELECT total_class FROM public."ChargebeeInfo" WHERE item_id = SSC.new_item)
              ELSE U.regular_credits
            END
          )
        `;
        groupCondition = Prisma.sql`SSC.new_item,`;
      }

      // Main query
      const mainQuery = Prisma.sql`
        SELECT
          U.first_name,
          U.last_name,
          U.email,
          ${planName},                    
          SUB.billing_period,
          ${planCredits} AS allotted_credits,                    
          CAST(
            COALESCE(
              ABS(SUM(
                CASE
                  WHEN CH.credit_type = 'REGULAR' AND CH.reason IN ('booking', 'late_cancellation', 'class_deleted') THEN -1                                      
                  WHEN CH.credit_type = 'REGULAR' AND CH.reason = 'return'  THEN  1
                  ELSE 0
                END
              )), 0 
            ) AS INTEGER
          ) AS used_credits,
          ${planCredits} - CAST(
            COALESCE(
              ABS(SUM(
                CASE
                  WHEN CH.credit_type = 'REGULAR' AND CH.reason IN ('booking', 'late_cancellation', 'class_deleted') THEN -1                                      
                  WHEN CH.credit_type = 'REGULAR' AND CH.reason = 'return'  THEN  1
                  ELSE 0
                END
              )), 0 
            ) AS INTEGER
          ) AS remaining_credits,
          SUB.credit_start_date AS start_date,
          SUB.credit_end_date AS end_date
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
          SUB.user_id = ${userId}
          AND BK.credit_history_id IS NOT NULL
          ${dateCondition}
        GROUP BY
          CB.name,
          U.first_name,
          U.last_name,
          U.email,
          ${groupCondition}
          U.regular_credits,                                        
          SUB.billing_period,
          SUB.credit_start_date,
          SUB.credit_end_date
      `;

      // Fallback query to ensure results are returned even if the date condition is not met
      const fallbackQuery = Prisma.sql`
        SELECT
          U.first_name,
          U.last_name,
          U.email,
          ${planName},                    
          SUB.billing_period,
          ${planCredits} AS allotted_credits,
          0 AS used_credits,
          ${planCredits} AS remaining_credits,
          SUB.credit_start_date AS start_date,
          SUB.credit_end_date AS end_date
        FROM
          public."Subscription" AS SUB
        JOIN
          public."User" AS U ON U.id = SUB.user_id
        JOIN
          public."ChargebeeInfo" AS CB ON CB.item_id = SUB.item
        LEFT JOIN 
          public."ScheduledSubscriptionChange" AS SSC ON SSC.subscription_id = SUB.id
        WHERE
          SUB.user_id = ${userId}          
        GROUP BY
          CB.name,
          U.first_name,
          U.last_name,
          U.email,
          ${groupCondition}
          U.regular_credits,                                        
          SUB.billing_period,
          SUB.credit_start_date,
          SUB.credit_end_date
      `;

      // Combine the main query and the fallback query
      let result: CreditStatus[] =
        await this.prismaService.$queryRaw(mainQuery);

      if (!result.length) {
        result = await this.prismaService.$queryRaw(fallbackQuery);
        if (!result.length)
          throw new Error('creditStatus Fallback query failed!');
      }

      return result[0];
    } catch (error) {
      console.error(error);
      Sentry.captureException(error);
      throw new Error('Error retrieving credit status');
    }
  }

  async creditHistory(
    userId: string,
    period: 'current' | 'next',
    endDate: string,
    startDate?: string,
  ): Promise<CreditHistory[]> {
    try {
      let dateCondition: Prisma.Sql;
      const queryParams: (string | undefined)[] = [userId, endDate];

      if (period === 'current') {
        if (!startDate) {
          throw new Error('startDate is required for the current period');
        }
        dateCondition = Prisma.sql`
                    AND CH.credit_type = 'REGULAR'
                    AND BK.date >= ${Prisma.sql`${format(startDate, 'yyyy-MM-dd')}`}::DATE
                    AND BK.date <= ${Prisma.sql`${format(endDate, 'yyyy-MM-dd')}`}::DATE
                `;
        queryParams.push(startDate);
      } else if (period === 'next') {
        dateCondition = Prisma.sql`
                    AND CH.credit_type = 'REGULAR'
                    AND BK.date > ${Prisma.sql`${format(endDate, 'yyyy-MM-dd')}`}::DATE
                `;
      }

      const queryString: Prisma.Sql = Prisma.sql`
                SELECT 
                    CH.id,
                    CH.reason,
                    CT.name,
                    HS.timezone,
                    HS.name as studio_name,
                    BK.date,
                    CI.start_time,
                    CI.end_time,
                    BK.created_at,
                    CH.updated_at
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
                    AND BK.credit_history_id IS NOT NULL
                    ${dateCondition}
                ORDER BY 
                    CH.updated_at ASC;
            `;

      const result: CreditHistory[] = await this.prismaService.$queryRaw(
        queryString,
        ...queryParams,
      );

      return result;
    } catch (error) {
      console.error(error);
      Sentry.captureException(error);
    }
  }

  async nonExpiringCreditStatus(
    userId: string,
  ): Promise<NonExpiryCreditStatus> {
    try {
      const queryString: Prisma.Sql = Prisma.sql`
        SELECT             
            U.non_expiring_credits AS allotted_credits,
            CAST(
                COALESCE(
                    ABS(SUM(
                        CASE
                        WHEN CH.credit_type = 'NONEXPIRING' AND CH.reason IN ('booking', 'late_cancellation', 'class_deleted') THEN -1
                        ELSE 0
                    END
                    )), 0) AS INTEGER
                ) AS used_credits,
            U.non_expiring_credits - 
            CAST(
                COALESCE(
                    ABS(SUM(
                        CASE
                            WHEN CH.credit_type = 'NONEXPIRING' AND CH.reason IN ('booking', 'late_cancellation', 'class_deleted') THEN -1
                            ELSE 0
                        END
                    )), 0) AS INTEGER
            ) AS remaining_credits
        FROM
            public."Subscription" AS SUB 
        LEFT JOIN
            public."CreditHistory" AS CH ON CH.user_id = SUB.user_id AND CH.credit_type = 'NONEXPIRING'
        JOIN 
            public."User" AS U ON U.id = SUB.user_id
        WHERE
            SUB.user_id = ${userId}
        GROUP BY
            U.non_expiring_credits;
      `;

      const result: NonExpiryCreditStatus =
        await this.prismaService.$queryRaw(queryString);
      return result[0];
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  }

  async nonExpiringCreditHistory(userId: string): Promise<CreditHistory[]> {
    try {
      const queryString: Prisma.Sql = Prisma.sql`
                SELECT 
                    CH.id,
                    CH.reason,
                    CT.name,
                    HS.timezone,
                    HS.name as studio_name,
                    BK.date,
                    CI.start_time,
                    CI.end_time,
                    BK.created_at,
                    CH.updated_at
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
                    AND CH.credit_type = 'NONEXPIRING'
                ORDER BY 
                    CH.updated_at ASC;
            `;

      const result: CreditHistory[] =
        await this.prismaService.$queryRaw(queryString);
      return result;
    } catch (error) {
      console.log(error);
      Sentry.captureException(error);
    }
  }
}
