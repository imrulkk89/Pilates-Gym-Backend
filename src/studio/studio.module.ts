import { Module } from '@nestjs/common';
import { StudioService } from './studio.service';
import { StudioController } from './studio.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [StudioController],
  providers: [StudioService],
  imports: [PrismaModule],
  exports: [StudioService],
})
export class StudioModule {}
