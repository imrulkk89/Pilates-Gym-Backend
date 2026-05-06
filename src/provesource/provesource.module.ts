import { HttpModule } from '@nestjs/axios';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ProveSourceService } from './provesource.service';

@Module({
  imports: [HttpModule.register({ timeout: 5000 }), ConfigModule],
  providers: [ProveSourceService],
  exports: [ProveSourceService],
})
export class ProveSourceModule {}
