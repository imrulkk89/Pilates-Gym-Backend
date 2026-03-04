import { Global, Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { LoggerService } from './lib/logger.service';
import { RateLimiterService } from './lib/rate-limiter.service';
import { UserStudioPipe } from './pipes/user-studio.pipe';

@Global()
@Module({
  imports: [SocketlabsModule, PrismaModule],
  providers: [LoggerService, RateLimiterService, UserStudioPipe],
  exports: [LoggerService, RateLimiterService, UserStudioPipe],
})
export class CommonModule {}
