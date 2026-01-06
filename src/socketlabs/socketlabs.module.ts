import { Module } from '@nestjs/common';
import { SocketlabsController } from './socketlabs.controller';
import { SocketlabsService } from './socketlabs.service';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [SocketlabsController],
  providers: [SocketlabsService],
  imports: [ConfigModule, PrismaModule],
  exports: [SocketlabsService],
})
export class SocketlabsModule {}
