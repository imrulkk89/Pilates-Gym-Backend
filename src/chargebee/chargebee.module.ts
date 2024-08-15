import { Module } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeController } from './chargebee.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AnalyticsModule } from 'src/segment/analytics.module';

@Module({
  controllers: [ChargebeeController],
  providers: [ChargebeeService],
  imports: [PrismaModule, AnalyticsModule],
  exports: [ChargebeeService],
})
export class ChargebeeModule {}
