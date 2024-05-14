import { Injectable } from '@nestjs/common';
import { CreditHistory } from '@prisma/client';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { PrismaService } from 'src/prisma/prisma.service';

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

  async findAll(userId: string): Promise<CreditHistory[]> {
    const allCreditHistory = await this.prismaService.creditHistory.findMany({
      where: { user_id: userId },
      include: {
        booking: {
          include: { studio: true },
        },
      },
    });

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
