import { Module } from '@nestjs/common';
import { SurveryService } from './survery.service';
import { SurveryController } from './survery.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [SurveryController],
  providers: [SurveryService],
  imports: [PrismaModule],
})
export class SurveryModule {}
