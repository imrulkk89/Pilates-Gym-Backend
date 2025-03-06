import { Module } from '@nestjs/common';
import { SyncController } from './sync.controller';
import { HelperModule } from 'src/helpers/helper.module';

@Module({
  controllers: [SyncController],
  imports: [HelperModule],
})
export class SyncModule {}
