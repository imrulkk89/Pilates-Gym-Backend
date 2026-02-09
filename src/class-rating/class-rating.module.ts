import { Module } from '@nestjs/common';
import { ClassRatingService } from './class-rating.service';
import { ClassRatingController } from './class-rating.controller';
import { PrismaModule } from 'src/prisma/prisma.module';
import { SocketlabsModule } from 'src/socketlabs/socketlabs.module';
import { FeatureFlagModule } from 'src/feature-flag/feature-flag.module';

@Module({
  controllers: [ClassRatingController],
  providers: [ClassRatingService],
  imports: [PrismaModule, SocketlabsModule, FeatureFlagModule],
})
export class ClassRatingModule {}
