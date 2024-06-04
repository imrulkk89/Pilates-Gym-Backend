import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { KisiController } from './kisi.controller';
import { KisiService } from './kisi.service';

@Module({
  imports: [HttpModule, AnalyticsModule],
  controllers: [KisiController],
  providers: [KisiService],
  exports: [KisiService],
})
export class KisiModule {}
