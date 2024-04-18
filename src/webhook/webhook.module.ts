import { Module } from '@nestjs/common';
import { WebhookService } from './webhook.service';
import { WebhookController } from './webhook.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { AnalyticsModule } from 'src/segment/analytics.module';

@Module({
  controllers: [WebhookController],
  providers: [WebhookService],
  imports: [PrismaModule, AnalyticsModule],
})
export class WebhookModule {}
