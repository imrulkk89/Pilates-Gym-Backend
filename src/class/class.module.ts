import { Module } from '@nestjs/common';
import { ClassService } from './class.service';
import { ClassController } from './class.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SubscriptionRepository } from 'src/subscriptions/repository/subscription.repository';
import { SUBSCRIPTION_REPOSITORY_INTERFACE } from 'src/subscriptions/repository/subscription.repository.interface';

@Module({
  controllers: [ClassController],
  providers: [
    ClassService,
    {
      provide: SUBSCRIPTION_REPOSITORY_INTERFACE,
      useClass: SubscriptionRepository,
    },
  ],
  imports: [PrismaModule],
  exports: [ClassService],
})
export class ClassModule {}
