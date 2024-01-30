import { Module } from '@nestjs/common';
import { ChargebeeService } from './chargebee.service';
import { ChargebeeController } from './chargebee.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [ChargebeeController],
  providers: [ChargebeeService],
  imports: [PrismaModule],
  exports: [ChargebeeService],
})
export class ChargebeeModule {}
