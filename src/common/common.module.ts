import { Module, Global } from '@nestjs/common';
import { LoggerService } from './lib/logger.service';

@Global()
@Module({
  providers: [LoggerService],
  exports: [LoggerService],
})
export class CommonModule {}
