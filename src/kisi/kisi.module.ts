import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { KisiController } from './kisi.controller';
import { KisiService } from './kisi.service';

@Module({
  imports: [HttpModule],
  controllers: [KisiController],
  providers: [KisiService],
  exports: [KisiService],
})
export class KisiModule {}
