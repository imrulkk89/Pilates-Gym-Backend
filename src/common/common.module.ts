import { Module, Global } from '@nestjs/common';
import { LoggerService } from './lib/logger.service';
import { RateLimiterService } from './lib/rate-limiter.service';

@Global()
@Module({
  providers: [LoggerService, RateLimiterService],
  exports: [LoggerService, RateLimiterService],
})
export class CommonModule {}
