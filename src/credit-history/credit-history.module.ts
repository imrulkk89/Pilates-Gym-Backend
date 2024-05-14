import { Module } from '@nestjs/common';
import { CreditHistoryService } from './credit-history.service';
import { CreditHistoryController } from './credit-history.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [PrismaModule],
  controllers: [CreditHistoryController],
  providers: [CreditHistoryService],
  exports: [CreditHistoryService],
})
export class CreditHistoryModule {}
