import { Module } from '@nestjs/common';
import { CouponService } from './coupon.service';
import { CouponController } from './coupon.controller';
import { PrismaModule } from 'src/prisma/prisma.module';

@Module({
  controllers: [CouponController],
  providers: [CouponService],
  imports: [PrismaModule]
})
export class CouponModule {}
