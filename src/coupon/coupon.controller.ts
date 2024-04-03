import { Controller, Get, Post, Body, Patch, Param, Delete } from '@nestjs/common';
import { CouponService } from './coupon.service';

@Controller('coupon')
export class CouponController {
  constructor(private readonly couponService: CouponService) {}

  @Get(':coupon')
  findOne(@Param('coupon') coupon: string) {
    return this.couponService.findOne(coupon);
  }
}
