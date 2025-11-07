import { forwardRef, Module } from '@nestjs/common';
import { NotificationsService } from './notifications.service';
import { PrismaModule } from 'src/prisma/prisma.module';
import { NotificationsController } from './notifications.controller';
import { UsersModule } from 'src/users/users.module';
import { PushModule } from 'src/push/push.module';

@Module({
  imports: [PrismaModule, forwardRef(() => UsersModule), PushModule],
  providers: [NotificationsService],
  exports: [NotificationsService],
  controllers: [NotificationsController],
})
export class NotificationsModule {}
