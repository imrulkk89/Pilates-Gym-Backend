import { Injectable } from '@nestjs/common';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { PrismaService } from 'src/prisma/prisma.service';
import { format } from 'date-fns';

@Injectable()
export class CreditHistoryService {
  constructor(private readonly prismaService: PrismaService) {}
  async create(createCreditHistoryDto: CreateCreditHistoryDto) {
    const creditTransaction = await this.prismaService.creditHistory.create({
      data: {
        amount: createCreditHistoryDto.amount,
        balance: createCreditHistoryDto.balance,
        user_id: createCreditHistoryDto.user_id,
        reason: createCreditHistoryDto.reason,
      },
    });

    return creditTransaction;
  }

  async findAll(userId: string): Promise<any> {
        
    const currentCreditDetails = await this.prismaService.$queryRaw`
      SELECT
        U.regular_credits,
        U.special_credits,
        SUB.credits_used,
        SUB.start_date,
        SUB.end_date
      FROM
        public."User" AS U
      JOIN
        public."Subscription" AS SUB ON U.id = SUB.user_id
      WHERE
        U.id = ${userId};
    `;

    const currentCreditHistory = await this.prismaService.$queryRaw`
      SELECT 
        CH.id,
        CH.amount,
        CH.balance,
        CH.reason,
        CT.name,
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
        public."ClassType" AS CT ON CT.id = CI.class_type_id
      WHERE
        CH.user_id = ${userId}
        AND BK.date >= ${format(currentCreditDetails[0].start_date, 'yyyy-MM-dd')}::DATE
	      AND BK.date <= ${format(currentCreditDetails[0].end_date, 'yyyy-MM-dd')}::DATE
      ORDER BY 
        CH.updated_at DESC;
    `;

    const allCreditHistory = {
      current_month: {
        detail: currentCreditDetails[0],
        history: currentCreditHistory
      }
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
}
