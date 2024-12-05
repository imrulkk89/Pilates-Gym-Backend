import { Module } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeController } from './chargebee.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { ConfigModule } from '@nestjs/config';

@Module({
  controllers: [ChargebeeController],
  providers: [ChargebeeService],
  imports: [PrismaModule, AnalyticsModule, ConfigModule],
  exports: [ChargebeeService],
})
export class ChargebeeModule {}
