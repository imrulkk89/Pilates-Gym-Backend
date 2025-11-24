import { Module } from '@nestjs/common';
import { ClassService } from './class.service';
import { ClassController } from './class.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [ClassController],
  providers: [ClassService],
  imports: [PrismaModule],
  exports: [ClassService],
})
export class ClassModule {}
