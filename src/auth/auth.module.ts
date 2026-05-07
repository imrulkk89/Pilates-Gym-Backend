import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtModule } from '@nestjs/jwt';
import { AccessTokenStrategy } from './strategies/accessToken.strategy';
import { RefreshTokenStrategy } from './strategies/refreshToken.strategy';
import { PrismaModule } from 'src/prisma/prisma.module';
import { UsersModule } from 'src/users/users.module';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { ProveSourceModule } from 'src/provesource/provesource.module';
import { ActivityModule } from 'src/activity/activity.module';

@Module({
  imports: [
    JwtModule.register({}),
    PrismaModule,
    UsersModule,
    SubscriptionsModule,
    SocketlabsModule,
    AnalyticsModule,
    ProveSourceModule,
    ActivityModule,
  ],
  controllers: [AuthController],
  providers: [AuthService, AccessTokenStrategy, RefreshTokenStrategy],
})
export class AuthModule {}
