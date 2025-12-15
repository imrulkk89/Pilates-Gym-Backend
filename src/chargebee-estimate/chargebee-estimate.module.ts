import { Module } from '@nestjs/common';
import { ChargebeeEstimateController } from './chargebee-estimate.controller';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';

@Module({
  imports: [ChargebeeModule],
  controllers: [ChargebeeEstimateController],
})
export class ChargebeeEstimateModule {}