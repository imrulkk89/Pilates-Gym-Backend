import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiController } from './kisi.controller';
import { KisiService } from './kisi.service';

@Module({
  imports: [HttpModule, AnalyticsModule, ConfigModule],
  controllers: [KisiController],
  providers: [KisiService],
  exports: [KisiService],
})
export class KisiModule {}
