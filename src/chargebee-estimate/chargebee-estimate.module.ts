import { Module } from '@nestjs/common';
import { ChargebeeEstimateController } from './chargebee-estimate.controller';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [ChargebeeModule, PrismaModule],
  controllers: [ChargebeeEstimateController],
})
export class ChargebeeEstimateModule {}
