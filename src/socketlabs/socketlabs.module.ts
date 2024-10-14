import { Module } from '@nestjs/common';
import { SocketlabsController } from './socketlabs.controller';
import { SocketlabsService } from './socketlabs.service';
import { ConfigModule } from '@nestjs/config';

@Module({
  controllers: [SocketlabsController],
  providers: [SocketlabsService],
  imports: [ConfigModule],
  exports: [SocketlabsService],
})
export class SocketlabsModule {}
