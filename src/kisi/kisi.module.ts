import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiController } from './kisi.controller';
import { KisiService } from './kisi.service';
import { ConfigModule } from '@nestjs/config';

@Module({
  imports: [HttpModule, AnalyticsModule, ConfigModule],
  controllers: [KisiController],
  providers: [KisiService],
  exports: [KisiService],
})
export class KisiModule {}
