import { Module } from '@nestjs/common';
import { UsersService } from './users.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { ChargebeeModule } from 'src/chargebee/chargebee.module';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { UsersController } from './users.controller';

@Module({
  imports: [PrismaModule, ChargebeeModule, SubscriptionsModule],
  providers: [UsersService],
  exports: [UsersService],
  controllers: [UsersController],
})
export class UsersModule {}
