import { Module } from '@nestjs/common';
import { PrismaModule } from 'src/prisma/prisma.module';
import { StreakService } from './streak.service';

@Module({
  imports: [PrismaModule],
  providers: [StreakService],
  exports: [StreakService],
})
export class StreakModule {}
