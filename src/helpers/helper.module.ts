import { Module } from '@nestjs/common';
import { HelperService } from './helper.service';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { ConfigModule } from '@nestjs/config';

@Module({
  providers: [HelperService],
  imports: [ChargebeeModule, ConfigModule],
  exports: [HelperService],
})
export class HelperModule {}
