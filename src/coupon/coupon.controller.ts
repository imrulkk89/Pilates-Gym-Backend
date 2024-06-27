import { Controller, Get,Param, NotFoundException } from '@nestjs/common';
import { CouponService } from './coupon.service';

@Controller('coupon')
export class CouponController {
  constructor(private readonly couponService: CouponService) {}

  @Get(':code')
  async findOne(@Param('code') code: string) {
    const coupon = await this.couponService.findOne(code);
    if(!coupon){
      throw new NotFoundException('Coupon not found!');
    }
    return coupon;
  }
}
