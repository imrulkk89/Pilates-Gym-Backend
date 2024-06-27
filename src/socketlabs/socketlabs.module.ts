import { Module } from '@nestjs/common';
import { SocketlabsController } from './socketlabs.controller';
import { SocketlabsService } from './socketlabs.service';

@Module({
  controllers: [SocketlabsController],
  providers: [SocketlabsService],
  imports: [],
  exports: [SocketlabsService],
})
export class SocketlabsModule {}
