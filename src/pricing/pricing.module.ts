import { Module } from '@nestjs/common';
import { PricingController } from './pricing.controller';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';

@Module({
  imports: [ChargebeeModule],
  controllers: [PricingController],
})
export class PricingModule {}