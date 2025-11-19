import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { VerkadaService } from './verkada.service';
import { ConfigModule } from '@nestjs/config';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  imports: [HttpModule, ConfigModule, PrismaModule],
  providers: [VerkadaService],
  exports: [VerkadaService],
})
export class VerkadaModule {}

