import { Injectable } from '@nestjs/common';
import { CreditHistory } from '@prisma/client';
import { CreateCreditHistoryDto } from './dto/create-credit-history.dto';
import { UpdateCreditHistoryDto } from './dto/update-credit-history.dto';
import { PrismaService } from 'src/prisma/prisma.service';

@Injectable()
export class CreditHistoryService {
  constructor(private readonly prismaService: PrismaService) {}
  create(createCreditHistoryDto: CreateCreditHistoryDto) {
    return 'This action adds a new creditHistory';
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

  findOne(id: number) {
    return `This action returns a #${id} creditHistory`;
  }

  update(id: number, updateCreditHistoryDto: UpdateCreditHistoryDto) {
    return `This action updates a #${id} creditHistory`;
  }

  remove(id: number) {
    return `This action removes a #${id} creditHistory`;
  }
}
