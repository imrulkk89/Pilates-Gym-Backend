import { Module, Global } from '@nestjs/common';
import { LoggerService } from './lib/logger.service';
import { RateLimiterService } from './lib/rate-limiter.service';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';

@Global()
@Module({
  imports: [SocketlabsModule],
  providers: [LoggerService, RateLimiterService],
  exports: [LoggerService, RateLimiterService],
})
export class CommonModule {}
