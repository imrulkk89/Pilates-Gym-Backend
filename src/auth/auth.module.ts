import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtModule } from '@nestjs/jwt';
import { AccessTokenStrategy } from './strategies/accessToken.strategy';
import { RefreshTokenStrategy } from './strategies/refreshToken.strategy';
import { UsersModule } from 'src/users/users.module';
import { SubscriptionsModule } from 'src/subscriptions/subscriptions.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { AnalyticsModule } from 'src/segment/analytics.module';
import { JwtOrTokenAuthGuard } from './guards/jwtOrTokenAuthGuard';

@Module({
  imports: [
    JwtModule.register({}),
    UsersModule,
    SubscriptionsModule,
    SocketlabsModule,
    AnalyticsModule,
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    AccessTokenStrategy,
    RefreshTokenStrategy,
    JwtOrTokenAuthGuard,
  ],
})
export class AuthModule {}
