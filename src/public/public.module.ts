import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PrismaModule } from 'src/prisma/prisma.module';
import { PublicController } from './public.controller';
import { PublicService } from './public.service';
import { PublicApiGuard } from './guards/public-api.guard';

@Module({
  imports: [PrismaModule, JwtModule.register({})],
  controllers: [PublicController],
  providers: [PublicService, PublicApiGuard],
})
export class PublicModule {}

