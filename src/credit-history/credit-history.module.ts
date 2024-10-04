import { Module } from '@nestjs/common';
import { CreditHistoryService } from './credit-history.service';
import { CreditHistoryController } from './credit-history.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
// import { CreditHistoryRepository } from './credit-history.repository';
import { NewCreditHistoryRepository } from './credit-history-new.repository';
import { CREDIT_HISTORY_REPOSITORY } from './constants';

@Module({
  imports: [PrismaModule],
  controllers: [CreditHistoryController],
  providers: [
    CreditHistoryService,
    {
      provide: CREDIT_HISTORY_REPOSITORY,
      // useClass: CreditHistoryRepository,
      useClass: NewCreditHistoryRepository,
    },
  ],
  exports: [CreditHistoryService],
})
export class CreditHistoryModule {}
