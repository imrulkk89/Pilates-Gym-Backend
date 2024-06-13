import { Module } from '@nestjs/common';
import { CreditHistoryService } from './credit-history.service';
import { CreditHistoryController } from './credit-history.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { CreditHistoryRepository } from './credit-history.repository';

@Module({
  imports: [PrismaModule],
  controllers: [CreditHistoryController],
  providers: [CreditHistoryService, CreditHistoryRepository],
  exports: [CreditHistoryService],
})
export class CreditHistoryModule {}
